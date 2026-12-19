import {
  AdvanceStatus,
  AdvanceTaxTreatment,
  AgreementStatus,
  AgreementType,
  BusinessDivision,
  DocumentCategory,
  ExpenseCategory,
  GstSupplyType,
  InvoiceStatus,
  InvoiceType,
  JobPriority,
  JobStatus,
  JobType,
  LCW_ID_PREFIXES,
  normalizeIndianMobile,
  PaymentMethod,
  ProjectStatus,
  QuotationItemType,
  QuotationStatus,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import { Hono } from 'hono';
import { recordAuditLog } from '../lib/audit';
import { signShortLivedToken } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, getJwtAccessSecret, HttpApiError, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import { buildLcwPdfBytes, pdfBinaryResponse } from '../lib/pdf';
import {
  deleteFromSupabase,
  downloadFromSupabase,
  uploadFileToSupabase,
} from '../lib/supabase-storage';
import { requireAuth, requirePermissions } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

interface RawLineItem {
  itemType?: QuotationItemType;
  description?: string;
  hsnSac?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  discountPercent?: number;
}

function computePricing(params: {
  items: RawLineItem[];
  discountPercent?: number;
  gstRatePercent?: number;
  supplyType?: GstSupplyType;
  otherCharges?: number;
  applyRoundOff?: boolean;
}) {
  let serviceSubtotal = 0;
  let materialSubtotal = 0;
  let labourSubtotal = 0;
  let additionalSubtotal = 0;

  const items = (params.items || []).map((raw) => {
    const itemType = raw.itemType || QuotationItemType.SERVICE;
    const quantity = roundMoney(Math.max(0, Number(raw.quantity || 1)));
    const unitPrice = roundMoney(Math.max(0, Number(raw.unitPrice || 0)));
    const grossLine = roundMoney(quantity * unitPrice);
    const itemDiscountPercent = Math.min(
      100,
      Math.max(0, Number(raw.discountPercent || 0)),
    );
    const discountAmount = roundMoney((grossLine * itemDiscountPercent) / 100);
    const lineTotal = roundMoney(Math.max(0, grossLine - discountAmount));

    if (itemType === QuotationItemType.MATERIAL) {
      materialSubtotal = roundMoney(materialSubtotal + lineTotal);
    } else if (itemType === QuotationItemType.LABOUR) {
      labourSubtotal = roundMoney(labourSubtotal + lineTotal);
    } else if (itemType === QuotationItemType.ADDITIONAL) {
      additionalSubtotal = roundMoney(additionalSubtotal + lineTotal);
    } else {
      serviceSubtotal = roundMoney(serviceSubtotal + lineTotal);
    }

    return {
      itemType,
      description: String(raw.description || 'Service Item').trim(),
      ...(raw.hsnSac ? { hsnSac: String(raw.hsnSac).trim() } : {}),
      quantity,
      unit: String(raw.unit || 'unit').trim(),
      unitPrice,
      discountPercent: itemDiscountPercent,
      discountAmount,
      taxableAmount: lineTotal,
      lineTotal,
    };
  });

  const subtotal = roundMoney(
    serviceSubtotal + materialSubtotal + labourSubtotal + additionalSubtotal,
  );
  const discountPercent = Math.min(
    100,
    Math.max(0, Number(params.discountPercent || 0)),
  );
  const discountAmount = roundMoney((subtotal * discountPercent) / 100);
  const otherCharges = roundMoney(Math.max(0, Number(params.otherCharges || 0)));
  const taxableAmount = roundMoney(
    Math.max(0, subtotal - discountAmount + otherCharges),
  );
  const supplyType = params.supplyType || GstSupplyType.INTRA_STATE;
  const gstRatePercent =
    supplyType === GstSupplyType.EXEMPT
      ? 0
      : Math.min(50, Math.max(0, Number(params.gstRatePercent ?? 18)));
  const gstAmount = roundMoney((taxableAmount * gstRatePercent) / 100);
  const cgstAmount =
    supplyType === GstSupplyType.INTRA_STATE && gstAmount > 0
      ? roundMoney(gstAmount / 2)
      : 0;
  const sgstAmount =
    supplyType === GstSupplyType.INTRA_STATE && gstAmount > 0
      ? roundMoney(gstAmount - cgstAmount)
      : 0;
  const igstAmount = supplyType === GstSupplyType.INTER_STATE ? gstAmount : 0;
  const unrounded = roundMoney(taxableAmount + gstAmount);
  const grandTotal = params.applyRoundOff ? Math.round(unrounded) : unrounded;
  const roundOff = roundMoney(grandTotal - unrounded);

  return {
    items,
    serviceSubtotal,
    materialSubtotal,
    labourSubtotal,
    additionalSubtotal,
    subtotal,
    discountPercent,
    discountAmount,
    otherCharges,
    taxableAmount,
    supplyType,
    gstRatePercent,
    cgstAmount,
    sgstAmount,
    igstAmount,
    gstAmount,
    roundOff,
    grandTotal,
  };
}

async function resolveOrCreateCustomer(
  db: WorkerDb,
  customerId: unknown,
  newCustomer: Record<string, unknown> | undefined,
  actorUserId: string,
): Promise<Record<string, unknown>> {
  if (typeof customerId === 'string' && customerId.trim()) {
    const cid = toObjectId(customerId);
    if (!cid) throw new HttpApiError(404, 'Customer not found', 'NotFoundException');
    const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {
      _id: cid,
    });
    if (!existing) throw new HttpApiError(404, 'Customer not found', 'NotFoundException');
    return existing;
  }

  if (newCustomer && typeof newCustomer === 'object') {
    const mobile = normalizeIndianMobile(String(newCustomer.primaryMobile || ''));
    if (!mobile) {
      throw new HttpApiError(400, 'Valid customer mobile number required', 'BadRequestException');
    }
    const customerCode = await db.nextCode('CUS', LCW_ID_PREFIXES.CUSTOMER);
    const now = new Date();
    const doc = {
      customerCode,
      name: String(newCustomer.name || '').trim() || 'Customer',
      ...(newCustomer.companyName
        ? { companyName: String(newCustomer.companyName).trim() }
        : {}),
      primaryMobile: mobile,
      ...(newCustomer.email
        ? { email: String(newCustomer.email).trim().toLowerCase() }
        : {}),
      ...(newCustomer.billingAddress
        ? { billingAddress: String(newCustomer.billingAddress).trim() }
        : {}),
      ...(newCustomer.gstNumber
        ? { gstNumber: String(newCustomer.gstNumber).trim() }
        : {}),
      createdBy: toObjectId(actorUserId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.CUSTOMERS, doc);
    return { _id: ins.insertedId, ...doc };
  }

  throw new HttpApiError(
    400,
    'Provide either customerId or newCustomer details',
    'BadRequestException',
  );
}

async function hydrateRefs<T extends Record<string, unknown>>(
  db: WorkerDb,
  docs: T[],
): Promise<Array<Record<string, unknown>>> {
  if (docs.length === 0) return [];
  const custIds = new Set<string>();
  const projIds = new Set<string>();
  const siteIds = new Set<string>();
  const quotIds = new Set<string>();
  const invIds = new Set<string>();
  const advIds = new Set<string>();

  for (const d of docs) {
    if (d.customerId) custIds.add(String(d.customerId));
    if (d.projectId) projIds.add(String(d.projectId));
    if (d.siteId) siteIds.add(String(d.siteId));
    if (d.quotationId) quotIds.add(String(d.quotationId));
    if (d.invoiceId) invIds.add(String(d.invoiceId));
    if (d.advanceId) advIds.add(String(d.advanceId));
  }

  const toOids = (set: Set<string>) =>
    Array.from(set)
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

  const [customers, projects, sites, quotations, invoices, advances] = await Promise.all([
    custIds.size
      ? db.find<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: { $in: toOids(custIds) } })
      : Promise.resolve([]),
    projIds.size
      ? db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, { _id: { $in: toOids(projIds) } })
      : Promise.resolve([]),
    siteIds.size
      ? db.find<Record<string, unknown>>(COLLECTIONS.SITES, { _id: { $in: toOids(siteIds) } })
      : Promise.resolve([]),
    quotIds.size
      ? db.find<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, { _id: { $in: toOids(quotIds) } })
      : Promise.resolve([]),
    invIds.size
      ? db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, { _id: { $in: toOids(invIds) } })
      : Promise.resolve([]),
    advIds.size
      ? db.find<Record<string, unknown>>(COLLECTIONS.ADVANCES, { _id: { $in: toOids(advIds) } })
      : Promise.resolve([]),
  ]);

  const mapOf = (rows: Array<Record<string, unknown>>, fields: string[]) =>
    new Map(
      rows.map((r) => {
        const picked: Record<string, unknown> = { _id: String(r._id) };
        for (const f of fields) if (r[f] !== undefined) picked[f] = r[f];
        return [String(r._id), picked];
      }),
    );

  const cMap = mapOf(customers, ['customerCode', 'name', 'companyName', 'primaryMobile']);
  const pMap = mapOf(projects, ['projectCode', 'title', 'division']);
  const sMap = mapOf(sites, ['siteCode', 'siteName']);
  const qMap = mapOf(quotations, ['quotationCode', 'title']);
  const iMap = mapOf(invoices, ['invoiceCode', 'invoiceType']);
  const aMap = mapOf(advances, ['advanceCode', 'title']);

  return docs.map((raw) => {
    const out = serializeDoc(raw);
    if (raw.customerId && cMap.has(String(raw.customerId))) {
      out.customerId = cMap.get(String(raw.customerId));
    }
    if (raw.projectId && pMap.has(String(raw.projectId))) {
      out.projectId = pMap.get(String(raw.projectId));
    }
    if (raw.siteId && sMap.has(String(raw.siteId))) {
      out.siteId = sMap.get(String(raw.siteId));
    }
    if (raw.quotationId && qMap.has(String(raw.quotationId))) {
      out.quotationId = qMap.get(String(raw.quotationId));
    }
    if (raw.invoiceId && iMap.has(String(raw.invoiceId))) {
      out.invoiceId = iMap.get(String(raw.invoiceId));
    }
    if (raw.advanceId && aMap.has(String(raw.advanceId))) {
      out.advanceId = aMap.get(String(raw.advanceId));
    }
    return out;
  });
}

function defaultTermsTemplates() {
  return {
    quotationTerms: [
      'Validity: 30 days from date of issue.',
      '50% advance with confirmed order, balance against milestones.',
    ],
    agreementTerms: [
      'Scope of work shall match the approved technical specification schedule.',
      'Site readiness, 3-phase power, and statutory civil clearances remain client responsibility.',
    ],
    invoiceTerms: [
      'Payment due within 15 days of invoice date.',
      'All disputes subject to Hyderabad jurisdiction.',
    ],
    amcTerms: [
      'Preventive maintenance visits will be performed per selected AMC schedule.',
      'Consumables and third-party civil alterations are excluded unless specified.',
    ],
  };
}

export const commerceRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

// ========================
// QUOTATIONS
// ========================

commerceRoutes.get(
  '/quotations',
  requireAuth,
  requirePermissions('quotations.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'updatedAt', 'quotationCode', 'title', 'grandTotal', 'status'],
    });
    const filter: Record<string, unknown> = {};
    for (const k of ['status', 'division']) {
      const v = c.req.query(k)?.trim();
      if (v) filter[k] = v;
    }
    applySearchFilter(filter, searchRegex, ['quotationCode', 'title', 'division', 'status']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.QUOTATIONS, filter),
    ]);
    const hydrated = await hydrateRefs(db, items);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return ok(c, {
      data: hydrated,
      items: hydrated,
      page,
      limit,
      total,
      totalRecords: total,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPreviousPage: totalPages > 0 && page > 1,
    });
  },
);

commerceRoutes.get(
  '/quotations/:id',
  requireAuth,
  requirePermissions('quotations.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const q = await db.findOne<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, { _id: oid });
    if (!q) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const [hydrated] = await hydrateRefs(db, [q]);
    return ok(c, hydrated);
  },
);

commerceRoutes.post(
  '/quotations',
  requireAuth,
  requirePermissions('quotations.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return fail(c, 400, 'At least one quotation line item is required', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    const customer = await resolveOrCreateCustomer(
      db,
      body.customerId,
      body.newCustomer as Record<string, unknown> | undefined,
      actor.userId,
    );
    const pricing = computePricing({
      items: body.items as RawLineItem[],
      discountPercent: Number(body.discountPercent || 0),
      gstRatePercent: body.gstRatePercent !== undefined ? Number(body.gstRatePercent) : 18,
      supplyType: (body.supplyType as GstSupplyType) || GstSupplyType.INTRA_STATE,
      otherCharges: Number(body.otherCharges || 0),
      applyRoundOff: Boolean(body.applyRoundOff),
    });

    const quotationCode = await db.nextCode('QUO', LCW_ID_PREFIXES.QUOTATION);
    const issueImmediately = Boolean(body.issueImmediately);
    const now = new Date();
    const doc = {
      quotationCode,
      isDraft: !issueImmediately,
      customerId: customer._id,
      ...(typeof body.projectId === 'string' && toObjectId(body.projectId)
        ? { projectId: toObjectId(body.projectId) }
        : {}),
      title: String(body.title || 'Project Quotation').trim(),
      ...(body.projectDescription
        ? { projectDescription: String(body.projectDescription).trim() }
        : {}),
      division: (body.division as BusinessDivision) || BusinessDivision.LIFTS_ELEVATORS,
      status: issueImmediately ? QuotationStatus.SENT : QuotationStatus.DRAFT,
      ...pricing,
      ...(body.termsAndConditions
        ? { termsAndConditions: String(body.termsAndConditions).trim() }
        : {}),
      ...(body.notes ? { notes: String(body.notes).trim() } : {}),
      ...(body.validUntil ? { validUntil: new Date(String(body.validUntil)) } : {}),
      ...(issueImmediately ? { issuedAt: now } : {}),
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    const ins = await db.insertOne(COLLECTIONS.QUOTATIONS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'QUOTATION_CREATED',
      entityType: 'Quotation',
      entityId: String(ins.insertedId),
      afterState: { quotationCode, grandTotal: pricing.grandTotal },
    });
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

for (const [actionPath, targetStatus] of [
  ['/quotations/:id/send', QuotationStatus.SENT],
  ['/quotations/:id/viewed', QuotationStatus.VIEWED],
  ['/quotations/:id/accept', QuotationStatus.ACCEPTED],
  ['/quotations/:id/approve', QuotationStatus.APPROVED],
  ['/quotations/:id/expire', QuotationStatus.EXPIRED],
  ['/quotations/:id/reject', QuotationStatus.REJECTED],
] as const) {
  const perm =
    targetStatus === QuotationStatus.APPROVED || targetStatus === QuotationStatus.REJECTED
      ? 'quotations.approve'
      : 'quotations.write';
  commerceRoutes.post(actionPath, requireAuth, requirePermissions(perm), async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.QUOTATIONS,
      { _id: oid },
      {
        $set: {
          status: targetStatus,
          isDraft: false,
          ...(body.reason ? { rejectionReason: body.reason } : {}),
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const [hydrated] = await hydrateRefs(db, [updated]);
    return ok(c, hydrated, 201);
  });
}

commerceRoutes.post(
  '/quotations/:id/convert-to-project',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const q = await db.findOne<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, { _id: oid });
    if (!q) return fail(c, 404, 'Quotation not found', 'NotFoundException');

    const actor = c.get('user')!;
    const now = new Date();
    let projectId = q.projectId;
    if (!projectId) {
      const projectCode = await db.nextCode('PRJ', LCW_ID_PREFIXES.PROJECT);
      const projIns = await db.insertOne(COLLECTIONS.PROJECTS, {
        projectCode,
        customerId: q.customerId,
        title: String(q.title || 'Converted Project'),
        division: q.division || BusinessDivision.LIFTS_ELEVATORS,
        status: ProjectStatus.PLANNED,
        budget: Number(q.grandTotal || 0),
        quotationId: oid,
        progressPercent: 0,
        createdBy: toObjectId(actor.userId),
        createdAt: now,
        updatedAt: now,
      });
      projectId = projIns.insertedId;
    }

    const updatedQ = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.QUOTATIONS,
      { _id: oid },
      { $set: { status: QuotationStatus.CONVERTED, projectId, updatedAt: now } },
    );
    const [hydrated] = await hydrateRefs(db, [updatedQ || q]);
    return ok(c, { quotation: hydrated }, 201);
  },
);

commerceRoutes.get(
  '/quotations/:id/pdf',
  requireAuth,
  requirePermissions('quotations.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const q = await db.findOne<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, { _id: oid });
    if (!q) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const [hydrated] = await hydrateRefs(db, [q]);
    const items = Array.isArray(hydrated.items)
      ? (hydrated.items as Array<Record<string, unknown>>)
      : [];
    const pdf = buildLcwPdfBytes({
      title: 'QUOTATION',
      documentCode: String(hydrated.quotationCode || c.req.param('id')),
      subtitle: String(hydrated.title || 'Project Quotation'),
      lines: [
        `Status: ${String(hydrated.status || '-')}`,
        `Customer: ${String((hydrated.customerId as Record<string, unknown> | undefined)?.name || '-')}`,
        `Subtotal: INR ${String(hydrated.subtotal ?? 0)} | GST (${String(hydrated.gstRatePercent ?? 18)}%): INR ${String(hydrated.gstAmount ?? 0)}`,
        `Grand Total: INR ${String(hydrated.grandTotal ?? 0)}`,
        'Line Items:',
        ...items.map(
          (it, idx) =>
            `${idx + 1}. ${String(it.description)} x${String(it.quantity)} ${String(it.unit)} = INR ${String(it.lineTotal)}`,
        ),
      ],
    });
    return pdfBinaryResponse(
      c,
      pdf,
      `${String(hydrated.quotationCode || 'quotation')}.pdf`,
      c.req.query('inline') === 'true',
    );
  },
);

// ========================
// FINANCE (INVOICES, ADVANCES, PAYMENTS, EXPENSES)
// ========================

commerceRoutes.get(
  '/finance/invoices',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'issueDate', 'dueDate', 'invoiceCode', 'grandTotal', 'balanceDue', 'status'],
    });
    const filter: Record<string, unknown> = {};
    for (const k of ['status', 'invoiceType']) {
      const v = c.req.query(k)?.trim();
      if (v) filter[k] = v;
    }
    applySearchFilter(filter, searchRegex, ['invoiceCode', 'milestoneLabel', 'status', 'invoiceType']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.INVOICES, filter),
    ]);
    const hydrated = await hydrateRefs(db, items);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return ok(c, {
      data: hydrated,
      items: hydrated,
      page,
      limit,
      total,
      totalRecords: total,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPreviousPage: totalPages > 0 && page > 1,
    });
  },
);

commerceRoutes.post(
  '/finance/invoices',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return fail(c, 400, 'At least one invoice item is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    const customer = await resolveOrCreateCustomer(
      db,
      body.customerId,
      body.newCustomer as Record<string, unknown> | undefined,
      actor.userId,
    );
    const pricing = computePricing({
      items: body.items as RawLineItem[],
      discountPercent: Number(body.discountPercent || 0),
      gstRatePercent: body.gstRatePercent !== undefined ? Number(body.gstRatePercent) : 18,
      supplyType: (body.supplyType as GstSupplyType) || GstSupplyType.INTRA_STATE,
      otherCharges: Number(body.otherCharges || 0),
      applyRoundOff: Boolean(body.applyRoundOff),
    });

    const invoiceCode = await db.nextCode('INV', LCW_ID_PREFIXES.INVOICE);
    const requestedStatus =
      (body.status as InvoiceStatus) || InvoiceStatus.ISSUED;
    const now = new Date();
    const doc = {
      invoiceCode,
      isDraft: requestedStatus === InvoiceStatus.DRAFT,
      invoiceType: (body.invoiceType as InvoiceType) || InvoiceType.MANUAL_TAX,
      customerId: customer._id,
      ...(typeof body.projectId === 'string' && toObjectId(body.projectId)
        ? { projectId: toObjectId(body.projectId) }
        : {}),
      ...(typeof body.quotationId === 'string' && toObjectId(body.quotationId)
        ? { quotationId: toObjectId(body.quotationId) }
        : {}),
      ...pricing,
      paidAmount: 0,
      balanceDue: pricing.grandTotal,
      status: requestedStatus,
      issueDate: now,
      ...(body.dueDate ? { dueDate: new Date(String(body.dueDate)) } : {}),
      ...(body.paymentTerms ? { paymentTerms: String(body.paymentTerms) } : {}),
      ...(body.notes ? { notes: String(body.notes) } : {}),
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.INVOICES, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'INVOICE_CREATED',
      entityType: 'Invoice',
      entityId: String(ins.insertedId),
      afterState: { invoiceCode, grandTotal: pricing.grandTotal },
    });
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/finance/projects/:projectId/milestone-invoice',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const projectOid = toObjectId(c.req.param('projectId'));
    if (!projectOid) return fail(c, 404, 'Project not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => null)) as {
      milestoneLabel?: string;
      amount?: number;
    } | null;
    if (!body?.milestoneLabel || !body?.amount || Number(body.amount) <= 0) {
      return fail(c, 400, 'milestoneLabel and positive amount are required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const project = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
      _id: projectOid,
    });
    if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');

    const pricing = computePricing({
      items: [{ description: body.milestoneLabel, quantity: 1, unitPrice: Number(body.amount) }],
      gstRatePercent: 18,
    });
    const invoiceCode = await db.nextCode('INV', LCW_ID_PREFIXES.INVOICE);
    const now = new Date();
    const doc = {
      invoiceCode,
      isDraft: false,
      invoiceType: InvoiceType.PROGRESS_MILESTONE,
      milestoneLabel: body.milestoneLabel,
      customerId: project.customerId,
      projectId: project._id,
      ...pricing,
      paidAmount: 0,
      balanceDue: pricing.grandTotal,
      status: InvoiceStatus.ISSUED,
      issueDate: now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.INVOICES, doc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/finance/projects/:projectId/final-invoice',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const projectOid = toObjectId(c.req.param('projectId'));
    if (!projectOid) return fail(c, 404, 'Project not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as {
      approvedAdditionalWork?: number;
    };
    const db = new WorkerDb(c.env);
    const project = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
      _id: projectOid,
    });
    if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');

    const existingInvoices = await db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, {
      projectId: projectOid,
      status: { $ne: InvoiceStatus.CANCELLED },
    });
    const billedSoFar = existingInvoices.reduce(
      (sum, inv) => sum + Number(inv.grandTotal || 0),
      0,
    );
    const baseBudget = Number(project.budget || 0) + Number(body.approvedAdditionalWork || 0);
    const remaining = Math.max(1, roundMoney(baseBudget - billedSoFar));
    const pricing = computePricing({
      items: [{ description: 'Final Project Settlement', quantity: 1, unitPrice: remaining }],
      gstRatePercent: 18,
    });
    const invoiceCode = await db.nextCode('INV', LCW_ID_PREFIXES.INVOICE);
    const now = new Date();
    const doc = {
      invoiceCode,
      isDraft: false,
      invoiceType: InvoiceType.FINAL,
      customerId: project.customerId,
      projectId: project._id,
      ...pricing,
      paidAmount: 0,
      balanceDue: pricing.grandTotal,
      status: InvoiceStatus.ISSUED,
      issueDate: now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.INVOICES, doc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/finance/invoices/:id/issue',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.INVOICES,
      { _id: oid },
      {
        $set: {
          status: InvoiceStatus.ISSUED,
          isDraft: false,
          issueDate: new Date(),
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    return ok(c, serializeDoc(updated), 201);
  },
);

commerceRoutes.post(
  '/finance/invoices/:id/cancel',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.INVOICES,
      { _id: oid },
      {
        $set: {
          status: InvoiceStatus.CANCELLED,
          balanceDue: 0,
          cancellationReason: body.reason || 'Cancelled by CRM',
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    return ok(c, serializeDoc(updated), 201);
  },
);

commerceRoutes.get(
  '/finance/invoices/:id/pdf',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const inv = await db.findOne<Record<string, unknown>>(COLLECTIONS.INVOICES, { _id: oid });
    if (!inv) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    const [hydrated] = await hydrateRefs(db, [inv]);
    const pdf = buildLcwPdfBytes({
      title: 'TAX INVOICE',
      documentCode: String(hydrated.invoiceCode || c.req.param('id')),
      subtitle: `Type: ${String(hydrated.invoiceType || 'TAX')}`,
      lines: [
        `Customer: ${String((hydrated.customerId as Record<string, unknown> | undefined)?.name || '-')}`,
        `Status: ${String(hydrated.status || '-')}`,
        `Grand Total: INR ${String(hydrated.grandTotal ?? 0)}`,
        `Paid: INR ${String(hydrated.paidAmount ?? 0)} | Balance Due: INR ${String(hydrated.balanceDue ?? 0)}`,
        `GST Amount: INR ${String(hydrated.gstAmount ?? 0)}`,
      ],
    });
    return pdfBinaryResponse(
      c,
      pdf,
      `${String(hydrated.invoiceCode || 'invoice')}.pdf`,
      c.req.query('inline') === 'true',
    );
  },
);

commerceRoutes.get(
  '/finance/advances',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    const status = c.req.query('status')?.trim();
    if (status) filter.status = status;
    applySearchFilter(filter, searchRegex, ['advanceCode', 'title', 'status']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.ADVANCES, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.ADVANCES, filter),
    ]);
    const hydrated = await hydrateRefs(db, items);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return ok(c, {
      data: hydrated,
      items: hydrated,
      page,
      limit,
      total,
      totalRecords: total,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPreviousPage: totalPages > 0 && page > 1,
    });
  },
);

commerceRoutes.post(
  '/finance/advances',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !body.requestedAmount || Number(body.requestedAmount) <= 0) {
      return fail(c, 400, 'Customer and positive requestedAmount are required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    const customer = await resolveOrCreateCustomer(
      db,
      body.customerId,
      body.newCustomer as Record<string, unknown> | undefined,
      actor.userId,
    );
    const requestedAmount = roundMoney(Number(body.requestedAmount));
    const taxTreatment =
      (body.taxTreatment as AdvanceTaxTreatment) || AdvanceTaxTreatment.ADVANCE_RECEIPT_VOUCHER;
    const gstRatePercent =
      taxTreatment === AdvanceTaxTreatment.NON_TAXABLE_DEPOSIT
        ? 0
        : Number(body.gstRatePercent ?? 18);
    const gstAmount = roundMoney((requestedAmount * gstRatePercent) / 100);
    const totalPayableAmount = roundMoney(requestedAmount + gstAmount);
    const advanceCode = await db.nextCode('ADV', LCW_ID_PREFIXES.ADVANCE);
    const issueImmediately = Boolean(body.issueImmediately ?? true);
    const now = new Date();
    const doc = {
      advanceCode,
      isDraft: !issueImmediately,
      customerId: customer._id,
      ...(typeof body.projectId === 'string' && toObjectId(body.projectId)
        ? { projectId: toObjectId(body.projectId) }
        : {}),
      title: String(body.title || 'Project Advance').trim(),
      taxTreatment,
      requestedAmount,
      gstRatePercent,
      gstAmount,
      totalPayableAmount,
      receivedAmount: 0,
      balanceDue: totalPayableAmount,
      status: issueImmediately ? AdvanceStatus.ISSUED : AdvanceStatus.DRAFT,
      requestDate: now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.ADVANCES, doc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/finance/advances/:id/issue',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Advance not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.ADVANCES,
      { _id: oid },
      { $set: { status: AdvanceStatus.ISSUED, isDraft: false, updatedAt: new Date() } },
    );
    if (!updated) return fail(c, 404, 'Advance not found', 'NotFoundException');
    return ok(c, serializeDoc(updated), 201);
  },
);

commerceRoutes.get(
  '/finance/advances/:id/pdf',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Advance not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const adv = await db.findOne<Record<string, unknown>>(COLLECTIONS.ADVANCES, { _id: oid });
    if (!adv) return fail(c, 404, 'Advance not found', 'NotFoundException');
    const pdf = buildLcwPdfBytes({
      title: 'ADVANCE RECEIPT VOUCHER',
      documentCode: String(adv.advanceCode || c.req.param('id')),
      subtitle: String(adv.title || 'Project Advance'),
      lines: [
        `Requested: INR ${String(adv.requestedAmount ?? 0)} | GST: INR ${String(adv.gstAmount ?? 0)}`,
        `Total Payable: INR ${String(adv.totalPayableAmount ?? 0)} | Balance Due: INR ${String(adv.balanceDue ?? 0)}`,
        `Status: ${String(adv.status || '-')}`,
      ],
    });
    return pdfBinaryResponse(c, pdf, `${String(adv.advanceCode || 'advance')}.pdf`, true);
  },
);

commerceRoutes.get(
  '/finance/payments',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    const pm = c.req.query('paymentMethod')?.trim();
    if (pm) filter.method = pm;
    applySearchFilter(filter, searchRegex, ['paymentCode', 'receiptCode', 'referenceNumber']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.PAYMENTS, filter),
    ]);
    const hydrated = await hydrateRefs(db, items);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return ok(c, {
      data: hydrated,
      items: hydrated,
      page,
      limit,
      total,
      totalRecords: total,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPreviousPage: totalPages > 0 && page > 1,
    });
  },
);

commerceRoutes.post(
  '/finance/invoices/:id/payments',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const invOid = toObjectId(c.req.param('id'));
    if (!invOid) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const amount = roundMoney(Number(body?.amount || 0));
    if (amount <= 0) return fail(c, 400, 'Payment amount must be positive', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const inv = await db.findOne<Record<string, unknown>>(COLLECTIONS.INVOICES, { _id: invOid });
    if (!inv) return fail(c, 404, 'Invoice not found', 'NotFoundException');

    const paidAmount = roundMoney(Number(inv.paidAmount || 0) + amount);
    const grandTotal = Number(inv.grandTotal || 0);
    const balanceDue = Math.max(0, roundMoney(grandTotal - paidAmount));
    const nextStatus = balanceDue === 0 ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;
    const receiptCode = await db.nextCode('RCP', LCW_ID_PREFIXES.RECEIPT);
    const now = new Date();
    const actor = c.get('user')!;

    await db.updateOne(
      COLLECTIONS.INVOICES,
      { _id: invOid },
      { $set: { paidAmount, balanceDue, status: nextStatus, updatedAt: now } },
    );

    const paymentDoc = {
      paymentCode: receiptCode,
      receiptCode,
      customerId: inv.customerId,
      projectId: inv.projectId,
      invoiceId: invOid,
      amount,
      method: (body?.method as PaymentMethod) || PaymentMethod.UPI,
      ...(body?.customMethodLabel ? { customMethodLabel: String(body.customMethodLabel) } : {}),
      ...(body?.referenceNumber ? { referenceNumber: String(body.referenceNumber) } : {}),
      paidAt: now,
      recordedBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PAYMENTS, paymentDoc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...paymentDoc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/finance/advances/:id/payments',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const advOid = toObjectId(c.req.param('id'));
    if (!advOid) return fail(c, 404, 'Advance not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const amount = roundMoney(Number(body?.amount || 0));
    if (amount <= 0) return fail(c, 400, 'Payment amount must be positive', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const adv = await db.findOne<Record<string, unknown>>(COLLECTIONS.ADVANCES, { _id: advOid });
    if (!adv) return fail(c, 404, 'Advance not found', 'NotFoundException');

    const receivedAmount = roundMoney(Number(adv.receivedAmount || 0) + amount);
    const totalPayable = Number(adv.totalPayableAmount || 0);
    const balanceDue = Math.max(0, roundMoney(totalPayable - receivedAmount));
    const nextStatus = balanceDue === 0 ? AdvanceStatus.PAID : AdvanceStatus.PARTIALLY_PAID;
    const receiptCode = await db.nextCode('RCP', LCW_ID_PREFIXES.RECEIPT);
    const now = new Date();
    const actor = c.get('user')!;

    await db.updateOne(
      COLLECTIONS.ADVANCES,
      { _id: advOid },
      { $set: { receivedAmount, balanceDue, status: nextStatus, updatedAt: now } },
    );

    const paymentDoc = {
      paymentCode: receiptCode,
      receiptCode,
      customerId: adv.customerId,
      projectId: adv.projectId,
      advanceId: advOid,
      amount,
      method: (body?.method as PaymentMethod) || PaymentMethod.UPI,
      ...(body?.customMethodLabel ? { customMethodLabel: String(body.customMethodLabel) } : {}),
      ...(body?.referenceNumber ? { referenceNumber: String(body.referenceNumber) } : {}),
      paidAt: now,
      recordedBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PAYMENTS, paymentDoc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...paymentDoc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/finance/payments/:id/refund',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Payment not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const amount = roundMoney(Number(body.amount || 0));
    if (amount <= 0) return fail(c, 400, 'Refund amount must be positive', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const orig = await db.findOne<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { _id: oid });
    if (!orig) return fail(c, 404, 'Payment not found', 'NotFoundException');

    const receiptCode = await db.nextCode('RCP', LCW_ID_PREFIXES.RECEIPT);
    const now = new Date();
    const refundDoc = {
      paymentCode: receiptCode,
      receiptCode,
      customerId: orig.customerId,
      projectId: orig.projectId,
      invoiceId: orig.invoiceId,
      advanceId: orig.advanceId,
      amount,
      method: (body.method as PaymentMethod) || orig.method || PaymentMethod.BANK_TRANSFER,
      isRefund: true,
      refundReason: String(body.refundReason || 'Customer refund'),
      paidAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PAYMENTS, refundDoc);
    return ok(c, serializeDoc({ _id: ins.insertedId, ...refundDoc }), 201);
  },
);

commerceRoutes.get(
  '/finance/payments/:id/pdf',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Payment not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const p = await db.findOne<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { _id: oid });
    if (!p) return fail(c, 404, 'Payment not found', 'NotFoundException');
    const pdf = buildLcwPdfBytes({
      title: p.isRefund ? 'REFUND VOUCHER' : 'PAYMENT RECEIPT',
      documentCode: String(p.receiptCode || p.paymentCode || c.req.param('id')),
      subtitle: `Method: ${String(p.method || '-')}`,
      lines: [
        `Amount: INR ${String(p.amount ?? 0)}`,
        `Reference: ${String(p.referenceNumber || '-')}`,
        `Date: ${String(p.paidAt || p.createdAt || '')}`,
      ],
    });
    return pdfBinaryResponse(c, pdf, `${String(p.receiptCode || 'receipt')}.pdf`, true);
  },
);

commerceRoutes.post(
  '/finance/expenses',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.title !== 'string' || !body.title.trim() || !Number.isFinite(Number(body.amount)) || Number(body.amount) <= 0) {
      return fail(c, 400, 'Expense title and positive amount are required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const projectOid = typeof body.projectId === 'string' ? toObjectId(body.projectId) : null;
    const project = projectOid ? await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, { _id: projectOid }) : null;
    if (body.projectId && !project) return fail(c, 404, 'Project not found', 'NotFoundException');
    const expenseCode = await db.nextCode('EXP', 'LCW-EXP');
    const now = new Date();
    const doc = {
      expenseCode,
      title: String(body.title).trim(),
      category: (body.category as ExpenseCategory) || ExpenseCategory.MATERIAL_PURCHASE,
      amount: roundMoney(Number(body.amount)),
      ...(body.vendorName ? { vendorName: String(body.vendorName).trim() } : {}),
      ...(project && projectOid
        ? { projectId: projectOid, projectCode: project.projectCode, projectTitle: project.title }
        : {}),
      incurredAt: now,
      expenseDate: now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.EXPENSES, doc);
    const actor = c.get('user')!;
    await recordAuditLog(db, { actorUserId: actor.userId, actorRole: actor.role, action: 'PROJECT_EXPENSE_RECORDED', entityType: 'Expense', entityId: String(ins.insertedId) });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

commerceRoutes.get(
  '/finance/gst-report',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const invoices = await db.find<Record<string, unknown>>(
      COLLECTIONS.INVOICES,
      { status: { $ne: InvoiceStatus.CANCELLED } },
      { limit: 1000 },
    );
    const monthBuckets = new Map<
      string,
      { month: string; invoiceCount: number; taxableAmount: number; gstAmount: number; grandTotal: number }
    >();
    for (const inv of invoices) {
      const dt = new Date(String(inv.issueDate || inv.createdAt || new Date().toISOString()));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      const bucket = monthBuckets.get(key) || {
        month: key,
        invoiceCount: 0,
        taxableAmount: 0,
        gstAmount: 0,
        grandTotal: 0,
      };
      bucket.invoiceCount += 1;
      bucket.taxableAmount = roundMoney(bucket.taxableAmount + Number(inv.taxableAmount || 0));
      bucket.gstAmount = roundMoney(bucket.gstAmount + Number(inv.gstAmount || 0));
      bucket.grandTotal = roundMoney(bucket.grandTotal + Number(inv.grandTotal || 0));
      monthBuckets.set(key, bucket);
    }
    const monthlySummary = Array.from(monthBuckets.values()).sort((a, b) =>
      b.month.localeCompare(a.month),
    );
    return ok(c, { monthlySummary, items: monthlySummary });
  },
);

commerceRoutes.get(
  '/finance/projects/:projectId/summary',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const projectOid = toObjectId(c.req.param('projectId'));
    if (!projectOid) return fail(c, 404, 'Project not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const [invoices, payments, expenses] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, {
        projectId: projectOid,
        status: { $ne: InvoiceStatus.CANCELLED },
      }),
      db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { projectId: projectOid }),
      db.find<Record<string, unknown>>(COLLECTIONS.EXPENSES, { projectId: projectOid }),
    ]);
    const totalInvoiced = roundMoney(
      invoices.reduce((s, r) => s + Number(r.grandTotal || 0), 0),
    );
    const outstandingBalance = roundMoney(
      invoices.reduce((s, r) => s + Number(r.balanceDue || 0), 0),
    );
    const totalCollected = roundMoney(
      payments.reduce((s, r) => s + (r.isRefund ? -Number(r.amount || 0) : Number(r.amount || 0)), 0),
    );
    const totalExpenses = roundMoney(
      expenses.reduce((s, r) => s + Number(r.amount || 0), 0),
    );
    return ok(c, {
      totalInvoiced,
      totalCollected,
      outstandingBalance,
      totalExpenses,
      invoiceCount: invoices.length,
    });
  },
);

commerceRoutes.get(
  '/finance/customers/:customerId/statement',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const customerOid = toObjectId(c.req.param('customerId'));
    if (!customerOid) return fail(c, 404, 'Customer not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const customer = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {
      _id: customerOid,
    });
    if (!customer) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const [advances, invoices, payments] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.ADVANCES, { customerId: customerOid }),
      db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, { customerId: customerOid }),
      db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { customerId: customerOid }),
    ]);
    const totalInvoiced = roundMoney(
      invoices
        .filter((i) => i.status !== InvoiceStatus.CANCELLED)
        .reduce((s, i) => s + Number(i.grandTotal || 0), 0),
    );
    const totalAdvanceRequested = roundMoney(
      advances.reduce((s, a) => s + Number(a.totalPayableAmount || 0), 0),
    );
    const totalPaidGross = roundMoney(
      payments.filter((p) => !p.isRefund).reduce((s, p) => s + Number(p.amount || 0), 0),
    );
    const totalRefunded = roundMoney(
      payments.filter((p) => Boolean(p.isRefund)).reduce((s, p) => s + Number(p.amount || 0), 0),
    );
    const totalNetReceived = roundMoney(totalPaidGross - totalRefunded);
    const outstandingBalance = roundMoney(
      invoices
        .filter((i) => i.status !== InvoiceStatus.CANCELLED)
        .reduce((s, i) => s + Number(i.balanceDue || 0), 0),
    );

    return ok(c, {
      customer: serializeDoc(customer),
      totalInvoiced,
      totalAdvanceRequested,
      totalPaidGross,
      totalRefunded,
      totalNetReceived,
      outstandingBalance,
      advances: advances.map(serializeDoc),
      invoices: invoices.map(serializeDoc),
      payments: payments.map(serializeDoc),
    });
  },
);

// ========================
// AMC
// ========================

commerceRoutes.get(
  '/amc',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    for (const k of ['division', 'status']) {
      const v = c.req.query(k)?.trim();
      if (v) filter[k] = v;
    }
    applySearchFilter(filter, searchRegex, ['contractCode', 'title', 'division', 'status']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.AMC_CONTRACTS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.AMC_CONTRACTS, filter),
    ]);
    const hydrated = await hydrateRefs(db, items);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return ok(c, {
      data: hydrated,
      items: hydrated,
      page,
      limit,
      total,
      totalRecords: total,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPreviousPage: totalPages > 0 && page > 1,
    });
  },
);

commerceRoutes.post(
  '/amc',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !body.customerId || !body.siteId || !body.title) {
      return fail(c, 400, 'customerId, siteId, and title are required', 'BadRequestException');
    }
    const custOid = toObjectId(String(body.customerId));
    const siteOid = toObjectId(String(body.siteId));
    if (!custOid || !siteOid) return fail(c, 400, 'Invalid customerId or siteId', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const site = await db.findOne<Record<string, unknown>>(COLLECTIONS.SITES, { _id: siteOid });
    if (!site) return fail(c, 404, 'Site not found', 'NotFoundException');

    const contractCode = await db.nextCode('AMC', LCW_ID_PREFIXES.AMC);
    const now = new Date();
    const doc = {
      contractCode,
      customerId: custOid,
      siteId: siteOid,
      projectId: site.projectId,
      title: String(body.title).trim(),
      division: (body.division as BusinessDivision) || BusinessDivision.LIFTS_ELEVATORS,
      frequency: String(body.frequency || 'MONTHLY'),
      contractValue: Number(body.contractValue || 0),
      startDate: body.startDate ? new Date(String(body.startDate)) : now,
      endDate: body.endDate ? new Date(String(body.endDate)) : now,
      nextServiceDate: body.startDate ? new Date(String(body.startDate)) : now,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.AMC_CONTRACTS, doc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/amc/:id/generate-job',
  requireAuth,
  requirePermissions('jobs.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'AMC contract not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const amc = await db.findOne<Record<string, unknown>>(COLLECTIONS.AMC_CONTRACTS, { _id: oid });
    if (!amc) return fail(c, 404, 'AMC contract not found', 'NotFoundException');

    const jobCode = await db.nextCode('JOB', LCW_ID_PREFIXES.JOB);
    const now = new Date();
    const jobDoc = {
      jobCode,
      projectId: amc.projectId,
      siteId: amc.siteId,
      amcContractId: oid,
      title: `Preventive Service: ${String(amc.title || amc.contractCode)}`,
      division: amc.division || BusinessDivision.LIFTS_ELEVATORS,
      priority: JobPriority.MEDIUM,
      jobType: JobType.AMC_PREVENTIVE,
      status: JobStatus.OPEN,
      activeTechnicianIds: [],
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.JOBS, jobDoc);
    return ok(c, { job: serializeDoc({ _id: ins.insertedId, ...jobDoc }) }, 201);
  },
);

commerceRoutes.post(
  '/amc/:id/renew',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'AMC contract not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as {
      newEndDate?: string;
      renewalValue?: number;
    };
    if (!body.newEndDate) {
      return fail(c, 400, 'newEndDate is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const renewalCode = await db.nextCode('AMCR', 'LCW-AMCR');
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.AMC_CONTRACTS,
      { _id: oid },
      {
        $set: {
          endDate: new Date(body.newEndDate),
          ...(body.renewalValue !== undefined ? { contractValue: Number(body.renewalValue) } : {}),
          renewalCode,
          status: 'ACTIVE',
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'AMC contract not found', 'NotFoundException');
    return ok(c, { renewalCode, contract: serializeDoc(updated) }, 201);
  },
);

commerceRoutes.get(
  '/amc/:id/pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'AMC contract not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const amc = await db.findOne<Record<string, unknown>>(COLLECTIONS.AMC_CONTRACTS, { _id: oid });
    if (!amc) return fail(c, 404, 'AMC contract not found', 'NotFoundException');
    const pdf = buildLcwPdfBytes({
      title: 'AMC CONTRACT',
      documentCode: String(amc.contractCode || c.req.param('id')),
      subtitle: String(amc.title || 'Annual Maintenance Contract'),
      lines: [
        `Division: ${String(amc.division || '-')}`,
        `Frequency: ${String(amc.frequency || '-')} | Value: INR ${String(amc.contractValue ?? 0)}`,
        `Period: ${String(amc.startDate || '')} to ${String(amc.endDate || '')}`,
        `Status: ${String(amc.status || '-')}`,
      ],
    });
    return pdfBinaryResponse(c, pdf, `${String(amc.contractCode || 'amc')}.pdf`, true);
  },
);

commerceRoutes.get(
  '/amc/:id/renewal-pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'AMC contract not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const amc = await db.findOne<Record<string, unknown>>(COLLECTIONS.AMC_CONTRACTS, { _id: oid });
    if (!amc) return fail(c, 404, 'AMC contract not found', 'NotFoundException');
    const pdf = buildLcwPdfBytes({
      title: 'AMC RENEWAL NOTICE',
      documentCode: String(amc.renewalCode || amc.contractCode || c.req.param('id')),
      subtitle: String(amc.title || 'AMC Renewal'),
      lines: [
        `Contract Code: ${String(amc.contractCode || '-')}`,
        `Renewal Value: INR ${String(amc.contractValue ?? 0)}`,
        `Valid Through: ${String(amc.endDate || '')}`,
      ],
    });
    return pdfBinaryResponse(c, pdf, `${String(amc.contractCode || 'amc')}-renewal.pdf`, true);
  },
);

// ========================
// AGREEMENTS & TEMPLATES
// ========================

commerceRoutes.get(
  '/agreements/templates',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const existing = await db.find<Record<string, unknown>>(
      COLLECTIONS.AGREEMENT_TEMPLATES,
      {},
      { sort: { key: 1 } },
    );
    if (existing.length > 0) {
      return ok(c, existing.map(serializeDoc));
    }
    const defaults = Object.values(AgreementType).map((type) => ({
      _id: `default-${type}`,
      key: type,
      agreementType: type,
      title: `${type.replace(/_/g, ' ')} Agreement`,
      subtitle: 'Standard LCW Legal Agreement Template',
      defaultPaymentTerms: '50% advance, 40% upon delivery, 10% on commissioning.',
      defaultWarrantyConditions: '12 months comprehensive manufacturing defect warranty.',
      defaultAmcConditions: 'Preventive maintenance visits billed per AMC schedule.',
      footerText: 'LIFTCRAFT WORKS — Vertical Mobility & Engineering Services',
      sections: [],
    }));
    return ok(c, defaults);
  },
);

commerceRoutes.get(
  '/agreements/templates/:id/versions',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    return ok(c, []);
  },
);

commerceRoutes.patch(
  '/agreements/templates/:id',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const db = new WorkerDb(c.env);
    if (!oid) {
      const doc = {
        ...body,
        key: body.key || id.replace(/^default-/, ''),
        agreementType: body.agreementType || id.replace(/^default-/, ''),
        updatedAt: new Date(),
        createdAt: new Date(),
      };
      const ins = await db.insertOne(COLLECTIONS.AGREEMENT_TEMPLATES, doc);
      return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }));
    }
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.AGREEMENT_TEMPLATES,
      { _id: oid },
      { $set: { ...body, updatedAt: new Date() } },
    );
    if (!updated) return fail(c, 404, 'Template not found', 'NotFoundException');
    return ok(c, serializeDoc(updated));
  },
);

commerceRoutes.get(
  '/agreements',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    for (const k of ['agreementType', 'status']) {
      const v = c.req.query(k)?.trim();
      if (v) filter[k] = v;
    }
    applySearchFilter(filter, searchRegex, ['agreementCode', 'title', 'agreementType', 'status']);
    const db = new WorkerDb(c.env);
    const [items, total, allForStats] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.AGREEMENTS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.AGREEMENTS, filter),
      db.find<Record<string, unknown>>(COLLECTIONS.AGREEMENTS, {}, { limit: 1000 }),
    ]);
    const hydrated = await hydrateRefs(db, items);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    return ok(c, {
      data: hydrated,
      items: hydrated,
      page,
      limit,
      total,
      totalRecords: total,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPreviousPage: totalPages > 0 && page > 1,
      stats: {
        total: allForStats.length,
        draft: allForStats.filter((a) => a.status === AgreementStatus.DRAFT).length,
        sentForApproval: allForStats.filter((a) => a.status === AgreementStatus.UNDER_REVIEW).length,
        active: allForStats.filter((a) => a.status === AgreementStatus.ACTIVE).length,
        expiring: 0,
        completed: allForStats.filter((a) => a.status === AgreementStatus.COMPLETED).length,
      },
    });
  },
);

commerceRoutes.get(
  '/agreements/:id',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.AGREEMENTS, { _id: oid });
    if (!doc) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const [hydrated] = await hydrateRefs(db, [doc]);
    return ok(c, hydrated);
  },
);

commerceRoutes.post(
  '/agreements',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !body.title) {
      return fail(c, 400, 'Agreement title is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    let customerId: unknown;
    if (body.customerId || body.createCustomer) {
      const cust = await resolveOrCreateCustomer(
        db,
        body.customerId,
        body.createCustomer as Record<string, unknown> | undefined,
        actor.userId,
      );
      customerId = cust._id;
    }
    const agreementCode = await db.nextCode('AGR', LCW_ID_PREFIXES.AGREEMENT);
    const issueImmediately = Boolean(body.issueImmediately);
    const now = new Date();
    const doc = {
      ...body,
      agreementCode,
      ...(customerId ? { customerId } : {}),
      agreementType: (body.agreementType as AgreementType) || AgreementType.PROJECT,
      status: issueImmediately ? AgreementStatus.ACTIVE : AgreementStatus.DRAFT,
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.AGREEMENTS, doc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/agreements/:id/workflow',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as {
      action?: string;
      note?: string;
    };
    const statusMap: Record<string, AgreementStatus> = {
      SUBMIT_FOR_REVIEW: AgreementStatus.UNDER_REVIEW,
      APPROVE: AgreementStatus.APPROVED,
      SEND_TO_CUSTOMER: AgreementStatus.SENT_TO_CUSTOMER,
      REQUEST_SIGNATURE: AgreementStatus.AWAITING_SIGNATURE,
      MARK_SIGNED: AgreementStatus.SIGNED,
      ACTIVATE: AgreementStatus.ACTIVE,
      MARK_COMPLETED: AgreementStatus.COMPLETED,
      ARCHIVE: AgreementStatus.ARCHIVED,
    };
    const nextStatus = body.action ? statusMap[body.action] : undefined;
    if (!nextStatus) {
      return fail(c, 400, 'Invalid agreement workflow action', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.AGREEMENTS,
      { _id: oid },
      { $set: { status: nextStatus, updatedAt: new Date() } },
    );
    if (!updated) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const [hydrated] = await hydrateRefs(db, [updated]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.post(
  '/agreements/preview-pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const pdf = buildLcwPdfBytes({
      title: 'AGREEMENT PREVIEW',
      documentCode: String(body.agreementCode || 'DRAFT'),
      subtitle: String(body.title || 'Draft Agreement'),
      lines: [
        `Type: ${String(body.agreementType || 'PROJECT')}`,
        `Contract Value: INR ${String(body.contractValue ?? 0)}`,
        `Terms: ${String(body.termsAndConditions || body.paymentTerms || 'Standard LCW terms.')}`,
      ],
    });
    return pdfBinaryResponse(c, pdf, 'agreement-preview.pdf', true);
  },
);

commerceRoutes.get(
  '/agreements/:id/pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const agr = await db.findOne<Record<string, unknown>>(COLLECTIONS.AGREEMENTS, { _id: oid });
    if (!agr) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const pdf = buildLcwPdfBytes({
      title: 'AGREEMENT',
      documentCode: String(agr.agreementCode || c.req.param('id')),
      subtitle: String(agr.title || 'LCW Agreement'),
      lines: [
        `Type: ${String(agr.agreementType || '-')} | Status: ${String(agr.status || '-')}`,
        `Contract Value: INR ${String(agr.contractValue ?? 0)}`,
        `Terms: ${String(agr.termsAndConditions || agr.paymentTerms || 'Standard terms apply.')}`,
      ],
    });
    return pdfBinaryResponse(
      c,
      pdf,
      `${String(agr.agreementCode || 'agreement')}.pdf`,
      c.req.query('inline') === 'true',
    );
  },
);

commerceRoutes.post(
  '/agreements/:id/upload-pdf',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'PDF file is required', 'BadRequestException');
    }
    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: `agreements/${String(oid)}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
    });
    const db = new WorkerDb(c.env);
    let updated: Record<string, unknown> | null = null;
    try {
      updated = await db.findOneAndUpdate<Record<string, unknown>>(
        COLLECTIONS.AGREEMENTS,
        { _id: oid },
        {
          $set: {
            signedPdfStorageBucket: stored.bucket,
            signedPdfStorageKey: stored.storageKey,
            status: AgreementStatus.SIGNED,
            updatedAt: new Date(),
          },
        },
      );
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }
    if (!updated) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      return fail(c, 404, 'Agreement not found', 'NotFoundException');
    }
    return ok(c, serializeDoc(updated), 201);
  },
);

commerceRoutes.post(
  '/agreements/:id/customer-signature',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'Signature image file is required', 'BadRequestException');
    }
    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: `agreements/${String(oid)}/signature`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
    });
    const db = new WorkerDb(c.env);
    let updated: Record<string, unknown> | null = null;
    try {
      updated = await db.findOneAndUpdate<Record<string, unknown>>(
        COLLECTIONS.AGREEMENTS,
        { _id: oid },
        {
          $set: {
            customerSignatureStorageBucket: stored.bucket,
            customerSignatureStorageKey: stored.storageKey,
            customerSignatureMimeType: stored.mimeType,
            ...(typeof form.customerSignatureName === 'string'
              ? { customerSignatureName: form.customerSignatureName.trim() }
              : {}),
            updatedAt: new Date(),
          },
        },
      );
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }
    if (!updated) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      return fail(c, 404, 'Agreement not found', 'NotFoundException');
    }
    return ok(c, serializeDoc(updated), 201);
  },
);

commerceRoutes.get(
  '/agreements/:id/customer-signature-image',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Agreement not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const agr = await db.findOne<{
      customerSignatureStorageKey?: string;
      customerSignatureMimeType?: string;
    }>(COLLECTIONS.AGREEMENTS, { _id: oid });
    if (!agr?.customerSignatureStorageKey) {
      return fail(c, 404, 'Signature image not found', 'NotFoundException');
    }
    const obj = await downloadFromSupabase(
      c.env,
      'private',
      agr.customerSignatureStorageKey,
    );
    if (!obj) return fail(c, 404, 'Signature image missing', 'NotFoundException');
    return new Response(obj.body, {
      headers: {
        'Content-Type': agr.customerSignatureMimeType || obj.contentType || 'image/png',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);

// ========================
// DOCUMENT VAULT
// ========================

commerceRoutes.get(
  '/documents',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    const category = c.req.query('category')?.trim();
    const customerId = c.req.query('customerId')?.trim();
    if (category) filter.category = category;
    if (customerId) {
      const cid = toObjectId(customerId);
      if (cid) filter.customerId = cid;
    }
    applySearchFilter(filter, searchRegex, ['documentCode', 'title', 'category']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.DOCUMENTS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.DOCUMENTS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

commerceRoutes.post(
  '/documents',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'Document file is required', 'BadRequestException');
    }
    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: 'documents',
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
    });
    const db = new WorkerDb(c.env);
    const documentCode = await db.nextCode('DOC', 'LCW-DOC');
    const now = new Date();
    const actor = c.get('user')!;
    const doc = {
      documentCode,
      title: (typeof form.title === 'string' && form.title.trim()) || file.name,
      category:
        (typeof form.category === 'string' && form.category.trim()) ||
        DocumentCategory.OTHER,
      fileName: file.name,
      version: 1,
      versions: [
        {
          version: 1,
          bucket: stored.bucket,
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          uploadedAt: now,
        },
      ],
      bucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      ...(typeof form.customerId === 'string' && toObjectId(form.customerId)
        ? { customerId: toObjectId(form.customerId) }
        : {}),
      ...(typeof form.projectId === 'string' && toObjectId(form.projectId)
        ? { projectId: toObjectId(form.projectId) }
        : {}),
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    try {
      const ins = await db.insertOne(COLLECTIONS.DOCUMENTS, doc);
      return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }
  },
);

commerceRoutes.post(
  '/documents/:id/versions',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'Document version file is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.DOCUMENTS, { _id: oid });
    if (!existing) return fail(c, 404, 'Document not found', 'NotFoundException');

    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: `documents/${String(existing.documentCode || oid)}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
    });
    const nextVersion = Number(existing.version || 1) + 1;
    const now = new Date();
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.DOCUMENTS,
      { _id: oid },
      {
        $set: {
          version: nextVersion,
          bucket: stored.bucket,
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          fileName: file.name,
          updatedAt: now,
        },
        $push: {
          versions: {
            version: nextVersion,
            bucket: stored.bucket,
            storageKey: stored.storageKey,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes,
            note: typeof form.note === 'string' ? form.note : undefined,
            uploadedAt: now,
          },
        },
      },
    );
    return ok(c, serializeDoc(updated || existing), 201);
  },
);

commerceRoutes.get(
  '/documents/:id/signed-url',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.DOCUMENTS, { _id: oid });
    if (!doc) return fail(c, 404, 'Document not found', 'NotFoundException');

    const verNum = Number(c.req.query('version') || doc.version || 1);
    const versions = Array.isArray(doc.versions)
      ? (doc.versions as Array<Record<string, unknown>>)
      : [];
    const target = versions.find((v) => Number(v.version) === verNum);
    const bucket = String(target?.bucket || doc.bucket || 'private');
    const storageKey = String(target?.storageKey || doc.storageKey || '');
    const mimeType = String(target?.mimeType || doc.mimeType || 'application/pdf');
    if (!storageKey) return fail(c, 404, 'Stored file not found', 'NotFoundException');

    const token = await signShortLivedToken(
      { bucket, storageKey, mimeType },
      getJwtAccessSecret(c.env),
      90,
    );
    return ok(c, {
      signedPath: `/api/v1/uploads/signed/${token}`,
      fileName: String(doc.fileName || `${String(doc.documentCode || 'document')}.pdf`),
      expiresInSeconds: 90,
    });
  },
);

commerceRoutes.post(
  '/documents/preview-pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const pdf = buildLcwPdfBytes({
      title: String(body.documentType || 'DOCUMENT PREVIEW'),
      documentCode: String(body.title || 'PREVIEW'),
      subtitle: 'LCW Document Studio Preview',
      lines: [
        `Notes: ${String(body.notes || 'Preview generated successfully.')}`,
        `GST Rate: ${String(body.gstRatePercent ?? 18)}%`,
      ],
    });
    return pdfBinaryResponse(c, pdf, 'document-preview.pdf', true);
  },
);

// ========================
// SETTINGS
// ========================

commerceRoutes.get(
  '/settings/terms-templates',
  requireAuth,
  requirePermissions('dashboard.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.SETTINGS, {
      singletonKey: 'PAYMENT_SETTINGS',
    });
    const defaults = defaultTermsTemplates();
    return ok(c, {
      quotationTerms: doc?.quotationTerms || defaults.quotationTerms,
      agreementTerms: doc?.agreementTerms || defaults.agreementTerms,
      invoiceTerms: doc?.invoiceTerms || defaults.invoiceTerms,
      amcTerms: doc?.amcTerms || defaults.amcTerms,
    });
  },
);

commerceRoutes.get(
  '/settings/payment',
  requireAuth,
  requirePermissions('settings.payment.manage'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.SETTINGS, {
      singletonKey: 'PAYMENT_SETTINGS',
    });
    const defaults = defaultTermsTemplates();
    return ok(c, {
      showUpiIdOnPdf: true,
      showUpiQrOnPdf: true,
      showBankDetailsOnPdf: true,
      showPaymentInstructionsOnPdf: true,
      ...defaults,
      ...(doc ? serializeDoc(doc) : {}),
      hasUpiQr: Boolean(doc?.upiQrStorageKey),
      hasSignature: Boolean(doc?.signatureStorageKey),
      hasSeal: Boolean(doc?.sealStorageKey),
    });
  },
);

commerceRoutes.put(
  '/settings/payment',
  requireAuth,
  requirePermissions('settings.payment.manage'),
  async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.SETTINGS,
      { singletonKey: 'PAYMENT_SETTINGS' },
      {
        $set: {
          ...body,
          singletonKey: 'PAYMENT_SETTINGS',
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      true,
    );
    return ok(c, {
      ...serializeDoc(updated || {}),
      hasUpiQr: Boolean(updated?.upiQrStorageKey),
      hasSignature: Boolean(updated?.signatureStorageKey),
      hasSeal: Boolean(updated?.sealStorageKey),
    });
  },
);

for (const [kind, fieldPrefix] of [
  ['upi-qr', 'upiQr'],
  ['signature', 'signature'],
  ['seal', 'seal'],
] as const) {
  commerceRoutes.post(
    `/settings/payment/${kind}`,
    requireAuth,
    requirePermissions('settings.payment.manage'),
    async (c) => {
      const form = await c.req.parseBody();
      const file = form.file;
      if (!(file instanceof File)) {
        return fail(c, 400, 'Image file is required', 'BadRequestException');
      }
      const stored = await uploadFileToSupabase(c.env, file, {
        bucket: 'private',
        folder: `settings/${kind}`,
        allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
      });
      const db = new WorkerDb(c.env);
      const existingSettings = await db.findOne<Record<string, unknown>>(
        COLLECTIONS.SETTINGS,
        { singletonKey: 'PAYMENT_SETTINGS' },
      );
      const oldKey = existingSettings?.[`${fieldPrefix}StorageKey`];
      let updated: Record<string, unknown> | null = null;
      try {
        updated = await db.findOneAndUpdate<Record<string, unknown>>(
          COLLECTIONS.SETTINGS,
          { singletonKey: 'PAYMENT_SETTINGS' },
          {
            $set: {
              [`${fieldPrefix}StorageKey`]: stored.storageKey,
              [`${fieldPrefix}MimeType`]: stored.mimeType,
              updatedAt: new Date(),
            },
            $setOnInsert: { singletonKey: 'PAYMENT_SETTINGS', createdAt: new Date() },
          },
          true,
        );
      } catch (err) {
        await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
        throw err;
      }
      if (typeof oldKey === 'string' && oldKey && oldKey !== stored.storageKey) {
        await deleteFromSupabase(c.env, 'private', oldKey).catch(() => undefined);
      }
      return ok(c, { uploaded: true, hasAsset: Boolean(updated) }, 201);
    },
  );

  commerceRoutes.delete(
    `/settings/payment/${kind}`,
    requireAuth,
    requirePermissions('settings.payment.manage'),
    async (c) => {
      const db = new WorkerDb(c.env);
      const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.SETTINGS, {
        singletonKey: 'PAYMENT_SETTINGS',
      });
      const existingKey = doc?.[`${fieldPrefix}StorageKey`];
      if (typeof existingKey === 'string' && existingKey) {
        await deleteFromSupabase(c.env, 'private', existingKey).catch(() => undefined);
      }
      await db.updateOne(
        COLLECTIONS.SETTINGS,
        { singletonKey: 'PAYMENT_SETTINGS' },
        {
          $unset: {
            [`${fieldPrefix}StorageKey`]: '',
            [`${fieldPrefix}MimeType`]: '',
          },
          $set: { updatedAt: new Date() },
        },
      );
      return ok(c, { deleted: true });
    },
  );

  commerceRoutes.get(
    `/settings/payment/${kind}-image`,
    requireAuth,
    requirePermissions('settings.payment.manage'),
    async (c) => {
      const db = new WorkerDb(c.env);
      const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.SETTINGS, {
        singletonKey: 'PAYMENT_SETTINGS',
      });
      const key = doc?.[`${fieldPrefix}StorageKey`];
      if (typeof key !== 'string' || !key) {
        return fail(c, 404, 'Image not found', 'NotFoundException');
      }
      const obj = await downloadFromSupabase(c.env, 'private', key);
      if (!obj) return fail(c, 404, 'Image file missing', 'NotFoundException');
      return new Response(obj.body, {
        headers: {
          'Content-Type': String(doc?.[`${fieldPrefix}MimeType`] || obj.contentType || 'image/png'),
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    },
  );
}

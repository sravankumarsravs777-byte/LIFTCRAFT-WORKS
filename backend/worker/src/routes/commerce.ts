import {
  AdvanceStatus,
  AdvanceTaxTreatment,
  AgreementStatus,
  AgreementType,
  BusinessDivision,
  computeDocumentPricing,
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
  type QuotationAmcDetails,
  type QuotationCabinDesign,
  type QuotationCctvSpecs,
  type QuotationDeliverySchedule,
  type QuotationElectricalSpecs,
  type QuotationElevatorSpecs,
  QuotationItemType,
  type QuotationPaymentMilestone,
  type QuotationSignatoryDetails,
  QuotationStatus,
  type QuotationWarrantyDetails,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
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
import { buildQuotationPdfBytes } from '../lib/quotation-pdf';
import { buildStudioDocumentPdfBytes } from '../lib/studio-pdf';
import {
  deleteFromSupabase,
  downloadFromSupabase,
  uploadFileToSupabase,
} from '../lib/supabase-storage';
import {
  applyWorkerDivisionFilter,
  assertWorkerDivisionAccess,
  requireAuth,
  requirePermissions,
} from '../middleware/auth';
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
    const duplicate = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {
      primaryMobile: mobile,
    });
    if (duplicate) {
      return duplicate;
    }
    const customerCode = await db.nextCode('CUS', LCW_ID_PREFIXES.CUSTOMER);
    const now = new Date();
    const doc = {
      customerCode,
      name: String(newCustomer.name || newCustomer.fullName || '').trim() || 'Customer',
      ...(newCustomer.companyName
        ? { companyName: String(newCustomer.companyName).trim() }
        : {}),
      primaryMobile: mobile,
      ...(newCustomer.email
        ? { email: String(newCustomer.email).trim().toLowerCase() }
        : {}),
      ...(newCustomer.billingAddress || newCustomer.address
        ? { billingAddress: String(newCustomer.billingAddress || newCustomer.address).trim() }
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

  const cMap = mapOf(customers, [
    'customerCode',
    'name',
    'companyName',
    'primaryMobile',
    'email',
    'billingAddress',
    'locations',
    'gstNumber',
  ]);
  const pMap = mapOf(projects, ['projectCode', 'title', 'division', 'location']);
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
// ========================
// QUOTATIONS
// ========================

const quotationLineItemSchema = z
  .object({
    itemType: z.nativeEnum(QuotationItemType).optional(),
    description: z.string().trim().optional(),
    title: z.string().trim().optional(),
    hsnSac: z.string().trim().optional(),
    quantity: z.coerce.number().finite().min(0.01, 'Quantity must be greater than 0'),
    unit: z.string().trim().optional(),
    unitPrice: z.coerce.number().finite().min(0, 'Unit price cannot be negative'),
    discountPercent: z.coerce.number().finite().min(0).max(100).optional(),
  })
  .transform((row, ctx) => {
    const desc = (row.description || row.title || '').trim();
    if (!desc) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Line item description is required',
        path: ['description'],
      });
      return z.NEVER;
    }
    return {
      itemType: row.itemType,
      description: desc,
      hsnSac: row.hsnSac,
      quantity: row.quantity,
      unit: row.unit,
      unitPrice: row.unitPrice,
      discountPercent: row.discountPercent,
    };
  });

const quotationInlineCustomerSchema = z
  .object({
    name: z.string().trim().optional(),
    fullName: z.string().trim().optional(),
    companyName: z.string().trim().optional(),
    primaryMobile: z.string().trim().optional(),
    email: z.string().trim().email('Invalid customer email address').optional().or(z.literal('')),
    billingAddress: z.string().trim().optional(),
    address: z.string().trim().optional(),
    siteAddress: z.string().trim().optional(),
    gstNumber: z.string().trim().optional(),
  })
  .transform((cust, ctx) => {
    const resolvedName = (cust.name || cust.fullName || '').trim();
    if (resolvedName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Customer name must be at least 2 characters',
        path: ['name'],
      });
      return z.NEVER;
    }
    return {
      name: resolvedName,
      companyName: cust.companyName,
      primaryMobile: cust.primaryMobile,
      email: cust.email,
      billingAddress: (cust.billingAddress || cust.address || '').trim() || undefined,
      siteAddress: cust.siteAddress,
      gstNumber: cust.gstNumber,
    };
  });

const quotationCommonFieldsSchema = z.object({
  customerId: z.string().trim().optional(),
  newCustomer: quotationInlineCustomerSchema.optional(),
  projectId: z.string().trim().optional(),
  enquiryId: z.string().trim().optional(),
  quotationCode: z.string().trim().optional(),
  version: z.coerce.number().int().min(1).optional(),
  title: z.string().trim().optional(),
  projectDescription: z.string().trim().optional(),
  projectLocation: z.string().trim().optional(),
  siteAddress: z.string().trim().optional(),
  division: z.nativeEnum(BusinessDivision).optional(),
  serviceCategory: z.string().trim().optional(),
  items: z.array(quotationLineItemSchema).min(1, 'At least one quotation line item is required'),
  discountPercent: z.coerce.number().finite().min(0).max(100).optional(),
  gstRatePercent: z.coerce.number().finite().min(0).max(50).optional(),
  supplyType: z.nativeEnum(GstSupplyType).optional(),
  placeOfSupply: z.string().trim().optional(),
  otherCharges: z.coerce.number().finite().min(0).optional(),
  applyRoundOff: z.boolean().optional(),
  validUntil: z.string().trim().optional(),
  issueDate: z.string().trim().optional(),
  termsAndConditions: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  issueImmediately: z.boolean().optional(),
  elevatorSpecs: z.record(z.unknown()).optional(),
  elevatorUnits: z.array(z.record(z.unknown())).optional(),
  cctvSpecs: z.record(z.unknown()).optional(),
  electricalSpecs: z.record(z.unknown()).optional(),
  cabinDesign: z.record(z.unknown()).optional(),
  safetyFeatures: z.array(z.string()).optional(),
  scopeOfSupply: z.array(z.union([z.string(), z.record(z.unknown())])).optional(),
  paymentMilestones: z.array(z.record(z.unknown())).optional(),
  warranty: z.record(z.unknown()).optional(),
  amc: z.record(z.unknown()).optional(),
  deliverySchedule: z.record(z.unknown()).optional(),
  signatory: z.record(z.unknown()).optional(),
  revisionNote: z.string().trim().optional(),
});

function createWorkerDraftRef(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `DRAFT-${hex}`;
}

async function readSupabaseImageBytes(
  env: WorkerEnv,
  storageKey?: string,
): Promise<Uint8Array | undefined> {
  if (!storageKey || !env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return undefined;
  try {
    const obj = await downloadFromSupabase(env, 'private', storageKey);
    if (!obj?.body) return undefined;
    return new Uint8Array(await new Response(obj.body).arrayBuffer());
  } catch {
    return undefined;
  }
}

async function loadQuotationPdfSettings(db: WorkerDb, env: WorkerEnv) {
  const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.SETTINGS, {
    $or: [{ singletonKey: 'PAYMENT_SETTINGS' }, { key: 'default' }],
  });
  const defaults = defaultTermsTemplates();
  const [signatureBytes, sealBytes] = await Promise.all([
    readSupabaseImageBytes(env, doc?.signatureStorageKey as string | undefined),
    readSupabaseImageBytes(env, doc?.sealStorageKey as string | undefined),
  ]);
  return {
    quotationTerms: Array.isArray(doc?.quotationTerms)
      ? (doc.quotationTerms as string[])
      : defaults.quotationTerms,
    companyAddress: doc?.companyAddress ? String(doc.companyAddress) : undefined,
    authorizedSignatoryName: doc?.authorizedSignatoryName
      ? String(doc.authorizedSignatoryName)
      : undefined,
    paymentInstructions: doc?.paymentInstructions
      ? String(doc.paymentInstructions)
      : undefined,
    snapshot: doc ? serializeDoc(doc) : undefined,
    signatureBytes,
    sealBytes,
  };
}

async function buildRenderedQuotationPdf(
  db: WorkerDb,
  env: WorkerEnv,
  q: Record<string, unknown>,
  inlineCustomer?: Record<string, unknown>,
): Promise<{ filename: string; bytes: Uint8Array }> {
  let customer: Record<string, unknown> | null = null;
  if (q.customerId && typeof q.customerId === 'object' && 'name' in (q.customerId as object)) {
    customer = q.customerId as Record<string, unknown>;
  } else if (q.customerId) {
    const cid = toObjectId(String(q.customerId));
    if (cid) {
      customer = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: cid });
    }
  }

  let project: Record<string, unknown> | null = null;
  if (q.projectId && typeof q.projectId === 'object' && 'title' in (q.projectId as object)) {
    project = q.projectId as Record<string, unknown>;
  } else if (q.projectId) {
    const pid = toObjectId(String(q.projectId));
    if (pid) {
      project = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, { _id: pid });
    }
  }

  const settings = await loadQuotationPdfSettings(db, env);
  const pricing = computeDocumentPricing({
    items: (Array.isArray(q.items) ? q.items : []) as Array<{
      itemType?: QuotationItemType;
      description: string;
      hsnSac?: string;
      quantity: number;
      unit?: string;
      unitPrice: number;
      discountPercent?: number;
    }>,
    discountPercent: Number(q.discountPercent ?? 0),
    gstRatePercent: q.gstRatePercent !== undefined ? Number(q.gstRatePercent) : 18,
    supplyType: (q.supplyType as GstSupplyType) || GstSupplyType.INTRA_STATE,
    otherCharges: Number(q.otherCharges ?? 0),
    applyRoundOff: Boolean(q.applyRoundOff ?? (Number(q.roundOff || 0) !== 0)),
  });

  const rawLocations = Array.isArray(customer?.locations)
    ? (customer.locations as Array<Record<string, unknown>>)
    : [];
  const primaryLoc = rawLocations.find((l) => l.isPrimary) || rawLocations[0];
  const srcCust = customer || inlineCustomer || {};
  const customTerms = q.termsAndConditions
    ? String(q.termsAndConditions)
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : settings.quotationTerms;

  const quotationNumber = String(q.quotationCode || 'DRAFT-PREVIEW');
  const version = Number(q.version || 1);

  // Security: Internal `notes` are intentionally NEVER forwarded to customer PDFs.
  const bytes = await buildQuotationPdfBytes({
    quotationNumber,
    isDraft: Boolean(q.isDraft ?? quotationNumber.startsWith('DRAFT')),
    status: String(q.status || QuotationStatus.DRAFT),
    version,
    issueDate: String(q.issuedAt || q.createdAt || new Date().toISOString()),
    validUntil: q.validUntil ? String(q.validUntil) : undefined,
    title: String(q.title || project?.title || 'Commercial Elevator Proposal'),
    projectDescription: q.projectDescription ? String(q.projectDescription) : undefined,
    projectLocation: q.projectLocation
      ? String(q.projectLocation)
      : primaryLoc?.address
        ? String(primaryLoc.address)
        : q.placeOfSupply
          ? String(q.placeOfSupply)
          : undefined,
    division: String(q.division || project?.division || BusinessDivision.LIFTS_ELEVATORS),
    placeOfSupply: q.placeOfSupply ? String(q.placeOfSupply) : undefined,
    customer: {
      name: String(srcCust.name || 'Customer'),
      companyName: srcCust.companyName ? String(srcCust.companyName) : undefined,
      customerCode: srcCust.customerCode ? String(srcCust.customerCode) : undefined,
      billingAddress: srcCust.billingAddress ? String(srcCust.billingAddress) : undefined,
      siteAddress: q.siteAddress
        ? String(q.siteAddress)
        : srcCust.siteAddress
          ? String(srcCust.siteAddress)
          : primaryLoc?.address
            ? String(primaryLoc.address)
            : undefined,
      phone: srcCust.primaryMobile ? String(srcCust.primaryMobile) : undefined,
      email: srcCust.email ? String(srcCust.email) : undefined,
      gstin: srcCust.gstNumber ? String(srcCust.gstNumber) : undefined,
    },
    pricing,
    elevatorSpecs: q.elevatorSpecs as QuotationElevatorSpecs | undefined,
    elevatorUnits: q.elevatorUnits as QuotationElevatorSpecs[] | undefined,
    cctvSpecs: q.cctvSpecs as QuotationCctvSpecs | undefined,
    electricalSpecs: q.electricalSpecs as QuotationElectricalSpecs | undefined,
    cabinDesign: q.cabinDesign as QuotationCabinDesign | undefined,
    safetyFeatures: Array.isArray(q.safetyFeatures) ? (q.safetyFeatures as string[]) : undefined,
    scopeOfSupply: Array.isArray(q.scopeOfSupply)
      ? (q.scopeOfSupply as Array<string | { label: string; included?: boolean }>)
      : undefined,
    paymentMilestones: Array.isArray(q.paymentMilestones)
      ? (q.paymentMilestones as QuotationPaymentMilestone[])
      : undefined,
    warranty: q.warranty as QuotationWarrantyDetails | undefined,
    amc: q.amc as QuotationAmcDetails | undefined,
    deliverySchedule: q.deliverySchedule as QuotationDeliverySchedule | undefined,
    termsAndConditions: customTerms,
    signatory: q.signatory as QuotationSignatoryDetails | undefined,
    companyAddress: settings.companyAddress,
    authorizedSignatoryName: settings.authorizedSignatoryName,
    paymentInstructions: settings.paymentInstructions,
    signatureBytes: settings.signatureBytes,
    sealBytes: settings.sealBytes,
  });

  return {
    filename: `${quotationNumber}-v${version}.pdf`,
    bytes,
  };
}

async function storeQuotationPdfSnapshotIfConfigured(
  db: WorkerDb,
  env: WorkerEnv,
  quotation: Record<string, unknown>,
): Promise<string | undefined> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return undefined;
  try {
    const { filename, bytes } = await buildRenderedQuotationPdf(db, env, quotation);
    const file = new File([bytes.slice().buffer], filename, {
      type: 'application/pdf',
    });
    const stored = await uploadFileToSupabase(env, file, {
      bucket: 'private',
      folder: `quotations/${String(quotation.quotationCode)}`,
      allowedMimes: ['application/pdf'],
    });
    return stored.storageKey;
  } catch {
    return undefined;
  }
}

function extractQuotationSpecFields(body: Record<string, unknown>) {
  return {
    ...(body.projectLocation ? { projectLocation: String(body.projectLocation).trim() } : {}),
    ...(body.siteAddress ? { siteAddress: String(body.siteAddress).trim() } : {}),
    ...(body.placeOfSupply ? { placeOfSupply: String(body.placeOfSupply).trim() } : {}),
    ...(body.elevatorSpecs ? { elevatorSpecs: body.elevatorSpecs } : {}),
    ...(body.elevatorUnits ? { elevatorUnits: body.elevatorUnits } : {}),
    ...(body.cctvSpecs ? { cctvSpecs: body.cctvSpecs } : {}),
    ...(body.electricalSpecs ? { electricalSpecs: body.electricalSpecs } : {}),
    ...(body.cabinDesign ? { cabinDesign: body.cabinDesign } : {}),
    ...(body.safetyFeatures ? { safetyFeatures: body.safetyFeatures } : {}),
    ...(body.scopeOfSupply ? { scopeOfSupply: body.scopeOfSupply } : {}),
    ...(body.paymentMilestones ? { paymentMilestones: body.paymentMilestones } : {}),
    ...(body.warranty ? { warranty: body.warranty } : {}),
    ...(body.amc ? { amc: body.amc } : {}),
    ...(body.deliverySchedule ? { deliverySchedule: body.deliverySchedule } : {}),
    ...(body.signatory ? { signatory: body.signatory } : {}),
  };
}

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
    const statusParam = c.req.query('status')?.trim();
    if (statusParam) filter.status = statusParam;
    const divCheck = applyWorkerDivisionFilter(
      filter,
      c.get('user'),
      c.req.query('division')?.trim(),
    );
    if (!divCheck.ok) return fail(c, 403, divCheck.message, 'ForbiddenException');
    applySearchFilter(filter, searchRegex, ['quotationCode', 'title', 'division', 'status']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.QUOTATIONS, filter),
    ]);
    const hydrated = await hydrateRefs(db, items);
    return paginatedOk(c, hydrated, total, page, limit);
  },
);

commerceRoutes.post(
  '/quotations/preview-pdf',
  requireAuth,
  requirePermissions('quotations.read'),
  async (c) => {
    const rawBody = await c.req.json().catch(() => null);
    const parsed = quotationCommonFieldsSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return fail(
        c,
        400,
        firstIssue?.message || 'Invalid quotation preview payload',
        'BadRequestException',
      );
    }
    const dto = parsed.data;
    const db = new WorkerDb(c.env);

    let linkedProject: Record<string, unknown> | null = null;
    if (dto.projectId) {
      const pid = toObjectId(dto.projectId);
      if (!pid) return fail(c, 400, 'Invalid projectId for preview', 'BadRequestException');
      linkedProject = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, { _id: pid });
      if (!linkedProject) return fail(c, 404, 'Project not found', 'NotFoundException');
    }

    let resolvedCustomer: Record<string, unknown> | null = null;
    let inlineCustomer: Record<string, unknown> | undefined;
    if (dto.customerId) {
      const cid = toObjectId(dto.customerId);
      if (!cid) return fail(c, 400, 'Invalid customerId for preview', 'BadRequestException');
      resolvedCustomer = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: cid });
      if (!resolvedCustomer) return fail(c, 404, 'Customer not found', 'NotFoundException');
    } else if (linkedProject?.customerId) {
      const cid = toObjectId(String(linkedProject.customerId));
      if (cid) {
        resolvedCustomer = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: cid });
      }
    } else if (dto.newCustomer) {
      inlineCustomer = {
        ...dto.newCustomer,
        primaryMobile: dto.newCustomer.primaryMobile
          ? normalizeIndianMobile(dto.newCustomer.primaryMobile) || dto.newCustomer.primaryMobile
          : undefined,
      };
    } else {
      return fail(
        c,
        400,
        'Provide customerId, projectId, or newCustomer details to preview quotation PDF',
        'BadRequestException',
      );
    }

    const { filename, bytes } = await buildRenderedQuotationPdf(
      db,
      c.env,
      {
        ...(rawBody as Record<string, unknown>),
        quotationCode: dto.quotationCode || 'DRAFT-PREVIEW',
        isDraft: true,
        status: QuotationStatus.DRAFT,
        version: dto.version || 1,
        customerId: resolvedCustomer || undefined,
        projectId: linkedProject || undefined,
        issuedAt: dto.issueDate || new Date().toISOString(),
      },
      inlineCustomer,
    );

    return pdfBinaryResponse(c, bytes, filename, true);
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
    const divErr = assertWorkerDivisionAccess(c.get('user'), q.division as string | undefined);
    if (divErr) return fail(c, 403, divErr, 'ForbiddenException');
    const [hydrated] = await hydrateRefs(db, [q]);
    return ok(c, hydrated);
  },
);

commerceRoutes.post(
  '/quotations',
  requireAuth,
  requirePermissions('quotations.write'),
  async (c) => {
    const rawBody = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const parsed = quotationCommonFieldsSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return fail(
        c,
        400,
        firstIssue?.message || 'At least one quotation line item is required',
        'BadRequestException',
      );
    }
    const dto = parsed.data;
    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    const customer = await resolveOrCreateCustomer(
      db,
      dto.customerId,
      dto.newCustomer as Record<string, unknown> | undefined,
      actor.userId,
    );
    const pricing = computeDocumentPricing({
      items: dto.items,
      discountPercent: dto.discountPercent,
      gstRatePercent: dto.gstRatePercent,
      supplyType: dto.supplyType,
      otherCharges: dto.otherCharges,
      applyRoundOff: dto.applyRoundOff,
    });

    const issueImmediately = Boolean(dto.issueImmediately);
    const quotationCode = issueImmediately
      ? await db.nextCode('QUO', LCW_ID_PREFIXES.QUOTATION)
      : createWorkerDraftRef();
    const now = new Date();
    const doc: Record<string, unknown> = {
      quotationCode,
      isDraft: !issueImmediately,
      version: 1,
      customerId: customer._id,
      ...(dto.projectId && toObjectId(dto.projectId)
        ? { projectId: toObjectId(dto.projectId) }
        : {}),
      ...(dto.enquiryId && toObjectId(dto.enquiryId)
        ? { enquiryId: toObjectId(dto.enquiryId) }
        : {}),
      title: String(dto.title || 'Project Quotation').trim(),
      ...(dto.projectDescription ? { projectDescription: dto.projectDescription } : {}),
      division: dto.division || BusinessDivision.LIFTS_ELEVATORS,
      status: issueImmediately ? QuotationStatus.SENT : QuotationStatus.DRAFT,
      ...pricing,
      ...extractQuotationSpecFields(rawBody || {}),
      ...(dto.termsAndConditions ? { termsAndConditions: dto.termsAndConditions } : {}),
      ...(dto.notes ? { notes: dto.notes } : {}),
      ...(dto.validUntil ? { validUntil: new Date(dto.validUntil) } : {}),
      ...(issueImmediately ? { issuedAt: dto.issueDate ? new Date(dto.issueDate) : now } : {}),
      history: [
        {
          action: issueImmediately ? 'CREATED_AND_ISSUED' : 'CREATED_DRAFT',
          version: 1,
          grandTotal: pricing.grandTotal,
          actorUserId: toObjectId(actor.userId),
          note: issueImmediately
            ? `Issued immediately as ${quotationCode}`
            : 'Saved as draft without consuming sequence number',
          recordedAt: now,
        },
      ],
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    if (issueImmediately) {
      const settings = await loadQuotationPdfSettings(db, c.env);
      if (settings.snapshot) doc.paymentSettingsSnapshot = settings.snapshot;
      const snapshotKey = await storeQuotationPdfSnapshotIfConfigured(db, c.env, doc);
      if (snapshotKey) doc.pdfSnapshotStorageKey = snapshotKey;
    }

    const ins = await db.insertOne(COLLECTIONS.QUOTATIONS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: issueImmediately ? 'QUOTATION_ISSUED' : 'QUOTATION_DRAFT_CREATED',
      entityType: 'Quotation',
      entityId: String(ins.insertedId),
      afterState: { quotationCode, isDraft: !issueImmediately, grandTotal: pricing.grandTotal },
    });
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...doc }]);
    return ok(c, hydrated, 201);
  },
);

commerceRoutes.patch(
  '/quotations/:id',
  requireAuth,
  requirePermissions('quotations.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const rawBody = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!rawBody) return fail(c, 400, 'Invalid JSON body', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, { _id: oid });
    if (!existing) return fail(c, 404, 'Quotation not found', 'NotFoundException');

    const currentStatus = String(existing.status || QuotationStatus.DRAFT);
    if (
      currentStatus !== QuotationStatus.DRAFT &&
      currentStatus !== QuotationStatus.SENT &&
      currentStatus !== QuotationStatus.VIEWED
    ) {
      return fail(c, 400, `Cannot modify a quotation in ${currentStatus} status`, 'BadRequestException');
    }

    const mergedItems = (
      Array.isArray(rawBody.items) && rawBody.items.length > 0
        ? rawBody.items
        : (existing.items as unknown[])
    ) as Array<{
      itemType?: QuotationItemType;
      description: string;
      hsnSac?: string;
      quantity: number;
      unit?: string;
      unitPrice: number;
      discountPercent?: number;
    }>;

    const pricing = computeDocumentPricing({
      items: mergedItems,
      discountPercent:
        rawBody.discountPercent !== undefined
          ? Number(rawBody.discountPercent)
          : Number(existing.discountPercent ?? 0),
      gstRatePercent:
        rawBody.gstRatePercent !== undefined
          ? Number(rawBody.gstRatePercent)
          : Number(existing.gstRatePercent ?? 18),
      supplyType: (rawBody.supplyType as GstSupplyType) || (existing.supplyType as GstSupplyType),
      otherCharges:
        rawBody.otherCharges !== undefined
          ? Number(rawBody.otherCharges)
          : Number(existing.otherCharges ?? 0),
      applyRoundOff:
        rawBody.applyRoundOff !== undefined
          ? Boolean(rawBody.applyRoundOff)
          : Boolean(Number(existing.roundOff || 0) !== 0),
    });

    const actor = c.get('user')!;
    const now = new Date();
    const nextVersion = Number(existing.version || 1) + 1;
    const prevHistory = Array.isArray(existing.history) ? existing.history : [];
    const nextHistory = [
      ...prevHistory,
      {
        action: 'REVISED',
        version: nextVersion,
        grandTotal: pricing.grandTotal,
        actorUserId: toObjectId(actor.userId),
        note: rawBody.revisionNote ? String(rawBody.revisionNote).trim() : `Revision v${nextVersion}`,
        recordedAt: now,
      },
    ];

    const $set: Record<string, unknown> = {
      ...pricing,
      ...extractQuotationSpecFields(rawBody),
      version: nextVersion,
      history: nextHistory,
      updatedAt: now,
    };
    if (rawBody.title !== undefined) $set.title = String(rawBody.title).trim();
    if (rawBody.projectDescription !== undefined) {
      $set.projectDescription = String(rawBody.projectDescription).trim();
    }
    if (rawBody.division !== undefined) $set.division = rawBody.division;
    if (rawBody.validUntil !== undefined) {
      $set.validUntil = rawBody.validUntil ? new Date(String(rawBody.validUntil)) : undefined;
    }
    if (rawBody.termsAndConditions !== undefined) {
      $set.termsAndConditions = String(rawBody.termsAndConditions).trim();
    }
    if (rawBody.notes !== undefined) $set.notes = String(rawBody.notes).trim();

    if (!existing.isDraft) {
      const mergedForSnapshot = { ...existing, ...$set };
      const snapshotKey = await storeQuotationPdfSnapshotIfConfigured(
        db,
        c.env,
        mergedForSnapshot,
      );
      if (snapshotKey) $set.pdfSnapshotStorageKey = snapshotKey;
    }

    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.QUOTATIONS,
      { _id: oid },
      { $set, ...(existing.isDraft ? { $unset: { pdfSnapshotStorageKey: '' } } : {}) },
    );
    const [hydrated] = await hydrateRefs(db, [updated || { ...existing, ...$set }]);
    return ok(c, hydrated);
  },
);

commerceRoutes.post(
  '/quotations/:id/duplicate',
  requireAuth,
  requirePermissions('quotations.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Quotation not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const source = await db.findOne<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, { _id: oid });
    if (!source) return fail(c, 404, 'Quotation not found', 'NotFoundException');

    const actor = c.get('user')!;
    const now = new Date();
    const quotationCode = createWorkerDraftRef();
    const {
      _id: _ignoredId,
      issuedAt: _ignoredIssued,
      approvedAt: _ignoredApprovedAt,
      approvedBy: _ignoredApprovedBy,
      rejectionReason: _ignoredReason,
      pdfSnapshotStorageKey: _ignoredSnap,
      ...restSource
    } = source;

    const clonedDoc: Record<string, unknown> = {
      ...restSource,
      quotationCode,
      isDraft: true,
      version: 1,
      status: QuotationStatus.DRAFT,
      title: `${String(source.title || 'Quotation')} (Copy)`,
      history: [
        {
          action: 'DUPLICATED_DRAFT',
          version: 1,
          grandTotal: Number(source.grandTotal || 0),
          actorUserId: toObjectId(actor.userId),
          note: `Duplicated from ${String(source.quotationCode || '')}`,
          recordedAt: now,
        },
      ],
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    const ins = await db.insertOne(COLLECTIONS.QUOTATIONS, clonedDoc);
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...clonedDoc }]);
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
    const body = (await c.req.json().catch(() => ({}))) as { reason?: string; note?: string; issueDate?: string };
    const db = new WorkerDb(c.env);
    const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, { _id: oid });
    if (!existing) return fail(c, 404, 'Quotation not found', 'NotFoundException');

    const now = new Date();
    const shouldIssueCode =
      (targetStatus === QuotationStatus.SENT ||
        targetStatus === QuotationStatus.ACCEPTED ||
        targetStatus === QuotationStatus.APPROVED) &&
      (Boolean(existing.isDraft) || !String(existing.quotationCode || '').startsWith('LCW-QUO-'));

    const nextCode = shouldIssueCode
      ? await db.nextCode('QUO', LCW_ID_PREFIXES.QUOTATION)
      : String(existing.quotationCode || '');

    const prevHistory = Array.isArray(existing.history) ? existing.history : [];
    const actor = c.get('user')!;
    const $set: Record<string, unknown> = {
      status: targetStatus,
      isDraft: false,
      quotationCode: nextCode,
      ...(shouldIssueCode ? { issuedAt: body.issueDate ? new Date(body.issueDate) : now } : {}),
      ...(targetStatus === QuotationStatus.APPROVED || targetStatus === QuotationStatus.ACCEPTED
        ? { approvedAt: now, acceptedAt: now, approvedBy: toObjectId(actor.userId) }
        : {}),
      ...(body.reason ? { rejectionReason: body.reason.trim() } : {}),
      history: [
        ...prevHistory,
        {
          action: targetStatus,
          version: Number(existing.version || 1),
          grandTotal: Number(existing.grandTotal || 0),
          actorUserId: toObjectId(actor.userId),
          note: body.reason || body.note || `Marked ${targetStatus}`,
          recordedAt: now,
        },
      ],
      updatedAt: now,
    };

    if (shouldIssueCode) {
      const settings = await loadQuotationPdfSettings(db, c.env);
      if (settings.snapshot && !existing.paymentSettingsSnapshot) {
        $set.paymentSettingsSnapshot = settings.snapshot;
      }
      const snapshotKey = await storeQuotationPdfSnapshotIfConfigured(db, c.env, {
        ...existing,
        ...$set,
      });
      if (snapshotKey) $set.pdfSnapshotStorageKey = snapshotKey;
    }

    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.QUOTATIONS,
      { _id: oid },
      { $set },
    );
    const [hydrated] = await hydrateRefs(db, [updated || { ...existing, ...$set }]);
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

    const inline = c.req.query('inline') === 'true';

    // Preserve stored issued snapshot when available in Supabase Storage
    if (
      !q.isDraft &&
      typeof q.pdfSnapshotStorageKey === 'string' &&
      q.pdfSnapshotStorageKey &&
      c.env.SUPABASE_URL &&
      c.env.SUPABASE_SECRET_KEY
    ) {
      try {
        const obj = await downloadFromSupabase(c.env, 'private', q.pdfSnapshotStorageKey);
        if (obj?.body) {
          const snapshotBytes = new Uint8Array(await new Response(obj.body).arrayBuffer());
          const filename = `${String(q.quotationCode || 'quotation')}-v${String(q.version || 1)}.pdf`;
          return pdfBinaryResponse(c, snapshotBytes, filename, inline);
        }
      } catch {
        // Fallback to live render
      }
    }

    const { filename, bytes } = await buildRenderedQuotationPdf(db, c.env, q);
    return pdfBinaryResponse(c, bytes, filename, inline);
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

async function recalculateWorkerInvoiceBalances(db: WorkerDb, invoiceOid: ReturnType<typeof toObjectId>) {
  if (!invoiceOid) return;
  const inv = await db.findOne<Record<string, unknown>>(COLLECTIONS.INVOICES, { _id: invoiceOid });
  if (!inv) return;

  const [directPayments, allocatedPayments, creditNotes] = await Promise.all([
    db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { invoiceId: invoiceOid }),
    db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, {
      'allocations.invoiceId': invoiceOid,
    }),
    db.find<Record<string, unknown>>(COLLECTIONS.CREDIT_NOTES, { invoiceId: invoiceOid }),
  ]);

  let grossPaid = 0;
  let totalRefunded = 0;
  const seen = new Set<string>();
  for (const p of [...directPayments, ...allocatedPayments]) {
    const pid = String(p._id);
    if (seen.has(pid)) continue;
    seen.add(pid);
    const allocs = Array.isArray(p.allocations)
      ? (p.allocations as Array<Record<string, unknown>>)
      : [];
    const matchedAlloc = allocs.find((a) => String(a.invoiceId) === String(invoiceOid));
    const amt = matchedAlloc ? Number(matchedAlloc.amount || 0) : Number(p.amount || 0);
    if (p.isRefund) totalRefunded += amt;
    else grossPaid += amt;
  }

  const totalCredited = creditNotes.reduce((s, cn) => s + Number(cn.amount || 0), 0);
  const netPaid = roundMoney(Math.max(0, grossPaid - totalRefunded));
  const effectiveGrandTotal = Math.max(0, roundMoney(Number(inv.grandTotal || 0) - totalCredited));
  const balanceDue =
    inv.status === InvoiceStatus.CANCELLED
      ? 0
      : roundMoney(Math.max(0, effectiveGrandTotal - netPaid));

  let nextStatus = inv.status as InvoiceStatus;
  if (!inv.isDraft && inv.status !== InvoiceStatus.CANCELLED) {
    if (totalRefunded > 0 && netPaid === 0) nextStatus = InvoiceStatus.REFUNDED;
    else if (balanceDue === 0 && effectiveGrandTotal > 0) nextStatus = InvoiceStatus.PAID;
    else if (netPaid > 0) nextStatus = InvoiceStatus.PARTIALLY_PAID;
    else nextStatus = InvoiceStatus.ISSUED;
  }

  await db.updateOne(
    COLLECTIONS.INVOICES,
    { _id: invoiceOid },
    { $set: { paidAmount: netPaid, balanceDue, creditNoteAmount: roundMoney(totalCredited), status: nextStatus, updatedAt: new Date() } },
  );
}

async function recalculateWorkerAdvanceBalances(db: WorkerDb, advanceOid: ReturnType<typeof toObjectId>) {
  if (!advanceOid) return;
  const adv = await db.findOne<Record<string, unknown>>(COLLECTIONS.ADVANCES, { _id: advanceOid });
  if (!adv) return;
  const payments = await db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { advanceId: advanceOid });
  const gross = payments.filter((p) => !p.isRefund).reduce((s, p) => s + Number(p.amount || 0), 0);
  const refunded = payments.filter((p) => Boolean(p.isRefund)).reduce((s, p) => s + Number(p.amount || 0), 0);
  const netReceived = roundMoney(Math.max(0, gross - refunded));
  const totalPayable = Number(adv.totalPayableAmount || 0);
  const balanceDue = roundMoney(Math.max(0, totalPayable - netReceived));
  const nextStatus =
    refunded > 0 && netReceived === 0
      ? AdvanceStatus.CANCELLED
      : balanceDue === 0
        ? AdvanceStatus.PAID
        : netReceived > 0
          ? AdvanceStatus.PARTIALLY_PAID
          : AdvanceStatus.ISSUED;
  await db.updateOne(
    COLLECTIONS.ADVANCES,
    { _id: advanceOid },
    { $set: { receivedAmount: netReceived, balanceDue, status: nextStatus, updatedAt: new Date() } },
  );
}

async function assertNoDuplicatePaymentRef(
  db: WorkerDb,
  referenceNumber: string | undefined,
  amount: number,
  customerId?: unknown,
) {
  if (!referenceNumber || !referenceNumber.trim()) return null;
  const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.PAYMENTS, {
    referenceNumber: referenceNumber.trim(),
    amount,
    isRefund: { $ne: true },
    ...(customerId ? { customerId } : {}),
  });
  return existing;
}

commerceRoutes.post(
  '/finance/payments',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const customerOid = body?.customerId ? toObjectId(String(body.customerId)) : null;
    const amount = roundMoney(Number(body?.amount || 0));
    const rawAllocations = Array.isArray(body?.allocations)
      ? (body?.allocations as Array<Record<string, unknown>>)
      : [];
    if (!customerOid || amount <= 0 || rawAllocations.length === 0) {
      return fail(c, 400, 'customerId, positive amount, and allocations are required', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const refNum = typeof body?.referenceNumber === 'string' ? body.referenceNumber.trim() : undefined;
    const dup = await assertNoDuplicatePaymentRef(db, refNum, amount, customerOid);
    if (dup) {
      return fail(c, 409, `Duplicate payment detected for reference ${refNum} (${String(dup.receiptCode || dup.paymentCode)})`, 'ConflictException');
    }

    const allocations: Array<{ invoiceId: NonNullable<ReturnType<typeof toObjectId>>; amount: number }> = [];
    let allocatedTotal = 0;
    for (const a of rawAllocations) {
      const invOid = a.invoiceId ? toObjectId(String(a.invoiceId)) : null;
      const allocAmt = roundMoney(Number(a.amount || 0));
      if (!invOid || allocAmt <= 0) {
        return fail(c, 400, 'Each allocation must specify valid invoiceId and positive amount', 'BadRequestException');
      }
      const inv = await db.findOne<Record<string, unknown>>(COLLECTIONS.INVOICES, { _id: invOid });
      if (!inv || String(inv.customerId) !== String(customerOid)) {
        return fail(c, 400, 'Allocated invoice does not belong to customer', 'BadRequestException');
      }
      if (allocAmt > Number(inv.balanceDue || 0) + 0.01) {
        return fail(c, 400, `Allocation (${allocAmt}) exceeds invoice balanceDue (${Number(inv.balanceDue || 0)})`, 'BadRequestException');
      }
      allocatedTotal = roundMoney(allocatedTotal + allocAmt);
      allocations.push({ invoiceId: invOid, amount: allocAmt });
    }
    if (allocatedTotal > amount + 0.01) {
      return fail(c, 400, 'Total allocations cannot exceed payment amount', 'BadRequestException');
    }

    const receiptCode = await db.nextCode('RCP', LCW_ID_PREFIXES.RECEIPT);
    const now = new Date();
    const actor = c.get('user')!;
    const paymentDoc = {
      paymentCode: receiptCode,
      receiptCode,
      customerId: customerOid,
      ...(allocations[0] ? { invoiceId: allocations[0].invoiceId } : {}),
      ...(body?.projectId && toObjectId(String(body.projectId))
        ? { projectId: toObjectId(String(body.projectId)) }
        : {}),
      allocations,
      amount,
      method: (body?.method as PaymentMethod) || PaymentMethod.UPI,
      ...(body?.customMethodLabel ? { customMethodLabel: String(body.customMethodLabel) } : {}),
      ...(refNum ? { referenceNumber: refNum } : {}),
      ...(body?.notes ? { notes: String(body.notes) } : {}),
      isRefund: false,
      paidAt: body?.paidAt ? new Date(String(body.paidAt)) : now,
      recordedBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PAYMENTS, paymentDoc);
    await Promise.all(allocations.map((a) => recalculateWorkerInvoiceBalances(db, a.invoiceId)));
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MULTI_INVOICE_PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: String(ins.insertedId),
      afterState: { receiptCode, amount, invoiceCount: allocations.length },
    });
    const [hydrated] = await hydrateRefs(db, [{ _id: ins.insertedId, ...paymentDoc }]);
    return ok(c, hydrated, 201);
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

    const refNum = typeof body?.referenceNumber === 'string' ? body.referenceNumber.trim() : undefined;
    const dup = await assertNoDuplicatePaymentRef(db, refNum, amount, inv.customerId);
    if (dup) {
      return fail(c, 409, `Duplicate payment reference ${refNum} already recorded (${String(dup.receiptCode || dup.paymentCode)})`, 'ConflictException');
    }

    const receiptCode = await db.nextCode('RCP', LCW_ID_PREFIXES.RECEIPT);
    const now = new Date();
    const actor = c.get('user')!;
    const paymentDoc = {
      paymentCode: receiptCode,
      receiptCode,
      customerId: inv.customerId,
      projectId: inv.projectId,
      invoiceId: invOid,
      allocations: [{ invoiceId: invOid, amount }],
      amount,
      method: (body?.method as PaymentMethod) || PaymentMethod.UPI,
      ...(body?.customMethodLabel ? { customMethodLabel: String(body.customMethodLabel) } : {}),
      ...(refNum ? { referenceNumber: refNum } : {}),
      ...(body?.notes ? { notes: String(body.notes) } : {}),
      isRefund: false,
      paidAt: now,
      recordedBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PAYMENTS, paymentDoc);
    await recalculateWorkerInvoiceBalances(db, invOid);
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

    const refNum = typeof body?.referenceNumber === 'string' ? body.referenceNumber.trim() : undefined;
    const dup = await assertNoDuplicatePaymentRef(db, refNum, amount, adv.customerId);
    if (dup) {
      return fail(c, 409, `Duplicate payment reference ${refNum} already recorded`, 'ConflictException');
    }

    const receiptCode = await db.nextCode('RCP', LCW_ID_PREFIXES.RECEIPT);
    const now = new Date();
    const actor = c.get('user')!;
    const paymentDoc = {
      paymentCode: receiptCode,
      receiptCode,
      customerId: adv.customerId,
      projectId: adv.projectId,
      advanceId: advOid,
      amount,
      method: (body?.method as PaymentMethod) || PaymentMethod.UPI,
      ...(body?.customMethodLabel ? { customMethodLabel: String(body.customMethodLabel) } : {}),
      ...(refNum ? { referenceNumber: refNum } : {}),
      isRefund: false,
      paidAt: now,
      recordedBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PAYMENTS, paymentDoc);
    await recalculateWorkerAdvanceBalances(db, advOid);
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
    if (orig.isRefund) {
      return fail(c, 400, 'Cannot refund a refund voucher', 'BadRequestException');
    }

    const priorRefunds = await db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, {
      refundOfPaymentId: oid,
      isRefund: true,
    });
    const alreadyRefunded = roundMoney(priorRefunds.reduce((s, r) => s + Number(r.amount || 0), 0));
    const maxRefundable = roundMoney(Math.max(0, Number(orig.amount || 0) - alreadyRefunded));
    if (amount > maxRefundable + 0.01) {
      return fail(c, 400, `Refund amount (${amount}) exceeds max refundable (${maxRefundable})`, 'BadRequestException');
    }

    const voucherCode = await db.nextCode('RFV', LCW_ID_PREFIXES.REFUND_VOUCHER);
    const now = new Date();
    const actor = c.get('user')!;
    const refundDoc = {
      paymentCode: voucherCode,
      receiptCode: voucherCode,
      refundOfPaymentId: oid,
      customerId: orig.customerId,
      projectId: orig.projectId,
      invoiceId: orig.invoiceId,
      advanceId: orig.advanceId,
      ...(Array.isArray(orig.allocations) ? { allocations: orig.allocations } : {}),
      amount,
      method: (body.method as PaymentMethod) || orig.method || PaymentMethod.BANK_TRANSFER,
      isRefund: true,
      refundReason: String(body.refundReason || 'Customer refund'),
      paidAt: now,
      recordedBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PAYMENTS, refundDoc);

    // Atomic balance recalculation across linked invoices & advance
    const affectedInvoices = new Set<string>();
    if (orig.invoiceId) affectedInvoices.add(String(orig.invoiceId));
    if (Array.isArray(orig.allocations)) {
      for (const a of orig.allocations as Array<Record<string, unknown>>) {
        if (a.invoiceId) affectedInvoices.add(String(a.invoiceId));
      }
    }
    await Promise.all([
      ...Array.from(affectedInvoices).map((idStr) => recalculateWorkerInvoiceBalances(db, toObjectId(idStr))),
      ...(orig.advanceId ? [recalculateWorkerAdvanceBalances(db, toObjectId(String(orig.advanceId)))] : []),
    ]);

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PAYMENT_REFUNDED',
      entityType: 'Payment',
      entityId: String(ins.insertedId),
      afterState: { voucherCode, refundOf: String(orig.paymentCode), amount },
    });

    return ok(c, serializeDoc({ _id: ins.insertedId, ...refundDoc }), 201);
  },
);

commerceRoutes.post(
  '/finance/invoices/:id/credit-note',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const invOid = toObjectId(c.req.param('id'));
    if (!invOid) return fail(c, 404, 'Invoice not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const amount = roundMoney(Number(body?.amount || 0));
    const reason = String(body?.reason || '').trim();
    if (amount <= 0 || reason.length < 3) {
      return fail(c, 400, 'Positive amount and reason (min 3 chars) are required', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const inv = await db.findOne<Record<string, unknown>>(COLLECTIONS.INVOICES, { _id: invOid });
    if (!inv) return fail(c, 404, 'Invoice not found', 'NotFoundException');

    const creditNoteCode = await db.nextCode('CN', 'LCW-CN');
    const now = new Date();
    const actor = c.get('user')!;
    const cnDoc = {
      creditNoteCode,
      invoiceId: invOid,
      customerId: inv.customerId,
      projectId: inv.projectId,
      amount,
      reason,
      issuedAt: now,
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.CREDIT_NOTES, cnDoc);
    await recalculateWorkerInvoiceBalances(db, invOid);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'CREDIT_NOTE_ISSUED',
      entityType: 'CreditNote',
      entityId: String(ins.insertedId),
      afterState: { creditNoteCode, invoiceCode: inv.invoiceCode, amount },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...cnDoc }), 201);
  },
);

commerceRoutes.get(
  '/finance/credit-notes',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['creditNoteCode', 'reason']);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.CREDIT_NOTES, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.CREDIT_NOTES, filter),
    ]);
    const hydrated = await hydrateRefs(db, items);
    return paginatedOk(c, hydrated, total, page, limit);
  },
);

commerceRoutes.get(
  '/finance/credit-notes/:id/pdf',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Credit note not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const cn = await db.findOne<Record<string, unknown>>(COLLECTIONS.CREDIT_NOTES, { _id: oid });
    if (!cn) return fail(c, 404, 'Credit note not found', 'NotFoundException');
    const [hydrated] = await hydrateRefs(db, [cn]);
    const cust = hydrated.customerId as Record<string, unknown> | undefined;
    const pdf = await buildStudioDocumentPdfBytes({
      templateType: 'CREDIT_NOTE',
      documentNumber: String(cn.creditNoteCode),
      documentTitle: 'CREDIT NOTE',
      status: 'ISSUED',
      issueDate: cn.issuedAt instanceof Date ? cn.issuedAt.toISOString() : new Date().toISOString(),
      customer: { name: String(cust?.name || 'Customer') },
      items: [{ description: `Credit Note Adjustment — ${String(cn.reason || '')}`, quantity: 1, unitPrice: Number(cn.amount || 0) }],
      gstRatePercent: 0,
    });
    return pdfBinaryResponse(c, pdf, `${String(cn.creditNoteCode)}.pdf`, c.req.query('inline') === 'true');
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
    const [hydrated] = await hydrateRefs(db, [p]);
    const cust = hydrated.customerId as Record<string, unknown> | undefined;
    const pdf = await buildStudioDocumentPdfBytes({
      templateType: p.isRefund ? 'REFUND_VOUCHER' : 'PAYMENT_RECEIPT',
      documentNumber: String(p.receiptCode || p.paymentCode || c.req.param('id')),
      documentTitle: p.isRefund ? 'PAYMENT REFUND VOUCHER' : 'CUSTOMER PAYMENT RECEIPT',
      status: 'PAID',
      issueDate: p.paidAt instanceof Date ? p.paidAt.toISOString() : new Date().toISOString(),
      customer: {
        name: String(cust?.name || 'Customer'),
        code: typeof cust?.customerCode === 'string' ? cust.customerCode : undefined,
        phone: typeof cust?.primaryMobile === 'string' ? cust.primaryMobile : undefined,
      },
      customFields: [
        { label: 'Payment Method', value: String(p.customMethodLabel || p.method || '-') },
        { label: 'Reference No.', value: String(p.referenceNumber || '-') },
        ...(p.refundReason ? [{ label: 'Refund Reason', value: String(p.refundReason) }] : []),
      ],
      items: [
        {
          description: p.isRefund
            ? `Customer Refund Voucher (${String(p.refundReason || 'Adjustment')})`
            : 'Payment Received against Account / Invoices',
          quantity: 1,
          unit: 'Receipt',
          unitPrice: Number(p.amount || 0),
        },
      ],
      gstRatePercent: 0,
    });
    return pdfBinaryResponse(c, pdf, `${String(p.receiptCode || 'receipt')}.pdf`, c.req.query('inline') === 'true');
  },
);

commerceRoutes.post(
  '/finance/expenses',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !body.title || !body.amount || Number(body.amount) <= 0) {
      return fail(c, 400, 'Expense title and positive amount are required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const expenseCode = await db.nextCode('EXP', 'LCW-EXP');
    const now = new Date();
    const doc = {
      expenseCode,
      title: String(body.title).trim(),
      category: (body.category as ExpenseCategory) || ExpenseCategory.MATERIAL_PURCHASE,
      amount: roundMoney(Number(body.amount)),
      ...(body.vendorName ? { vendorName: String(body.vendorName).trim() } : {}),
      ...(typeof body.projectId === 'string' && toObjectId(body.projectId)
        ? { projectId: toObjectId(body.projectId) }
        : {}),
      incurredAt: now,
      expenseDate: now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.EXPENSES, doc);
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
    const statusParam = c.req.query('status')?.trim();
    if (statusParam) filter.status = statusParam;
    const divCheck = applyWorkerDivisionFilter(
      filter,
      c.get('user'),
      c.req.query('division')?.trim(),
    );
    if (!divCheck.ok) return fail(c, 403, divCheck.message, 'ForbiddenException');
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
    const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
    const pdf = await buildStudioDocumentPdfBytes({
      templateType: String(body.templateType || body.documentType || 'FINAL_INVOICE'),
      division: typeof body.division === 'string' ? body.division : undefined,
      documentNumber: String(body.documentNumber || 'PREVIEW'),
      documentTitle: typeof body.documentTitle === 'string' ? body.documentTitle : undefined,
      documentBadge: typeof body.documentBadge === 'string' ? body.documentBadge : undefined,
      status: String(body.status || 'DRAFT'),
      issueDate: typeof body.issueDate === 'string' ? body.issueDate : new Date().toISOString(),
      dueDate: typeof body.dueDate === 'string' ? body.dueDate : undefined,
      customer: {
        name: typeof body.customerName === 'string' ? body.customerName : 'Customer',
        code: typeof body.customerCode === 'string' ? body.customerCode : undefined,
        phone: typeof body.customerPhone === 'string' ? body.customerPhone : undefined,
        email: typeof body.customerEmail === 'string' ? body.customerEmail : undefined,
        billingAddress: typeof body.customerAddress === 'string' ? body.customerAddress : undefined,
        gstin: typeof body.customerGstin === 'string' ? body.customerGstin : undefined,
      },
      project: {
        projectCode: typeof body.projectCode === 'string' ? body.projectCode : undefined,
        projectName: typeof body.projectName === 'string' ? body.projectName : undefined,
      },
      items: rawItems.map((it) => ({
        itemType: String(it.itemType || 'SERVICE'),
        description: String(it.description || 'Item'),
        hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
        quantity: Number(it.quantity ?? 1) || 1,
        unit: String(it.unit || 'unit'),
        unitPrice: Number(it.unitPrice ?? 0) || 0,
        discountPercent: Number(it.discountPercent ?? 0) || 0,
      })),
      discountPercent: Number(body.discountPercent ?? 0) || 0,
      gstRatePercent: Number(body.gstRatePercent ?? 18) || 0,
      supplyType: typeof body.supplyType === 'string' ? body.supplyType : GstSupplyType.INTRA_STATE,
      placeOfSupply: typeof body.placeOfSupply === 'string' ? body.placeOfSupply : undefined,
      otherCharges: Number(body.otherCharges ?? 0) || 0,
      applyRoundOff: body.applyRoundOff !== false,
      terms: Array.isArray(body.terms)
        ? (body.terms as string[]).map((t) => String(t)).filter(Boolean)
        : undefined,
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

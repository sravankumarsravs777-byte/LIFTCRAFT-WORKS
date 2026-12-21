import {
  buildTemplateKey,
  BusinessDivision,
  computeDocumentPricing,
  DOCUMENT_STUDIO_CATALOG,
  DocumentGroup,
  formatCctvWorksContractNumber,
  formatElectricalWorksContractNumber,
  formatWorksContractNumber,
  getCatalogEntryByType,
  GstSupplyType,
  PdfTemplateType,
  QuotationItemType,
  resolveAllowedDivisionsForUser,
  resolveDefaultDocumentTemplate,
  UserRole,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import { buildStudioDocumentPdfBytes } from '../lib/studio-pdf';
import {
  applyWorkerDivisionFilter,
  assertWorkerDivisionAccess,
  requireAuth,
} from '../middleware/auth';
import type { AppVariables, AuthenticatedWorkerUser, WorkerEnv } from '../types';

function hasPermission(user: AuthenticatedWorkerUser, perm: string): boolean {
  return (
    user.role === UserRole.SUPER_ADMIN ||
    user.permissions.includes('*') ||
    user.permissions.includes(perm)
  );
}

function hasAnyPermission(user: AuthenticatedWorkerUser, perms: string[]): boolean {
  return perms.some((p) => hasPermission(user, p));
}

function sanitizePublicNotes(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, 2000) : undefined;
}

const templateUpdateSchema = z.object({
  templateType: z.nativeEnum(PdfTemplateType),
  division: z.nativeEnum(BusinessDivision).optional(),
  heading: z.string().min(2).max(120),
  subheading: z.string().max(180).optional().default(''),
  defaultTerms: z.array(z.string().max(400)).max(30).optional().default([]),
  optionalFields: z
    .array(
      z.object({
        key: z.string().min(1).max(60),
        label: z.string().min(1).max(80),
        type: z.enum(['text', 'textarea', 'number', 'date', 'select']),
        required: z.boolean().optional(),
        placeholder: z.string().max(120).optional(),
        options: z.array(z.string().max(80)).optional(),
      }),
    )
    .max(25)
    .optional(),
  showBankDetails: z.boolean().optional(),
  showUpiQr: z.boolean().optional(),
  showSignature: z.boolean().optional(),
  showCustomerSignature: z.boolean().optional(),
  companyNameOverride: z.string().max(120).optional(),
  companyAddressOverride: z.string().max(240).optional(),
  footerText: z.string().max(200).optional(),
});

const lineItemSchema = z.object({
  itemType: z.nativeEnum(QuotationItemType).optional().default(QuotationItemType.SERVICE),
  description: z.string().min(1).max(300),
  hsnSac: z.string().max(30).optional(),
  quantity: z.number().positive().max(100000).default(1),
  unit: z.string().max(30).optional().default('unit'),
  unitPrice: z.number().min(0).max(100000000).default(0),
  discountPercent: z.number().min(0).max(100).optional().default(0),
});

const createStudioDocumentSchema = z.object({
  templateType: z.nativeEnum(PdfTemplateType),
  division: z.nativeEnum(BusinessDivision).optional(),
  title: z.string().min(2).max(180),
  referenceCode: z.string().max(80).optional(),
  customerId: z.string().optional(),
  projectId: z.string().optional(),
  technicianId: z.string().optional(),
  partySnapshot: z
    .object({
      name: z.string().max(140).optional(),
      companyName: z.string().max(140).optional(),
      code: z.string().max(60).optional(),
      phone: z.string().max(40).optional(),
      email: z.string().max(120).optional(),
      billingAddress: z.string().max(300).optional(),
      siteAddress: z.string().max(300).optional(),
      gstin: z.string().max(30).optional(),
    })
    .optional(),
  fieldValues: z.record(z.string().max(1000)).optional().default({}),
  contractData: z.record(z.unknown()).optional(),
  items: z.array(lineItemSchema).max(100).optional().default([]),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  gstRatePercent: z.number().min(0).max(28).optional().default(18),
  supplyType: z.nativeEnum(GstSupplyType).optional().default(GstSupplyType.INTRA_STATE),
  placeOfSupply: z.string().max(100).optional(),
  otherCharges: z.number().min(0).max(100000000).optional().default(0),
  applyRoundOff: z.boolean().optional().default(true),
  issueDate: z.string().optional(),
  dueDate: z.string().optional(),
  validUntil: z.string().optional(),
  paymentTerms: z.string().max(1200).optional(),
  terms: z.array(z.string().max(400)).max(30).optional(),
  internalNotes: z.string().max(2000).optional(),
  issueImmediately: z.boolean().optional().default(false),
});

const shareLogSchema = z.object({
  channel: z.enum(['WHATSAPP', 'EMAIL', 'PRINT', 'DOWNLOAD']),
  recipient: z.string().max(180).optional(),
});

const cancelSchema = z.object({
  reason: z.string().min(3).max(500),
});

async function resolveCompanySnapshot(db: WorkerDb) {
  const settings = await db.findOne<Record<string, unknown>>(COLLECTIONS.SETTINGS, {
    singletonKey: 'PAYMENT_SETTINGS',
  });
  return {
    companyName: String(settings?.companyName || 'LIFTCRAFTWORKS'),
    companyAddress: String(settings?.companyAddress || 'Hyderabad, Telangana, India'),
    phone: typeof settings?.phone === 'string' ? settings.phone : undefined,
    email: typeof settings?.email === 'string' ? settings.email : undefined,
    website: typeof settings?.website === 'string' ? settings.website : 'www.liftcraftworks.in',
    bankName: typeof settings?.bankName === 'string' ? settings.bankName : undefined,
    bankAccountNumber:
      typeof settings?.bankAccountNumber === 'string' ? settings.bankAccountNumber : undefined,
    bankIfsc: typeof settings?.bankIfsc === 'string' ? settings.bankIfsc : undefined,
    upiId: typeof settings?.upiId === 'string' ? settings.upiId : undefined,
    authorizedSignatory:
      typeof settings?.authorizedSignatory === 'string'
        ? settings.authorizedSignatory
        : 'Authorized Signatory',
  };
}

async function resolveEffectiveTemplate(
  db: WorkerDb,
  templateType: PdfTemplateType,
  division?: BusinessDivision,
) {
  const defaults = resolveDefaultDocumentTemplate(templateType, division);
  const keysToTry = [
    buildTemplateKey(templateType, division),
    buildTemplateKey(templateType, undefined),
  ];
  for (const key of keysToTry) {
    const custom = await db.findOne<Record<string, unknown>>(
      COLLECTIONS.DOCUMENT_TEMPLATES,
      { templateKey: key },
    );
    if (custom) {
      return {
        ...defaults,
        heading: String(custom.heading || defaults.heading),
        subheading: String(custom.subheading || defaults.subheading),
        defaultTerms: Array.isArray(custom.defaultTerms)
          ? (custom.defaultTerms as string[])
          : defaults.defaultTerms,
        optionalFields: Array.isArray(custom.optionalFields)
          ? (custom.optionalFields as typeof defaults.optionalFields)
          : defaults.optionalFields,
        showBankDetails:
          typeof custom.showBankDetails === 'boolean'
            ? custom.showBankDetails
            : defaults.showBankDetails,
        showUpiQr:
          typeof custom.showUpiQr === 'boolean' ? custom.showUpiQr : defaults.showUpiQr,
        showSignature:
          typeof custom.showSignature === 'boolean'
            ? custom.showSignature
            : defaults.showSignature,
        showCustomerSignature:
          typeof custom.showCustomerSignature === 'boolean'
            ? custom.showCustomerSignature
            : defaults.showCustomerSignature,
        companyNameOverride:
          typeof custom.companyNameOverride === 'string'
            ? custom.companyNameOverride
            : undefined,
        companyAddressOverride:
          typeof custom.companyAddressOverride === 'string'
            ? custom.companyAddressOverride
            : undefined,
        footerText:
          typeof custom.footerText === 'string' && custom.footerText.trim()
            ? custom.footerText
            : defaults.footerText,
        version: Number(custom.version || defaults.version),
        isSystem: false,
      };
    }
  }
  return defaults;
}

function pdfResponse(
  bytes: Uint8Array,
  fileName: string,
  inline: boolean,
): Response {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Response(ab, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

export const documentStudioRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

documentStudioRoutes.get('/document-studio/catalog', requireAuth, async (c) => {
  const user = c.get('user')!;
  const groupFilter = c.req.query('group')?.trim();
  const visible = DOCUMENT_STUDIO_CATALOG.filter((entry) => {
    if (groupFilter && entry.group !== groupFilter) return false;
    return hasPermission(user, entry.requiredReadPermission);
  });

  const grouped: Record<string, number> = {};
  for (const grp of Object.values(DocumentGroup)) {
    grouped[grp] = visible.filter((e) => e.group === grp).length;
  }

  return ok(c, {
    totalCatalog: DOCUMENT_STUDIO_CATALOG.length,
    visibleCount: visible.length,
    countsByGroup: grouped,
    entries: visible,
  });
});

documentStudioRoutes.get('/document-studio/templates', requireAuth, async (c) => {
  const user = c.get('user')!;
  const templateTypeParam = c.req.query('templateType')?.trim() as PdfTemplateType | undefined;
  const divisionParam = c.req.query('division')?.trim() as BusinessDivision | undefined;

  const db = new WorkerDb(c.env);
  if (templateTypeParam) {
    const entry = getCatalogEntryByType(templateTypeParam);
    if (!entry) {
      return fail(c, 404, 'Unknown document template type', 'NotFoundException');
    }
    if (!hasPermission(user, entry.requiredReadPermission)) {
      return fail(c, 403, 'Insufficient permissions for this template', 'ForbiddenException');
    }
    const resolved = await resolveEffectiveTemplate(db, templateTypeParam, divisionParam);
    return ok(c, resolved);
  }

  const customs = await db.find<Record<string, unknown>>(COLLECTIONS.DOCUMENT_TEMPLATES, {});
  const customMap = new Map<string, Record<string, unknown>>();
  for (const row of customs) {
    if (typeof row.templateKey === 'string') {
      customMap.set(row.templateKey, row);
    }
  }

  const list = DOCUMENT_STUDIO_CATALOG.filter((entry) =>
    hasAnyPermission(user, [entry.requiredReadPermission, 'templates.manage', 'settings.payment.manage']),
  ).map((entry) => {
    const defaults = resolveDefaultDocumentTemplate(entry.templateType, divisionParam);
    const key = buildTemplateKey(entry.templateType, divisionParam);
    const fallbackKey = buildTemplateKey(entry.templateType, undefined);
    const custom = customMap.get(key) || customMap.get(fallbackKey);
    return custom ? { ...defaults, ...serializeDoc(custom), isSystem: false } : defaults;
  });

  return ok(c, { templates: list });
});

documentStudioRoutes.put('/document-studio/templates/:key', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!hasAnyPermission(user, ['templates.manage', 'settings.payment.manage'])) {
    return fail(c, 403, 'Super Admin or template management permission required', 'ForbiddenException');
  }
  const rawBody = await c.req.json().catch(() => null);
  const parsed = templateUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid template payload', 'BadRequestException');
  }
  const data = parsed.data;
  const templateKey = buildTemplateKey(data.templateType, data.division);
  const db = new WorkerDb(c.env);
  const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.DOCUMENT_TEMPLATES, {
    templateKey,
  });
  const nextVersion = Number(existing?.version || 0) + 1;
  const now = new Date();
  const payload = {
    templateKey,
    templateType: data.templateType,
    ...(data.division ? { division: data.division } : {}),
    heading: data.heading.trim(),
    subheading: data.subheading.trim(),
    defaultTerms: data.defaultTerms.map((t) => t.trim()).filter(Boolean),
    ...(data.optionalFields ? { optionalFields: data.optionalFields } : {}),
    ...(typeof data.showBankDetails === 'boolean' ? { showBankDetails: data.showBankDetails } : {}),
    ...(typeof data.showUpiQr === 'boolean' ? { showUpiQr: data.showUpiQr } : {}),
    ...(typeof data.showSignature === 'boolean' ? { showSignature: data.showSignature } : {}),
    ...(typeof data.showCustomerSignature === 'boolean'
      ? { showCustomerSignature: data.showCustomerSignature }
      : {}),
    ...(data.companyNameOverride !== undefined
      ? { companyNameOverride: data.companyNameOverride.trim() }
      : {}),
    ...(data.companyAddressOverride !== undefined
      ? { companyAddressOverride: data.companyAddressOverride.trim() }
      : {}),
    ...(data.footerText !== undefined ? { footerText: data.footerText.trim() } : {}),
    version: nextVersion,
    updatedBy: toObjectId(user.userId),
    updatedAt: now,
  };

  if (existing?._id) {
    await db.updateOne(
      COLLECTIONS.DOCUMENT_TEMPLATES,
      { _id: existing._id },
      { $set: payload },
    );
  } else {
    await db.insertOne(COLLECTIONS.DOCUMENT_TEMPLATES, {
      ...payload,
      createdAt: now,
    });
  }

  await recordAuditLog(db, {
    actorUserId: user.userId,
    actorRole: user.role,
    action: 'DOCUMENT_TEMPLATE_UPDATED',
    entityType: 'DocumentTemplate',
    entityId: templateKey,
    afterState: { version: nextVersion, templateType: data.templateType, division: data.division },
  });

  const resolved = await resolveEffectiveTemplate(db, data.templateType, data.division);
  return ok(c, resolved);
});

documentStudioRoutes.post('/document-studio/preview-pdf', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    return fail(c, 400, 'Invalid JSON preview payload', 'BadRequestException');
  }
  const tplType = (body.templateType as PdfTemplateType) || PdfTemplateType.QUOTATION;
  const entry = getCatalogEntryByType(tplType);
  if (!entry) {
    return fail(c, 400, `Unsupported templateType: ${String(body.templateType)}`, 'BadRequestException');
  }
  if (!hasPermission(user, entry.requiredReadPermission)) {
    return fail(c, 403, 'Insufficient permissions to preview this document type', 'ForbiddenException');
  }
  if (typeof body.division === 'string') {
    const divErr = assertWorkerDivisionAccess(user, body.division);
    if (divErr) return fail(c, 403, divErr, 'ForbiddenException');
  }

  const db = new WorkerDb(c.env);
  const [templateConfig, company] = await Promise.all([
    resolveEffectiveTemplate(db, tplType, body.division as BusinessDivision | undefined),
    resolveCompanySnapshot(db),
  ]);

  const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
  const items = rawItems.map((it) => ({
    itemType: String(it.itemType || 'SERVICE'),
    description: String(it.description || 'Item'),
    hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
    quantity: Number(it.quantity ?? 1) || 1,
    unit: String(it.unit || 'unit'),
    unitPrice: Number(it.unitPrice ?? 0) || 0,
    discountPercent: Number(it.discountPercent ?? 0) || 0,
  }));

  const rawFields = (body.fieldValues && typeof body.fieldValues === 'object'
    ? body.fieldValues
    : {}) as Record<string, unknown>;
  const customFields = templateConfig.optionalFields.map((def) => ({
    label: def.label,
    value: String(rawFields[def.key] ?? ''),
  }));

  const pdfBytes = await buildStudioDocumentPdfBytes({
    templateType: tplType,
    division: typeof body.division === 'string' ? body.division : undefined,
    documentNumber: String(body.documentNumber || `${entry.idPrefix}-PREVIEW`),
    documentTitle: typeof body.documentTitle === 'string' ? body.documentTitle : undefined,
    documentBadge: typeof body.documentBadge === 'string' ? body.documentBadge : undefined,
    status: String(body.status || 'DRAFT'),
    version: Number(body.version || 1),
    issueDate: typeof body.issueDate === 'string' ? body.issueDate : new Date().toISOString(),
    dueDate: typeof body.dueDate === 'string' ? body.dueDate : undefined,
    validUntil: typeof body.validUntil === 'string' ? body.validUntil : undefined,
    customer: {
      name: String(body.customerName || body.partyName || 'Customer'),
      companyName: typeof body.companyName === 'string' ? body.companyName : undefined,
      code: typeof body.customerCode === 'string' ? body.customerCode : undefined,
      phone: typeof body.customerPhone === 'string' ? body.customerPhone : undefined,
      email: typeof body.customerEmail === 'string' ? body.customerEmail : undefined,
      billingAddress: typeof body.customerAddress === 'string' ? body.customerAddress : undefined,
      gstin: typeof body.customerGstin === 'string' ? body.customerGstin : undefined,
    },
    project: {
      projectCode: typeof body.projectCode === 'string' ? body.projectCode : undefined,
      projectName: typeof body.projectName === 'string' ? body.projectName : undefined,
      projectLocation: typeof body.projectLocation === 'string' ? body.projectLocation : undefined,
    },
    customFields,
    contractData:
      body.contractData && typeof body.contractData === 'object'
        ? (body.contractData as Record<string, unknown>)
        : undefined,
    items,
    discountPercent: Number(body.discountPercent ?? 0) || 0,
    gstRatePercent: Number(body.gstRatePercent ?? (entry.supportsTax ? 18 : 0)) || 0,
    supplyType: typeof body.supplyType === 'string' ? body.supplyType : GstSupplyType.INTRA_STATE,
    placeOfSupply: typeof body.placeOfSupply === 'string' ? body.placeOfSupply : undefined,
    otherCharges: Number(body.otherCharges ?? 0) || 0,
    applyRoundOff: body.applyRoundOff !== false,
    paymentTerms: typeof body.paymentTerms === 'string' ? body.paymentTerms : undefined,
    terms: Array.isArray(body.terms)
      ? (body.terms as string[]).map((t) => String(t)).filter(Boolean)
      : templateConfig.defaultTerms,
    company,
    templateConfig,
  });

  return pdfResponse(pdfBytes, `${entry.typeCode.toLowerCase()}-preview.pdf`, true);
});

documentStudioRoutes.get('/document-studio/documents', requireAuth, async (c) => {
  const user = c.get('user')!;
  const db = new WorkerDb(c.env);
  const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
    defaultLimit: 15,
    defaultSortBy: 'createdAt',
    defaultSortOrder: 'desc',
  });

  const filter: Record<string, unknown> = {};
  const group = c.req.query('group')?.trim();
  const templateType = c.req.query('templateType')?.trim();
  const status = c.req.query('status')?.trim();
  const division = c.req.query('division')?.trim();
  const customerId = c.req.query('customerId')?.trim();
  const projectId = c.req.query('projectId')?.trim();

  if (group) filter.group = group;
  if (templateType) {
    const entry = getCatalogEntryByType(templateType);
    if (!entry) return fail(c, 400, 'Unknown document template type', 'BadRequestException');
    if (!hasPermission(user, entry.requiredReadPermission)) {
      return fail(c, 403, 'Insufficient permissions for this document type', 'ForbiddenException');
    }
    filter.templateType = templateType;
  } else {
    const allowedTypes = DOCUMENT_STUDIO_CATALOG.filter((e) =>
      hasPermission(user, e.requiredReadPermission),
    ).map((e) => e.templateType);
    if (allowedTypes.length === 0) {
      return fail(c, 403, 'No document permissions assigned', 'ForbiddenException');
    }
    if (allowedTypes.length < DOCUMENT_STUDIO_CATALOG.length) {
      filter.templateType = { $in: allowedTypes };
    }
  }

  if (status) filter.status = status;
  const divFilter = applyWorkerDivisionFilter(filter, user, division);
  if (!divFilter.ok) return fail(c, 403, divFilter.message, 'ForbiddenException');

  if (customerId && toObjectId(customerId)) filter.customerId = toObjectId(customerId);
  if (projectId && toObjectId(projectId)) filter.projectId = toObjectId(projectId);

  applySearchFilter(filter, searchRegex, [
    'documentNumber',
    'title',
    'templateType',
    'referenceCode',
    'status',
  ]);

  const [rows, total] = await Promise.all([
    db.find<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, filter, {
      sort,
      skip,
      limit,
    }),
    db.count(COLLECTIONS.STUDIO_DOCUMENTS, filter),
  ]);

  return paginatedOk(c, rows, total, page, limit, serializeDoc);
});

documentStudioRoutes.get('/document-studio/documents/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!doc) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(doc.templateType));
  if (entry && !hasPermission(user, entry.requiredReadPermission)) {
    return fail(c, 403, 'Insufficient permissions to view this document', 'ForbiddenException');
  }
  const divErr = assertWorkerDivisionAccess(user, doc.division as string | undefined);
  if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

  return ok(c, serializeDoc(doc));
});

documentStudioRoutes.post('/document-studio/documents', requireAuth, async (c) => {
  const user = c.get('user')!;
  const rawBody = await c.req.json().catch(() => null);
  const parsed = createStudioDocumentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid document payload', 'BadRequestException');
  }
  const data = parsed.data;
  const entry = getCatalogEntryByType(data.templateType);
  if (!entry) return fail(c, 400, 'Unknown document template type', 'BadRequestException');

  if (!hasPermission(user, entry.requiredWritePermission)) {
    return fail(c, 403, `Missing write permission (${entry.requiredWritePermission})`, 'ForbiddenException');
  }

  const allowedDivs = resolveAllowedDivisionsForUser(user);
  const resolvedDivision =
    data.division || (allowedDivs?.[0] ?? BusinessDivision.LIFTS_ELEVATORS);
  const divErr = assertWorkerDivisionAccess(user, resolvedDivision);
  if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

  const db = new WorkerDb(c.env);
  let partySnapshot = data.partySnapshot ? { ...data.partySnapshot } : {};
  let customerOid: ReturnType<typeof toObjectId> = null;
  if (data.customerId) {
    customerOid = toObjectId(data.customerId);
    if (!customerOid) return fail(c, 400, 'Invalid customerId', 'BadRequestException');
    const cust = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {
      _id: customerOid,
    });
    if (cust) {
      partySnapshot = {
        name: String(cust.name || partySnapshot.name || ''),
        companyName: typeof cust.companyName === 'string' ? cust.companyName : partySnapshot.companyName,
        code: typeof cust.customerCode === 'string' ? cust.customerCode : partySnapshot.code,
        phone: typeof cust.primaryMobile === 'string' ? cust.primaryMobile : partySnapshot.phone,
        email: typeof cust.email === 'string' ? cust.email : partySnapshot.email,
        billingAddress:
          typeof cust.billingAddress === 'string' ? cust.billingAddress : partySnapshot.billingAddress,
        gstin: typeof cust.gstNumber === 'string' ? cust.gstNumber : partySnapshot.gstin,
      };
    }
  }

  let projectSnapshot: Record<string, unknown> | undefined;
  let projectOid: ReturnType<typeof toObjectId> = null;
  if (data.projectId) {
    projectOid = toObjectId(data.projectId);
    if (!projectOid) return fail(c, 400, 'Invalid projectId', 'BadRequestException');
    const proj = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
      _id: projectOid,
    });
    if (proj) {
      projectSnapshot = {
        projectCode: proj.projectCode,
        projectName: proj.title,
        projectLocation: proj.location || proj.siteAddress,
      };
    }
  }

  const pricing = computeDocumentPricing({
    items: data.items,
    discountPercent: data.discountPercent,
    gstRatePercent: entry.supportsTax ? data.gstRatePercent : 0,
    supplyType: data.supplyType,
    otherCharges: data.otherCharges,
    applyRoundOff: data.applyRoundOff,
  });

  const templateConfig = await resolveEffectiveTemplate(db, data.templateType, resolvedDivision);
  const now = new Date();
  let documentNumber: string;
  if (data.templateType === PdfTemplateType.AGREEMENT) {
    const year = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
    }).format(now);
    const deptKey =
      resolvedDivision === BusinessDivision.CCTV_SECURITY
        ? 'CCTV_WCA'
        : resolvedDivision === BusinessDivision.ELECTRICAL
          ? 'ELEC_WCA'
          : 'WCA';
    const rawCode = await db.nextCode(`STUDIO_${deptKey}_${year}`, deptKey);
    const seq = Number(rawCode.split('-').pop() || '1') || 1;
    documentNumber =
      resolvedDivision === BusinessDivision.CCTV_SECURITY
        ? formatCctvWorksContractNumber(seq, now)
        : resolvedDivision === BusinessDivision.ELECTRICAL
          ? formatElectricalWorksContractNumber(seq, now)
          : formatWorksContractNumber(seq, now);
  } else {
    documentNumber = await db.nextCode(`STUDIO_${entry.typeCode}`, entry.idPrefix);
  }
  const status = data.issueImmediately ? 'ISSUED' : 'DRAFT';

  const doc = {
    documentNumber,
    templateType: data.templateType,
    category: entry.category,
    typeCode: entry.typeCode,
    group: entry.group,
    division: resolvedDivision,
    title: data.title.trim(),
    referenceCode: data.referenceCode?.trim() || undefined,
    ...(customerOid ? { customerId: customerOid } : {}),
    ...(projectOid ? { projectId: projectOid } : {}),
    ...(data.technicianId && toObjectId(data.technicianId)
      ? { technicianId: toObjectId(data.technicianId) }
      : {}),
    partySnapshot,
    ...(projectSnapshot ? { projectSnapshot } : {}),
    fieldValues: data.fieldValues,
    ...(data.contractData ? { contractData: data.contractData } : {}),
    items: pricing.items,
    discountPercent: pricing.discountPercent,
    gstRatePercent: pricing.gstRatePercent,
    supplyType: pricing.supplyType,
    placeOfSupply: data.placeOfSupply?.trim() || undefined,
    otherCharges: pricing.otherCharges,
    applyRoundOff: data.applyRoundOff,
    pricing,
    issueDate: data.issueDate ? new Date(data.issueDate) : now,
    ...(data.dueDate ? { dueDate: new Date(data.dueDate) } : {}),
    ...(data.validUntil ? { validUntil: new Date(data.validUntil) } : {}),
    paymentTerms: data.paymentTerms?.trim() || undefined,
    terms: data.terms && data.terms.length > 0 ? data.terms : templateConfig.defaultTerms,
    internalNotes: sanitizePublicNotes(data.internalNotes),
    status,
    revisionNumber: 1,
    history: [
      {
        action: status === 'ISSUED' ? 'CREATED_AND_ISSUED' : 'CREATED_DRAFT',
        actorId: user.userId,
        actorName: user.fullName,
        at: now,
      },
    ],
    shareHistory: [],
    createdBy: toObjectId(user.userId),
    createdAt: now,
    updatedAt: now,
  };

  const inserted = await db.insertOne(COLLECTIONS.STUDIO_DOCUMENTS, doc);
  await recordAuditLog(db, {
    actorUserId: user.userId,
    actorRole: user.role,
    action: 'STUDIO_DOCUMENT_CREATED',
    entityType: 'StudioDocument',
    entityId: String(inserted.insertedId),
    afterState: {
      documentNumber,
      templateType: data.templateType,
      division: resolvedDivision,
      status,
    },
  });

  return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
});

documentStudioRoutes.patch('/document-studio/documents/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!existing) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(existing.templateType));
  if (entry && !hasPermission(user, entry.requiredWritePermission)) {
    return fail(c, 403, 'Insufficient permissions to edit this document', 'ForbiddenException');
  }
  const divErr = assertWorkerDivisionAccess(user, existing.division as string | undefined);
  if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

  if (existing.status !== 'DRAFT') {
    return fail(
      c,
      400,
      `Only DRAFT documents can be edited in place (current status: ${String(existing.status)}). Use Revise instead.`,
      'BadRequestException',
    );
  }

  const rawBody = await c.req.json().catch(() => null);
  const parsed = createStudioDocumentSchema.partial().safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid update payload', 'BadRequestException');
  }
  const data = parsed.data;
  const items = data.items || (existing.items as Array<z.infer<typeof lineItemSchema>>) || [];
  const discountPercent =
    data.discountPercent !== undefined
      ? data.discountPercent
      : Number(existing.discountPercent ?? 0);
  const gstRatePercent =
    entry && !entry.supportsTax
      ? 0
      : data.gstRatePercent !== undefined
        ? data.gstRatePercent
        : Number(existing.gstRatePercent ?? 0);
  const supplyType = (data.supplyType || existing.supplyType || GstSupplyType.INTRA_STATE) as GstSupplyType;
  const otherCharges =
    data.otherCharges !== undefined ? data.otherCharges : Number(existing.otherCharges ?? 0);
  const applyRoundOff =
    data.applyRoundOff !== undefined ? data.applyRoundOff : existing.applyRoundOff !== false;

  const pricing = computeDocumentPricing({
    items,
    discountPercent,
    gstRatePercent,
    supplyType,
    otherCharges,
    applyRoundOff,
  });

  const now = new Date();
  const updated = await db.findOneAndUpdate<Record<string, unknown>>(
    COLLECTIONS.STUDIO_DOCUMENTS,
    { _id: oid },
    {
      $set: {
        ...(data.title ? { title: data.title.trim() } : {}),
        ...(data.referenceCode !== undefined ? { referenceCode: data.referenceCode.trim() } : {}),
        ...(data.partySnapshot ? { partySnapshot: data.partySnapshot } : {}),
        ...(data.fieldValues ? { fieldValues: data.fieldValues } : {}),
        ...(data.contractData ? { contractData: data.contractData } : {}),
        items: pricing.items,
        discountPercent: pricing.discountPercent,
        gstRatePercent: pricing.gstRatePercent,
        supplyType: pricing.supplyType,
        otherCharges: pricing.otherCharges,
        applyRoundOff,
        pricing,
        ...(data.placeOfSupply !== undefined ? { placeOfSupply: data.placeOfSupply } : {}),
        ...(data.paymentTerms !== undefined ? { paymentTerms: data.paymentTerms } : {}),
        ...(data.terms ? { terms: data.terms } : {}),
        ...(data.internalNotes !== undefined
          ? { internalNotes: sanitizePublicNotes(data.internalNotes) }
          : {}),
        updatedAt: now,
      },
      $push: {
        history: {
          action: 'EDITED_DRAFT',
          actorId: user.userId,
          actorName: user.fullName,
          at: now,
        },
      },
    },
  );

  return ok(c, serializeDoc(updated || existing));
});

documentStudioRoutes.post('/document-studio/documents/:id/duplicate', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const src = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!src) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(src.templateType));
  if (!entry || !hasPermission(user, entry.requiredWritePermission)) {
    return fail(c, 403, 'Insufficient permissions to duplicate this document', 'ForbiddenException');
  }
  const divErr = assertWorkerDivisionAccess(user, src.division as string | undefined);
  if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

  const documentNumber = await db.nextCode(`STUDIO_${entry.typeCode}`, entry.idPrefix);
  const now = new Date();
  const { _id: _omit, history: _h, shareHistory: _s, ...cloneFields } = src;
  const copyDoc = {
    ...cloneFields,
    documentNumber,
    title: `${String(src.title || entry.label)} (Copy)`,
    status: 'DRAFT',
    revisionNumber: 1,
    duplicatedFromId: oid,
    issueDate: now,
    history: [
      {
        action: 'DUPLICATED_FROM',
        actorId: user.userId,
        actorName: user.fullName,
        sourceDocumentNumber: src.documentNumber,
        at: now,
      },
    ],
    shareHistory: [],
    createdBy: toObjectId(user.userId),
    createdAt: now,
    updatedAt: now,
  };
  const ins = await db.insertOne(COLLECTIONS.STUDIO_DOCUMENTS, copyDoc);
  return ok(c, serializeDoc({ _id: ins.insertedId, ...copyDoc }), 201);
});

documentStudioRoutes.post('/document-studio/documents/:id/revise', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const src = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!src) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(src.templateType));
  if (!entry || !hasPermission(user, entry.requiredWritePermission)) {
    return fail(c, 403, 'Insufficient permissions to revise this document', 'ForbiddenException');
  }
  const divErr = assertWorkerDivisionAccess(user, src.division as string | undefined);
  if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

  const nextRev = Number(src.revisionNumber || 1) + 1;
  const baseNo = String(src.documentNumber).replace(/-REV\d+$/, '');
  const documentNumber = `${baseNo}-REV${nextRev}`;
  const now = new Date();
  const { _id: _omit, history: _h, shareHistory: _s, ...cloneFields } = src;
  const revisedDoc = {
    ...cloneFields,
    documentNumber,
    status: 'DRAFT',
    revisionNumber: nextRev,
    parentDocumentId: oid,
    issueDate: now,
    history: [
      {
        action: `CREATED_REVISION_${nextRev}`,
        actorId: user.userId,
        actorName: user.fullName,
        parentDocumentNumber: src.documentNumber,
        at: now,
      },
    ],
    shareHistory: [],
    createdBy: toObjectId(user.userId),
    createdAt: now,
    updatedAt: now,
  };
  const ins = await db.insertOne(COLLECTIONS.STUDIO_DOCUMENTS, revisedDoc);
  await recordAuditLog(db, {
    actorUserId: user.userId,
    actorRole: user.role,
    action: 'STUDIO_DOCUMENT_REVISED',
    entityType: 'StudioDocument',
    entityId: String(ins.insertedId),
    afterState: { parentId: String(oid), documentNumber, revisionNumber: nextRev },
  });

  return ok(c, serializeDoc({ _id: ins.insertedId, ...revisedDoc }), 201);
});

documentStudioRoutes.post('/document-studio/documents/:id/approve', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const src = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!src) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(src.templateType));
  if (!entry || !hasAnyPermission(user, [entry.requiredWritePermission, 'templates.manage'])) {
    return fail(c, 403, 'Insufficient permissions to approve this document', 'ForbiddenException');
  }
  if (src.status === 'CANCELLED') {
    return fail(c, 400, 'Cancelled document cannot be approved', 'BadRequestException');
  }

  const now = new Date();
  const updated = await db.findOneAndUpdate<Record<string, unknown>>(
    COLLECTIONS.STUDIO_DOCUMENTS,
    { _id: oid },
    {
      $set: {
        status: 'APPROVED',
        approvedBy: toObjectId(user.userId),
        approvedByName: user.fullName,
        approvedAt: now,
        updatedAt: now,
      },
      $push: {
        history: {
          action: 'APPROVED',
          actorId: user.userId,
          actorName: user.fullName,
          at: now,
        },
      },
    },
  );

  await recordAuditLog(db, {
    actorUserId: user.userId,
    actorRole: user.role,
    action: 'STUDIO_DOCUMENT_APPROVED',
    entityType: 'StudioDocument',
    entityId: String(oid),
    afterState: { documentNumber: src.documentNumber, templateType: src.templateType },
  });

  return ok(c, serializeDoc(updated || src));
});

documentStudioRoutes.post('/document-studio/documents/:id/cancel', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const rawBody = await c.req.json().catch(() => null);
  const parsed = cancelSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, parsed.error.issues[0]?.message || 'Cancellation reason required', 'BadRequestException');
  }

  const db = new WorkerDb(c.env);
  const src = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!src) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(src.templateType));
  if (!entry || !hasAnyPermission(user, [entry.requiredWritePermission, 'templates.manage'])) {
    return fail(c, 403, 'Insufficient permissions to cancel this document', 'ForbiddenException');
  }
  if (src.status === 'CANCELLED') {
    return fail(c, 400, 'Document is already cancelled', 'BadRequestException');
  }

  const now = new Date();
  const updated = await db.findOneAndUpdate<Record<string, unknown>>(
    COLLECTIONS.STUDIO_DOCUMENTS,
    { _id: oid },
    {
      $set: {
        status: 'CANCELLED',
        cancellationReason: parsed.data.reason.trim(),
        cancelledBy: toObjectId(user.userId),
        cancelledAt: now,
        updatedAt: now,
      },
      $push: {
        history: {
          action: 'CANCELLED',
          reason: parsed.data.reason.trim(),
          actorId: user.userId,
          actorName: user.fullName,
          at: now,
        },
      },
    },
  );

  await recordAuditLog(db, {
    actorUserId: user.userId,
    actorRole: user.role,
    action: 'STUDIO_DOCUMENT_CANCELLED',
    entityType: 'StudioDocument',
    entityId: String(oid),
    afterState: { documentNumber: src.documentNumber, reason: parsed.data.reason.trim() },
  });

  return ok(c, serializeDoc(updated || src));
});

documentStudioRoutes.post('/document-studio/documents/:id/share-log', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const rawBody = await c.req.json().catch(() => null);
  const parsed = shareLogSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid share channel', 'BadRequestException');
  }

  const db = new WorkerDb(c.env);
  const src = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!src) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(src.templateType));
  if (entry && !hasPermission(user, entry.requiredReadPermission)) {
    return fail(c, 403, 'Insufficient permissions to share this document', 'ForbiddenException');
  }

  const now = new Date();
  await db.updateOne(
    COLLECTIONS.STUDIO_DOCUMENTS,
    { _id: oid },
    {
      $push: {
        shareHistory: {
          channel: parsed.data.channel,
          recipient: parsed.data.recipient,
          sharedBy: user.fullName,
          sharedAt: now,
        },
      },
    },
  );

  await recordAuditLog(db, {
    actorUserId: user.userId,
    actorRole: user.role,
    action: 'STUDIO_DOCUMENT_SHARED',
    entityType: 'StudioDocument',
    entityId: String(oid),
    afterState: {
      documentNumber: src.documentNumber,
      channel: parsed.data.channel,
      recipient: parsed.data.recipient,
    },
  });

  const summaryText = `LIFTCRAFTWORKS ${String(src.title || entry?.label || 'Document')} (${String(src.documentNumber)})`;
  return ok(c, {
    logged: true,
    channel: parsed.data.channel,
    whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(summaryText)}`,
    mailtoUrl: `mailto:${encodeURIComponent(parsed.data.recipient || '')}?subject=${encodeURIComponent(summaryText)}&body=${encodeURIComponent(`${summaryText}\nPlease find attached the PDF exported from LIFTCRAFTWORKS CRM.`)}`,
  });
});

documentStudioRoutes.get('/document-studio/documents/:id/pdf', requireAuth, async (c) => {
  const user = c.get('user')!;
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Document not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const doc = await db.findOne<Record<string, unknown>>(COLLECTIONS.STUDIO_DOCUMENTS, {
    _id: oid,
  });
  if (!doc) return fail(c, 404, 'Document not found', 'NotFoundException');

  const entry = getCatalogEntryByType(String(doc.templateType));
  if (entry && !hasPermission(user, entry.requiredReadPermission)) {
    return fail(c, 403, 'Insufficient permissions to download this document', 'ForbiddenException');
  }
  const divErr = assertWorkerDivisionAccess(user, doc.division as string | undefined);
  if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

  const [templateConfig, company] = await Promise.all([
    resolveEffectiveTemplate(
      db,
      String(doc.templateType) as PdfTemplateType,
      doc.division as BusinessDivision | undefined,
    ),
    resolveCompanySnapshot(db),
  ]);

  const rawFields = (doc.fieldValues && typeof doc.fieldValues === 'object'
    ? doc.fieldValues
    : {}) as Record<string, unknown>;
  const customFields = templateConfig.optionalFields.map((def) => ({
    label: def.label,
    value: String(rawFields[def.key] ?? ''),
  }));

  const party = (doc.partySnapshot || {}) as Record<string, unknown>;
  const proj = (doc.projectSnapshot || {}) as Record<string, unknown>;

  const pdfBytes = await buildStudioDocumentPdfBytes({
    templateType: String(doc.templateType),
    division: typeof doc.division === 'string' ? doc.division : undefined,
    documentNumber: String(doc.documentNumber),
    documentTitle: String(doc.title || entry?.label || 'Document'),
    status: String(doc.status || 'DRAFT'),
    version: Number(doc.revisionNumber || 1),
    issueDate:
      doc.issueDate instanceof Date
        ? doc.issueDate.toISOString()
        : String(doc.issueDate || new Date().toISOString()),
    dueDate:
      doc.dueDate instanceof Date
        ? doc.dueDate.toISOString()
        : typeof doc.dueDate === 'string'
          ? doc.dueDate
          : undefined,
    validUntil:
      doc.validUntil instanceof Date
        ? doc.validUntil.toISOString()
        : typeof doc.validUntil === 'string'
          ? doc.validUntil
          : undefined,
    customer: {
      name: typeof party.name === 'string' ? party.name : undefined,
      companyName: typeof party.companyName === 'string' ? party.companyName : undefined,
      code: typeof party.code === 'string' ? party.code : undefined,
      phone: typeof party.phone === 'string' ? party.phone : undefined,
      email: typeof party.email === 'string' ? party.email : undefined,
      billingAddress: typeof party.billingAddress === 'string' ? party.billingAddress : undefined,
      siteAddress: typeof party.siteAddress === 'string' ? party.siteAddress : undefined,
      gstin: typeof party.gstin === 'string' ? party.gstin : undefined,
    },
    project: {
      projectCode: typeof proj.projectCode === 'string' ? proj.projectCode : undefined,
      projectName: typeof proj.projectName === 'string' ? proj.projectName : undefined,
      projectLocation: typeof proj.projectLocation === 'string' ? proj.projectLocation : undefined,
    },
    customFields,
    contractData:
      doc.contractData && typeof doc.contractData === 'object'
        ? (doc.contractData as Record<string, unknown>)
        : undefined,
    items: Array.isArray(doc.items) ? (doc.items as Array<Record<string, unknown>>).map((i) => ({
      description: String(i.description || 'Item'),
      hsnSac: typeof i.hsnSac === 'string' ? i.hsnSac : undefined,
      quantity: Number(i.quantity ?? 1) || 1,
      unit: typeof i.unit === 'string' ? i.unit : 'unit',
      unitPrice: Number(i.unitPrice ?? 0) || 0,
      discountPercent: Number(i.discountPercent ?? 0) || 0,
    })) : [],
    pricing: doc.pricing as ReturnType<typeof computeDocumentPricing> | undefined,
    placeOfSupply: typeof doc.placeOfSupply === 'string' ? doc.placeOfSupply : undefined,
    paymentTerms: typeof doc.paymentTerms === 'string' ? doc.paymentTerms : undefined,
    terms: Array.isArray(doc.terms) ? (doc.terms as string[]) : templateConfig.defaultTerms,
    company,
    templateConfig,
  });

  await recordAuditLog(db, {
    actorUserId: user.userId,
    actorRole: user.role,
    action: 'STUDIO_DOCUMENT_PDF_ACCESSED',
    entityType: 'StudioDocument',
    entityId: String(oid),
    afterState: { documentNumber: doc.documentNumber, inline: c.req.query('inline') === 'true' },
  });

  const inline = c.req.query('inline') === 'true';
  return pdfResponse(pdfBytes, `${String(doc.documentNumber)}.pdf`, inline);
});

import {
  AgreementStatus,
  AgreementType,
  BusinessDivision,
  GstSupplyType,
  LCW_ID_PREFIXES,
  PdfTemplateType,
  ProjectStatus,
  QuotationItemType,
  QuotationStatus,
  SiteSurveyStatus,
  WorkOrderStatus,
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
  requirePermissions,
} from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const siteSurveySchema = z.object({
  enquiryId: z.string().optional(),
  customerId: z.string().min(1),
  title: z.string().min(2).max(180),
  division: z.nativeEnum(BusinessDivision).default(BusinessDivision.LIFTS_ELEVATORS),
  siteAddress: z.string().min(3).max(400),
  googleMapsLink: z.string().max(400).optional(),
  surveyDate: z.string().optional(),
  floors: z.number().int().min(1).max(120).optional().default(4),
  stops: z.number().int().min(1).max(120).optional().default(4),
  capacityPersons: z.number().int().min(2).max(60).optional().default(6),
  shaftWidthMm: z.number().min(0).optional(),
  shaftDepthMm: z.number().min(0).optional(),
  pitDepthMm: z.number().min(0).optional(),
  headroomMm: z.number().min(0).optional(),
  powerSupply: z.string().max(100).optional().default('3 Phase, 415V, 50Hz'),
  machineRoomType: z.string().max(100).optional().default('MRL - Machine Room Less'),
  doorType: z.string().max(100).optional().default('Automatic Center Opening'),
  recommendations: z.string().max(1500).optional(),
  technicalNotes: z.string().max(1500).optional(),
});

const workOrderSchema = z.object({
  customerId: z.string().min(1),
  quotationId: z.string().optional(),
  agreementId: z.string().optional(),
  siteSurveyId: z.string().optional(),
  title: z.string().min(2).max(180),
  division: z.nativeEnum(BusinessDivision).default(BusinessDivision.LIFTS_ELEVATORS),
  siteAddress: z.string().max(400).optional(),
  googleMapsLink: z.string().max(400).optional(),
  scopeOfWork: z.string().max(2000).optional(),
  contractValue: z.number().min(0).optional().default(0),
  startDate: z.string().optional(),
  targetCompletionDate: z.string().optional(),
  supervisorId: z.string().optional(),
});

const PROJECT_DEFAULT_STAGES = [
  'Site Readiness & Survey Verified',
  'Material Dispatch & Shaft Prep',
  'Mechanical & Electrical Installation',
  'Testing, Commissioning & Calibration',
  'Supervisor Quality Approval',
  'Customer Sign-off & Handover',
];

function pdfResponse(bytes: Uint8Array, fileName: string, inline: boolean) {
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

export const pipelineRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

// ========================
// SITE SURVEYS
// ========================

pipelineRoutes.get(
  '/site-surveys',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    const status = c.req.query('status')?.trim();
    const division = c.req.query('division')?.trim();
    const customerId = c.req.query('customerId')?.trim();
    if (status) filter.status = status;
    if (customerId && toObjectId(customerId)) filter.customerId = toObjectId(customerId);
    const divCheck = applyWorkerDivisionFilter(filter, c.get('user'), division);
    if (!divCheck.ok) return fail(c, 403, divCheck.message, 'ForbiddenException');

    applySearchFilter(filter, searchRegex, ['surveyCode', 'title', 'siteAddress', 'status']);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.SITE_SURVEYS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.SITE_SURVEYS, filter),
    ]);

    const cids = Array.from(
      new Set(items.map((r) => r.customerId).filter(Boolean).map(String)),
    )
      .map(toObjectId)
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const custs = cids.length
      ? await db.find<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: { $in: cids } })
      : [];
    const custMap = new Map(
      custs.map((cu) => [
        String(cu._id),
        { _id: String(cu._id), customerCode: cu.customerCode, name: cu.name },
      ]),
    );

    return paginatedOk(c, items, total, page, limit, (doc) => ({
      ...serializeDoc(doc),
      customerId: custMap.get(String(doc.customerId)) || serializeDoc(doc).customerId,
    }));
  },
);

pipelineRoutes.post(
  '/site-surveys',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = siteSurveySchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid survey payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const divErr = assertWorkerDivisionAccess(c.get('user'), dto.division);
    if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

    const custOid = toObjectId(dto.customerId);
    if (!custOid) return fail(c, 400, 'Invalid customerId', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const cust = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: custOid });
    if (!cust) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const actor = c.get('user')!;
    const surveyCode = await db.nextCode('SURVEY', LCW_ID_PREFIXES.SITE_SURVEY);
    const now = new Date();
    const doc = {
      surveyCode,
      customerId: custOid,
      ...(dto.enquiryId && toObjectId(dto.enquiryId)
        ? { enquiryId: toObjectId(dto.enquiryId) }
        : {}),
      title: dto.title.trim(),
      division: dto.division,
      siteAddress: dto.siteAddress.trim(),
      ...(dto.googleMapsLink ? { googleMapsLink: dto.googleMapsLink.trim() } : {}),
      surveyDate: dto.surveyDate ? new Date(dto.surveyDate) : now,
      floors: dto.floors,
      stops: dto.stops,
      capacityPersons: dto.capacityPersons,
      shaftWidthMm: dto.shaftWidthMm,
      shaftDepthMm: dto.shaftDepthMm,
      pitDepthMm: dto.pitDepthMm,
      headroomMm: dto.headroomMm,
      powerSupply: dto.powerSupply,
      machineRoomType: dto.machineRoomType,
      doorType: dto.doorType,
      recommendations: dto.recommendations?.trim(),
      technicalNotes: dto.technicalNotes?.trim(),
      status: SiteSurveyStatus.COMPLETED,
      surveyedBy: toObjectId(actor.userId),
      surveyedByName: actor.fullName,
      createdAt: now,
      updatedAt: now,
    };

    const ins = await db.insertOne(COLLECTIONS.SITE_SURVEYS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SITE_SURVEY_CREATED',
      entityType: 'SiteSurvey',
      entityId: String(ins.insertedId),
      afterState: { surveyCode, customerId: dto.customerId, division: dto.division },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

pipelineRoutes.post(
  '/site-surveys/:id/approve',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Site survey not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const src = await db.findOne<Record<string, unknown>>(COLLECTIONS.SITE_SURVEYS, { _id: oid });
    if (!src) return fail(c, 404, 'Site survey not found', 'NotFoundException');
    const actor = c.get('user')!;
    const now = new Date();
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.SITE_SURVEYS,
      { _id: oid },
      { $set: { status: SiteSurveyStatus.APPROVED, approvedBy: toObjectId(actor.userId), approvedAt: now, updatedAt: now } },
    );
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SITE_SURVEY_APPROVED',
      entityType: 'SiteSurvey',
      entityId: String(oid),
      afterState: { surveyCode: src.surveyCode },
    });
    return ok(c, serializeDoc(updated || src));
  },
);

pipelineRoutes.post(
  '/site-surveys/:id/convert-to-quotation',
  requireAuth,
  requirePermissions('quotations.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Site survey not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const survey = await db.findOne<Record<string, unknown>>(COLLECTIONS.SITE_SURVEYS, { _id: oid });
    if (!survey) return fail(c, 404, 'Site survey not found', 'NotFoundException');

    const actor = c.get('user')!;
    const now = new Date();
    const quotationCode = await db.nextCode('QUO', LCW_ID_PREFIXES.QUOTATION);
    const floors = Number(survey.floors || 4);
    const persons = Number(survey.capacityPersons || 6);

    const quotationDoc = {
      quotationCode,
      customerId: survey.customerId,
      siteSurveyId: oid,
      title: String(survey.title || 'Survey Proposal'),
      projectLocation: String(survey.siteAddress || ''),
      division: survey.division || BusinessDivision.LIFTS_ELEVATORS,
      status: QuotationStatus.DRAFT,
      isDraft: true,
      version: 1,
      supplyType: GstSupplyType.INTRA_STATE,
      gstRatePercent: 18,
      discountPercent: 0,
      otherCharges: 0,
      applyRoundOff: true,
      subtotal: 0,
      taxableAmount: 0,
      gstAmount: 0,
      grandTotal: 0,
      items: [
        {
          itemType: QuotationItemType.SERVICE,
          description: `Supply & Installation (${survey.division === BusinessDivision.LIFTS_ELEVATORS ? `G+${Math.max(0, floors - 1)} ${persons} Persons` : String(survey.title)})`,
          hsnSac: '8428',
          quantity: 1,
          unit: 'Set',
          unitPrice: 0,
          discountPercent: 0,
          lineTotal: 0,
        },
      ],
      elevatorSpecs: {
        elevatorType: 'Passenger Elevator',
        floors: `G + ${Math.max(0, floors - 1)}`,
        stops: Number(survey.stops || floors),
        openings: Number(survey.stops || floors),
        capacity: `${persons} Persons`,
        persons,
        ratedLoadKg: persons * 68,
        speed: '1.0 m/s',
        driveSystem: 'Gearless Traction (VVVF)',
        machineRoomType: String(survey.machineRoomType || 'MRL'),
        doorType: String(survey.doorType || 'Automatic Center Opening'),
        cabinMaterial: 'SS 304 Hairline Finish',
        powerSupply: String(survey.powerSupply || '3 Phase, 415V, 50Hz'),
      },
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    const qIns = await db.insertOne(COLLECTIONS.QUOTATIONS, quotationDoc);
    await db.updateOne(
      COLLECTIONS.SITE_SURVEYS,
      { _id: oid },
      {
        $set: {
          status: SiteSurveyStatus.CONVERTED_TO_QUOTATION,
          quotationId: qIns.insertedId,
          updatedAt: now,
        },
      },
    );

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SITE_SURVEY_CONVERTED_TO_QUOTATION',
      entityType: 'SiteSurvey',
      entityId: String(oid),
      afterState: { quotationId: String(qIns.insertedId), quotationCode },
    });

    return ok(c, {
      quotation: serializeDoc({ _id: qIns.insertedId, ...quotationDoc }),
      surveyId: String(oid),
    }, 201);
  },
);

pipelineRoutes.get(
  '/site-surveys/:id/pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Site survey not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const survey = await db.findOne<Record<string, unknown>>(COLLECTIONS.SITE_SURVEYS, { _id: oid });
    if (!survey) return fail(c, 404, 'Site survey not found', 'NotFoundException');

    const cust = survey.customerId
      ? await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: survey.customerId })
      : null;

    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.SITE_SURVEY_REPORT,
      division: String(survey.division || BusinessDivision.LIFTS_ELEVATORS),
      documentNumber: String(survey.surveyCode),
      documentTitle: 'SITE SURVEY TECHNICAL REPORT',
      status: String(survey.status || 'COMPLETED'),
      issueDate:
        survey.surveyDate instanceof Date
          ? survey.surveyDate.toISOString()
          : new Date().toISOString(),
      customer: {
        name: cust ? String(cust.name) : 'Customer',
        code: cust ? String(cust.customerCode) : undefined,
        phone: cust ? String(cust.primaryMobile) : undefined,
        siteAddress: String(survey.siteAddress || ''),
      },
      customFields: [
        { label: 'Site Address', value: String(survey.siteAddress || '-') },
        { label: 'Google Maps Link', value: String(survey.googleMapsLink || '-') },
        { label: 'Floors / Stops', value: `${survey.floors || '-'} / ${survey.stops || '-'}` },
        { label: 'Capacity (Persons)', value: String(survey.capacityPersons || '-') },
        { label: 'Shaft Size (W x D mm)', value: `${survey.shaftWidthMm || '-'} x ${survey.shaftDepthMm || '-'}` },
        { label: 'Pit / Headroom (mm)', value: `${survey.pitDepthMm || '-'} / ${survey.headroomMm || '-'}` },
        { label: 'Machine Room / Door', value: `${survey.machineRoomType || '-'} / ${survey.doorType || '-'}` },
        { label: 'Power Supply', value: String(survey.powerSupply || '-') },
        { label: 'Recommendations', value: String(survey.recommendations || '-') },
      ],
    });
    return pdfResponse(bytes, `${String(survey.surveyCode)}.pdf`, c.req.query('inline') === 'true');
  },
);

// ========================
// QUOTATION -> AGREEMENT QUICK CONVERSION
// ========================

pipelineRoutes.post(
  '/quotations/:id/convert-to-agreement',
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
    const agreementCode = await db.nextCode('AGR', LCW_ID_PREFIXES.AGREEMENT);
    const agrDoc = {
      agreementCode,
      customerId: q.customerId,
      quotationId: oid,
      projectId: q.projectId,
      agreementType: AgreementType.PROJECT,
      title: `Project Agreement — ${String(q.title || q.quotationCode)}`,
      division: q.division || BusinessDivision.LIFTS_ELEVATORS,
      status: AgreementStatus.DRAFT,
      totalValue: Number(q.grandTotal || 0),
      contractValue: Number(q.grandTotal || 0),
      items: Array.isArray(q.items) ? q.items : [],
      termsAndConditions: Array.isArray(q.termsAndConditions) ? q.termsAndConditions : [],
      paymentMilestones: Array.isArray(q.paymentMilestones) ? q.paymentMilestones : [],
      agreementDate: now,
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.AGREEMENTS, agrDoc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'QUOTATION_CONVERTED_TO_AGREEMENT',
      entityType: 'Agreement',
      entityId: String(ins.insertedId),
      afterState: { agreementCode, quotationCode: q.quotationCode },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...agrDoc }), 201);
  },
);

// ========================
// WORK ORDERS
// ========================

pipelineRoutes.get(
  '/work-orders',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    const status = c.req.query('status')?.trim();
    const division = c.req.query('division')?.trim();
    if (status) filter.status = status;
    const divCheck = applyWorkerDivisionFilter(filter, c.get('user'), division);
    if (!divCheck.ok) return fail(c, 403, divCheck.message, 'ForbiddenException');
    applySearchFilter(filter, searchRegex, ['workOrderCode', 'title', 'status', 'division']);

    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.WORK_ORDERS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.WORK_ORDERS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

pipelineRoutes.post(
  '/work-orders',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = workOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid work order payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const divErr = assertWorkerDivisionAccess(c.get('user'), dto.division);
    if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

    const custOid = toObjectId(dto.customerId);
    if (!custOid) return fail(c, 400, 'Invalid customerId', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const cust = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: custOid });
    if (!cust) return fail(c, 404, 'Customer not found', 'NotFoundException');

    let contractValue = dto.contractValue;
    let siteAddress = dto.siteAddress;
    if (dto.quotationId && toObjectId(dto.quotationId)) {
      const q = await db.findOne<Record<string, unknown>>(COLLECTIONS.QUOTATIONS, {
        _id: toObjectId(dto.quotationId),
      });
      if (q) {
        if (!contractValue) contractValue = Number(q.grandTotal || 0);
        if (!siteAddress && typeof q.projectLocation === 'string') {
          siteAddress = q.projectLocation;
        }
      }
    }

    const actor = c.get('user')!;
    const workOrderCode = await db.nextCode('WO', LCW_ID_PREFIXES.WORK_ORDER);
    const now = new Date();
    const doc = {
      workOrderCode,
      customerId: custOid,
      customerName: String(cust.name || ''),
      ...(dto.quotationId && toObjectId(dto.quotationId)
        ? { quotationId: toObjectId(dto.quotationId) }
        : {}),
      ...(dto.agreementId && toObjectId(dto.agreementId)
        ? { agreementId: toObjectId(dto.agreementId) }
        : {}),
      ...(dto.siteSurveyId && toObjectId(dto.siteSurveyId)
        ? { siteSurveyId: toObjectId(dto.siteSurveyId) }
        : {}),
      ...(dto.supervisorId && toObjectId(dto.supervisorId)
        ? { supervisorId: toObjectId(dto.supervisorId) }
        : {}),
      title: dto.title.trim(),
      division: dto.division,
      siteAddress: siteAddress || String(cust.billingAddress || ''),
      ...(dto.googleMapsLink ? { googleMapsLink: dto.googleMapsLink.trim() } : {}),
      scopeOfWork: dto.scopeOfWork?.trim(),
      contractValue,
      ...(dto.startDate ? { startDate: new Date(dto.startDate) } : {}),
      ...(dto.targetCompletionDate
        ? { targetCompletionDate: new Date(dto.targetCompletionDate) }
        : {}),
      status: WorkOrderStatus.DRAFT,
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    const ins = await db.insertOne(COLLECTIONS.WORK_ORDERS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'WORK_ORDER_CREATED',
      entityType: 'WorkOrder',
      entityId: String(ins.insertedId),
      afterState: { workOrderCode, contractValue },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

pipelineRoutes.post(
  '/work-orders/:id/issue',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Work order not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const wo = await db.findOne<Record<string, unknown>>(COLLECTIONS.WORK_ORDERS, { _id: oid });
    if (!wo) return fail(c, 404, 'Work order not found', 'NotFoundException');
    const now = new Date();
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.WORK_ORDERS,
      { _id: oid },
      { $set: { status: WorkOrderStatus.ISSUED, issuedAt: now, updatedAt: now } },
    );
    return ok(c, serializeDoc(updated || wo));
  },
);

pipelineRoutes.post(
  '/work-orders/:id/convert-to-project',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Work order not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const wo = await db.findOne<Record<string, unknown>>(COLLECTIONS.WORK_ORDERS, { _id: oid });
    if (!wo) return fail(c, 404, 'Work order not found', 'NotFoundException');

    if (wo.projectId) {
      const existingProj = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
        _id: wo.projectId,
      });
      if (existingProj) return ok(c, serializeDoc(existingProj));
    }

    const actor = c.get('user')!;
    const now = new Date();
    const projectCode = await db.nextCode('PRJ', LCW_ID_PREFIXES.PROJECT);
    const projDoc = {
      projectCode,
      customerId: wo.customerId,
      quotationId: wo.quotationId,
      agreementId: wo.agreementId,
      workOrderId: oid,
      supervisorId: wo.supervisorId,
      title: String(wo.title || 'Project Execution'),
      division: wo.division || BusinessDivision.LIFTS_ELEVATORS,
      status: wo.supervisorId ? ProjectStatus.ASSIGNED : ProjectStatus.PLANNED,
      budget: Number(wo.contractValue || 0),
      siteAddress: wo.siteAddress,
      googleMapsLink: wo.googleMapsLink,
      stages: PROJECT_DEFAULT_STAGES.map((name) => ({ name, status: 'PENDING' })),
      progressPercent: 0,
      documents: [],
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    const ins = await db.insertOne(COLLECTIONS.PROJECTS, projDoc);
    await db.updateOne(
      COLLECTIONS.WORK_ORDERS,
      { _id: oid },
      {
        $set: {
          status: WorkOrderStatus.ACTIVE,
          projectId: ins.insertedId,
          updatedAt: now,
        },
      },
    );

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'WORK_ORDER_CONVERTED_TO_PROJECT',
      entityType: 'Project',
      entityId: String(ins.insertedId),
      afterState: { projectCode, workOrderCode: wo.workOrderCode },
    });

    return ok(c, serializeDoc({ _id: ins.insertedId, ...projDoc }), 201);
  },
);

pipelineRoutes.get(
  '/work-orders/:id/pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Work order not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const wo = await db.findOne<Record<string, unknown>>(COLLECTIONS.WORK_ORDERS, { _id: oid });
    if (!wo) return fail(c, 404, 'Work order not found', 'NotFoundException');
    const cust = wo.customerId
      ? await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: wo.customerId })
      : null;

    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.WORK_ORDER,
      division: String(wo.division || BusinessDivision.LIFTS_ELEVATORS),
      documentNumber: String(wo.workOrderCode),
      documentTitle: 'WORK ORDER AUTHORIZATION',
      status: String(wo.status || 'DRAFT'),
      customer: {
        name: String(cust?.name || wo.customerName || 'Customer'),
        code: cust ? String(cust.customerCode) : undefined,
        phone: cust ? String(cust.primaryMobile) : undefined,
        siteAddress: typeof wo.siteAddress === 'string' ? wo.siteAddress : undefined,
      },
      customFields: [
        { label: 'Scope of Work', value: String(wo.scopeOfWork || wo.title || '-') },
        { label: 'Site Address', value: String(wo.siteAddress || '-') },
        { label: 'Contract Value (INR)', value: `Rs. ${Number(wo.contractValue || 0).toLocaleString('en-IN')}` },
      ],
    });
    return pdfResponse(bytes, `${String(wo.workOrderCode)}.pdf`, c.req.query('inline') === 'true');
  },
);

// ========================
// PROJECT 8-STATUS TRANSITIONS & HANDOVER / WARRANTY
// ========================

const PROJECT_TRANSITION_SCHEMA = z.object({
  status: z.nativeEnum(ProjectStatus),
  supervisorId: z.string().optional(),
  siteAddress: z.string().max(400).optional(),
  googleMapsLink: z.string().max(400).optional(),
  stageName: z.string().max(120).optional(),
  stageStatus: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']).optional(),
  remarks: z.string().max(600).optional(),
  warrantyMonths: z.number().int().min(0).max(120).optional(),
});

pipelineRoutes.post(
  '/projects/:id/transition',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Project not found', 'NotFoundException');
    const raw = await c.req.json().catch(() => null);
    const parsed = PROJECT_TRANSITION_SCHEMA.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid transition payload', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const proj = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, { _id: oid });
    if (!proj) return fail(c, 404, 'Project not found', 'NotFoundException');
    const divErr = assertWorkerDivisionAccess(c.get('user'), proj.division as string | undefined);
    if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

    const actor = c.get('user')!;
    const now = new Date();
    const dto = parsed.data;
    const stages = Array.isArray(proj.stages) && proj.stages.length > 0
      ? (proj.stages as Array<Record<string, unknown>>)
      : PROJECT_DEFAULT_STAGES.map((name) => ({ name, status: 'PENDING' }));

    if (dto.stageName && dto.stageStatus) {
      const idx = stages.findIndex((s) => s.name === dto.stageName);
      if (idx >= 0) {
        stages[idx] = {
          ...stages[idx],
          status: dto.stageStatus,
          ...(dto.stageStatus === 'COMPLETED' ? { completedAt: now, approvedBy: actor.fullName } : {}),
          ...(dto.remarks ? { remarks: dto.remarks } : {}),
        };
      }
    }

    const completedCount = stages.filter((s) => s.status === 'COMPLETED').length;
    const progressPercent =
      dto.status === ProjectStatus.COMPLETED || dto.status === ProjectStatus.HANDED_OVER
        ? 100
        : Math.round((completedCount / stages.length) * 100);

    const extra: Record<string, unknown> = {
      status: dto.status,
      stages,
      progressPercent,
      updatedAt: now,
    };
    if (dto.supervisorId && toObjectId(dto.supervisorId)) {
      extra.supervisorId = toObjectId(dto.supervisorId);
    }
    if (dto.siteAddress !== undefined) extra.siteAddress = dto.siteAddress;
    if (dto.googleMapsLink !== undefined) extra.googleMapsLink = dto.googleMapsLink;

    if (dto.status === ProjectStatus.COMPLETED && !proj.completedAt) {
      extra.completedAt = now;
    }
    if (dto.status === ProjectStatus.HANDED_OVER) {
      const warrantyMonths = Number(dto.warrantyMonths ?? proj.warrantyMonths ?? 12);
      const warrantyEnd = new Date(now);
      warrantyEnd.setMonth(warrantyEnd.getMonth() + warrantyMonths);
      extra.handoverDate = now;
      extra.warrantyMonths = warrantyMonths;
      extra.warrantyStartDate = now;
      extra.warrantyEndDate = warrantyEnd;
      if (!proj.handoverCertificateCode) {
        extra.handoverCertificateCode = await db.nextCode('PHC', LCW_ID_PREFIXES.HANDOVER_CERT);
      }
      if (!proj.warrantyCertificateCode) {
        extra.warrantyCertificateCode = await db.nextCode('WRC', LCW_ID_PREFIXES.WARRANTY_CERT);
      }
    }

    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.PROJECTS,
      { _id: oid },
      { $set: extra },
    );

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PROJECT_STATUS_TRANSITIONED',
      entityType: 'Project',
      entityId: String(oid),
      beforeState: { status: proj.status },
      afterState: { status: dto.status, progressPercent },
    });

    return ok(c, serializeDoc(updated || proj));
  },
);

pipelineRoutes.get(
  '/projects/:id/handover-pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Project not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const proj = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, { _id: oid });
    if (!proj) return fail(c, 404, 'Project not found', 'NotFoundException');
    const cust = proj.customerId
      ? await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, { _id: proj.customerId })
      : null;

    const kind = c.req.query('kind') === 'WARRANTY' ? 'WARRANTY' : 'HANDOVER';
    const bytes = await buildStudioDocumentPdfBytes({
      templateType:
        kind === 'WARRANTY'
          ? PdfTemplateType.WARRANTY_CERTIFICATE
          : PdfTemplateType.PROJECT_HANDOVER_CERTIFICATE,
      division: String(proj.division || BusinessDivision.LIFTS_ELEVATORS),
      documentNumber: String(
        kind === 'WARRANTY'
          ? proj.warrantyCertificateCode || `${proj.projectCode}-WR`
          : proj.handoverCertificateCode || `${proj.projectCode}-HO`,
      ),
      status: String(proj.status || 'HANDED_OVER'),
      customer: {
        name: cust ? String(cust.name) : 'Customer',
        code: cust ? String(cust.customerCode) : undefined,
        phone: cust ? String(cust.primaryMobile) : undefined,
        siteAddress: typeof proj.siteAddress === 'string' ? proj.siteAddress : undefined,
      },
      project: {
        projectCode: String(proj.projectCode),
        projectName: String(proj.title),
        projectLocation: typeof proj.siteAddress === 'string' ? proj.siteAddress : undefined,
      },
      customFields: [
        { label: 'Handover Date', value: proj.handoverDate ? new Date(String(proj.handoverDate)).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10) },
        { label: 'Warranty Coverage', value: `${Number(proj.warrantyMonths || 12)} Months from Handover` },
      ],
    });
    return pdfResponse(bytes, `${String(proj.projectCode)}-${kind.toLowerCase()}.pdf`, c.req.query('inline') === 'true');
  },
);

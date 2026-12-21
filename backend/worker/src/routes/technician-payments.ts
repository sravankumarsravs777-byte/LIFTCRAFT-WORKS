import {
  BusinessDivision,
  ExpenseCategory,
  LCW_ID_PREFIXES,
  PaymentMethod,
  PdfTemplateType,
  TechnicianPaymentStatus,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { signShortLivedToken, verifyShortLivedToken } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, getJwtAccessSecret, ok } from '../lib/http';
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
  requireVerifiedTechnician,
} from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const createTechPaymentSchema = z.object({
  technicianId: z.string().min(1),
  projectId: z.string().optional(),
  division: z.nativeEnum(BusinessDivision).optional(),
  assignedWork: z.string().min(2).max(400),
  completedWorkSummary: z.string().max(500).optional(),
  agreedAmount: z.number().min(0),
  advancePaid: z.number().min(0).optional().default(0),
  travelExpenses: z.number().min(0).optional().default(0),
  adjustments: z.number().optional().default(0),
  notes: z.string().max(600).optional(),
});

const markPaidSchema = z.object({
  paidAmount: z.number().positive(),
  paymentMethod: z.nativeEnum(PaymentMethod).default(PaymentMethod.BANK_TRANSFER),
  transactionRef: z.string().min(2).max(120),
  paidAt: z.string().optional(),
});

function computeTechPaymentTotals(row: {
  agreedAmount?: number;
  advancePaid?: number;
  travelExpenses?: number;
  adjustments?: number;
  paidAmount?: number;
}) {
  const grossPayable = roundMoney(
    Number(row.agreedAmount || 0) +
      Number(row.travelExpenses || 0) +
      Number(row.adjustments || 0),
  );
  const alreadyPaid = roundMoney(
    Number(row.advancePaid || 0) + Number(row.paidAmount || 0),
  );
  const pendingBalance = roundMoney(Math.max(0, grossPayable - alreadyPaid));
  return { grossPayable, pendingBalance };
}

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

export const technicianPaymentRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

// ========================
// CRM TECHNICIAN PAYMENTS
// ========================

technicianPaymentRoutes.get(
  '/finance/technician-payments',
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
    const status = c.req.query('approvalStatus')?.trim();
    const division = c.req.query('division')?.trim();
    const technicianId = c.req.query('technicianId')?.trim();
    const projectId = c.req.query('projectId')?.trim();
    if (status) filter.approvalStatus = status;
    if (technicianId && toObjectId(technicianId)) filter.technicianId = toObjectId(technicianId);
    if (projectId && toObjectId(projectId)) filter.projectId = toObjectId(projectId);
    const divCheck = applyWorkerDivisionFilter(filter, c.get('user'), division);
    if (!divCheck.ok) return fail(c, 403, divCheck.message, 'ForbiddenException');

    applySearchFilter(filter, searchRegex, ['paymentCode', 'slipCode', 'transactionRef', 'assignedWork']);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.TECHNICIAN_PAYMENTS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

technicianPaymentRoutes.post(
  '/finance/technician-payments',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = createTechPaymentSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid technician payment payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const techOid = toObjectId(dto.technicianId);
    if (!techOid) return fail(c, 400, 'Invalid technicianId', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const tech = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, { _id: techOid });
    if (!tech) return fail(c, 404, 'Technician not found', 'NotFoundException');

    let projectSnapshot: Record<string, unknown> = {};
    let resolvedDivision = dto.division || (tech.division as BusinessDivision) || BusinessDivision.LIFTS_ELEVATORS;
    if (dto.projectId && toObjectId(dto.projectId)) {
      const proj = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
        _id: toObjectId(dto.projectId),
      });
      if (proj) {
        resolvedDivision = (proj.division as BusinessDivision) || resolvedDivision;
        projectSnapshot = { projectCode: proj.projectCode, projectTitle: proj.title };
      }
    }
    const divErr = assertWorkerDivisionAccess(c.get('user'), resolvedDivision);
    if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

    const { grossPayable, pendingBalance } = computeTechPaymentTotals({
      agreedAmount: dto.agreedAmount,
      advancePaid: dto.advancePaid,
      travelExpenses: dto.travelExpenses,
      adjustments: dto.adjustments,
      paidAmount: 0,
    });

    const actor = c.get('user')!;
    const paymentCode = await db.nextCode('TPAY', LCW_ID_PREFIXES.TECHNICIAN_PAYMENT);
    const now = new Date();
    const doc = {
      paymentCode,
      technicianId: techOid,
      technicianCode: tech.technicianCode,
      technicianName: tech.fullName || `${String(tech.firstName || '')} ${String(tech.lastName || '')}`.trim(),
      ...(dto.projectId && toObjectId(dto.projectId)
        ? { projectId: toObjectId(dto.projectId) }
        : {}),
      ...projectSnapshot,
      division: resolvedDivision,
      assignedWork: dto.assignedWork.trim(),
      completedWorkSummary: dto.completedWorkSummary?.trim(),
      agreedAmount: roundMoney(dto.agreedAmount),
      advancePaid: roundMoney(dto.advancePaid),
      travelExpenses: roundMoney(dto.travelExpenses),
      adjustments: roundMoney(dto.adjustments),
      grossPayable,
      paidAmount: 0,
      pendingBalance,
      approvalStatus: TechnicianPaymentStatus.PENDING_SUPERVISOR,
      notes: dto.notes?.trim(),
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    const ins = await db.insertOne(COLLECTIONS.TECHNICIAN_PAYMENTS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PAYMENT_CREATED',
      entityType: 'TechnicianPayment',
      entityId: String(ins.insertedId),
      afterState: { paymentCode, technicianId: dto.technicianId, grossPayable },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

technicianPaymentRoutes.post(
  '/finance/technician-payments/:id/supervisor-approve',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Technician payment not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, { _id: oid });
    if (!rec) return fail(c, 404, 'Technician payment not found', 'NotFoundException');

    const actor = c.get('user')!;
    const now = new Date();
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.TECHNICIAN_PAYMENTS,
      { _id: oid },
      {
        $set: {
          approvalStatus: TechnicianPaymentStatus.PENDING_FINANCE,
          supervisorApprovedBy: actor.fullName,
          supervisorApprovedAt: now,
          updatedAt: now,
        },
      },
    );
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PAYMENT_SUPERVISOR_APPROVED',
      entityType: 'TechnicianPayment',
      entityId: String(oid),
      afterState: { paymentCode: rec.paymentCode },
    });
    return ok(c, serializeDoc(updated || rec));
  },
);

technicianPaymentRoutes.post(
  '/finance/technician-payments/:id/finance-approve',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Technician payment not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, { _id: oid });
    if (!rec) return fail(c, 404, 'Technician payment not found', 'NotFoundException');

    const actor = c.get('user')!;
    const now = new Date();
    const voucherCode =
      (rec.voucherCode as string | undefined) ||
      (await db.nextCode('TVCH', LCW_ID_PREFIXES.TECHNICIAN_VOUCHER));
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.TECHNICIAN_PAYMENTS,
      { _id: oid },
      {
        $set: {
          approvalStatus: TechnicianPaymentStatus.APPROVED,
          voucherCode,
          financeApprovedBy: actor.fullName,
          financeApprovedAt: now,
          updatedAt: now,
        },
      },
    );
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PAYMENT_FINANCE_APPROVED',
      entityType: 'TechnicianPayment',
      entityId: String(oid),
      afterState: { paymentCode: rec.paymentCode, voucherCode },
    });
    return ok(c, serializeDoc(updated || rec));
  },
);

technicianPaymentRoutes.post(
  '/finance/technician-payments/:id/mark-paid',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Technician payment not found', 'NotFoundException');
    const raw = await c.req.json().catch(() => null);
    const parsed = markPaidSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid payout payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const db = new WorkerDb(c.env);
    const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, { _id: oid });
    if (!rec) return fail(c, 404, 'Technician payment not found', 'NotFoundException');

    if (
      rec.approvalStatus !== TechnicianPaymentStatus.APPROVED &&
      rec.approvalStatus !== TechnicianPaymentStatus.PAID
    ) {
      return fail(c, 400, 'Finance approval required before payout', 'BadRequestException');
    }

    const dupRef = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, {
      transactionRef: dto.transactionRef.trim(),
      _id: { $ne: oid },
    });
    if (dupRef) {
      return fail(c, 409, `Duplicate payout transaction reference ${dto.transactionRef}`, 'ConflictException');
    }

    const newPaidTotal = roundMoney(Number(rec.paidAmount || 0) + dto.paidAmount);
    const { pendingBalance } = computeTechPaymentTotals({
      agreedAmount: Number(rec.agreedAmount || 0),
      advancePaid: Number(rec.advancePaid || 0),
      travelExpenses: Number(rec.travelExpenses || 0),
      adjustments: Number(rec.adjustments || 0),
      paidAmount: newPaidTotal,
    });

    const slipCode =
      (rec.slipCode as string | undefined) ||
      (await db.nextCode('TSLP', LCW_ID_PREFIXES.TECHNICIAN_PAYMENT_SLIP));
    const voucherCode =
      (rec.voucherCode as string | undefined) ||
      (await db.nextCode('TVCH', LCW_ID_PREFIXES.TECHNICIAN_VOUCHER));
    const now = new Date();
    const actor = c.get('user')!;
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.TECHNICIAN_PAYMENTS,
      { _id: oid },
      {
        $set: {
          paidAmount: newPaidTotal,
          pendingBalance,
          paymentMethod: dto.paymentMethod,
          transactionRef: dto.transactionRef.trim(),
          paidAt: dto.paidAt ? new Date(dto.paidAt) : now,
          slipCode,
          voucherCode,
          approvalStatus: TechnicianPaymentStatus.PAID,
          paidBy: actor.fullName,
          updatedAt: now,
        },
      },
    );

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PAYMENT_PAID',
      entityType: 'TechnicianPayment',
      entityId: String(oid),
      afterState: { slipCode, paidAmount: dto.paidAmount, transactionRef: dto.transactionRef },
    });
    return ok(c, serializeDoc(updated || rec));
  },
);

async function renderTechnicianSlipOrVoucherPdf(
  db: WorkerDb,
  rec: Record<string, unknown>,
  isVoucher: boolean,
): Promise<Uint8Array> {
  return buildStudioDocumentPdfBytes({
    templateType: isVoucher
      ? PdfTemplateType.TECHNICIAN_PAYMENT_VOUCHER
      : PdfTemplateType.TECHNICIAN_PAYMENT_SLIP,
    division: String(rec.division || BusinessDivision.LIFTS_ELEVATORS),
    documentNumber: String(
      isVoucher
        ? rec.voucherCode || rec.paymentCode
        : rec.slipCode || rec.paymentCode,
    ),
    documentTitle: isVoucher
      ? 'TECHNICIAN PAYMENT VOUCHER'
      : 'TECHNICIAN PAYMENT SLIP',
    status: String(rec.approvalStatus || 'APPROVED'),
    issueDate:
      rec.paidAt instanceof Date
        ? rec.paidAt.toISOString()
        : new Date().toISOString(),
    customer: {
      name: String(rec.technicianName || 'Technician'),
      code: typeof rec.technicianCode === 'string' ? rec.technicianCode : undefined,
    },
    project: {
      projectCode: typeof rec.projectCode === 'string' ? rec.projectCode : undefined,
      projectName: typeof rec.projectTitle === 'string' ? rec.projectTitle : undefined,
    },
    customFields: [
      { label: 'Assigned Work', value: String(rec.assignedWork || '-') },
      { label: 'Completed Work', value: String(rec.completedWorkSummary || 'In Progress / Verified') },
      { label: 'Payment Method', value: String(rec.paymentMethod || 'Pending') },
      { label: 'Transaction Ref', value: String(rec.transactionRef || '-') },
      { label: 'Pending Balance', value: `Rs. ${Number(rec.pendingBalance || 0).toLocaleString('en-IN')}` },
    ],
    items: [
      { description: 'Agreed Task Remuneration', quantity: 1, unitPrice: Number(rec.agreedAmount || 0) },
      ...(Number(rec.travelExpenses || 0) > 0
        ? [{ description: 'Approved Travel & Site Expenses', quantity: 1, unitPrice: Number(rec.travelExpenses) }]
        : []),
      ...(Number(rec.adjustments || 0) !== 0
        ? [{ description: 'Adjustments', quantity: 1, unitPrice: Number(rec.adjustments) }]
        : []),
    ],
    gstRatePercent: 0,
  });
}

technicianPaymentRoutes.get(
  '/finance/technician-payments/:id/slip-pdf',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Technician payment not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, { _id: oid });
    if (!rec) return fail(c, 404, 'Technician payment not found', 'NotFoundException');
    const bytes = await renderTechnicianSlipOrVoucherPdf(db, rec, false);
    return pdfResponse(bytes, `${String(rec.slipCode || rec.paymentCode)}.pdf`, c.req.query('inline') === 'true');
  },
);

technicianPaymentRoutes.get(
  '/finance/technician-payments/:id/voucher-pdf',
  requireAuth,
  requirePermissions('finance.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Technician payment not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, { _id: oid });
    if (!rec) return fail(c, 404, 'Technician payment not found', 'NotFoundException');
    const bytes = await renderTechnicianSlipOrVoucherPdf(db, rec, true);
    return pdfResponse(bytes, `${String(rec.voucherCode || rec.paymentCode)}.pdf`, c.req.query('inline') === 'true');
  },
);

// ========================
// EXPENSE APPROVAL QUEUE
// ========================

technicianPaymentRoutes.post(
  '/finance/expenses/:id/supervisor-review',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Expense not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as { decision?: 'APPROVE' | 'REJECT'; reason?: string };
    const decision = body.decision === 'REJECT' ? 'REJECTED' : 'PENDING_FINANCE';
    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.EXPENSES,
      { _id: oid },
      {
        $set: {
          approvalStatus: decision,
          supervisorReviewedBy: actor.fullName,
          supervisorReviewedAt: new Date(),
          ...(body.reason ? { reviewReason: String(body.reason) } : {}),
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Expense not found', 'NotFoundException');
    return ok(c, serializeDoc(updated));
  },
);

technicianPaymentRoutes.post(
  '/finance/expenses/:id/finance-approve',
  requireAuth,
  requirePermissions('finance.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Expense not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as { decision?: 'APPROVE' | 'REJECT'; reason?: string };
    const decision = body.decision === 'REJECT' ? 'REJECTED' : 'APPROVED';
    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const voucherCode =
      decision === 'APPROVED'
        ? await db.nextCode('EXC', LCW_ID_PREFIXES.EXPENSE_CLAIM)
        : undefined;
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.EXPENSES,
      { _id: oid },
      {
        $set: {
          approvalStatus: decision,
          ...(voucherCode ? { voucherCode } : {}),
          financeApprovedBy: actor.fullName,
          financeApprovedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Expense not found', 'NotFoundException');
    return ok(c, serializeDoc(updated));
  },
);

// ========================
// TECHNICIAN APK SELF-ONLY PAYMENT SLIPS & EXPENSE CLAIMS
// Strictly zero customer billing, profit, or other technician exposure
// ========================

technicianPaymentRoutes.get(
  '/mobile/payment-slips',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const user = c.get('user')!;
    const techOid = toObjectId(user.technicianId || '');
    if (!techOid) return fail(c, 403, 'Technician account required', 'ForbiddenException');

    const db = new WorkerDb(c.env);
    const rows = await db.find<Record<string, unknown>>(
      COLLECTIONS.TECHNICIAN_PAYMENTS,
      {
        technicianId: techOid,
        approvalStatus: {
          $in: [TechnicianPaymentStatus.APPROVED, TechnicianPaymentStatus.PAID],
        },
      },
      { sort: { updatedAt: -1 }, limit: 100 },
    );

    // Explicit allowlist projection: never expose internal finance notes or company billing
    const safeItems = rows.map((r) => ({
      _id: String(r._id),
      paymentCode: r.paymentCode,
      slipCode: r.slipCode,
      projectCode: r.projectCode,
      projectTitle: r.projectTitle,
      division: r.division,
      assignedWork: r.assignedWork,
      completedWorkSummary: r.completedWorkSummary,
      agreedAmount: Number(r.agreedAmount || 0),
      advancePaid: Number(r.advancePaid || 0),
      travelExpenses: Number(r.travelExpenses || 0),
      adjustments: Number(r.adjustments || 0),
      paidAmount: Number(r.paidAmount || 0),
      pendingBalance: Number(r.pendingBalance || 0),
      paymentMethod: r.paymentMethod,
      paidAt: r.paidAt,
      transactionRef: r.transactionRef,
      approvalStatus: r.approvalStatus,
    }));
    return ok(c, { items: safeItems });
  },
);

technicianPaymentRoutes.get(
  '/mobile/payment-slips/:id/pdf',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const user = c.get('user')!;
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Payment slip not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, {
      _id: oid,
      technicianId: toObjectId(user.technicianId || ''),
    });
    if (!rec) {
      return fail(c, 404, 'Payment slip not found for your account', 'NotFoundException');
    }
    const bytes = await renderTechnicianSlipOrVoucherPdf(db, rec, false);
    return pdfResponse(bytes, `${String(rec.slipCode || rec.paymentCode)}.pdf`, false);
  },
);

technicianPaymentRoutes.post(
  '/mobile/payment-slips/:id/signed-url',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const user = c.get('user')!;
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Payment slip not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, {
      _id: oid,
      technicianId: toObjectId(user.technicianId || ''),
    });
    if (!rec) {
      return fail(c, 404, 'Payment slip not found for your account', 'NotFoundException');
    }

    const token = await signShortLivedToken(
      { slipId: String(oid), technicianId: String(user.technicianId) },
      getJwtAccessSecret(c.env),
      120,
    );
    return ok(c, {
      signedPath: `/api/v1/mobile/payment-slips/download/${token}`,
      expiresInSeconds: 120,
    });
  },
);

technicianPaymentRoutes.get('/mobile/payment-slips/download/:token', async (c) => {
  const token = c.req.param('token');
  const verified = await verifyShortLivedToken<{ slipId?: string; technicianId?: string }>(
    token,
    getJwtAccessSecret(c.env),
  );
  if (!verified?.slipId || !verified?.technicianId) {
    return fail(c, 401, 'Invalid or expired download link', 'UnauthorizedException');
  }
  const oid = toObjectId(verified.slipId);
  const techOid = toObjectId(verified.technicianId);
  if (!oid || !techOid) return fail(c, 404, 'Payment slip not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const rec = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, {
    _id: oid,
    technicianId: techOid,
  });
  if (!rec) return fail(c, 404, 'Payment slip not found', 'NotFoundException');
  const bytes = await renderTechnicianSlipOrVoucherPdf(db, rec, false);
  return pdfResponse(bytes, `${String(rec.slipCode || rec.paymentCode)}.pdf`, false);
});

technicianPaymentRoutes.get(
  '/mobile/expenses',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const user = c.get('user')!;
    const techOid = toObjectId(user.technicianId || '');
    if (!techOid) return fail(c, 403, 'Technician account required', 'ForbiddenException');
    const db = new WorkerDb(c.env);
    const rows = await db.find<Record<string, unknown>>(
      COLLECTIONS.EXPENSES,
      { submittedByTechnicianId: techOid },
      { sort: { createdAt: -1 }, limit: 100 },
    );
    return ok(c, { items: rows.map((r) => serializeDoc(r)) });
  },
);

technicianPaymentRoutes.post(
  '/mobile/expenses',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const user = c.get('user')!;
    const techOid = toObjectId(user.technicianId || '');
    if (!techOid) return fail(c, 403, 'Technician account required', 'ForbiddenException');

    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !body.title || Number(body.amount || 0) <= 0) {
      return fail(c, 400, 'Expense title and positive amount are required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const expenseCode = await db.nextCode('EXC', LCW_ID_PREFIXES.EXPENSE_CLAIM);
    const now = new Date();
    const doc = {
      expenseCode,
      title: String(body.title).trim(),
      category: (body.category as ExpenseCategory) || ExpenseCategory.TRAVEL,
      amount: roundMoney(Number(body.amount)),
      submittedByTechnicianId: techOid,
      submittedByName: user.fullName,
      ...(typeof body.projectId === 'string' && toObjectId(body.projectId)
        ? { projectId: toObjectId(body.projectId) }
        : {}),
      notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
      approvalStatus: 'PENDING_SUPERVISOR',
      expenseDate: body.expenseDate ? new Date(String(body.expenseDate)) : now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.EXPENSES, doc);
    await recordAuditLog(db, {
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'MOBILE_EXPENSE_SUBMITTED',
      entityType: 'Expense',
      entityId: String(ins.insertedId),
      afterState: { expenseCode, amount: doc.amount },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

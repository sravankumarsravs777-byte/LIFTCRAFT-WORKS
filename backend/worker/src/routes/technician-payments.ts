import { AssignmentStatus, UserType, VerificationStatus } from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { COLLECTIONS, toObjectId, WorkerDb } from '../lib/db';
import { sha256Hex } from '../lib/crypto';
import { fail, ok } from '../lib/http';
import { applySearchFilter, paginatedOk, parseWorkerPagination } from '../lib/pagination';
import { buildLcwPdfBytes, pdfBinaryResponse } from '../lib/pdf';
import { requireAuth, requirePermissions, requireVerifiedTechnician } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';
import type { MiddlewareHandler } from 'hono';

type Env = { Bindings: WorkerEnv; Variables: AppVariables };
type Doc = Record<string, unknown>;
const SLIPS = 'technicianPaymentSlips';
const ELIGIBLE = [AssignmentStatus.ACTIVE, AssignmentStatus.ACCEPTED, AssignmentStatus.COMPLETED, AssignmentStatus.REASSIGNED];
const issueSchema = z.object({
  requestId: z.string().uuid(),
  assignmentId: z.string().length(24),
  amount: z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentType: z.enum(['ADVANCE', 'MILESTONE', 'FINAL', 'EXTRA', 'REIMBURSEMENT']),
  method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER']),
  reference: z.string().trim().max(100).optional(),
  note: z.string().trim().max(300).optional(),
}).strict();
const voidSchema = z.object({ reason: z.string().trim().min(3).max(300) }).strict();

const crmOnly: MiddlewareHandler<Env> = async (c, next) => {
  if (c.get('user')?.userType !== UserType.CRM_STAFF) return fail(c, 403, 'CRM staff required', 'ForbiddenException');
  c.header('Cache-Control', 'private, no-store');
  await next();
};
const technicianOnly: MiddlewareHandler<Env> = async (c, next) => {
  const user = c.get('user');
  if (user?.userType !== UserType.TECHNICIAN || user.isTechnicianActive !== true || !user.technicianId || !toObjectId(user.technicianId)) {
    return fail(c, 403, 'Verified active technician required', 'ForbiddenException');
  }
  c.header('Cache-Control', 'private, no-store');
  await next();
};

function amountInPaise(val: string) {
  const [rupees, decimal = ''] = val.split('.');
  return Number(rupees) * 100 + Number(decimal.padEnd(2, '0'));
}
function validPaidDate(val: string) {
  const date = new Date(val + 'T00:00:00.000Z');
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === val && val <= today;
}
function publicSlip(row: Doc) {
  return {
    _id: String(row._id), slipCode: String(row.slipCode), projectCode: String(row.projectCode),
    projectTitle: String(row.projectTitle), jobCode: String(row.jobCode), jobTitle: String(row.jobTitle),
    technicianCode: String(row.technicianCode), technicianName: String(row.technicianName),
    amountPaise: Number(row.amountPaise), paidOn: String(row.paidOn), paymentType: String(row.paymentType),
    method: String(row.method), reference: String(row.reference || ''), note: String(row.note || ''),
    status: String(row.status), createdAt: row.createdAt,
    ...(row.status === 'VOIDED' ? { voidReason: String(row.voidReason || ''), voidedAt: row.voidedAt } : {}),
  };
}
function makePdf(row: Doc) {
  const p = publicSlip(row);
  return buildLcwPdfBytes({
    title: 'TECHNICIAN PROJECT PAYMENT SLIP', documentCode: p.slipCode,
    subtitle: 'LCW field operations - recorded project payment',
    lines: [
      'Technician: ' + p.technicianName + ' (' + p.technicianCode + ')',
      'Project: ' + p.projectCode + ' | ' + p.projectTitle,
      'Assigned job: ' + p.jobCode + ' | ' + p.jobTitle,
      'Payment date: ' + p.paidOn,
      'Payment type: ' + p.paymentType,
      'Amount recorded: INR ' + (p.amountPaise / 100).toFixed(2),
      'Method: ' + p.method,
      'Reference: ' + (p.reference || '-'),
      'Notes: ' + (p.note || '-'),
      'Record status: ' + p.status,
    ],
    footer: 'Issued by LCW CRM. This records a payment; it does not initiate funds transfer.',
  });
}

export const technicianPaymentRoutes = new Hono<Env>();

// Exact project code lookup. Bounded job/assignment reads are performed only on demand.
technicianPaymentRoutes.get('/finance/technician-payment-slips/assignments', requireAuth, crmOnly, requirePermissions('finance.write'), async c => {
  const code = c.req.query('projectCode')?.trim().toUpperCase();
  const jobCode = c.req.query('jobCode')?.trim().toUpperCase();
  if (!code || code.length > 80 || (jobCode && jobCode.length > 80)) return fail(c, 400, 'Enter a project code', 'BadRequestException');
  const db = new WorkerDb(c.env);
  const project = await db.findOne<Doc>(COLLECTIONS.PROJECTS, { projectCode: code });
  if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');
  const jobs = await db.find<Doc>(COLLECTIONS.JOBS, { projectId: project._id, ...(jobCode ? { jobCode } : {}) }, { limit: 101, projection: { _id: 1, jobCode: 1, title: 1 } });
  if (jobs.length > 100) return fail(c, 400, 'Enter the job code to narrow this project', 'BadRequestException');
  const assignments = jobs.length ? await db.find<Doc>(COLLECTIONS.ASSIGNMENTS, { jobId: { $in: jobs.map(j => j._id) }, status: { $in: ELIGIBLE } }, { limit: 201 }) : [];
  if (assignments.length > 200) return fail(c, 400, 'Enter the job code to narrow the assignment list', 'BadRequestException');
  const technicians = assignments.length ? await db.find<Doc>(COLLECTIONS.TECHNICIANS, { _id: { $in: assignments.map(a => a.technicianId) }, verificationStatus: VerificationStatus.VERIFIED, isActive: true }, { projection: { _id: 1, technicianCode: 1, firstName: 1, lastName: 1 } }) : [];
  const jm = new Map(jobs.map(j => [String(j._id), j]));
  const tm = new Map(technicians.map(t => [String(t._id), t]));
  return ok(c, {
    projectCode: String(project.projectCode), projectTitle: String(project.title),
    assignments: assignments.flatMap(a => {
      const j = jm.get(String(a.jobId)), t = tm.get(String(a.technicianId));
      return !j || !t ? [] : [{ assignmentId: String(a._id), jobCode: String(j.jobCode), jobTitle: String(j.title), technicianCode: String(t.technicianCode), technicianName: [t.firstName, t.lastName].filter(Boolean).join(' '), assignmentStatus: String(a.status) }];
    }),
  });
});

technicianPaymentRoutes.post('/finance/technician-payment-slips', requireAuth, crmOnly, requirePermissions('finance.write'), async c => {
  const parsed = issueSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return fail(c, 400, 'Valid assignment, amount, date, type and method required', 'BadRequestException');
  const dto = parsed.data;
  const amountPaise = amountInPaise(dto.amount);
  const assignmentId = toObjectId(dto.assignmentId);
  if (!assignmentId || amountPaise <= 0 || !validPaidDate(dto.paidOn)) return fail(c, 400, 'Amount must be positive and payment date valid (not future)', 'BadRequestException');
  const actor = c.get('user')!;
  const db = new WorkerDb(c.env);
  const id = toObjectId((await sha256Hex(actor.userId + ':' + dto.requestId)).slice(0, 24))!;
  const fingerprint = await sha256Hex(JSON.stringify({ ...dto, amount: amountPaise }));
  const previous = await db.findOne<Doc>(SLIPS, { _id: id });
  if (previous) {
    if (previous.issueFingerprint !== fingerprint) return fail(c, 409, 'Request already used; refresh before issuing another slip', 'ConflictException');
    return ok(c, publicSlip(previous));
  }
  const assignment = await db.findOne<Doc>(COLLECTIONS.ASSIGNMENTS, { _id: assignmentId, status: { $in: ELIGIBLE } });
  if (!assignment) return fail(c, 400, 'An eligible technician assignment is required', 'BadRequestException');
  const [job, technician] = await Promise.all([
    db.findOne<Doc>(COLLECTIONS.JOBS, { _id: assignment.jobId }),
    db.findOne<Doc>(COLLECTIONS.TECHNICIANS, { _id: assignment.technicianId, verificationStatus: VerificationStatus.VERIFIED, isActive: true }),
  ]);
  const project = job?.projectId ? await db.findOne<Doc>(COLLECTIONS.PROJECTS, { _id: job.projectId }) : null;
  if (!job || !project || !technician) return fail(c, 400, 'Assignment must belong to an existing project and active verified technician', 'BadRequestException');
  const doc: Doc = {
    _id: id, slipCode: 'LCW-TPS-' + String(id).toUpperCase(), issueFingerprint: fingerprint,
    assignmentId, technicianId: technician._id, projectId: project._id, jobId: job._id,
    projectCode: project.projectCode, projectTitle: project.title, jobCode: job.jobCode, jobTitle: job.title,
    technicianCode: technician.technicianCode, technicianName: [technician.firstName, technician.lastName].filter(Boolean).join(' '),
    amountPaise, paidOn: dto.paidOn, paymentType: dto.paymentType, method: dto.method,
    reference: dto.reference || '', note: dto.note || '', status: 'ISSUED',
    issuedBy: toObjectId(actor.userId), createdAt: new Date(),
  };
  // Immutable issuance with deterministic Mongo _id; retry cannot duplicate a slip.
  try { await db.insertOne(SLIPS, doc); }
  catch (error) {
    const existing = await db.findOne<Doc>(SLIPS, { _id: id });
    if (!existing) throw error;
    if (existing.issueFingerprint !== fingerprint) return fail(c, 409, 'Request already used', 'ConflictException');
    return ok(c, publicSlip(existing));
  }
  return ok(c, publicSlip(doc), 201);
});

technicianPaymentRoutes.get('/finance/technician-payment-slips', requireAuth, crmOnly, requirePermissions('finance.read'), async c => {
  const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, { defaultLimit: 20, allowedSortFields: ['createdAt', 'paidOn'] });
  const filter: Doc = {};
  applySearchFilter(filter, searchRegex, ['projectCode', 'jobCode', 'technicianCode', 'technicianName', 'slipCode']);
  const db = new WorkerDb(c.env);
  const [rows, total] = await Promise.all([db.find<Doc>(SLIPS, filter, { sort, skip, limit }), db.count(SLIPS, filter)]);
  return paginatedOk(c, rows, total, page, limit, publicSlip);
});

technicianPaymentRoutes.post('/finance/technician-payment-slips/:id/void', requireAuth, crmOnly, requirePermissions('finance.write'), async c => {
  const id = toObjectId(c.req.param('id'));
  const dto = voidSchema.safeParse(await c.req.json().catch(() => null));
  if (!id || !dto.success) return fail(c, 400, 'A valid slip and correction reason are required', 'BadRequestException');
  const row = await new WorkerDb(c.env).findOneAndUpdate<Doc>(SLIPS, { _id: id, status: 'ISSUED' }, { $set: { status: 'VOIDED', voidedAt: new Date(), voidedBy: toObjectId(c.get('user')!.userId), voidReason: dto.data.reason } });
  return row ? ok(c, publicSlip(row)) : fail(c, 404, 'Issued slip not found', 'NotFoundException');
});

technicianPaymentRoutes.get('/finance/technician-payment-slips/:id/pdf', requireAuth, crmOnly, requirePermissions('finance.read'), async c => {
  const id = toObjectId(c.req.param('id'));
  const row = id ? await new WorkerDb(c.env).findOne<Doc>(SLIPS, { _id: id, status: 'ISSUED' }) : null;
  return row ? pdfBinaryResponse(c, makePdf(row), String(row.slipCode) + '.pdf') : fail(c, 404, 'Issued slip not found', 'NotFoundException');
});

technicianPaymentRoutes.get('/technician/payment-slips', requireAuth, requireVerifiedTechnician(), technicianOnly, async c => {
  const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, { defaultLimit: 20, allowedSortFields: ['createdAt', 'paidOn'] });
  const filter: Doc = { technicianId: toObjectId(c.get('user')!.technicianId!) };
  applySearchFilter(filter, searchRegex, ['projectCode', 'projectTitle', 'jobCode', 'slipCode']);
  const db = new WorkerDb(c.env);
  const [rows, total] = await Promise.all([db.find<Doc>(SLIPS, filter, { sort, skip, limit }), db.count(SLIPS, filter)]);
  return paginatedOk(c, rows, total, page, limit, publicSlip);
});

// The authenticated mobile request returns one generated PDF; the Android document picker saves it locally.
technicianPaymentRoutes.get('/technician/payment-slips/:id/download', requireAuth, requireVerifiedTechnician(), technicianOnly, async c => {
  const id = toObjectId(c.req.param('id'));
  const row = id ? await new WorkerDb(c.env).findOne<Doc>(SLIPS, { _id: id, technicianId: toObjectId(c.get('user')!.technicianId!), status: 'ISSUED' }) : null;
  if (!row) return fail(c, 404, 'Issued slip not found', 'NotFoundException');
  const bytes = makePdf(row);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return ok(c, { filename: String(row.slipCode) + '.pdf', base64: btoa(binary) });
});

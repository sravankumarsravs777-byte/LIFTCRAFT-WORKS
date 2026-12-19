import {
  AssignmentStatus,
  AttendanceStatus,
  JobStatus,
  LCW_ID_PREFIXES,
  MaterialRequestStatus,
  MaterialStockReportStatus,
  NotificationType,
  ProgressStatus,
  SiteStatus,
  type SyncOperationInput,
  type SyncOperationResult,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { technicianDivisions } from '../lib/technician-department';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, HttpApiError, ok } from '../lib/http';
import { notifyCrmAdmins } from '../lib/notifications';
import { requireAuth, requireVerifiedTechnician } from '../middleware/auth';
import type { AppVariables, AuthenticatedWorkerUser, WorkerEnv } from '../types';

interface JobDoc {
  _id: unknown;
  jobCode: string;
  projectId: unknown;
  siteId: unknown;
  title: string;
  description?: string;
  division?: string;
  priority?: string;
  status: JobStatus;
  activeTechnicianIds?: unknown[];
  updatedAt?: Date | string;
  [key: string]: unknown;
}

const syncPushSchema = z.object({
  operations: z
    .array(
      z.object({
        operationId: z.string().trim().min(1).max(120),
        entityType: z.string().trim().min(1).max(60),
        deviceTimestamp: z.string().trim().optional(),
        payload: z.record(z.unknown()).default({}),
      }),
    )
    .max(50),
});

function mapProgressToJobStatus(progress: ProgressStatus): JobStatus | null {
  switch (progress) {
    case ProgressStatus.WORK_STARTED:
    case ProgressStatus.WORK_IN_PROGRESS:
      return JobStatus.IN_PROGRESS;
    case ProgressStatus.WORK_PAUSED:
      return JobStatus.PAUSED;
    case ProgressStatus.MATERIAL_REQUIRED:
    case ProgressStatus.MATERIAL_EXHAUSTED:
    case ProgressStatus.WAITING_FOR_MATERIAL:
      return JobStatus.WAITING_MATERIAL;
    case ProgressStatus.WORK_COMPLETED:
      return JobStatus.IN_PROGRESS;
    case ProgressStatus.FOLLOW_UP_REQUIRED:
      return JobStatus.FOLLOW_UP_REQUIRED;
    default:
      return null;
  }
}

async function loadAssignedJobOrThrow(
  db: WorkerDb,
  jobId: string,
  technicianId: string,
): Promise<JobDoc> {
  const jobOid = toObjectId(jobId);
  if (!jobOid) {
    throw new HttpApiError(404, 'Job not found', 'NotFoundException');
  }
  const job = await db.findOne<JobDoc>(COLLECTIONS.JOBS, { _id: jobOid });
  if (!job) {
    throw new HttpApiError(404, 'Job not found', 'NotFoundException');
  }
  const activeIds = (job.activeTechnicianIds || []).map((id) => String(id));
  if (!activeIds.includes(technicianId)) {
    throw new HttpApiError(
      403,
      'You are not actively assigned to this job',
      'ForbiddenException',
    );
  }
  return job;
}

async function populateJobsForMobile(
  db: WorkerDb,
  jobs: JobDoc[],
): Promise<Array<Record<string, unknown>>> {
  if (jobs.length === 0) return [];
  const siteIds = Array.from(
    new Set(jobs.map((j) => j.siteId).filter(Boolean).map((id) => String(id))),
  )
    .map(toObjectId)
    .filter((id): id is NonNullable<typeof id> => Boolean(id));
  const projectIds = Array.from(
    new Set(jobs.map((j) => j.projectId).filter(Boolean).map((id) => String(id))),
  )
    .map(toObjectId)
    .filter((id): id is NonNullable<typeof id> => Boolean(id));

  const [sites, projects] = await Promise.all([
    siteIds.length > 0
      ? db.find<Record<string, unknown>>(COLLECTIONS.SITES, { _id: { $in: siteIds } })
      : Promise.resolve([]),
    projectIds.length > 0
      ? db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
          _id: { $in: projectIds },
        })
      : Promise.resolve([]),
  ]);

  const siteMap = new Map(sites.map((s) => [String(s._id), serializeDoc(s)]));
  const projectMap = new Map(projects.map((p) => [String(p._id), serializeDoc(p)]));

  return jobs.map((job) => {
    const serialized = serializeDoc(job);
    const site = siteMap.get(String(job.siteId));
    const project = projectMap.get(String(job.projectId));
    return {
      ...serialized,
      siteId: site || serialized.siteId,
      projectId: project || serialized.projectId,
    };
  });
}

async function recordGpsEvent(
  db: WorkerDb,
  actor: AuthenticatedWorkerUser,
  dto: {
    operationId?: string;
    jobId: string;
    eventType: 'CHECK_IN' | 'CHECK_OUT' | 'GPS_FAILURE_REPORT';
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number;
    failureReason?: string;
    capturedAt?: string;
  },
) {
  if (dto.operationId) {
    const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.GPS_EVENTS, {
      operationId: dto.operationId,
    });
    if (existing) return existing;
  }

  const technicianId = actor.technicianId!;
  const job = await loadAssignedJobOrThrow(db, dto.jobId, technicianId);
  const now = dto.capturedAt && !Number.isNaN(new Date(dto.capturedAt).getTime())
    ? new Date(dto.capturedAt)
    : new Date();
  const doc = {
    ...(dto.operationId ? { operationId: dto.operationId } : {}),
    technicianId: toObjectId(technicianId),
    jobId: job._id,
    siteId: job.siteId,
    eventType: dto.eventType,
    ...(typeof dto.latitude === 'number' ? { latitude: dto.latitude } : {}),
    ...(typeof dto.longitude === 'number' ? { longitude: dto.longitude } : {}),
    ...(typeof dto.accuracyMeters === 'number'
      ? { accuracyMeters: dto.accuracyMeters }
      : {}),
    ...(dto.failureReason ? { failureReason: dto.failureReason } : {}),
    capturedAt: now,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const inserted = await db.insertOne(COLLECTIONS.GPS_EVENTS, doc);

  if (dto.eventType === 'CHECK_IN') {
    const dateKey = now.toISOString().slice(0, 10);
    const userOid = toObjectId(actor.userId);
    if (userOid) {
      await db.updateOne(
        COLLECTIONS.EMPLOYEE_ATTENDANCE,
        { userId: userOid, date: dateKey },
        {
          $set: {
            userId: userOid,
            technicianId: toObjectId(technicianId),
            date: dateKey,
            status: AttendanceStatus.PRESENT,
            checkInNote: `Field check-in for job ${job.jobCode}`,
            source: 'MOBILE_GPS',
            updatedAt: new Date(),
          },
          $setOnInsert: { createdAt: new Date() },
        },
        true,
      );
    }
  }

  return { _id: inserted.insertedId, ...doc };
}

async function respondToAssignment(
  db: WorkerDb,
  actor: AuthenticatedWorkerUser,
  jobId: string,
  dto: { decision: 'ACCEPT' | 'REJECT'; reason?: string },
) {
  const technicianId = actor.technicianId!;
  const techOid = toObjectId(technicianId)!;
  const job = await loadAssignedJobOrThrow(db, jobId, technicianId);
  if (job.status === JobStatus.COMPLETED || job.completionReviewStatus === 'PENDING') throw new HttpApiError(409, 'Job completed or awaiting review', 'ConflictException');

  const assignment = await db.findOne<Record<string, unknown>>(COLLECTIONS.ASSIGNMENTS, {
    jobId: job._id,
    technicianId: techOid,
    status: AssignmentStatus.ACTIVE,
  });

  if (dto.decision === 'ACCEPT') {
    if (assignment) {
      await db.updateOne(
        COLLECTIONS.ASSIGNMENTS,
        { _id: assignment._id },
        {
          $set: {
            responseStatus: 'ACCEPTED',
            respondedAt: new Date(),
            updatedAt: new Date(),
          },
        },
      );
    }
    if (job.status === JobStatus.OPEN || job.status === JobStatus.ASSIGNED) {
      await db.updateOne(
        COLLECTIONS.JOBS,
        { _id: job._id },
        { $set: { status: JobStatus.IN_PROGRESS, updatedAt: new Date() } },
      );
    }
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ASSIGNMENT_ACCEPTED',
      entityType: 'Job',
      entityId: String(job._id),
      afterState: { technicianId, jobCode: job.jobCode },
    });
    return {
      assignmentId: assignment ? String(assignment._id) : String(job._id),
      decision: 'ACCEPTED',
    };
  }

  const rejectionReason = dto.reason?.trim() || 'Technician declined assignment';
  if (assignment) {
    await db.updateOne(
      COLLECTIONS.ASSIGNMENTS,
      { _id: assignment._id },
      {
        $set: {
          status: AssignmentStatus.REJECTED,
          responseStatus: 'REJECTED',
          respondedAt: new Date(),
          endedAt: new Date(),
          rejectionReason,
          updatedAt: new Date(),
        },
      },
    );
  }
  const remaining = (job.activeTechnicianIds || []).filter(
    (id) => String(id) !== technicianId,
  );
  await db.updateOne(
    COLLECTIONS.JOBS,
    { _id: job._id },
    {
      $set: {
        activeTechnicianIds: remaining,
        ...(remaining.length === 0 && job.status === JobStatus.ASSIGNED
          ? { status: JobStatus.OPEN }
          : {}),
        updatedAt: new Date(),
      },
    },
  );
  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: 'ASSIGNMENT_REJECTED',
    entityType: 'Job',
    entityId: String(job._id),
    afterState: { technicianId, jobCode: job.jobCode, reason: rejectionReason },
  });
  await notifyCrmAdmins(db, {
    type: NotificationType.JOB_ASSIGNED,
    title: `Assignment Rejected (${job.jobCode})`,
    message: `Technician declined ${job.title}: ${rejectionReason}`,
    entityType: 'Job',
    entityId: String(job._id),
  });
  return {
    assignmentId: assignment ? String(assignment._id) : String(job._id),
    decision: 'REJECTED',
  };
}

async function recordMobileProgress(
  db: WorkerDb,
  actor: AuthenticatedWorkerUser,
  dto: {
    operationId?: string;
    jobId: string;
    progressStatus: ProgressStatus;
    notes?: string;
    photoKeys?: Array<{ storageKey: string; tag: 'SITE' | 'BEFORE' | 'AFTER' }>;
    gpsSnapshot?: {
      lat: number;
      lng: number;
      accuracyMeters?: number;
      capturedAt?: string;
    };
    recordedAt?: string;
  },
) {
  if (dto.operationId) {
    const existing = await db.findOne<Record<string, unknown>>(
      COLLECTIONS.MOBILE_PROGRESS,
      { operationId: dto.operationId },
    );
    if (existing) return existing;
  }

  const technicianId = actor.technicianId!;
  const techOid = toObjectId(technicianId)!;
  const job = await loadAssignedJobOrThrow(db, dto.jobId, technicianId);
  const now = new Date();
  const recordedAt =
    dto.recordedAt && !Number.isNaN(new Date(dto.recordedAt).getTime())
      ? new Date(dto.recordedAt)
      : now;

  if (job.status === JobStatus.COMPLETED || job.completionReviewStatus === 'PENDING') throw new HttpApiError(409, 'Job is completed or awaiting supervisor review', 'ConflictException');
  if (dto.progressStatus === ProgressStatus.WORK_COMPLETED) throw new HttpApiError(400, 'Submit a signed completion report instead', 'BadRequestException');
  const progressDoc = {
    ...(dto.operationId ? { operationId: dto.operationId } : {}),
    jobId: job._id,
    siteId: job.siteId,
    technicianId: techOid,
    progressStatus: dto.progressStatus,
    ...(dto.notes?.trim() ? { notes: dto.notes.trim() } : {}),
    photoKeys: dto.photoKeys || [],
    ...(dto.gpsSnapshot
      ? {
          gpsSnapshot: {
            lat: dto.gpsSnapshot.lat,
            lng: dto.gpsSnapshot.lng,
            ...(typeof dto.gpsSnapshot.accuracyMeters === 'number'
              ? { accuracyMeters: dto.gpsSnapshot.accuracyMeters }
              : {}),
            capturedAt: dto.gpsSnapshot.capturedAt
              ? new Date(dto.gpsSnapshot.capturedAt)
              : now,
          },
        }
      : {}),
    recordedAt,
    syncedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await db.insertOne(COLLECTIONS.MOBILE_PROGRESS, progressDoc);

  const mappedStatus = mapProgressToJobStatus(dto.progressStatus);
  if (mappedStatus) {
    await db.updateOne(
      COLLECTIONS.JOBS,
      { _id: job._id, status: { $ne: JobStatus.COMPLETED }, completionReviewStatus: { $ne: 'PENDING' } },
      { $set: { status: mappedStatus, updatedAt: now } },
    );
  }
  if (
    dto.progressStatus === ProgressStatus.WORK_STARTED ||
    dto.progressStatus === ProgressStatus.WORK_IN_PROGRESS
  ) {
    await db.updateOne(
      COLLECTIONS.SITES,
      { _id: job.siteId, status: SiteStatus.NOT_STARTED },
      { $set: { status: SiteStatus.ACTIVE, updatedAt: now } },
    );
  }

  await notifyCrmAdmins(db, {
    type: NotificationType.SITE_PROGRESS_UPDATE,
    title: `${job.jobCode}: ${dto.progressStatus}`,
    message: dto.notes?.trim() || `Technician updated job ${job.jobCode}.`,
    entityType: 'Job',
    entityId: String(job._id),
  });

  return { _id: inserted.insertedId, ...progressDoc };
}

async function submitMobileReport(
  db: WorkerDb,
  actor: AuthenticatedWorkerUser,
  dto: {
    operationId?: string;
    jobId: string;
    reportType:
      | 'PROGRESS_REPORT'
      | 'MAINTENANCE_CHECKLIST'
      | 'COMPLETION_REPORT'
      | 'ADDITIONAL_WORK_REQUEST';
    summary: string;
    checklistResponses?: Array<{
      itemId: string;
      label: string;
      passed: boolean;
      remarks?: string;
    }>;
    photoKeys?: string[];
    customerSignOffName?: string;
    customerSignOffMobile?: string;
    customerSignatureNote?: string;
    customerSignatureJson?: string;
    submittedAt?: string;
  },
) {
  if (dto.operationId) {
    const existing = await db.findOne<Record<string, unknown>>(COLLECTIONS.MOBILE_REPORTS, {
      operationId: dto.operationId, technicianId: toObjectId(actor.technicianId!), jobId: toObjectId(dto.jobId),
    });
    if (existing) return existing;
  }

  const technicianId = actor.technicianId!;
  const techOid = toObjectId(technicianId)!;
  const job = await loadAssignedJobOrThrow(db, dto.jobId, technicianId);
  const now = new Date();
  const submittedAt =
    dto.submittedAt && !Number.isNaN(new Date(dto.submittedAt).getTime())
      ? new Date(dto.submittedAt)
      : now;

  if (job.status === JobStatus.COMPLETED || job.completionReviewStatus === 'PENDING') throw new HttpApiError(409, 'Job is completed or awaiting supervisor review', 'ConflictException');
  if (dto.reportType === 'COMPLETION_REPORT') {
    let strokes: unknown;
    try { strokes = JSON.parse(dto.customerSignatureJson || 'null'); } catch { strokes = null; }
    if (!dto.customerSignOffName?.trim() || !dto.customerSignatureJson || dto.customerSignatureJson.length > 200000 || !Array.isArray(strokes) || !strokes.some((line) => Array.isArray(line) && line.length >= 2) || !strokes.every(line => Array.isArray(line) && line.every(point => point && typeof point.x === 'number' && typeof point.y === 'number' && Number.isFinite(point.x) && Number.isFinite(point.y) && Math.abs(point.x) <= 5000 && Math.abs(point.y) <= 5000))) {
      throw new HttpApiError(400, 'Customer name and touch signature required', 'BadRequestException');
    }
  }
  const reportDoc = {
    ...(dto.operationId ? { operationId: dto.operationId } : {}),
    jobId: job._id,
    siteId: job.siteId,
    technicianId: techOid,
    reportType: dto.reportType,
    summary: dto.summary.trim(),
    checklistResponses: dto.checklistResponses || [],
    photoKeys: dto.photoKeys || [],
    ...(dto.customerSignOffName?.trim()
      ? {
          customerSignOffName: dto.customerSignOffName.trim(),
          customerSignedAt: now,
        }
      : {}),
    ...(dto.customerSignOffMobile?.trim()
      ? { customerSignOffMobile: dto.customerSignOffMobile.trim() }
      : {}),
    ...(dto.customerSignatureNote?.trim()
      ? { customerSignatureNote: dto.customerSignatureNote.trim() }
      : {}),
    ...(dto.reportType === 'COMPLETION_REPORT' ? { customerSignatureJson: dto.customerSignatureJson, customerConfirmed: true } : {}),
    submittedAt,
    createdAt: now,
    updatedAt: now,
  };

  const inserted = await db.insertOne(COLLECTIONS.MOBILE_REPORTS, reportDoc);

  if (dto.reportType === 'COMPLETION_REPORT') {
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(COLLECTIONS.JOBS,
      { _id: job._id, status: { $ne: JobStatus.COMPLETED }, completionReviewStatus: { $ne: 'PENDING' } },
      { $set: { status: JobStatus.IN_PROGRESS, completionReviewStatus: 'PENDING', completionReportId: inserted.insertedId, updatedAt: now } });
    if (!updated) { await db.deleteOne(COLLECTIONS.MOBILE_REPORTS, { _id: inserted.insertedId }); throw new HttpApiError(409, 'Another completion report is already pending', 'ConflictException'); }
    await recordAuditLog(db, { actorUserId: actor.userId, actorRole: actor.role, action: 'CUSTOMER_SIGN_OFF_SUBMITTED', entityType: 'Job', entityId: String(job._id) });
  }

  return { _id: inserted.insertedId, ...reportDoc };
}

async function createMobileMaterialRequest(
  db: WorkerDb,
  actor: AuthenticatedWorkerUser,
  dto: {
    operationId?: string;
    jobId: string;
    materialId?: string;
    materialName: string;
    unit: string;
    requestedQty: number;
    stockStatusReported?: MaterialStockReportStatus;
    description?: string;
    photoKey?: string;
  },
) {
  if (dto.operationId) {
    const existing = await db.findOne<Record<string, unknown>>(
      COLLECTIONS.MATERIAL_REQUESTS,
      { operationId: dto.operationId },
    );
    if (existing) return existing;
  }

  const technicianId = actor.technicianId!;
  const techOid = toObjectId(technicianId)!;
  const job = await loadAssignedJobOrThrow(db, dto.jobId, technicianId);
  const requestCode = await db.nextCode('MAT', LCW_ID_PREFIXES.MATERIAL_REQUEST);
  const now = new Date();
  const matOid = dto.materialId ? toObjectId(dto.materialId) : null;

  const doc = {
    requestCode,
    ...(dto.operationId ? { operationId: dto.operationId } : {}),
    projectId: job.projectId,
    siteId: job.siteId,
    jobId: job._id,
    requestedByTechnicianId: techOid,
    stockStatusReported:
      dto.stockStatusReported || MaterialStockReportStatus.REQUIRED,
    ...(matOid ? { materialId: matOid } : {}),
    materialName: dto.materialName.trim() || 'Requested Material',
    unit: dto.unit.trim() || 'pcs',
    requestedQty: Math.max(1, Number(dto.requestedQty || 1)),
    approvedQty: 0,
    dispatchedQty: 0,
    receivedQty: 0,
    usedQty: 0,
    remainingQty: 0,
    ...(dto.description?.trim() ? { description: dto.description.trim() } : {}),
    ...(dto.photoKey ? { photoKey: dto.photoKey } : {}),
    workflowStatus: MaterialRequestStatus.REQUESTED,
    status: MaterialRequestStatus.REQUESTED,
    createdAt: now,
    updatedAt: now,
  };

  const inserted = await db.insertOne(COLLECTIONS.MATERIAL_REQUESTS, doc);
  await notifyCrmAdmins(db, {
    type: NotificationType.MATERIAL_REQUEST,
    title: `Material Request (${requestCode})`,
    message: `${doc.requestedQty} ${doc.unit} of ${doc.materialName} requested for job ${job.jobCode}.`,
    entityType: 'MaterialRequest',
    entityId: String(inserted.insertedId),
  });

  return { _id: inserted.insertedId, ...doc };
}

async function confirmMobileMaterialReceipt(
  db: WorkerDb,
  actor: AuthenticatedWorkerUser,
  materialRequestId: string,
  receivedQty: number,
) {
  const oid = toObjectId(materialRequestId);
  if (!oid) {
    throw new HttpApiError(404, 'Material request not found', 'NotFoundException');
  }
  const reqDoc = await db.findOne<Record<string, unknown>>(
    COLLECTIONS.MATERIAL_REQUESTS,
    { _id: oid },
  );
  if (!reqDoc) {
    throw new HttpApiError(404, 'Material request not found', 'NotFoundException');
  }
  await loadAssignedJobOrThrow(db, String(reqDoc.jobId || ''), actor.technicianId!);
  if (reqDoc.workflowStatus !== MaterialRequestStatus.DISPATCHED) {
    throw new HttpApiError(
      400,
      'Only DISPATCHED materials can be received',
      'BadRequestException',
    );
  }
  const qty = Number(receivedQty);
  if (String(reqDoc.requestedByTechnicianId) !== actor.technicianId || !Number.isFinite(qty) || qty <= 0 || qty > Number(reqDoc.dispatchedQty)) throw new HttpApiError(400, 'Invalid receipt quantity or owner', 'BadRequestException');
  const usedQty = Number(reqDoc.usedQty || 0);
  const remainingQty = Math.max(0, qty - usedQty);
  const now = new Date();
  await db.updateOne(
    COLLECTIONS.MATERIAL_REQUESTS,
    { _id: oid },
    {
      $set: {
        receivedQty: qty,
        remainingQty,
        receivedAt: now,
        workflowStatus: MaterialRequestStatus.RECEIVED,
        status: MaterialRequestStatus.RECEIVED,
        updatedAt: now,
      },
    },
  );
  await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
    materialId: reqDoc.materialId,
    materialRequestId: oid,
    projectId: reqDoc.projectId,
    siteId: reqDoc.siteId,
    transactionType: 'RECEIPT',
    quantityDelta: qty,
    balanceAfter: remainingQty,
    performedBy: toObjectId(actor.userId),
    remarks: `Site receipt confirmed for ${String(reqDoc.requestCode || oid)}`,
    createdAt: now,
    updatedAt: now,
  });
  return { _id: oid, remainingQty };
}

async function logMobileMaterialUsage(
  db: WorkerDb,
  actor: AuthenticatedWorkerUser,
  materialRequestId: string,
  usedQtyDelta: number,
) {
  const oid = toObjectId(materialRequestId);
  if (!oid) {
    throw new HttpApiError(404, 'Material request not found', 'NotFoundException');
  }
  const reqDoc = await db.findOne<Record<string, unknown>>(
    COLLECTIONS.MATERIAL_REQUESTS,
    { _id: oid },
  );
  if (!reqDoc) {
    throw new HttpApiError(404, 'Material request not found', 'NotFoundException');
  }
  await loadAssignedJobOrThrow(db, String(reqDoc.jobId || ''), actor.technicianId!);
  if (String(reqDoc.requestedByTechnicianId) !== actor.technicianId || ['PENDING','PROCESSING'].includes(String(reqDoc.returnStatus))) throw new HttpApiError(409, 'Material is not yours or return is pending', 'ConflictException');
  const delta = Number(usedQtyDelta || 0);
  if (!Number.isFinite(delta) || delta <= 0) {
    throw new HttpApiError(400, 'Used quantity must be positive', 'BadRequestException');
  }
  const prevUsed = Number(reqDoc.usedQty || 0);
  const receivedQty = Number(reqDoc.receivedQty || 0);
  const returnedQty = Number(reqDoc.returnedQty || 0);
  if (prevUsed + delta + returnedQty > receivedQty) {
    throw new HttpApiError(
      400,
      'Used quantity cannot exceed received quantity',
      'BadRequestException',
    );
  }
  const nextUsed = prevUsed + delta;
  const remainingQty = Math.max(0, receivedQty - nextUsed - returnedQty);
  const nextStatus =
    remainingQty === 0
      ? MaterialRequestStatus.CLOSED
      : MaterialRequestStatus.PARTIALLY_USED;
  const now = new Date();
  const usage = await db.findOneAndUpdate(COLLECTIONS.MATERIAL_REQUESTS,
    { _id: oid, usedQty: reqDoc.usedQty, remainingQty: reqDoc.remainingQty, returnStatus: { $nin: ['PENDING','PROCESSING'] } },
    {
      $set: {
        usedQty: nextUsed,
        remainingQty,
        workflowStatus: nextStatus,
        status: nextStatus,
        updatedAt: now,
      },
    },
  );
  if (!usage) throw new HttpApiError(409, 'Material changed; refresh before retrying', 'ConflictException');
  await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
    materialId: reqDoc.materialId,
    materialRequestId: oid,
    projectId: reqDoc.projectId,
    siteId: reqDoc.siteId,
    transactionType: 'USAGE',
    quantityDelta: -delta,
    balanceAfter: remainingQty,
    performedBy: toObjectId(actor.userId),
    remarks: `Site material usage logged for ${String(reqDoc.requestCode || oid)}`,
    createdAt: now,
    updatedAt: now,
  });
  return { _id: oid, remainingQty };
}

export const syncRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

syncRoutes.use('/mobile/*', requireAuth, requireVerifiedTechnician());
syncRoutes.use('/sync/*', requireAuth, requireVerifiedTechnician());

syncRoutes.get('/mobile/dashboard', async (c) => {
  const actor = c.get('user')!;
  const techOid = toObjectId(actor.technicianId!)!;
  const db = new WorkerDb(c.env);

  const [assignedJobs, pendingJobs, inProgressJobs, completedJobs, materialRequests] =
    await Promise.all([
      db.count(COLLECTIONS.JOBS, { activeTechnicianIds: techOid }),
      db.count(COLLECTIONS.JOBS, {
        activeTechnicianIds: techOid,
        status: { $in: [JobStatus.OPEN, JobStatus.ASSIGNED] },
      }),
      db.count(COLLECTIONS.JOBS, {
        activeTechnicianIds: techOid,
        status: {
          $in: [
            JobStatus.IN_PROGRESS,
            JobStatus.PAUSED,
            JobStatus.WAITING_MATERIAL,
          ],
        },
      }),
      db.count(COLLECTIONS.JOBS, {
        activeTechnicianIds: techOid,
        status: JobStatus.COMPLETED,
      }),
      db.count(COLLECTIONS.MATERIAL_REQUESTS, {
        requestedByTechnicianId: techOid,
      }),
    ]);

  return ok(c, {
    assignedJobs,
    pendingJobs,
    inProgressJobs,
    completedJobs,
    materialRequests,
  });
});

syncRoutes.get('/mobile/jobs', async (c) => {
  const actor = c.get('user')!;
  const techOid = toObjectId(actor.technicianId!)!;
  const db = new WorkerDb(c.env);
  const jobs = await db.find<JobDoc>(
    COLLECTIONS.JOBS,
    { activeTechnicianIds: techOid },
    { sort: { updatedAt: -1 } },
  );
  return ok(c, await populateJobsForMobile(db, jobs));
});

syncRoutes.get('/mobile/jobs/:jobId', async (c) => {
  const actor = c.get('user')!;
  const db = new WorkerDb(c.env);
  const job = await loadAssignedJobOrThrow(
    db,
    c.req.param('jobId'),
    actor.technicianId!,
  );
  const [populated] = await populateJobsForMobile(db, [job]);
  return ok(c, populated);
});

syncRoutes.post('/mobile/jobs/:jobId/respond', async (c) => {
  const actor = c.get('user')!;
  const body = (await c.req.json().catch(() => ({}))) as {
    decision?: string;
    reason?: string;
  };
  const decision = body.decision === 'REJECT' ? 'REJECT' : 'ACCEPT';
  const db = new WorkerDb(c.env);
  const result = await respondToAssignment(db, actor, c.req.param('jobId'), {
    decision,
    reason: body.reason,
  });
  return ok(c, result, 201);
});

syncRoutes.post('/mobile/progress', async (c) => {
  const actor = c.get('user')!;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.jobId !== 'string') {
    return fail(c, 400, 'jobId and progressStatus are required', 'BadRequestException');
  }
  const db = new WorkerDb(c.env);
  const saved = await recordMobileProgress(db, actor, {
    operationId: typeof body.operationId === 'string' ? body.operationId : undefined,
    jobId: body.jobId,
    progressStatus: (body.progressStatus as ProgressStatus) || ProgressStatus.WORK_IN_PROGRESS,
    notes: typeof body.notes === 'string' ? body.notes : undefined,
    photoKeys: Array.isArray(body.photoKeys)
      ? (body.photoKeys as Array<{ storageKey: string; tag: 'SITE' | 'BEFORE' | 'AFTER' }>)
      : undefined,
    gpsSnapshot: body.gpsSnapshot as
      | { lat: number; lng: number; accuracyMeters?: number; capturedAt?: string }
      | undefined,
    recordedAt: typeof body.recordedAt === 'string' ? body.recordedAt : undefined,
  });
  return ok(c, serializeDoc(saved), 201);
});

syncRoutes.post('/mobile/reports', async (c) => {
  const actor = c.get('user')!;
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.jobId !== 'string' || typeof body.summary !== 'string') {
    return fail(c, 400, 'jobId and summary are required', 'BadRequestException');
  }
  const db = new WorkerDb(c.env);
  const saved = await submitMobileReport(db, actor, {
    operationId: typeof body.operationId === 'string' ? body.operationId : undefined,
    jobId: body.jobId,
    reportType:
      (body.reportType as
        | 'PROGRESS_REPORT'
        | 'MAINTENANCE_CHECKLIST'
        | 'COMPLETION_REPORT'
        | 'ADDITIONAL_WORK_REQUEST') || 'PROGRESS_REPORT',
    summary: body.summary,
    checklistResponses: Array.isArray(body.checklistResponses)
      ? (body.checklistResponses as Array<{
          itemId: string;
          label: string;
          passed: boolean;
          remarks?: string;
        }>)
      : undefined,
    photoKeys: Array.isArray(body.photoKeys)
      ? (body.photoKeys as string[])
      : undefined,
    customerSignOffName:
      typeof body.customerSignOffName === 'string' ? body.customerSignOffName : undefined,
    customerSignOffMobile:
      typeof body.customerSignOffMobile === 'string' ? body.customerSignOffMobile : undefined,
    customerSignatureNote:
      typeof body.customerSignatureNote === 'string' ? body.customerSignatureNote : undefined,
    customerSignatureJson: typeof body.customerSignatureJson === 'string' ? body.customerSignatureJson : undefined,
    submittedAt: typeof body.submittedAt === 'string' ? body.submittedAt : undefined,
  });
  return ok(c, serializeDoc(saved), 201);
});

for (const [routePath, eventType] of [
  ['/mobile/gps/checkin', 'CHECK_IN'],
  ['/mobile/gps/checkout', 'CHECK_OUT'],
  ['/mobile/gps/failure', 'GPS_FAILURE_REPORT'],
] as const) {
  syncRoutes.post(routePath, async (c) => {
    const actor = c.get('user')!;
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.jobId !== 'string') {
      return fail(c, 400, 'jobId is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const saved = await recordGpsEvent(db, actor, {
      operationId: typeof body.operationId === 'string' ? body.operationId : undefined,
      jobId: body.jobId,
      eventType,
      latitude: typeof body.latitude === 'number' ? body.latitude : undefined,
      longitude: typeof body.longitude === 'number' ? body.longitude : undefined,
      accuracyMeters:
        typeof body.accuracyMeters === 'number' ? body.accuracyMeters : undefined,
      failureReason:
        typeof body.failureReason === 'string' ? body.failureReason : undefined,
      capturedAt: typeof body.capturedAt === 'string' ? body.capturedAt : undefined,
    });
    return ok(c, serializeDoc(saved), 201);
  });
}

syncRoutes.post('/sync/push', async (c) => {
  const parsed = syncPushSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 400, 'Invalid sync payload', 'BadRequestException');
  }

  const actor = c.get('user')!;
  const technicianId = actor.technicianId!;
  const db = new WorkerDb(c.env);
  const results: SyncOperationResult[] = [];

  for (const op of parsed.data.operations as SyncOperationInput[]) {
    try {
      let serverId: string | undefined;
      let serverCode: string | undefined;
      const payload = op.payload || {};

      switch (String(op.entityType)) {
        case 'JOB_RESPONSE': {
          const res = await respondToAssignment(db, actor, String(payload.jobId || ''), {
            decision: payload.decision === 'REJECT' ? 'REJECT' : 'ACCEPT',
            reason: typeof payload.reason === 'string' ? payload.reason : undefined,
          });
          serverId = res.assignmentId;
          break;
        }
        case 'GPS_CHECKIN':
        case 'GPS_CHECKOUT':
        case 'GPS_FAILURE': {
          const eventType =
            op.entityType === 'GPS_CHECKIN'
              ? 'CHECK_IN'
              : op.entityType === 'GPS_CHECKOUT'
                ? 'CHECK_OUT'
                : 'GPS_FAILURE_REPORT';
          const saved = await recordGpsEvent(db, actor, {
            operationId: op.operationId,
            jobId: String(payload.jobId || ''),
            eventType,
            latitude: typeof payload.latitude === 'number' ? payload.latitude : undefined,
            longitude: typeof payload.longitude === 'number' ? payload.longitude : undefined,
            accuracyMeters:
              typeof payload.accuracyMeters === 'number'
                ? payload.accuracyMeters
                : undefined,
            failureReason:
              typeof payload.failureReason === 'string'
                ? payload.failureReason
                : undefined,
            capturedAt: op.deviceTimestamp,
          });
          serverId = String(saved._id);
          break;
        }
        case 'SITE_PROGRESS': {
          const saved = await recordMobileProgress(db, actor, {
            operationId: op.operationId,
            jobId: String(payload.jobId || ''),
            progressStatus:
              (payload.progressStatus as ProgressStatus) ||
              ProgressStatus.WORK_IN_PROGRESS,
            notes: typeof payload.notes === 'string' ? payload.notes : undefined,
            photoKeys: Array.isArray(payload.photoKeys)
              ? (payload.photoKeys as Array<{
                  storageKey: string;
                  tag: 'SITE' | 'BEFORE' | 'AFTER';
                }>)
              : undefined,
            gpsSnapshot: payload.gpsSnapshot as
              | { lat: number; lng: number; accuracyMeters?: number; capturedAt?: string }
              | undefined,
            recordedAt: op.deviceTimestamp,
          });
          serverId = String(saved._id);
          break;
        }
        case 'SITE_REPORT': {
          const saved = await submitMobileReport(db, actor, {
            operationId: op.operationId,
            jobId: String(payload.jobId || ''),
            reportType:
              (payload.reportType as
                | 'PROGRESS_REPORT'
                | 'MAINTENANCE_CHECKLIST'
                | 'COMPLETION_REPORT'
                | 'ADDITIONAL_WORK_REQUEST') || 'PROGRESS_REPORT',
            summary: String(payload.summary || ''),
            checklistResponses: Array.isArray(payload.checklistResponses)
              ? (payload.checklistResponses as Array<{
                  itemId: string;
                  label: string;
                  passed: boolean;
                  remarks?: string;
                }>)
              : undefined,
            photoKeys: Array.isArray(payload.photoKeys)
              ? (payload.photoKeys as string[])
              : undefined,
            customerSignOffName:
              typeof payload.customerSignOffName === 'string'
                ? payload.customerSignOffName
                : undefined,
            customerSignOffMobile:
              typeof payload.customerSignOffMobile === 'string'
                ? payload.customerSignOffMobile
                : undefined,
            customerSignatureNote:
              typeof payload.customerSignatureNote === 'string'
                ? payload.customerSignatureNote
                : undefined,
            customerSignatureJson: typeof payload.customerSignatureJson === 'string' ? payload.customerSignatureJson : undefined,
            submittedAt: op.deviceTimestamp,
          });
          serverId = String(saved._id);
          break;
        }
        case 'MATERIAL_REQUEST': {
          const saved = await createMobileMaterialRequest(db, actor, {
            operationId: op.operationId,
            jobId: String(payload.jobId || ''),
            materialId:
              typeof payload.materialId === 'string' ? payload.materialId : undefined,
            materialName: String(payload.materialName || ''),
            unit: String(payload.unit || 'pcs'),
            requestedQty: Number(payload.requestedQty || 1),
            stockStatusReported: payload.stockStatusReported as
              | MaterialStockReportStatus
              | undefined,
            description:
              typeof payload.description === 'string' ? payload.description : undefined,
            photoKey: typeof payload.photoKey === 'string' ? payload.photoKey : undefined,
          });
          serverId = String(saved._id);
          serverCode = typeof saved.requestCode === 'string' ? saved.requestCode : undefined;
          break;
        }
        case 'MATERIAL_RECEIPT': {
          const saved = await confirmMobileMaterialReceipt(
            db,
            actor,
            String(payload.materialRequestId || ''),
            Number(payload.receivedQty || 0),
          );
          serverId = String(saved._id);
          break;
        }
        case 'MATERIAL_RETURN': {
          const oid = toObjectId(String(payload.materialRequestId || ''));
          const qty = Number(payload.quantity);
          if (!oid || !Number.isFinite(qty) || qty <= 0) throw new HttpApiError(400, 'Valid return quantity required', 'BadRequestException');
          const request = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIAL_REQUESTS, { _id: oid, requestedByTechnicianId: toObjectId(technicianId) });
          if (!request) throw new HttpApiError(404, 'Material request not found', 'NotFoundException');
          await loadAssignedJobOrThrow(db, String(request.jobId), technicianId);
          if (request.returnOperationId === op.operationId) { serverId = String(oid); break; }
          if (!request.materialId || qty > Number(request.remainingQty) || !['RECEIVED','PARTIALLY_USED'].includes(String(request.workflowStatus))) throw new HttpApiError(400, 'Return exceeds available stock or stock is not received', 'BadRequestException');
          const pending = await db.findOneAndUpdate(COLLECTIONS.MATERIAL_REQUESTS, { _id: oid, remainingQty: { $gte: qty }, returnStatus: { $nin: ['PENDING','PROCESSING'] } }, { $set: { returnStatus: 'PENDING', returnOperationId: op.operationId, returnQty: qty, returnRequestedAt: new Date(), updatedAt: new Date() } });
          if (!pending) throw new HttpApiError(409, 'Return already pending or quantity changed', 'ConflictException');
          await recordAuditLog(db, { actorUserId: actor.userId, actorRole: actor.role, action: 'MATERIAL_RETURN_REQUESTED', entityType: 'MaterialRequest', entityId: String(oid), afterState: { qty } });
          serverId = String(oid);
          break;
        }
        case 'MATERIAL_USAGE': {
          const saved = await logMobileMaterialUsage(
            db,
            actor,
            String(payload.materialRequestId || ''),
            Number(payload.usedQty || 0),
          );
          serverId = String(saved._id);
          break;
        }
        default:
          throw new HttpApiError(
            400,
            `Unsupported sync operation entityType "${op.entityType}"`,
            'BadRequestException',
          );
      }

      results.push({
        operationId: op.operationId,
        status: 'SYNCED',
        serverId,
        serverCode,
        serverTimestamp: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof HttpApiError && err.statusCode === 403) {
        await recordAuditLog(db, {
          actorUserId: actor.userId,
          actorRole: 'TECHNICIAN',
          action: 'OFFLINE_SYNC_CONFLICT_PRESERVED',
          entityType: op.entityType,
          entityId: op.operationId,
          afterState: {
            technicianId,
            deviceTimestamp: op.deviceTimestamp,
            payload: op.payload,
            reason: err.message,
          },
        });
        await notifyCrmAdmins(db, {
          type: NotificationType.SITE_PROGRESS_UPDATE,
          title: 'Offline Sync Conflict Preserved',
          message: `Technician submitted ${op.entityType} offline after reassignment; preserved in audit logs.`,
          entityType: 'SyncOperation',
          entityId: op.operationId,
        });
        results.push({
          operationId: op.operationId,
          status: 'CONFLICT',
          serverTimestamp: new Date().toISOString(),
          error: err.message,
        });
      } else {
        results.push({
          operationId: op.operationId,
          status: 'REJECTED',
          serverTimestamp: new Date().toISOString(),
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }
  }

  return ok(c, { results }, 201);
});

syncRoutes.get('/sync/pull', async (c) => {
  const actor = c.get('user')!;
  const techOid = toObjectId(actor.technicianId!)!;
  const userOid = toObjectId(actor.userId)!;
  const scope = c.req.query('scope') || 'all';
  if (!['all', 'jobs', 'materials', 'notifications'].includes(scope)) return fail(c, 400, 'Invalid sync scope', 'BadRequestException');
  const sinceRaw = c.req.query('since');
  const sinceDate = sinceRaw ? new Date(sinceRaw) : undefined;
  const updatedFilter =
    sinceDate && !Number.isNaN(sinceDate.getTime())
      ? { updatedAt: { $gte: sinceDate } }
      : {};

  const db = new WorkerDb(c.env);
  const [technician, jobs, materialRequests, notifications] = await Promise.all([
    db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, { _id: techOid }),
    (scope === 'all' || scope === 'jobs') ? db.find<JobDoc>(COLLECTIONS.JOBS, {
      activeTechnicianIds: techOid,
      ...updatedFilter,
    }) : Promise.resolve([]),
    (scope === 'all' || scope === 'materials') ? db.find<Record<string, unknown>>(COLLECTIONS.MATERIAL_REQUESTS, {
      requestedByTechnicianId: techOid,
      ...updatedFilter,
    }) : Promise.resolve([]),
    (scope === 'all' || scope === 'notifications') ? db.find<Record<string, unknown>>(
      COLLECTIONS.NOTIFICATIONS,
      { recipientUserId: userOid },
      { sort: { createdAt: -1 }, limit: 30 },
    ) : Promise.resolve([]),
  ]);

  const populatedJobs = await populateJobsForMobile(db, jobs);

  return ok(c, {
    serverTimestamp: new Date().toISOString(),
    technician: technician ? {
      verificationStatus: technician.verificationStatus,
      isActive: technician.isActive,
      preferredLanguage: technician.preferredLanguage,
      specializations: technicianDivisions({ department: technician.department, specializations: technician.specializations }),
    } : undefined,
    ...(scope === 'all' || scope === 'jobs' ? { jobs: populatedJobs } : {}),
    ...(scope === 'all' || scope === 'materials' ? { materialRequests: materialRequests.map(serializeDoc) } : {}),
    ...(scope === 'all' || scope === 'notifications' ? { notifications: notifications.map(serializeDoc) } : {}),
  });
});

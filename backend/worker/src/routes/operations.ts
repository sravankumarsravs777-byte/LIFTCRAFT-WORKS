import {
  AssignmentStatus,
  AttendanceStatus,
  BusinessDivision,
  isValidOptionalEmail,
  JobPriority,
  JobStatus,
  JobType,
  LCW_ID_PREFIXES,
  LeaveStatus,
  MaterialRequestStatus,
  normalizeIndianMobile,
  NotificationType,
  ProjectStatus,
  SiteStatus,
  UPLOAD_LIMITS,
  UserRole,
  UserStatus,
  UserType,
  VerificationStatus,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { isGoogleMapsUrl } from '../lib/google-maps-url';
import { technicianDivisions } from '../lib/technician-department';
import { hashPasswordPbkdf2, signShortLivedToken } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, getJwtAccessSecret, ok } from '../lib/http';
import { notifyCrmAdmins, notifyUser } from '../lib/notifications';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import { buildLcwPdfBytes, pdfBinaryResponse } from '../lib/pdf';
import {
  deleteFromSupabase,
  sanitizeStorageKey,
  uploadFileToSupabase,
} from '../lib/supabase-storage';
import {
  requireAuth,
  requirePermissions,
  requireVerifiedTechnician,
} from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  companyName: z.string().trim().max(150).optional(),
  primaryMobile: z.string().trim().min(10).max(15),
  alternateMobile: z.string().trim().max(15).optional(),
  email: z.string().trim().optional(),
  billingAddress: z.string().trim().max(500).optional(),
  gstNumber: z.string().trim().max(30).optional(),
});

const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  mobile: z.string().trim().min(10).max(15),
  email: z.string().trim().optional(),
  password: z.string().min(8).max(128),
  roleName: z.nativeEnum(UserRole).refine((r) => r !== UserRole.TECHNICIAN),
  department: z.string().trim().min(2).max(100),
  extraPermissions: z.array(z.string().trim().min(1)).optional(),
});

const updateEmployeePermissionsSchema = z.object({
  roleName: z.nativeEnum(UserRole).refine((r) => r !== UserRole.TECHNICIAN).optional(),
  department: z.string().trim().min(2).max(100).optional(),
  status: z.nativeEnum(UserStatus).optional(),
  extraPermissions: z.array(z.string().trim().min(1)).optional(),
});

const markAttendanceSchema = z.object({
  userId: z.string().trim().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.nativeEnum(AttendanceStatus),
  checkInNote: z.string().trim().max(300).optional(),
});

const leaveRequestSchema = z.object({
  startDate: z.string().trim().min(8),
  endDate: z.string().trim().min(8),
  reason: z.string().trim().min(3).max(500),
});

const leaveDecisionSchema = z.object({
  status: z.enum([LeaveStatus.APPROVED, LeaveStatus.REJECTED]),
  reviewNote: z.string().trim().max(500).optional(),
});

const createProjectSchema = z.object({
  customerId: z.string().trim().min(1),
  title: z.string().trim().min(2).max(200),
  division: z.nativeEnum(BusinessDivision),
  status: z.nativeEnum(ProjectStatus).optional(),
  budget: z.number().finite().nonnegative().optional(),
  projectManagerId: z.string().trim().optional(),
  startDate: z.string().optional(),
  targetEndDate: z.string().optional(),
});

const googleMapsUrlSchema = z.string().trim().max(2048).refine(isGoogleMapsUrl, 'Use a Google Maps HTTPS share link');

const createSiteSchema = z.object({
  siteName: z.string().trim().min(2).max(150),
  registeredAddress: z.string().trim().min(4).max(500),
  googleMapsUrl: googleMapsUrlSchema.optional(),
  registeredCoordinates: z
    .object({ lat: z.number().finite(), lng: z.number().finite() })
    .optional(),
  contactPersonName: z.string().trim().max(120).optional(),
  contactPersonMobile: z.string().trim().max(15).optional(),
});

const updateSiteSchema = z.object({
  googleMapsUrl: googleMapsUrlSchema.nullable().optional(),
  progressPercent: z.number().min(0).max(100).optional(),
  status: z.nativeEnum(SiteStatus).optional(),
});

const createJobSchema = z.object({
  siteId: z.string().trim().min(1),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional(),
  division: z.nativeEnum(BusinessDivision),
  priority: z.nativeEnum(JobPriority).optional(),
  jobType: z.nativeEnum(JobType).optional(),
  scheduledDate: z.string().optional(),
});

const assignTechniciansSchema = z.object({
  technicianIds: z.array(z.string().trim().min(1)).min(1),
});

const reassignTechnicianSchema = z.object({
  previousTechnicianId: z.string().trim().min(1),
  newTechnicianId: z.string().trim().min(1),
  reason: z.string().trim().min(3).max(500),
  workSummary: z.string().trim().max(2000).optional(),
});

const createMaterialSchema = z.object({
  sku: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2).max(150),
  category: z.string().trim().max(100).optional(),
  unit: z.string().trim().min(1).max(30),
  initialStock: z.number().min(0).optional(),
  reorderLevel: z.number().min(0).optional(),
});

function sanitizeUserDoc(user: Record<string, unknown>, roleDoc?: Record<string, unknown>) {
  const {
    passwordHash: _ph,
    mfaSecretEncrypted: _mfa,
    mfaPendingSecretEncrypted: _mp,
    mfaRecoveryCodeHashes: _mrc,
    refreshTokenHashes: _rt,
    passwordSetupTokenHash: _pst,
    resetTokenHash: _rth,
    ...safe
  } = user;
  const serialized = serializeDoc(safe);
  if (roleDoc) {
    serialized.roleId = {
      _id: String(roleDoc._id),
      name: roleDoc.name,
      permissionKeys: roleDoc.permissionKeys || [],
    };
  }
  return serialized;
}

export const operationsRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

// ========================
// EMPLOYEES, ATTENDANCE & LEAVES
// ========================

operationsRoutes.get(
  '/employees',
  requireAuth,
  requirePermissions('employees.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'fullName', 'employeeCode', 'status'],
    });
    const status = c.req.query('status')?.trim();
    const filter: Record<string, unknown> = { userType: UserType.CRM_STAFF };
    if (status) filter.status = status;
    applySearchFilter(filter, searchRegex, [
      'fullName',
      'mobile',
      'email',
      'employeeCode',
      'department',
    ]);

    const db = new WorkerDb(c.env);
    const [items, total, roles] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.USERS, filter, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.USERS, filter),
      db.find<Record<string, unknown>>(COLLECTIONS.ROLES, {}),
    ]);
    const roleMap = new Map(roles.map((r) => [String(r._id), r]));
    return paginatedOk(c, items, total, page, limit, (user) =>
      sanitizeUserDoc(user, roleMap.get(String(user.roleId))),
    );
  },
);

operationsRoutes.post(
  '/employees',
  requireAuth,
  requirePermissions('employees.write'),
  async (c) => {
    const parsed = createEmployeeSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Complete and valid employee details are required', 'BadRequestException');
    }
    const dto = parsed.data;
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) return fail(c, 400, 'Invalid mobile number', 'BadRequestException');
    if (!isValidOptionalEmail(dto.email)) {
      return fail(c, 400, 'Invalid email address', 'BadRequestException');
    }
    const email = dto.email?.trim() ? dto.email.trim().toLowerCase() : undefined;

    const db = new WorkerDb(c.env);
    const role = await db.findOne<Record<string, unknown>>(COLLECTIONS.ROLES, {
      name: dto.roleName,
    });
    if (!role) return fail(c, 400, 'Invalid role', 'BadRequestException');

    const dup = await db.findOne(COLLECTIONS.USERS, {
      $or: [{ mobile }, ...(email ? [{ email }] : [])],
    });
    if (dup) {
      return fail(c, 409, 'Mobile or email is already registered', 'ConflictException');
    }

    const employeeCode = await db.nextCode('EMP', LCW_ID_PREFIXES.EMPLOYEE);
    const passwordHash = await hashPasswordPbkdf2(dto.password);
    const now = new Date();
    const doc = {
      fullName: dto.fullName,
      employeeCode,
      mobile,
      ...(email ? { email } : {}),
      passwordHash,
      userType: UserType.CRM_STAFF,
      roleId: role._id,
      department: dto.department,
      extraPermissions: dto.extraPermissions || [],
      status: UserStatus.ACTIVE,
      refreshTokenHashes: [],
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.insertOne(COLLECTIONS.USERS, doc);
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'EMPLOYEE_CREATED',
      entityType: 'User',
      entityId: String(inserted.insertedId),
      afterState: { employeeCode, fullName: dto.fullName, role: dto.roleName },
    });
    return ok(
      c,
      sanitizeUserDoc({ _id: inserted.insertedId, ...doc }, role),
      201,
    );
  },
);

operationsRoutes.patch(
  '/employees/:id/permissions',
  requireAuth,
  requirePermissions('employees.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Employee not found', 'NotFoundException');

    const parsed = updateEmployeePermissionsSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, 'Invalid permission update payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const db = new WorkerDb(c.env);
    const user = await db.findOne<Record<string, unknown>>(COLLECTIONS.USERS, {
      _id: oid,
      userType: UserType.CRM_STAFF,
    });
    if (!user) return fail(c, 404, 'Employee not found', 'NotFoundException');

    const $set: Record<string, unknown> = { updatedAt: new Date() };
    let targetRoleId = user.roleId;
    if (dto.roleName) {
      const role = await db.findOne<Record<string, unknown>>(COLLECTIONS.ROLES, {
        name: dto.roleName,
      });
      if (!role) return fail(c, 400, 'Invalid role', 'BadRequestException');
      $set.roleId = role._id;
      targetRoleId = role._id;
    }
    if (dto.department !== undefined) $set.department = dto.department;
    if (dto.status !== undefined) $set.status = dto.status;
    if (dto.extraPermissions !== undefined) $set.extraPermissions = dto.extraPermissions;

    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.USERS,
      { _id: oid },
      { $set },
    );
    const roleDoc = targetRoleId
      ? await db.findOne<Record<string, unknown>>(COLLECTIONS.ROLES, { _id: targetRoleId })
      : null;

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'User',
      entityId: id,
      afterState: { status: dto.status, extraPermissions: dto.extraPermissions },
    });

    return ok(c, sanitizeUserDoc(updated || user, roleDoc || undefined));
  },
);

operationsRoutes.get(
  '/employees/attendance',
  requireAuth,
  requirePermissions('employees.read'),
  async (c) => {
    const { page, limit, skip, sort } = parseWorkerPagination(c, {
      defaultLimit: 50,
      defaultSortBy: 'date',
      defaultSortOrder: 'desc',
      allowedSortFields: ['date', 'createdAt', 'status'],
    });
    const filter: Record<string, unknown> = {};
    const date = c.req.query('date')?.trim();
    const userId = c.req.query('userId')?.trim();
    if (date) filter.date = date;
    if (userId) {
      const uid = toObjectId(userId);
      if (uid) filter.userId = uid;
    }

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.EMPLOYEE_ATTENDANCE, filter, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.EMPLOYEE_ATTENDANCE, filter),
    ]);

    const userIds = Array.from(
      new Set(items.map((r) => r.userId).filter(Boolean).map((v) => String(v))),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const users =
      userIds.length > 0
        ? await db.find<Record<string, unknown>>(COLLECTIONS.USERS, {
            _id: { $in: userIds },
          })
        : [];
    const userMap = new Map(
      users.map((u) => [
        String(u._id),
        {
          _id: String(u._id),
          fullName: u.fullName,
          employeeCode: u.employeeCode,
          department: u.department,
        },
      ]),
    );

    return paginatedOk(c, items, total, page, limit, (row) => ({
      ...serializeDoc(row),
      userId: userMap.get(String(row.userId)) || serializeDoc(row).userId,
    }));
  },
);

operationsRoutes.post(
  '/employees/attendance',
  requireAuth,
  requirePermissions('employees.write'),
  async (c) => {
    const parsed = markAttendanceSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Valid userId, YYYY-MM-DD date, and status are required', 'BadRequestException');
    }
    const dto = parsed.data;
    const uid = toObjectId(dto.userId);
    if (!uid) return fail(c, 404, 'Employee not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const staff = await db.findOne<Record<string, unknown>>(COLLECTIONS.USERS, {
      _id: uid,
    });
    if (!staff) return fail(c, 404, 'Employee not found', 'NotFoundException');

    const actor = c.get('user')!;
    const now = new Date();
    const record = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.EMPLOYEE_ATTENDANCE,
      { userId: uid, date: dto.date },
      {
        $set: {
          userId: uid,
          date: dto.date,
          status: dto.status,
          ...(dto.checkInNote ? { checkInNote: dto.checkInNote } : {}),
          markedBy: toObjectId(actor.userId),
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      true,
    );

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ATTENDANCE_MARKED',
      entityType: 'AttendanceRecord',
      entityId: String(record?._id || dto.userId),
      afterState: { userId: dto.userId, date: dto.date, status: dto.status },
    });

    return ok(
      c,
      {
        ...serializeDoc(record || {}),
        userId: {
          _id: String(staff._id),
          fullName: staff.fullName,
          employeeCode: staff.employeeCode,
          department: staff.department,
        },
      },
      201,
    );
  },
);

operationsRoutes.get(
  '/employees/leaves',
  requireAuth,
  requirePermissions('employees.read'),
  async (c) => {
    const { page, limit, skip, sort } = parseWorkerPagination(c, {
      defaultLimit: 50,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'startDate', 'status'],
    });
    const status = c.req.query('status')?.trim();
    const filter: Record<string, unknown> = status ? { status } : {};

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.EMPLOYEE_LEAVES, filter, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.EMPLOYEE_LEAVES, filter),
    ]);

    const userIds = Array.from(
      new Set(
        items
          .flatMap((l) => [l.userId, l.reviewedBy])
          .filter(Boolean)
          .map((v) => String(v)),
      ),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const users =
      userIds.length > 0
        ? await db.find<Record<string, unknown>>(COLLECTIONS.USERS, {
            _id: { $in: userIds },
          })
        : [];
    const userMap = new Map(
      users.map((u) => [
        String(u._id),
        {
          _id: String(u._id),
          fullName: u.fullName,
          employeeCode: u.employeeCode,
          department: u.department,
        },
      ]),
    );

    return paginatedOk(c, items, total, page, limit, (leave) => ({
      ...serializeDoc(leave),
      userId: userMap.get(String(leave.userId)) || serializeDoc(leave).userId,
      ...(leave.reviewedBy
        ? {
            reviewedBy:
              userMap.get(String(leave.reviewedBy)) || serializeDoc(leave).reviewedBy,
          }
        : {}),
    }));
  },
);

operationsRoutes.post('/employees/leaves', requireAuth, async (c) => {
  const parsed = leaveRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return fail(c, 400, 'Start date, end date, and reason are required', 'BadRequestException');
  }
  const start = new Date(parsed.data.startDate);
  const end = new Date(parsed.data.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return fail(c, 400, 'Invalid leave date range', 'BadRequestException');
  }

  const actor = c.get('user')!;
  const now = new Date();
  const doc = {
    userId: toObjectId(actor.userId),
    startDate: start,
    endDate: end,
    reason: parsed.data.reason,
    status: LeaveStatus.PENDING,
    createdAt: now,
    updatedAt: now,
  };
  const db = new WorkerDb(c.env);
  const inserted = await db.insertOne(COLLECTIONS.EMPLOYEE_LEAVES, doc);
  return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
});

operationsRoutes.patch(
  '/employees/leaves/:id/decision',
  requireAuth,
  requirePermissions('employees.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Leave request not found', 'NotFoundException');

    const parsed = leaveDecisionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Valid leave decision status is required', 'BadRequestException');
    }

    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.EMPLOYEE_LEAVES,
      { _id: oid },
      {
        $set: {
          status: parsed.data.status,
          reviewedBy: toObjectId(actor.userId),
          reviewedAt: new Date(),
          ...(parsed.data.reviewNote ? { reviewNote: parsed.data.reviewNote } : {}),
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Leave request not found', 'NotFoundException');

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'LEAVE_DECISION_RECORDED',
      entityType: 'LeaveRequest',
      entityId: id,
      afterState: { status: parsed.data.status },
    });

    return ok(c, serializeDoc(updated));
  },
);

// ========================
// CUSTOMERS
// ========================

operationsRoutes.post(
  '/customers',
  requireAuth,
  requirePermissions('customers.write'),
  async (c) => {
    const parsed = createCustomerSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Valid customer name and mobile are required', 'BadRequestException');
    }
    const dto = parsed.data;
    const mobile = normalizeIndianMobile(dto.primaryMobile);
    if (!mobile) return fail(c, 400, 'Valid Indian mobile number is required', 'BadRequestException');
    if (!isValidOptionalEmail(dto.email)) {
      return fail(c, 400, 'Invalid email format', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const customerCode = await db.nextCode('CUS', LCW_ID_PREFIXES.CUSTOMER);
    const actor = c.get('user')!;
    const now = new Date();
    const doc = {
      customerCode,
      name: dto.name,
      ...(dto.companyName ? { companyName: dto.companyName } : {}),
      primaryMobile: mobile,
      ...(dto.alternateMobile ? { alternateMobile: dto.alternateMobile } : {}),
      ...(dto.email?.trim() ? { email: dto.email.trim().toLowerCase() } : {}),
      ...(dto.billingAddress ? { billingAddress: dto.billingAddress } : {}),
      ...(dto.gstNumber ? { gstNumber: dto.gstNumber } : {}),
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.insertOne(COLLECTIONS.CUSTOMERS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'CUSTOMER_CREATED',
      entityType: 'Customer',
      entityId: String(inserted.insertedId),
      afterState: { customerCode, name: dto.name },
    });
    return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
  },
);

operationsRoutes.get(
  '/customers/:id/history',
  requireAuth,
  requirePermissions('customers.read'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const customer = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {
      _id: oid,
    });
    if (!customer) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const [projects, quotations, invoices, payments] = await Promise.all([
      db.find<Record<string, unknown>>(
        COLLECTIONS.PROJECTS,
        { customerId: oid },
        { sort: { createdAt: -1 } },
      ),
      db.find<Record<string, unknown>>(
        COLLECTIONS.QUOTATIONS,
        { customerId: oid },
        { sort: { createdAt: -1 } },
      ),
      db.find<Record<string, unknown>>(
        COLLECTIONS.INVOICES,
        { customerId: oid },
        { sort: { createdAt: -1 } },
      ),
      db.find<Record<string, unknown>>(
        COLLECTIONS.PAYMENTS,
        { customerId: oid },
        { sort: { createdAt: -1 } },
      ),
    ]);

    const projectIds = projects.map((p) => p._id);
    const serviceJobs =
      projectIds.length > 0
        ? await db.find<Record<string, unknown>>(
            COLLECTIONS.JOBS,
            { projectId: { $in: projectIds } },
            { sort: { createdAt: -1 } },
          )
        : [];

    return ok(c, {
      customer: serializeDoc(customer),
      projects: projects.map(serializeDoc),
      quotations: quotations.map(serializeDoc),
      invoices: invoices.map(serializeDoc),
      payments: payments.map(serializeDoc),
      serviceJobs: serviceJobs.map(serializeDoc),
    });
  },
);

operationsRoutes.post(
  '/customers/:id/attachments',
  requireAuth,
  requirePermissions('customers.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const customer = await db.findOne<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {
      _id: oid,
    });
    if (!customer) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'Attachment file is required', 'BadRequestException');
    }

    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: `customers/${String(customer.customerCode || id)}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
    });

    const entry = {
      name:
        (typeof form.name === 'string' && form.name.trim()) ||
        file.name ||
        'Customer Attachment',
      storageBucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      uploadedAt: new Date(),
    };

    try {
      const updated = await db.findOneAndUpdate<Record<string, unknown>>(
        COLLECTIONS.CUSTOMERS,
        { _id: oid },
        {
          $push: { attachments: entry },
          $set: { updatedAt: new Date() },
        },
      );
      return ok(c, serializeDoc(updated || customer), 201);
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }
  },
);

operationsRoutes.get(
  '/customers/:id/attachments/signed-url',
  requireAuth,
  requirePermissions('customers.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Customer not found', 'NotFoundException');
    const storageKey = sanitizeStorageKey(c.req.query('storageKey') || '');

    const db = new WorkerDb(c.env);
    const customer = await db.findOne<{
      attachments?: Array<{ storageBucket?: string; storageKey?: string; mimeType?: string }>;
    }>(COLLECTIONS.CUSTOMERS, { _id: oid });
    if (!customer) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const match = (customer.attachments || []).find((a) => a.storageKey === storageKey);
    if (!match) {
      return fail(c, 404, 'Attachment not found on customer record', 'NotFoundException');
    }

    const token = await signShortLivedToken(
      {
        bucket: match.storageBucket || 'private',
        storageKey,
        mimeType: match.mimeType || 'application/octet-stream',
      },
      getJwtAccessSecret(c.env),
      90,
    );
    return ok(c, {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 90,
    });
  },
);

// ========================
// PROJECTS & SITES
// ========================

operationsRoutes.get(
  '/projects',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'updatedAt', 'projectCode', 'title', 'status'],
    });
    const filter: Record<string, unknown> = {};
    const status = c.req.query('status')?.trim();
    const division = c.req.query('division')?.trim();
    const customerId = c.req.query('customerId')?.trim();
    if (status) filter.status = status;
    if (division) filter.division = division;
    if (customerId) {
      const cid = toObjectId(customerId);
      if (cid) filter.customerId = cid;
    }
    applySearchFilter(filter, searchRegex, ['projectCode', 'title', 'division', 'status']);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.PROJECTS, filter),
    ]);

    const customerIds = Array.from(
      new Set(items.map((p) => p.customerId).filter(Boolean).map((v) => String(v))),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const customers =
      customerIds.length > 0
        ? await db.find<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {
            _id: { $in: customerIds },
          })
        : [];
    const custMap = new Map(
      customers.map((cu) => [
        String(cu._id),
        {
          _id: String(cu._id),
          customerCode: cu.customerCode,
          name: cu.name,
          primaryMobile: cu.primaryMobile,
        },
      ]),
    );

    return paginatedOk(c, items, total, page, limit, (proj) => ({
      ...serializeDoc(proj),
      customerId: custMap.get(String(proj.customerId)) || serializeDoc(proj).customerId,
    }));
  },
);

operationsRoutes.post(
  '/projects',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const parsed = createProjectSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Customer, title, and division are required', 'BadRequestException');
    }
    const dto = parsed.data;
    const customerOid = toObjectId(dto.customerId);
    if (!customerOid) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const customer = await db.findOne(COLLECTIONS.CUSTOMERS, { _id: customerOid });
    if (!customer) return fail(c, 404, 'Customer not found', 'NotFoundException');

    const projectCode = await db.nextCode('PRJ', LCW_ID_PREFIXES.PROJECT);
    const actor = c.get('user')!;
    const now = new Date();
    const doc = {
      projectCode,
      customerId: customerOid,
      title: dto.title,
      division: dto.division,
      status: dto.status || ProjectStatus.PLANNED,
      ...(dto.budget !== undefined ? { budget: dto.budget } : {}),
      ...(dto.projectManagerId && toObjectId(dto.projectManagerId)
        ? { projectManagerId: toObjectId(dto.projectManagerId) }
        : {}),
      progressPercent: 0,
      documents: [],
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.insertOne(COLLECTIONS.PROJECTS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PROJECT_CREATED',
      entityType: 'Project',
      entityId: String(inserted.insertedId),
      afterState: { projectCode, title: dto.title },
    });
    return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
  },
);

operationsRoutes.post(
  '/projects/:id/documents',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Project not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const project = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
      _id: oid,
    });
    if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');

    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'Document file is required', 'BadRequestException');
    }

    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: `projects/${String(project.projectCode || id)}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
    });

    const entry = {
      name:
        (typeof form.name === 'string' && form.name.trim()) ||
        file.name ||
        'Project Document',
      storageBucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      uploadedAt: new Date(),
    };

    try {
      const updated = await db.findOneAndUpdate<Record<string, unknown>>(
        COLLECTIONS.PROJECTS,
        { _id: oid },
        {
          $push: { documents: entry },
          $set: { updatedAt: new Date() },
        },
      );
      return ok(c, serializeDoc(updated || project), 201);
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }
  },
);

operationsRoutes.get(
  '/projects/:id/documents/signed-url',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Project not found', 'NotFoundException');
    const storageKey = sanitizeStorageKey(c.req.query('storageKey') || '');

    const db = new WorkerDb(c.env);
    const project = await db.findOne<{
      documents?: Array<{ storageBucket?: string; storageKey?: string; mimeType?: string }>;
    }>(COLLECTIONS.PROJECTS, { _id: oid });
    if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');

    const match = (project.documents || []).find((d) => d.storageKey === storageKey);
    if (!match) {
      return fail(c, 404, 'Document not found on project record', 'NotFoundException');
    }

    const token = await signShortLivedToken(
      {
        bucket: match.storageBucket || 'private',
        storageKey,
        mimeType: match.mimeType || 'application/pdf',
      },
      getJwtAccessSecret(c.env),
      90,
    );
    return ok(c, {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 90,
    });
  },
);

operationsRoutes.post(
  '/projects/:id/completion-certificate',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Project not found', 'NotFoundException');

    const body = (await c.req.json().catch(() => ({}))) as { markCompleted?: boolean };
    const db = new WorkerDb(c.env);
    const project = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
      _id: oid,
    });
    if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');

    const certNumber =
      (project.completionCertificateCode as string) ||
      (await db.nextCode('CERT', 'LCW-CERT'));
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.PROJECTS,
      { _id: oid },
      {
        $set: {
          completionCertificateCode: certNumber,
          completionCertificateIssuedAt: new Date(),
          ...(body.markCompleted ? { status: ProjectStatus.COMPLETED } : {}),
          updatedAt: new Date(),
        },
      },
    );
    return ok(c, serializeDoc(updated || project), 201);
  },
);

operationsRoutes.get(
  '/projects/:id/completion-certificate/pdf',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Project not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const project = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
      _id: oid,
    });
    if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');

    const pdf = buildLcwPdfBytes({
      title: 'PROJECT COMPLETION CERTIFICATE',
      documentCode: String(
        project.completionCertificateCode || project.projectCode || id,
      ),
      subtitle: String(project.title || 'Project Completion'),
      lines: [
        `Project Code: ${String(project.projectCode || '-')}`,
        `Division: ${String(project.division || '-')}`,
        `Status: ${String(project.status || '-')}`,
        `Progress: ${String(project.progressPercent ?? 100)}%`,
        'Work inspected and certified under LCW Quality Standards.',
      ],
    });
    return pdfBinaryResponse(
      c,
      pdf,
      `${String(project.projectCode || 'project')}-completion-certificate.pdf`,
      c.req.query('inline') === 'true',
    );
  },
);

operationsRoutes.get(
  '/sites',
  requireAuth,
  requirePermissions('sites.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'updatedAt', 'siteCode', 'siteName', 'status', 'progressPercent'],
    });
    const filter: Record<string, unknown> = {};
    const status = c.req.query('status')?.trim();
    const projectId = c.req.query('projectId')?.trim();
    if (status) filter.status = status;
    if (projectId) {
      const pid = toObjectId(projectId);
      if (pid) filter.projectId = pid;
    }
    applySearchFilter(filter, searchRegex, ['siteCode', 'siteName', 'registeredAddress']);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.SITES, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.SITES, filter),
    ]);

    const projectIds = Array.from(
      new Set(items.map((s) => s.projectId).filter(Boolean).map((v) => String(v))),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const projects =
      projectIds.length > 0
        ? await db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
            _id: { $in: projectIds },
          })
        : [];
    const projMap = new Map(
      projects.map((p) => [
        String(p._id),
        {
          _id: String(p._id),
          projectCode: p.projectCode,
          title: p.title,
          division: p.division,
        },
      ]),
    );

    return paginatedOk(c, items, total, page, limit, (site) => ({
      ...serializeDoc(site),
      projectId: projMap.get(String(site.projectId)) || serializeDoc(site).projectId,
    }));
  },
);

operationsRoutes.post(
  '/projects/:projectId/sites',
  requireAuth,
  requirePermissions('sites.write'),
  async (c) => {
    const projectId = c.req.param('projectId');
    const projectOid = toObjectId(projectId);
    if (!projectOid) return fail(c, 404, 'Project not found', 'NotFoundException');

    const parsed = createSiteSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Site name and registered address are required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const project = await db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, {
      _id: projectOid,
    });
    if (!project) return fail(c, 404, 'Project not found', 'NotFoundException');

    const dto = parsed.data;
    const siteCode = await db.nextCode('SITE', LCW_ID_PREFIXES.SITE);
    const now = new Date();
    const doc = {
      siteCode,
      projectId: projectOid,
      ...(project.customerId ? { customerId: project.customerId } : {}),
      siteName: dto.siteName,
      registeredAddress: dto.registeredAddress,
      ...(dto.googleMapsUrl ? { googleMapsUrl: dto.googleMapsUrl } : {}),
      ...(dto.registeredCoordinates ? { registeredCoordinates: dto.registeredCoordinates } : {}),
      ...(dto.contactPersonName ? { contactPersonName: dto.contactPersonName } : {}),
      ...(dto.contactPersonMobile ? { contactPersonMobile: dto.contactPersonMobile } : {}),
      progressPercent: 0,
      status: SiteStatus.NOT_STARTED,
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.insertOne(COLLECTIONS.SITES, doc);
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SITE_CREATED',
      entityType: 'Site',
      entityId: String(inserted.insertedId),
      afterState: { siteCode, projectId, siteName: dto.siteName },
    });
    return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
  },
);

operationsRoutes.patch(
  '/sites/:id',
  requireAuth,
  requirePermissions('sites.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Site not found', 'NotFoundException');

    const parsed = updateSiteSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Invalid site update payload', 'BadRequestException');
    }
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof parsed.data.progressPercent === 'number') {
      $set.progressPercent = parsed.data.progressPercent;
    }
    if (parsed.data.status) $set.status = parsed.data.status;
    if (parsed.data.googleMapsUrl !== undefined) $set.googleMapsUrl = parsed.data.googleMapsUrl;

    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.SITES,
      { _id: oid },
      { $set },
    );
    if (!updated) return fail(c, 404, 'Site not found', 'NotFoundException');
    return ok(c, serializeDoc(updated));
  },
);

operationsRoutes.get(
  '/sites/:siteId/timeline',
  requireAuth,
  requirePermissions('sites.read'),
  async (c) => {
    const siteId = c.req.param('siteId');
    const siteOid = toObjectId(siteId);
    if (!siteOid) return fail(c, 404, 'Site not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const [progress, reports, gps] = await Promise.all([
      db.find<Record<string, unknown>>(
        COLLECTIONS.MOBILE_PROGRESS,
        { siteId: siteOid },
        { sort: { recordedAt: -1 }, limit: 100 },
      ),
      db.find<Record<string, unknown>>(
        COLLECTIONS.MOBILE_REPORTS,
        { siteId: siteOid },
        { sort: { submittedAt: -1 }, limit: 100 },
      ),
      db.find<Record<string, unknown>>(
        COLLECTIONS.GPS_EVENTS,
        { siteId: siteOid },
        { sort: { capturedAt: -1 }, limit: 100 },
      ),
    ]);

    const allEvents = [...progress, ...reports, ...gps];
    const techIds = Array.from(
      new Set(allEvents.map((e) => e.technicianId).filter(Boolean).map(String)),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const jobIds = Array.from(
      new Set(allEvents.map((e) => e.jobId).filter(Boolean).map(String)),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    const [techs, jobs] = await Promise.all([
      techIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, {
            _id: { $in: techIds },
          })
        : Promise.resolve([]),
      jobIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: { $in: jobIds } })
        : Promise.resolve([]),
    ]);

    const techMap = new Map(
      techs.map((t) => [
        String(t._id),
        {
          _id: String(t._id),
          technicianCode: t.technicianCode,
          firstName: t.firstName,
          lastName: t.lastName,
        },
      ]),
    );
    const jobMap = new Map(
      jobs.map((j) => [
        String(j._id),
        { _id: String(j._id), jobCode: j.jobCode, title: j.title },
      ]),
    );

    const decorate = (row: Record<string, unknown>) => ({
      ...serializeDoc(row),
      technicianId: techMap.get(String(row.technicianId)) || serializeDoc(row).technicianId,
      jobId: jobMap.get(String(row.jobId)) || serializeDoc(row).jobId,
    });

    return ok(c, {
      progress: progress.map(decorate),
      reports: reports.map(decorate),
      gps: gps.map(decorate),
    });
  },
);

// ========================
// JOBS & ASSIGNMENTS
// ========================

operationsRoutes.get(
  '/jobs',
  requireAuth,
  requirePermissions('jobs.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'updatedAt', 'scheduledDate', 'jobCode', 'title', 'priority', 'status'],
    });
    const filter: Record<string, unknown> = {};
    for (const key of ['division', 'priority', 'status']) {
      const v = c.req.query(key)?.trim();
      if (v) filter[key] = v;
    }
    const siteId = c.req.query('siteId')?.trim();
    if (siteId) {
      const sid = toObjectId(siteId);
      if (sid) filter.siteId = sid;
    }
    applySearchFilter(filter, searchRegex, ['jobCode', 'title', 'division', 'priority', 'status']);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.JOBS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.JOBS, filter),
    ]);

    const siteIds = Array.from(
      new Set(items.map((j) => j.siteId).filter(Boolean).map(String)),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const techIds = Array.from(
      new Set(
        items.flatMap((j) => (Array.isArray(j.activeTechnicianIds) ? j.activeTechnicianIds : [])).map(String),
      ),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    const [sites, techs] = await Promise.all([
      siteIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.SITES, { _id: { $in: siteIds } })
        : Promise.resolve([]),
      techIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, {
            _id: { $in: techIds },
          })
        : Promise.resolve([]),
    ]);
    const siteMap = new Map(
      sites.map((s) => [
        String(s._id),
        { _id: String(s._id), siteCode: s.siteCode, siteName: s.siteName },
      ]),
    );
    const techMap = new Map(
      techs.map((t) => [
        String(t._id),
        {
          _id: String(t._id),
          technicianCode: t.technicianCode,
          firstName: t.firstName,
          lastName: t.lastName,
          mobile: t.mobile,
        },
      ]),
    );

    return paginatedOk(c, items, total, page, limit, (job) => ({
      ...serializeDoc(job),
      siteId: siteMap.get(String(job.siteId)) || serializeDoc(job).siteId,
      activeTechnicianIds: Array.isArray(job.activeTechnicianIds)
        ? job.activeTechnicianIds.map((tid) => techMap.get(String(tid)) || String(tid))
        : [],
    }));
  },
);

operationsRoutes.get(
  '/jobs/:id',
  requireAuth,
  requirePermissions('jobs.read'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Job not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const job = await db.findOne<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: oid });
    if (!job) return fail(c, 404, 'Job not found', 'NotFoundException');

    const techIds = Array.isArray(job.activeTechnicianIds)
      ? job.activeTechnicianIds.map(String).map(toObjectId).filter((v): v is NonNullable<typeof v> => Boolean(v))
      : [];
    const [site, project, techs] = await Promise.all([
      job.siteId
        ? db.findOne<Record<string, unknown>>(COLLECTIONS.SITES, { _id: job.siteId })
        : Promise.resolve(null),
      job.projectId
        ? db.findOne<Record<string, unknown>>(COLLECTIONS.PROJECTS, { _id: job.projectId })
        : Promise.resolve(null),
      techIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, { _id: { $in: techIds } })
        : Promise.resolve([]),
    ]);

    return ok(c, {
      ...serializeDoc(job),
      ...(site ? { siteId: serializeDoc(site) } : {}),
      ...(project ? { projectId: serializeDoc(project) } : {}),
      activeTechnicianIds: techs.map((t) => ({
        _id: String(t._id),
        technicianCode: t.technicianCode,
        firstName: t.firstName,
        lastName: t.lastName,
        mobile: t.mobile,
      })),
    });
  },
);

operationsRoutes.get('/jobs/:id/completion-review', requireAuth, requirePermissions('jobs.assign'), async (c) => {
  if (c.get('user')!.userType === UserType.TECHNICIAN) return fail(c, 403, 'Supervisor access required', 'ForbiddenException');
  const oid = toObjectId(c.req.param('id'));
  const db = new WorkerDb(c.env);
  const job = oid && await db.findOne<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: oid });
  if (!job) return fail(c, 404, 'Job not found', 'NotFoundException');
  const report = job.completionReportId ? await db.findOne<Record<string, unknown>>(COLLECTIONS.MOBILE_REPORTS, { _id: job.completionReportId, jobId: oid }) : null;
  return ok(c, { status: job.completionReviewStatus || 'NOT_SUBMITTED', note: job.completionReviewNote, report: report ? serializeDoc(report) : null });
});
operationsRoutes.post('/jobs/:id/completion-review', requireAuth, requirePermissions('jobs.assign'), async (c) => {
  const actor = c.get('user')!;
  if (actor.userType === UserType.TECHNICIAN) return fail(c, 403, 'Supervisor access required', 'ForbiddenException');
  const body = z.object({ reportId: z.string(), decision: z.enum(['APPROVED','REJECTED']), note: z.string().trim().max(500).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success || (body.data.decision === 'REJECTED' && !body.data.note)) return fail(c, 400, 'Decision and rejection reason required', 'BadRequestException');
  const oid = toObjectId(c.req.param('id')), reportId = toObjectId(body.data.reportId);
  if (!oid || !reportId) return fail(c, 400, 'Invalid job or report', 'BadRequestException');
  const db = new WorkerDb(c.env);
  const report = await db.findOne<Record<string, unknown>>(COLLECTIONS.MOBILE_REPORTS, { _id: reportId, jobId: oid, customerConfirmed: true });
  if (!report) return fail(c, 409, 'Signed completion report not found', 'ConflictException');
  const now = new Date(), approved = body.data.decision === 'APPROVED';
  const job = await db.findOneAndUpdate<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: oid, completionReportId: reportId, completionReviewStatus: 'PENDING' }, { $set: { completionReviewStatus: body.data.decision, completionReviewNote: body.data.note || '', completionReviewedBy: toObjectId(actor.userId), completionReviewedAt: now, status: approved ? JobStatus.COMPLETED : JobStatus.FOLLOW_UP_REQUIRED, updatedAt: now } });
  if (!job) return fail(c, 409, 'Review already processed or superseded', 'ConflictException');
  if (approved) await db.updateMany(COLLECTIONS.ASSIGNMENTS, { jobId: oid, status: AssignmentStatus.ACTIVE }, { $set: { status: AssignmentStatus.COMPLETED, endedAt: now, updatedAt: now } });
  await recordAuditLog(db, { actorUserId: actor.userId, actorRole: actor.role, action: approved ? 'JOB_COMPLETION_APPROVED' : 'JOB_COMPLETION_REJECTED', entityType: 'Job', entityId: String(oid), afterState: { reportId: String(reportId) } });
  return ok(c, { status: body.data.decision });
});
operationsRoutes.post(
  '/jobs',
  requireAuth,
  requirePermissions('jobs.write'),
  async (c) => {
    const parsed = createJobSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Site, title, and division are required', 'BadRequestException');
    }
    const dto = parsed.data;
    const siteOid = toObjectId(dto.siteId);
    if (!siteOid) return fail(c, 404, 'Site not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const site = await db.findOne<Record<string, unknown>>(COLLECTIONS.SITES, { _id: siteOid });
    if (!site) return fail(c, 404, 'Site not found', 'NotFoundException');

    const jobCode = await db.nextCode('JOB', LCW_ID_PREFIXES.JOB);
    const actor = c.get('user')!;
    const now = new Date();
    const doc = {
      jobCode,
      projectId: site.projectId,
      siteId: site._id,
      title: dto.title,
      ...(dto.description ? { description: dto.description } : {}),
      division: dto.division,
      priority: dto.priority || JobPriority.MEDIUM,
      jobType: dto.jobType || JobType.INSTALLATION,
      status: JobStatus.OPEN,
      activeTechnicianIds: [],
      checklistTemplate: [],
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.insertOne(COLLECTIONS.JOBS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'JOB_CREATED',
      entityType: 'Job',
      entityId: String(inserted.insertedId),
      afterState: { jobCode, title: dto.title },
    });
    return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
  },
);

operationsRoutes.get(
  '/jobs/:id/assignments',
  requireAuth,
  requirePermissions('jobs.read'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Job not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const assignments = await db.find<Record<string, unknown>>(
      COLLECTIONS.ASSIGNMENTS,
      { jobId: oid },
      { sort: { assignedAt: -1 } },
    );

    const techIds = Array.from(
      new Set(assignments.map((a) => a.technicianId).filter(Boolean).map(String)),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const techs =
      techIds.length > 0
        ? await db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, {
            _id: { $in: techIds },
          })
        : [];
    const techMap = new Map(
      techs.map((t) => [
        String(t._id),
        {
          _id: String(t._id),
          technicianCode: t.technicianCode,
          firstName: t.firstName,
          lastName: t.lastName,
          mobile: t.mobile,
        },
      ]),
    );

    return ok(
      c,
      assignments.map((a) => ({
        ...serializeDoc(a),
        technicianId: techMap.get(String(a.technicianId)) || serializeDoc(a).technicianId,
      })),
    );
  },
);

operationsRoutes.post(
  '/jobs/:id/assign',
  requireAuth,
  requirePermissions('jobs.assign'),
  async (c) => {
    const jobId = c.req.param('id');
    const jobOid = toObjectId(jobId);
    if (!jobOid) return fail(c, 404, 'Job not found', 'NotFoundException');

    const parsed = assignTechniciansSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, 'At least one technician ID is required', 'BadRequestException');
    }

    const techOids = parsed.data.technicianIds.map(toObjectId);
    if (techOids.some((oid) => !oid)) {
      return fail(c, 400, 'Invalid technician ID provided', 'BadRequestException');
    }
    const validTechOids = techOids.filter((v): v is NonNullable<typeof v> => Boolean(v));

    const db = new WorkerDb(c.env);
    const job = await db.findOne<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: jobOid });
    if (!job) return fail(c, 404, 'Job not found', 'NotFoundException');

    const techs = await db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, {
      _id: { $in: validTechOids },
    });
    if (techs.length !== validTechOids.length) {
      return fail(c, 400, 'One or more technicians not found', 'BadRequestException');
    }
    for (const tech of techs) {
      if (typeof job.division === 'string' && !technicianDivisions({ department: tech.department, specializations: tech.specializations }).includes(job.division as BusinessDivision)) return fail(c, 400, `Technician ${String(tech.technicianCode)} is not assigned to this department`, 'BadRequestException');
      if (tech.verificationStatus !== VerificationStatus.VERIFIED || !tech.isActive) {
        return fail(
          c,
          400,
          `Technician ${String(tech.technicianCode)} is not verified and active; unapproved technicians cannot receive jobs`,
          'BadRequestException',
        );
      }
    }

    const actor = c.get('user')!;
    const now = new Date();
    const activeIds: unknown[] = Array.isArray(job.activeTechnicianIds)
      ? [...job.activeTechnicianIds]
      : [];
    const createdAssignments: Array<Record<string, unknown>> = [];

    for (const tech of techs) {
      const existing = await db.findOne(COLLECTIONS.ASSIGNMENTS, {
        jobId: job._id,
        technicianId: tech._id,
        status: AssignmentStatus.ACTIVE,
      });
      if (!existing) {
        const assignmentDoc = {
          jobId: job._id,
          siteId: job.siteId,
          technicianId: tech._id,
          status: AssignmentStatus.ACTIVE,
          assignedAt: now,
          assignedBy: toObjectId(actor.userId),
          createdAt: now,
          updatedAt: now,
        };
        const ins = await db.insertOne(COLLECTIONS.ASSIGNMENTS, assignmentDoc);
        createdAssignments.push(serializeDoc({ _id: ins.insertedId, ...assignmentDoc }));
      }
      if (!activeIds.some((id) => String(id) === String(tech._id))) {
        activeIds.push(tech._id);
      }
      await notifyUser(db, {
        recipientUserId: tech.userId,
        type: NotificationType.JOB_ASSIGNED,
        title: `New Job Assigned (${String(job.jobCode)})`,
        message: `You have been assigned to ${String(job.title)}.`,
        entityType: 'Job',
        entityId: jobId,
      });
    }

    const nextStatus =
      job.status === JobStatus.OPEN && activeIds.length > 0
        ? JobStatus.ASSIGNED
        : job.status;
    const updatedJob = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.JOBS,
      { _id: jobOid },
      { $set: { activeTechnicianIds: activeIds, status: nextStatus, updatedAt: now } },
    );

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'JOB_TECHNICIANS_ASSIGNED',
      entityType: 'Job',
      entityId: jobId,
      afterState: {
        jobCode: job.jobCode,
        assignedTechnicianIds: parsed.data.technicianIds,
      },
    });

    return ok(
      c,
      {
        job: serializeDoc(updatedJob || job),
        createdAssignments,
      },
      201,
    );
  },
);

operationsRoutes.post(
  '/jobs/:id/reassign',
  requireAuth,
  requirePermissions('jobs.assign'),
  async (c) => {
    const jobId = c.req.param('id');
    const jobOid = toObjectId(jobId);
    const parsed = reassignTechnicianSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!jobOid || !parsed.success) {
      return fail(c, 400, 'Invalid reassignment payload', 'BadRequestException');
    }
    const prevOid = toObjectId(parsed.data.previousTechnicianId);
    const nextOid = toObjectId(parsed.data.newTechnicianId);
    if (!prevOid || !nextOid) {
      return fail(c, 400, 'Invalid technician ID provided', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const job = await db.findOne<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: jobOid });
    if (!job) return fail(c, 404, 'Job not found', 'NotFoundException');

    const prevAssignment = await db.findOne<Record<string, unknown>>(
      COLLECTIONS.ASSIGNMENTS,
      {
        jobId: jobOid,
        technicianId: prevOid,
        status: AssignmentStatus.ACTIVE,
      },
    );
    if (!prevAssignment) {
      return fail(
        c,
        404,
        'Active assignment for the previous technician was not found',
        'NotFoundException',
      );
    }

    const newTech = await db.findOne<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, {
      _id: nextOid,
    });
    if (!newTech) {
      return fail(c, 404, 'Replacement technician not found', 'NotFoundException');
    }
    if (typeof job.division === 'string' && !technicianDivisions({ department: newTech.department, specializations: newTech.specializations }).includes(job.division as BusinessDivision)) return fail(c, 400, 'Replacement technician is not assigned to this department', 'BadRequestException');
    if (
      newTech.verificationStatus !== VerificationStatus.VERIFIED ||
      !newTech.isActive
    ) {
      return fail(
        c,
        400,
        'Replacement technician must be verified and active',
        'BadRequestException',
      );
    }

    const actor = c.get('user')!;
    const now = new Date();
    const updatedPrev = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.ASSIGNMENTS,
      { _id: prevAssignment._id },
      {
        $set: {
          status: AssignmentStatus.REASSIGNED,
          endedAt: now,
          reassignedBy: toObjectId(actor.userId),
          reassignmentReason: parsed.data.reason,
          ...(parsed.data.workSummary ? { workSummary: parsed.data.workSummary } : {}),
          updatedAt: now,
        },
      },
    );

    const newAssignDoc = {
      jobId: jobOid,
      siteId: job.siteId,
      technicianId: nextOid,
      status: AssignmentStatus.ACTIVE,
      assignedAt: now,
      assignedBy: toObjectId(actor.userId),
      replacedAssignmentId: prevAssignment._id,
      createdAt: now,
      updatedAt: now,
    };
    const insNew = await db.insertOne(COLLECTIONS.ASSIGNMENTS, newAssignDoc);

    const activeIds: unknown[] = (
      Array.isArray(job.activeTechnicianIds) ? job.activeTechnicianIds : []
    ).filter((id) => String(id) !== parsed.data.previousTechnicianId);
    if (!activeIds.some((id) => String(id) === String(nextOid))) {
      activeIds.push(nextOid);
    }
    const updatedJob = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.JOBS,
      { _id: jobOid },
      { $set: { activeTechnicianIds: activeIds, updatedAt: now } },
    );

    await notifyUser(db, {
      recipientUserId: newTech.userId,
      type: NotificationType.JOB_ASSIGNED,
      title: `Job Reassigned to You (${String(job.jobCode)})`,
      message: `You have been assigned to ${String(job.title)}.`,
      entityType: 'Job',
      entityId: jobId,
    });
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'JOB_TECHNICIAN_REASSIGNED',
      entityType: 'Job',
      entityId: jobId,
      afterState: {
        previousTechnicianId: parsed.data.previousTechnicianId,
        newTechnicianId: parsed.data.newTechnicianId,
        reason: parsed.data.reason,
      },
    });

    return ok(
      c,
      {
        previousAssignment: serializeDoc(updatedPrev || prevAssignment),
        newAssignment: serializeDoc({ _id: insNew.insertedId, ...newAssignDoc }),
        job: serializeDoc(updatedJob || job),
      },
      201,
    );
  },
);

operationsRoutes.post(
  '/jobs/:id/service-report',
  requireAuth,
  requirePermissions('jobs.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Job not found', 'NotFoundException');

    const body = (await c.req.json().catch(() => ({}))) as { findings?: string };
    const db = new WorkerDb(c.env);
    const job = await db.findOne<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: oid });
    if (!job) return fail(c, 404, 'Job not found', 'NotFoundException');

    const reportCode =
      (job.serviceReportCode as string) || (await db.nextCode('SR', 'LCW-SR'));
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.JOBS,
      { _id: oid },
      {
        $set: {
          serviceReportCode: reportCode,
          serviceReportIssuedAt: new Date(),
          ...(body.findings ? { serviceReportFindings: body.findings } : {}),
          updatedAt: new Date(),
        },
      },
    );
    return ok(c, serializeDoc(updated || job), 201);
  },
);

operationsRoutes.get(
  '/jobs/:id/service-report/pdf',
  requireAuth,
  requirePermissions('jobs.read'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Job not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const job = await db.findOne<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: oid });
    if (!job) return fail(c, 404, 'Job not found', 'NotFoundException');

    const pdf = buildLcwPdfBytes({
      title: 'FIELD SERVICE REPORT',
      documentCode: String(job.serviceReportCode || job.jobCode || id),
      subtitle: String(job.title || 'Service Job'),
      lines: [
        `Job Code: ${String(job.jobCode || '-')}`,
        `Division: ${String(job.division || '-')}`,
        `Priority: ${String(job.priority || '-')} | Status: ${String(job.status || '-')}`,
        `Findings: ${String(job.serviceReportFindings || job.description || 'Completed field inspection.')}`,
      ],
    });
    return pdfBinaryResponse(
      c,
      pdf,
      `${String(job.jobCode || 'job')}-service-report.pdf`,
      c.req.query('inline') === 'true',
    );
  },
);

// ========================
// MATERIALS & INVENTORY
// ========================

operationsRoutes.get(
  '/materials/low-stock',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const all = await db.find<Record<string, unknown>>(
      COLLECTIONS.MATERIALS,
      {},
      { sort: { currentStock: 1 }, limit: 500 },
    );
    const low = all.filter(
      (m) => Number(m.currentStock || 0) <= Number(m.reorderLevel ?? 5),
    );
    return ok(c, low.map(serializeDoc));
  },
);

operationsRoutes.post(
  '/materials',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const actor = c.get('user')!;
    const allowed =
      actor.role === UserRole.SUPER_ADMIN ||
      actor.permissions.includes('*') ||
      actor.permissions.includes('materials.write') ||
      actor.permissions.includes('materials.approve');
    if (!allowed) {
      return fail(c, 403, 'Insufficient permissions', 'ForbiddenException');
    }

    const parsed = createMaterialSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'SKU, name, and unit are required', 'BadRequestException');
    }
    const dto = parsed.data;
    const db = new WorkerDb(c.env);
    const dup = await db.findOne(COLLECTIONS.MATERIALS, { sku: dto.sku });
    if (dup) return fail(c, 409, 'Material SKU already exists', 'ConflictException');

    const initialStock = Math.max(0, Number(dto.initialStock || 0));
    const now = new Date();
    const matDoc = {
      sku: dto.sku,
      skuCode: dto.sku,
      name: dto.name,
      category: dto.category || 'General',
      unit: dto.unit,
      currentStock: initialStock,
      reorderLevel: Math.max(0, Number(dto.reorderLevel ?? 5)),
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.insertOne(COLLECTIONS.MATERIALS, matDoc);
    if (initialStock > 0) {
      await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
        materialId: inserted.insertedId,
        transactionType: 'RESTOCK',
        quantityDelta: initialStock,
        balanceAfter: initialStock,
        performedBy: toObjectId(actor.userId),
        remarks: 'Initial stock',
        createdAt: now,
        updatedAt: now,
      });
    }
    return ok(c, serializeDoc({ _id: inserted.insertedId, ...matDoc }), 201);
  },
);

operationsRoutes.post(
  '/materials/:id/restock',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const actor = c.get('user')!;
    const allowed =
      actor.role === UserRole.SUPER_ADMIN ||
      actor.permissions.includes('*') ||
      actor.permissions.includes('materials.write') ||
      actor.permissions.includes('materials.approve');
    if (!allowed) {
      return fail(c, 403, 'Insufficient permissions', 'ForbiddenException');
    }

    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Material not found', 'NotFoundException');

    const body = (await c.req.json().catch(() => ({}))) as {
      quantity?: number;
      vendorName?: string;
      invoiceReference?: string;
    };
    const qty = Number(body.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return fail(c, 400, 'Restock quantity must be positive', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const current = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIALS, {
      _id: oid,
    });
    if (!current) return fail(c, 404, 'Material not found', 'NotFoundException');

    const nextStock = Number(current.currentStock || 0) + qty;
    const now = new Date();
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.MATERIALS,
      { _id: oid },
      { $set: { currentStock: nextStock, updatedAt: now } },
    );

    const noteParts = [
      body.vendorName ? `Vendor: ${body.vendorName.trim()}` : '',
      body.invoiceReference ? `Ref: ${body.invoiceReference.trim()}` : '',
    ].filter(Boolean);
    await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
      materialId: oid,
      transactionType: 'RESTOCK',
      quantityDelta: qty,
      balanceAfter: nextStock,
      performedBy: toObjectId(actor.userId),
      remarks: noteParts.join(' | ') || 'Purchase restock',
      createdAt: now,
      updatedAt: now,
    });
    return ok(c, serializeDoc(updated || current), 201);
  },
);

operationsRoutes.get(
  '/material-requests',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'updatedAt', 'requestCode', 'workflowStatus'],
    });
    const filter: Record<string, unknown> = {};
    const status = (c.req.query('workflowStatus') || c.req.query('status'))?.trim();
    if (status) filter.workflowStatus = status;
    applySearchFilter(filter, searchRegex, ['requestCode', 'materialName', 'workflowStatus']);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.MATERIAL_REQUESTS, filter, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.MATERIAL_REQUESTS, filter),
    ]);

    const siteIds = Array.from(new Set(items.map((r) => r.siteId).filter(Boolean).map(String)))
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const jobIds = Array.from(new Set(items.map((r) => r.jobId).filter(Boolean).map(String)))
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const techIds = Array.from(
      new Set(items.map((r) => r.requestedByTechnicianId).filter(Boolean).map(String)),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    const [sites, jobs, techs] = await Promise.all([
      siteIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.SITES, { _id: { $in: siteIds } })
        : Promise.resolve([]),
      jobIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: { $in: jobIds } })
        : Promise.resolve([]),
      techIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, { _id: { $in: techIds } })
        : Promise.resolve([]),
    ]);
    const siteMap = new Map(
      sites.map((s) => [String(s._id), { _id: String(s._id), siteCode: s.siteCode, siteName: s.siteName }]),
    );
    const jobMap = new Map(
      jobs.map((j) => [String(j._id), { _id: String(j._id), jobCode: j.jobCode, title: j.title }]),
    );
    const techMap = new Map(
      techs.map((t) => [
        String(t._id),
        { _id: String(t._id), technicianCode: t.technicianCode, firstName: t.firstName, lastName: t.lastName },
      ]),
    );

    return paginatedOk(c, items, total, page, limit, (req) => ({
      ...serializeDoc(req),
      siteId: siteMap.get(String(req.siteId)) || serializeDoc(req).siteId,
      jobId: jobMap.get(String(req.jobId)) || serializeDoc(req).jobId,
      requestedByTechnicianId:
        techMap.get(String(req.requestedByTechnicianId)) ||
        serializeDoc(req).requestedByTechnicianId,
    }));
  },
);

operationsRoutes.post(
  '/material-requests',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const actor = c.get('user')!;
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body.jobId !== 'string' || typeof body.materialName !== 'string') {
      return fail(c, 400, 'jobId and materialName are required', 'BadRequestException');
    }
    const jobOid = toObjectId(body.jobId);
    if (!jobOid) return fail(c, 404, 'Job not found', 'NotFoundException');

    const db = new WorkerDb(c.env);
    const job = await db.findOne<Record<string, unknown>>(COLLECTIONS.JOBS, { _id: jobOid });
    if (!job) return fail(c, 404, 'Job not found', 'NotFoundException');

    const requestCode = await db.nextCode('MAT', LCW_ID_PREFIXES.MATERIAL_REQUEST);
    const now = new Date();
    const doc = {
      requestCode,
      projectId: job.projectId,
      siteId: job.siteId,
      jobId: job._id,
      requestedByTechnicianId: toObjectId(actor.technicianId!),
      materialName: body.materialName.trim(),
      unit: typeof body.unit === 'string' && body.unit.trim() ? body.unit.trim() : 'pcs',
      requestedQty: Math.max(1, Number(body.requestedQty || 1)),
      approvedQty: 0,
      dispatchedQty: 0,
      receivedQty: 0,
      usedQty: 0,
      remainingQty: 0,
      workflowStatus: MaterialRequestStatus.REQUESTED,
      createdAt: now,
      updatedAt: now,
    };
    const inserted = await db.insertOne(COLLECTIONS.MATERIAL_REQUESTS, doc);
    return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
  },
);

operationsRoutes.post(
  '/material-requests/:id/approve',
  requireAuth,
  requirePermissions('materials.approve'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Material request not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as { approvedQty?: number };
    const db = new WorkerDb(c.env);
    const reqDoc = await db.findOne<Record<string, unknown>>(
      COLLECTIONS.MATERIAL_REQUESTS,
      { _id: oid },
    );
    if (!reqDoc) return fail(c, 404, 'Material request not found', 'NotFoundException');

    const approvedQty = Number(body.approvedQty ?? reqDoc.requestedQty ?? 1);
    const actor = c.get('user')!;
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.MATERIAL_REQUESTS,
      { _id: oid },
      {
        $set: {
          approvedQty,
          workflowStatus: MaterialRequestStatus.APPROVED,
          status: MaterialRequestStatus.APPROVED,
          reviewedBy: toObjectId(actor.userId),
          updatedAt: new Date(),
        },
      },
    );
    return ok(c, serializeDoc(updated || reqDoc), 201);
  },
);

operationsRoutes.post(
  '/material-requests/:id/reject',
  requireAuth,
  requirePermissions('materials.approve'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Material request not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.MATERIAL_REQUESTS,
      { _id: oid },
      {
        $set: {
          workflowStatus: MaterialRequestStatus.REJECTED,
          status: MaterialRequestStatus.REJECTED,
          reviewedBy: toObjectId(actor.userId),
          ...(body.reason ? { rejectionReason: body.reason } : {}),
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Material request not found', 'NotFoundException');
    return ok(c, serializeDoc(updated), 201);
  },
);

operationsRoutes.post(
  '/material-requests/:id/dispatch',
  requireAuth,
  requirePermissions('materials.approve'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 404, 'Material request not found', 'NotFoundException');

    const body = (await c.req.json().catch(() => ({}))) as {
      dispatchedQty?: number;
      materialId?: string;
    };
    const db = new WorkerDb(c.env);
    const reqDoc = await db.findOne<Record<string, unknown>>(
      COLLECTIONS.MATERIAL_REQUESTS,
      { _id: oid },
    );
    if (!reqDoc) return fail(c, 404, 'Material request not found', 'NotFoundException');

    const dispatchedQty = Math.max(
      1,
      Number(body.dispatchedQty ?? reqDoc.approvedQty ?? reqDoc.requestedQty ?? 1),
    );
    const linkedMaterialOid =
      (body.materialId ? toObjectId(body.materialId) : null) ||
      (reqDoc.materialId ? toObjectId(String(reqDoc.materialId)) : null);

    let balanceAfter = 0;
    const now = new Date();
    if (linkedMaterialOid) {
      const mat = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIALS, {
        _id: linkedMaterialOid,
      });
      if (!mat) return fail(c, 404, 'Material item not found', 'NotFoundException');
      const currentStock = Number(mat.currentStock || 0);
      if (currentStock < dispatchedQty) {
        return fail(
          c,
          400,
          'Insufficient central inventory stock for dispatch',
          'BadRequestException',
        );
      }
      balanceAfter = currentStock - dispatchedQty;
      await db.updateOne(
        COLLECTIONS.MATERIALS,
        { _id: linkedMaterialOid },
        { $set: { currentStock: balanceAfter, updatedAt: now } },
      );
      if (balanceAfter <= Number(mat.reorderLevel ?? 5)) {
        await notifyCrmAdmins(db, {
          type: NotificationType.MATERIAL_REQUEST,
          title: `Low Stock Alert: ${String(mat.name)}`,
          message: `SKU ${String(mat.sku)} dropped to ${balanceAfter} ${String(mat.unit)}.`,
          entityType: 'Material',
          entityId: String(linkedMaterialOid),
        });
      }
    }

    const actor = c.get('user')!;
    const updated = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.MATERIAL_REQUESTS,
      { _id: oid },
      {
        $set: {
          ...(linkedMaterialOid ? { materialId: linkedMaterialOid } : {}),
          dispatchedQty,
          ...(Number(reqDoc.approvedQty || 0) === 0 ? { approvedQty: dispatchedQty } : {}),
          dispatchedBy: toObjectId(actor.userId),
          dispatchedAt: now,
          workflowStatus: MaterialRequestStatus.DISPATCHED,
          status: MaterialRequestStatus.DISPATCHED,
          updatedAt: now,
        },
      },
    );

    await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
      ...(linkedMaterialOid ? { materialId: linkedMaterialOid } : {}),
      materialRequestId: oid,
      projectId: reqDoc.projectId,
      siteId: reqDoc.siteId,
      transactionType: 'DISPATCH',
      quantityDelta: -dispatchedQty,
      balanceAfter,
      performedBy: toObjectId(actor.userId),
      remarks: `Dispatched for ${String(reqDoc.requestCode || id)}`,
      createdAt: now,
      updatedAt: now,
    });

    return ok(c, serializeDoc(updated || reqDoc), 201);
  },
);

operationsRoutes.post('/material-requests/:id/return-decision', requireAuth, requirePermissions('materials.approve'), async (c) => {
  const actor = c.get('user')!;
  if (actor.userType === UserType.TECHNICIAN) return fail(c, 403, 'Stock supervisor access required', 'ForbiddenException');
  const parsed = z.object({ operationId: z.string().min(1), decision: z.enum(['APPROVED','REJECTED']) }).safeParse(await c.req.json().catch(() => null));
  const oid = toObjectId(c.req.param('id'));
  if (!oid || !parsed.success) return fail(c, 400, 'Invalid return decision', 'BadRequestException');
  const db = new WorkerDb(c.env), now = new Date(), op = parsed.data.operationId;
  const req = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIAL_REQUESTS, { _id: oid, returnOperationId: op });
  if (!req || !['PENDING','PROCESSING'].includes(String(req.returnStatus))) return fail(c, 409, 'No pending return', 'ConflictException');
  const qty = Number(req.returnQty);
  if (!req.materialId || !Number.isFinite(qty) || qty <= 0 || qty > Number(req.remainingQty)) return fail(c, 409, 'Invalid stock balance', 'ConflictException');
  if (parsed.data.decision === 'REJECTED') {
    const rejected = await db.findOneAndUpdate(COLLECTIONS.MATERIAL_REQUESTS, { _id: oid, returnOperationId: op, returnStatus: 'PENDING' }, { $set: { returnStatus: 'REJECTED', updatedAt: now } });
    if (!rejected) return fail(c, 409, 'Return is being processed', 'ConflictException');
  } else {
    if (req.returnStatus === 'PENDING') {
      const claimed = await db.findOneAndUpdate(COLLECTIONS.MATERIAL_REQUESTS, { _id: oid, returnOperationId: op, returnStatus: 'PENDING' }, { $set: { returnStatus: 'PROCESSING', updatedAt: now } });
      if (!claimed) return fail(c, 409, 'Return changed; refresh', 'ConflictException');
    }
    const marker = String(oid) + ':' + op;
    const mat = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIALS, { _id: req.materialId });
    if (!mat) return fail(c, 409, 'Inventory item unavailable', 'ConflictException');
    await db.updateOne(COLLECTIONS.MATERIALS, { _id: req.materialId, returnedOperationIds: { $ne: marker } }, { $inc: { currentStock: qty }, $addToSet: { returnedOperationIds: marker }, $set: { updatedAt: now } });
    const remaining = Number(req.remainingQty) - qty;
    const complete = await db.findOneAndUpdate(COLLECTIONS.MATERIAL_REQUESTS, { _id: oid, returnOperationId: op, returnStatus: 'PROCESSING' }, { $set: { returnStatus: 'APPROVED', remainingQty: remaining, returnedQty: Number(req.returnedQty || 0) + qty, ...(remaining === 0 ? { workflowStatus: MaterialRequestStatus.CLOSED, status: MaterialRequestStatus.CLOSED } : {}), returnReviewedBy: toObjectId(actor.userId), returnReviewedAt: now, updatedAt: now } });
    if (!complete) return fail(c, 409, 'Return already reviewed; refresh', 'ConflictException');
  }
  await recordAuditLog(db, { actorUserId: actor.userId, actorRole: actor.role, action: 'MATERIAL_RETURN_' + parsed.data.decision, entityType: 'MaterialRequest', entityId: String(oid), afterState: { qty } });
  return ok(c, { status: parsed.data.decision });
});
operationsRoutes.get(
  '/inventory/transactions',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const { page, limit, skip, sort } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'transactionType', 'quantityDelta'],
    });
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.INVENTORY_TRANSACTIONS, {}, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.INVENTORY_TRANSACTIONS, {}),
    ]);
    const matIds = Array.from(new Set(items.map((t) => t.materialId).filter(Boolean).map(String)))
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
    const reqIds = Array.from(
      new Set(items.map((t) => t.materialRequestId).filter(Boolean).map(String)),
    )
      .map(toObjectId)
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    const [mats, reqs] = await Promise.all([
      matIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.MATERIALS, { _id: { $in: matIds } })
        : Promise.resolve([]),
      reqIds.length > 0
        ? db.find<Record<string, unknown>>(COLLECTIONS.MATERIAL_REQUESTS, {
            _id: { $in: reqIds },
          })
        : Promise.resolve([]),
    ]);
    const matMap = new Map(mats.map((m) => [String(m._id), { _id: String(m._id), sku: m.sku, name: m.name }]));
    const reqMap = new Map(
      reqs.map((r) => [String(r._id), { _id: String(r._id), requestCode: r.requestCode }]),
    );

    return paginatedOk(c, items, total, page, limit, (tx) => ({
      ...serializeDoc(tx),
      ...(tx.materialId
        ? { materialId: matMap.get(String(tx.materialId)) || serializeDoc(tx).materialId }
        : {}),
      ...(tx.materialRequestId
        ? {
            materialRequestId:
              reqMap.get(String(tx.materialRequestId)) || serializeDoc(tx).materialRequestId,
          }
        : {}),
    }));
  },
);

// ========================
// NOTIFICATIONS & REPORTS
// ========================

operationsRoutes.get('/notifications', requireAuth, async (c) => {
  const actor = c.get('user')!;
  const userOid = toObjectId(actor.userId);
  const { page, limit, skip, sort } = parseWorkerPagination(c, {
    defaultLimit: 10,
    defaultSortBy: 'createdAt',
    defaultSortOrder: 'desc',
    allowedSortFields: ['createdAt', 'isRead', 'type'],
  });
  const filter: Record<string, unknown> = userOid ? { recipientUserId: userOid } : {};
  const db = new WorkerDb(c.env);
  const [items, total, unreadCount] = await Promise.all([
    db.find<Record<string, unknown>>(COLLECTIONS.NOTIFICATIONS, filter, {
      sort,
      skip,
      limit,
    }),
    db.count(COLLECTIONS.NOTIFICATIONS, filter),
    db.count(COLLECTIONS.NOTIFICATIONS, { ...filter, isRead: false }),
  ]);

  const serialized = items.map(serializeDoc);
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return ok(c, {
    data: serialized,
    items: serialized,
    unreadCount,
    page,
    limit,
    total,
    totalRecords: total,
    totalPages,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPreviousPage: totalPages > 0 && page > 1,
  });
});

operationsRoutes.patch('/notifications/:id/read', requireAuth, async (c) => {
  const id = c.req.param('id');
  const oid = toObjectId(id);
  const actor = c.get('user')!;
  const userOid = toObjectId(actor.userId);
  if (!oid || !userOid) {
    return fail(c, 404, 'Notification not found', 'NotFoundException');
  }

  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate<Record<string, unknown>>(
    COLLECTIONS.NOTIFICATIONS,
    { _id: oid, recipientUserId: userOid },
    { $set: { isRead: true, read: true, readAt: new Date(), updatedAt: new Date() } },
  );
  if (!updated) return fail(c, 404, 'Notification not found', 'NotFoundException');
  return ok(c, serializeDoc(updated));
});

operationsRoutes.get(
  '/reports/sites',
  requireAuth,
  requirePermissions('reports.read'),
  async (c) => {
    const { page, limit, skip, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'submittedAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['reportType', 'summary']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.MOBILE_REPORTS, filter, {
        sort: { submittedAt: -1 },
        skip,
        limit,
      }),
      db.count(COLLECTIONS.MOBILE_REPORTS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, (row) => { const { customerSignatureJson: _signature, customerSignOffMobile: _mobile, ...publicReport } = row; return serializeDoc(publicReport); });
  },
);

operationsRoutes.get(
  '/reports/technicians',
  requireAuth,
  requirePermissions('reports.read'),
  async (c) => {
    const { page, limit, skip, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['technicianCode', 'firstName', 'lastName', 'mobile']);
    const db = new WorkerDb(c.env);
    const [techs, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, filter, { sort: { createdAt: -1 }, skip, limit }),
      db.count(COLLECTIONS.TECHNICIANS, filter),
    ]);
    const rows = await Promise.all(techs.map(async (t) => {
      const scope = { activeTechnicianIds: t._id };
      const [assignedJobs, completedJobs, totalGpsEvents] = await Promise.all([
        db.count(COLLECTIONS.JOBS, { ...scope, status: { $ne: 'CANCELLED' } }),
        db.count(COLLECTIONS.JOBS, { ...scope, status: JobStatus.COMPLETED }),
        db.count(COLLECTIONS.GPS_EVENTS, { technicianId: t._id }),
      ]);
      return { _id: String(t._id), technicianCode: t.technicianCode, name: String(t.firstName || '') + ' ' + String(t.lastName || ''), mobile: t.mobile, verificationStatus: t.verificationStatus, assignedJobs, pendingJobs: assignedJobs - completedJobs, activeJobs: assignedJobs - completedJobs, completedJobs, totalGpsEvents };
    }));
    return paginatedOk(c, rows, total, page, limit, (row) => row);
  },
);

operationsRoutes.get('/reports/activity', requireAuth, async (c) => {
  if (c.get('user')!.role !== UserRole.SUPER_ADMIN) return fail(c, 403, 'Super Admin access required', 'ForbiddenException');
  const { page, limit, skip, searchRegex } = parseWorkerPagination(c, { defaultLimit: 10 });
  const filter: Record<string, unknown> = {};
  applySearchFilter(filter, searchRegex, ['action', 'entityType', 'entityId']);
  const db = new WorkerDb(c.env);
  const [items, total] = await Promise.all([db.find<Record<string, unknown>>(COLLECTIONS.AUDIT_LOGS, filter, { sort: { createdAt: -1 }, skip, limit }), db.count(COLLECTIONS.AUDIT_LOGS, filter)]);
  return paginatedOk(c, items, total, page, limit, (row) => ({ _id: String(row._id), action: row.action, entityType: row.entityType, entityId: row.entityId, actorUserId: row.actorUserId ? String(row.actorUserId) : undefined, actorRole: row.actorRole, createdAt: row.createdAt }));
});
operationsRoutes.get(
  '/reports/jobs',
  requireAuth,
  requirePermissions('reports.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['jobCode', 'title', 'priority', 'status']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.JOBS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.JOBS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

operationsRoutes.get(
  '/reports/materials',
  requireAuth,
  requirePermissions('reports.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['requestCode', 'materialName', 'workflowStatus']);
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.MATERIAL_REQUESTS, filter, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.MATERIAL_REQUESTS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

operationsRoutes.get(
  '/reports/amc-expiry',
  requireAuth,
  requirePermissions('reports.read'),
  async (c) => {
    const { page, limit, skip } = parseWorkerPagination(c, { defaultLimit: 10 });
    const days = Math.max(1, Number(c.req.query('days') || 60));
    const cutoff = new Date(Date.now() + days * 86400 * 1000);
    const filter = { endDate: { $lte: cutoff } };
    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.AMC_CONTRACTS, filter, {
        sort: { endDate: 1 },
        skip,
        limit,
      }),
      db.count(COLLECTIONS.AMC_CONTRACTS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

import {
  EnquirySource,
  isValidOptionalEmail,
  LCW_ID_PREFIXES,
  LeadStatus,
  normalizeIndianMobile,
  NotificationType,
  ServiceCategory,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { sha256Hex } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import { rateLimit, requireAuth, requirePermissions } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const publicEnquirySchema = z.object({
  customerName: z.string().trim().min(2).max(100),
  mobile: z.string().trim().min(8),
  email: z.string().trim().optional(),
  serviceCategory: z.nativeEnum(ServiceCategory),
  location: z.string().trim().min(2).max(200),
  projectDescription: z.string().trim().min(10).max(2000),
  attachmentKeys: z.array(z.string()).max(5).optional(),
  sourcePage: z.string().trim().max(300).optional(),
  websitePage: z.string().trim().max(300).optional(),
  landingPage: z.string().trim().max(500).optional(),
  enquiryForm: z.string().trim().max(120).optional(),
  referrer: z.string().trim().max(500).optional(),
  utmSource: z.string().trim().max(120).optional(),
  utmMedium: z.string().trim().max(120).optional(),
  utmCampaign: z.string().trim().max(160).optional(),
  utmContent: z.string().trim().max(160).optional(),
  utmTerm: z.string().trim().max(160).optional(),
  websiteHoneypot: z.string().optional(),
});

const manualEnquirySchema = publicEnquirySchema.extend({
  source: z
    .enum([EnquirySource.MANUAL_CRM, EnquirySource.PHONE, EnquirySource.WHATSAPP])
    .optional(),
});

async function notifyCrmAdmins(
  db: WorkerDb,
  payload: {
    type: NotificationType;
    title: string;
    message: string;
    entityType: string;
    entityId: string;
  },
) {
  const adminRoles = await db.find<{ _id: unknown }>(COLLECTIONS.ROLES, {
    name: { $in: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  });
  if (adminRoles.length === 0) return;

  const admins = await db.find<{ _id: unknown }>(COLLECTIONS.USERS, {
    userType: UserType.CRM_STAFF,
    status: UserStatus.ACTIVE,
    roleId: { $in: adminRoles.map((r) => r._id) },
  });

  const now = new Date();
  for (const admin of admins) {
    await db.insertOne(COLLECTIONS.NOTIFICATIONS, {
      recipientUserId: admin._id,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      entityType: payload.entityType,
      entityId: payload.entityId,
      isRead: false,
      createdAt: now,
    });
  }
}

export const enquiriesRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

enquiriesRoutes.post(
  '/public/enquiries',
  rateLimit('public-enquiries', 10, 60_000),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = publicEnquirySchema.safeParse(raw);
    if (!parsed.success) {
      return fail(
        c,
        400,
        parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`),
        'BadRequestException',
      );
    }

    const dto = parsed.data;
    if (dto.websiteHoneypot && dto.websiteHoneypot.trim().length > 0) {
      return fail(c, 400, 'Spam verification failed', 'BadRequestException');
    }

    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      return fail(c, 400, 'Valid Indian mobile number is required', 'BadRequestException');
    }
    if (!isValidOptionalEmail(dto.email)) {
      return fail(c, 400, 'Invalid email format', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const enquiryCode = await db.nextCode('ENQ', LCW_ID_PREFIXES.ENQUIRY);
    const clientIp =
      c.req.header('CF-Connecting-IP') ||
      c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
    const ipHash = clientIp ? await sha256Hex(clientIp) : undefined;

    const existingDuplicate = await db.findOne<{ _id: unknown }>(
      COLLECTIONS.ENQUIRIES,
      {
        mobile,
        leadStatus: { $nin: [LeadStatus.LOST, LeadStatus.CONVERTED, LeadStatus.WON] },
      },
      { sort: { createdAt: -1 } },
    );

    const now = new Date();
    const doc = {
      enquiryCode,
      source: EnquirySource.WEBSITE,
      customerName: dto.customerName,
      mobile,
      email: dto.email?.trim() ? dto.email.trim().toLowerCase() : undefined,
      serviceCategory: dto.serviceCategory,
      location: dto.location,
      projectDescription: dto.projectDescription,
      attachmentKeys: (dto.attachmentKeys || []).slice(0, 5),
      sourcePage: dto.sourcePage || dto.websitePage || undefined,
      websitePage: dto.websitePage || dto.sourcePage || undefined,
      landingPage: dto.landingPage || undefined,
      enquiryForm: dto.enquiryForm || undefined,
      referrer: dto.referrer || undefined,
      utmSource: dto.utmSource || undefined,
      utmMedium: dto.utmMedium || undefined,
      utmCampaign: dto.utmCampaign || undefined,
      utmContent: dto.utmContent || undefined,
      utmTerm: dto.utmTerm || undefined,
      duplicateOfEnquiryId: existingDuplicate?._id,
      leadStatus: LeadStatus.NEW,
      followUps: [],
      ipHash,
      createdAt: now,
      updatedAt: now,
    };

    const inserted = await db.insertOne(COLLECTIONS.ENQUIRIES, doc);
    await notifyCrmAdmins(db, {
      type: NotificationType.NEW_ENQUIRY,
      title: `New Website Enquiry (${enquiryCode})`,
      message: `${dto.customerName} requested ${dto.serviceCategory} at ${dto.location}.`,
      entityType: 'Enquiry',
      entityId: String(inserted.insertedId),
    });

    return ok(
      c,
      {
        id: String(inserted.insertedId),
        enquiryCode,
        leadStatus: LeadStatus.NEW,
        createdAt: now.toISOString(),
      },
      201,
    );
  },
);

enquiriesRoutes.get(
  '/enquiries',
  requireAuth,
  requirePermissions('enquiries.read'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: [
        'createdAt',
        'updatedAt',
        'receivedAt',
        'customerName',
        'enquiryCode',
        'leadStatus',
        'priority',
        'source',
        'nextFollowUpDate',
      ],
    });

    const leadStatus = c.req.query('leadStatus') || c.req.query('status');
    const source = c.req.query('source');
    const priority = c.req.query('priority');
    const serviceCategory = c.req.query('serviceCategory');
    const assignedTo = c.req.query('assignedTo');
    const needsDuplicateReview = c.req.query('needsDuplicateReview');

    const filter: Record<string, unknown> = {};
    if (leadStatus) filter.leadStatus = leadStatus;
    if (source) filter.source = source;
    if (priority) filter.priority = priority;
    if (serviceCategory) filter.serviceCategory = serviceCategory;
    if (assignedTo) {
      const oid = toObjectId(assignedTo);
      filter.assignedTo = oid || assignedTo;
    }
    if (needsDuplicateReview === 'true') filter.needsDuplicateReview = true;
    else if (needsDuplicateReview === 'false') filter.needsDuplicateReview = false;

    applySearchFilter(filter, searchRegex, [
      'enquiryCode',
      'customerName',
      'mobile',
      'email',
      'location',
      'campaignName',
    ]);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find(COLLECTIONS.ENQUIRIES, filter, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.ENQUIRIES, filter),
    ]);

    return paginatedOk(c, items, total, page, limit, (item) => serializeDoc(item));
  },
);

enquiriesRoutes.post(
  '/enquiries',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = manualEnquirySchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, 'Invalid enquiry payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) return fail(c, 400, 'Valid mobile number required');
    if (!isValidOptionalEmail(dto.email)) return fail(c, 400, 'Invalid email');

    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const enquiryCode = await db.nextCode('ENQ', LCW_ID_PREFIXES.ENQUIRY);
    const now = new Date();
    const doc = {
      enquiryCode,
      source: dto.source || EnquirySource.MANUAL_CRM,
      customerName: dto.customerName,
      mobile,
      email: dto.email?.trim() ? dto.email.trim().toLowerCase() : undefined,
      serviceCategory: dto.serviceCategory,
      location: dto.location,
      projectDescription: dto.projectDescription,
      attachmentKeys: [],
      leadStatus: LeadStatus.NEW,
      followUps: [],
      createdAt: now,
      updatedAt: now,
    };

    const inserted = await db.insertOne(COLLECTIONS.ENQUIRIES, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MANUAL_ENQUIRY_CREATED',
      entityType: 'Enquiry',
      entityId: String(inserted.insertedId),
      afterState: { enquiryCode },
    });

    return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
  },
);

enquiriesRoutes.patch(
  '/enquiries/:id/assign',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 400, 'Invalid enquiry ID');

    const body = await c.req.json().catch(() => ({}));
    const assigneeOid = toObjectId(String((body as { assignedTo?: string }).assignedTo || ''));
    if (!assigneeOid) return fail(c, 400, 'Valid assignedTo ID required');

    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate(
      COLLECTIONS.ENQUIRIES,
      { _id: oid },
      { $set: { assignedTo: assigneeOid, updatedAt: new Date() } },
    );
    if (!updated) return fail(c, 404, 'Enquiry not found');

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ENQUIRY_ASSIGNED',
      entityType: 'Enquiry',
      entityId: id,
      afterState: { assignedTo: String(assigneeOid) },
    });

    return ok(c, serializeDoc(updated));
  },
);

enquiriesRoutes.patch(
  '/enquiries/:id/status',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 400, 'Invalid enquiry ID');

    const body = (await c.req.json().catch(() => ({}))) as { leadStatus?: LeadStatus };
    if (!body.leadStatus || !Object.values(LeadStatus).includes(body.leadStatus)) {
      return fail(c, 400, 'Valid leadStatus is required');
    }

    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate(
      COLLECTIONS.ENQUIRIES,
      { _id: oid },
      { $set: { leadStatus: body.leadStatus, updatedAt: new Date() } },
    );
    if (!updated) return fail(c, 404, 'Enquiry not found');

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ENQUIRY_STATUS_UPDATED',
      entityType: 'Enquiry',
      entityId: id,
      afterState: { leadStatus: body.leadStatus },
    });

    return ok(c, serializeDoc(updated));
  },
);

enquiriesRoutes.post(
  '/enquiries/:id/follow-ups',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 400, 'Invalid enquiry ID');

    const body = (await c.req.json().catch(() => ({}))) as {
      note?: string;
      nextFollowUpAt?: string;
    };
    if (!body.note || body.note.trim().length < 2) {
      return fail(c, 400, 'Follow-up note must be at least 2 characters');
    }

    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const entry = {
      note: body.note.trim(),
      nextFollowUpAt: body.nextFollowUpAt ? new Date(body.nextFollowUpAt) : undefined,
      addedBy: toObjectId(actor.userId),
      addedAt: new Date(),
    };
    const updated = await db.findOneAndUpdate(
      COLLECTIONS.ENQUIRIES,
      { _id: oid },
      { $push: { followUps: entry }, $set: { updatedAt: new Date() } },
    );
    if (!updated) return fail(c, 404, 'Enquiry not found');

    return ok(c, serializeDoc(updated), 201);
  },
);

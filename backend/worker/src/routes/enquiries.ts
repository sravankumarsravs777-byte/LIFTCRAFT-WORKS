import {
  EnquirySource,
  isValidOptionalEmail,
  LCW_ID_PREFIXES,
  LeadPriority,
  LeadStatus,
  normalizeIndianMobile,
  normalizeEnquiryMobile,
  NotificationType,
  ServiceCategory,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { sha256Hex, signShortLivedToken } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, getJwtAccessSecret, ok } from '../lib/http';
import { sanitizeStorageKey } from '../lib/supabase-storage';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import { rateLimit, requireAuth, requirePermissions } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const CLOSED_LEAD_STATUSES = [
  LeadStatus.LOST,
  LeadStatus.CONVERTED,
  LeadStatus.WON,
] as const;

function isValidUtcCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Parses an optional follow-up date (`YYYY-MM-DD` or strict ISO 8601 date-time),
 * rejecting calendar-overflow dates (e.g. `2026-02-30`) and malformed values.
 */
function parseFollowUpDateInput(
  raw?: unknown,
): { ok: true; date: Date | undefined } | { ok: false; message: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, date: undefined };
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Invalid follow-up date format.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, date: undefined };
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    if (!isValidUtcCalendarDate(year, month, day)) {
      return { ok: false, message: 'Invalid calendar date for next follow-up.' };
    }
    return { ok: true, date: new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0)) };
  }

  const isoDateTime =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})$/.exec(
      trimmed,
    );
  if (isoDateTime) {
    const year = Number(isoDateTime[1]);
    const month = Number(isoDateTime[2]);
    const day = Number(isoDateTime[3]);
    const hour = Number(isoDateTime[4]);
    const minute = Number(isoDateTime[5]);
    const second = isoDateTime[6] ? Number(isoDateTime[6]) : 0;
    if (
      !isValidUtcCalendarDate(year, month, day) ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return { ok: false, message: 'Invalid ISO 8601 date-time for next follow-up.' };
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, message: 'Invalid ISO 8601 date-time for next follow-up.' };
    }
    return { ok: true, date: parsed };
  }

  return {
    ok: false,
    message: 'Invalid follow-up date. Provide an ISO 8601 UTC date or YYYY-MM-DD.',
  };
}

async function detectDuplicateCandidates(
  db: WorkerDb,
  input: { mobile?: string; email?: string },
): Promise<{
  duplicateOfEnquiryId?: unknown;
  needsDuplicateReview: boolean;
  duplicateMatchReasons: string[];
}> {
  const reasons: string[] = [];
  let duplicateOfEnquiryId: unknown;

  const orClauses: Array<Record<string, unknown>> = [];
  if (input.mobile) orClauses.push({ mobile: input.mobile });
  if (input.email) orClauses.push({ email: input.email.toLowerCase() });

  if (orClauses.length > 0) {
    const existingEnquiry = await db.findOne<{
      _id: unknown;
      mobile?: string;
      email?: string;
    }>(
      COLLECTIONS.ENQUIRIES,
      {
        $or: orClauses,
        leadStatus: { $nin: [...CLOSED_LEAD_STATUSES] },
      },
      { sort: { createdAt: -1 } },
    );

    if (existingEnquiry) {
      duplicateOfEnquiryId = existingEnquiry._id;
      if (input.mobile && existingEnquiry.mobile === input.mobile) {
        reasons.push('PHONE_MATCH');
      }
      if (
        input.email &&
        existingEnquiry.email?.toLowerCase() === input.email.toLowerCase()
      ) {
        reasons.push('EMAIL_MATCH');
      }
    }

    const custOrClauses: Array<Record<string, unknown>> = [];
    if (input.mobile) custOrClauses.push({ primaryMobile: input.mobile });
    if (input.email) custOrClauses.push({ email: input.email.toLowerCase() });

    if (custOrClauses.length > 0) {
      const existingCustomer = await db.findOne<{ _id: unknown }>(
        COLLECTIONS.CUSTOMERS,
        { $or: custOrClauses },
      );
      if (existingCustomer) {
        reasons.push('EXISTING_CUSTOMER_MATCH');
      }
    }
  }

  return {
    duplicateOfEnquiryId,
    needsDuplicateReview: reasons.length > 0,
    duplicateMatchReasons: reasons,
  };
}

const publicEnquirySchema = z.object({
  customerName: z.string().trim().min(2).max(100),
  mobile: z.string().trim().min(7).max(40),
  email: z.string().trim().optional(),
  serviceCategory: z.nativeEnum(ServiceCategory),
  location: z.string().trim().min(2).max(200),
  projectDescription: z.string().trim().max(2000).optional(),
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
  mobile: z.string().trim().min(8),
  projectDescription: z.string().trim().min(10).max(2000),
  source: z.nativeEnum(EnquirySource).optional(),
  priority: z.nativeEnum(LeadPriority).optional(),
  campaignName: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
  nextFollowUpDate: z.string().trim().optional(),
  assignedTo: z.string().trim().optional(),
});

const resolveDuplicateSchema = z.object({
  resolution: z.enum(['DISMISS_DUPLICATE', 'LINK_EXISTING']),
  linkedCustomerId: z.string().trim().optional(),
});

const importCsvPayloadSchema = z.object({
  source: z.nativeEnum(EnquirySource),
  rows: z.array(z.unknown()).max(500),
});

const csvImportRowSchema = z.object({
  customerName: z.string().trim().min(2).max(100),
  mobile: z.string().trim().optional(),
  email: z.string().trim().optional(),
  location: z.string().trim().max(200).optional(),
  serviceCategory: z.nativeEnum(ServiceCategory).optional(),
  projectDescription: z.string().trim().max(2000).optional(),
  campaignName: z.string().trim().max(150).optional(),
  externalLeadId: z.string().trim().max(160).optional(),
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

    const mobile = normalizeEnquiryMobile(dto.mobile);
    if (!mobile) {
      return fail(c, 400, 'Valid Indian or international phone number is required', 'BadRequestException');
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

    const emailNormalized = dto.email?.trim()
      ? dto.email.trim().toLowerCase()
      : undefined;
    const dup = await detectDuplicateCandidates(db, {
      mobile,
      email: emailNormalized,
    });

    const now = new Date();
    const doc = {
      enquiryCode,
      source: EnquirySource.WEBSITE,
      sourcePlatform: 'WEBSITE',
      customerName: dto.customerName,
      mobile,
      email: emailNormalized,
      serviceCategory: dto.serviceCategory,
      location: dto.location,
      projectDescription: dto.projectDescription || '',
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
      receivedAt: now,
      ...(dup.duplicateOfEnquiryId ? { duplicateOfEnquiryId: dup.duplicateOfEnquiryId } : {}),
      needsDuplicateReview: dup.needsDuplicateReview,
      duplicateMatchReasons: dup.duplicateMatchReasons,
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
  '/enquiries/stats',
  requireAuth,
  requirePermissions('enquiries.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const now = new Date();
    const [
      totalLeads,
      newLeads,
      websiteLeads,
      whatsappLeads,
      instagramLeads,
      metaAdsLeads,
      googleAdsLeads,
      manualLeads,
      followUpsDue,
      duplicateReviewCount,
    ] = await Promise.all([
      db.count(COLLECTIONS.ENQUIRIES),
      db.count(COLLECTIONS.ENQUIRIES, { leadStatus: LeadStatus.NEW }),
      db.count(COLLECTIONS.ENQUIRIES, { source: EnquirySource.WEBSITE }),
      db.count(COLLECTIONS.ENQUIRIES, { source: EnquirySource.WHATSAPP }),
      db.count(COLLECTIONS.ENQUIRIES, { source: EnquirySource.INSTAGRAM_DM }),
      db.count(COLLECTIONS.ENQUIRIES, {
        source: {
          $in: [
            EnquirySource.FACEBOOK_LEAD_AD,
            EnquirySource.INSTAGRAM_LEAD_AD,
          ],
        },
      }),
      db.count(COLLECTIONS.ENQUIRIES, { source: EnquirySource.GOOGLE_ADS }),
      db.count(COLLECTIONS.ENQUIRIES, {
        source: {
          $in: [
            EnquirySource.MANUAL_CRM,
            EnquirySource.PHONE,
            EnquirySource.REFERRAL,
          ],
        },
      }),
      db.count(COLLECTIONS.ENQUIRIES, {
        leadStatus: { $nin: [...CLOSED_LEAD_STATUSES] },
        $or: [
          { nextFollowUpDate: { $lte: now } },
          { 'followUps.nextFollowUpDate': { $lte: now } },
          { 'followUps.nextFollowUpAt': { $lte: now } },
        ],
      }),
      db.count(COLLECTIONS.ENQUIRIES, { needsDuplicateReview: true }),
    ]);

    return ok(c, {
      totalLeads,
      newLeads,
      websiteLeads,
      whatsappLeads,
      instagramLeads,
      metaAdsLeads,
      googleAdsLeads,
      manualLeads,
      followUpsDue,
      duplicateReviewCount,
    });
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
    const followUpDue = c.req.query('followUpDue');
    const campaign = c.req.query('campaign')?.trim();
    const dateFrom = c.req.query('dateFrom');
    const dateTo = c.req.query('dateTo');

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

    if (campaign) {
      const esc = campaign.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { campaignName: { $regex: esc, $options: 'i' } },
            { utmCampaign: { $regex: esc, $options: 'i' } },
          ],
        },
      ];
    }

    if (dateFrom || dateTo) {
      const createdAtRange: Record<string, Date> = {};
      if (dateFrom) {
        const d = new Date(dateFrom);
        if (!Number.isNaN(d.getTime())) createdAtRange.$gte = d;
      }
      if (dateTo) {
        const d = new Date(dateTo);
        if (!Number.isNaN(d.getTime())) {
          d.setUTCHours(23, 59, 59, 999);
          createdAtRange.$lte = d;
        }
      }
      if (Object.keys(createdAtRange).length > 0) filter.createdAt = createdAtRange;
    }

    if (followUpDue === 'true') {
      const now = new Date();
      filter.$or = [
        { nextFollowUpDate: { $lte: now } },
        { 'followUps.nextFollowUpDate': { $lte: now } },
        { 'followUps.nextFollowUpAt': { $lte: now } },
      ];
      if (!leadStatus) {
        filter.leadStatus = { $nin: [...CLOSED_LEAD_STATUSES] };
      }
    }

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

    const parsedFollowUp = parseFollowUpDateInput(dto.nextFollowUpDate);
    if (!parsedFollowUp.ok) {
      return fail(c, 400, parsedFollowUp.message, 'BadRequestException');
    }

    let assigneeOid: ReturnType<typeof toObjectId> | undefined;
    if (dto.assignedTo) {
      assigneeOid = toObjectId(dto.assignedTo);
      if (!assigneeOid) {
        return fail(c, 400, 'Invalid assignedTo ID', 'BadRequestException');
      }
    }

    const emailNormalized = dto.email?.trim()
      ? dto.email.trim().toLowerCase()
      : undefined;
    const source = dto.source || EnquirySource.MANUAL_CRM;
    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const dup = await detectDuplicateCandidates(db, {
      mobile,
      email: emailNormalized,
    });
    const enquiryCode = await db.nextCode('ENQ', LCW_ID_PREFIXES.ENQUIRY);
    const now = new Date();
    const doc = {
      enquiryCode,
      source,
      sourcePlatform: source,
      customerName: dto.customerName,
      mobile,
      email: emailNormalized,
      serviceCategory: dto.serviceCategory,
      location: dto.location,
      projectDescription: dto.projectDescription,
      priority: dto.priority || LeadPriority.MEDIUM,
      campaignName: dto.campaignName?.trim() || undefined,
      notes: dto.notes?.trim() || undefined,
      nextFollowUpDate: parsedFollowUp.date,
      assignedTo: assigneeOid ?? undefined,
      receivedAt: now,
      attachmentKeys: [],
      ...(dup.duplicateOfEnquiryId ? { duplicateOfEnquiryId: dup.duplicateOfEnquiryId } : {}),
      needsDuplicateReview: dup.needsDuplicateReview,
      duplicateMatchReasons: dup.duplicateMatchReasons,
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
      afterState: { enquiryCode, source },
    });

    return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
  },
);

enquiriesRoutes.post(
  '/enquiries/import-csv',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = importCsvPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, 'Invalid CSV import payload', 'BadRequestException');
    }

    const { source, rows } = parsed.data;
    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);

    let imported = 0;
    let duplicates = 0;
    let failed = 0;
    const errors: Array<{ row: number; reason: string }> = [];

    const seenExternalKeys = new Set<string>();
    const seenMobiles = new Set<string>();
    const seenEmails = new Set<string>();

    for (let i = 0; i < rows.length; i += 1) {
      const rowParsed = csvImportRowSchema.safeParse(rows[i]);
      if (!rowParsed.success) {
        failed += 1;
        errors.push({
          row: i + 1,
          reason: rowParsed.error.issues[0]?.message || 'Invalid CSV row',
        });
        continue;
      }

      const row = rowParsed.data;
      const rawMobile = row.mobile?.trim() || '';
      const rawEmail = row.email?.trim() || '';

      let normalizedMobile: string | undefined;
      if (rawMobile) {
        const normalized = normalizeIndianMobile(rawMobile);
        if (!normalized) {
          failed += 1;
          errors.push({ row: i + 1, reason: 'Invalid Indian mobile number' });
          continue;
        }
        normalizedMobile = normalized;
      }

      if (rawEmail && !isValidOptionalEmail(rawEmail)) {
        failed += 1;
        errors.push({ row: i + 1, reason: 'Invalid email format' });
        continue;
      }
      const normalizedEmail = rawEmail ? rawEmail.toLowerCase() : undefined;

      if (!normalizedMobile && !normalizedEmail) {
        failed += 1;
        errors.push({ row: i + 1, reason: 'Mobile number or email is required' });
        continue;
      }

      const extId = row.externalLeadId?.trim() || undefined;
      const idempotencyKey = extId ? `CSV:${source}:${extId}` : undefined;

      if (
        (idempotencyKey && seenExternalKeys.has(idempotencyKey)) ||
        (normalizedMobile && seenMobiles.has(normalizedMobile)) ||
        (normalizedEmail && seenEmails.has(normalizedEmail))
      ) {
        duplicates += 1;
        continue;
      }

      const duplicateClauses: Array<Record<string, unknown>> = [];
      if (idempotencyKey) duplicateClauses.push({ idempotencyKey });
      if (extId) duplicateClauses.push({ sourcePlatform: source, externalLeadId: extId });
      if (normalizedMobile) duplicateClauses.push({ mobile: normalizedMobile });
      if (normalizedEmail) duplicateClauses.push({ email: normalizedEmail });

      const existing = await db.findOne<{ _id: unknown }>(COLLECTIONS.ENQUIRIES, {
        $or: duplicateClauses,
      });
      if (existing) {
        duplicates += 1;
        continue;
      }

      if (idempotencyKey) seenExternalKeys.add(idempotencyKey);
      if (normalizedMobile) seenMobiles.add(normalizedMobile);
      if (normalizedEmail) seenEmails.add(normalizedEmail);

      const now = new Date();
      const enquiryCode = await db.nextCode('ENQ', LCW_ID_PREFIXES.ENQUIRY);
      const doc = {
        enquiryCode,
        source,
        sourcePlatform: source,
        customerName: row.customerName,
        mobile: normalizedMobile,
        email: normalizedEmail,
        serviceCategory: row.serviceCategory || ServiceCategory.PASSENGER_ELEVATOR,
        location: row.location?.trim() || 'Not specified',
        projectDescription: row.projectDescription?.trim() || 'Imported via CSV',
        campaignName: row.campaignName?.trim() || undefined,
        externalLeadId: extId,
        idempotencyKey,
        priority: LeadPriority.MEDIUM,
        leadStatus: LeadStatus.NEW,
        attachmentKeys: [],
        followUps: [],
        needsDuplicateReview: false,
        duplicateMatchReasons: [],
        receivedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      await db.insertOne(COLLECTIONS.ENQUIRIES, doc);
      imported += 1;
    }

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ENQUIRY_CSV_IMPORTED',
      entityType: 'Enquiry',
      entityId: 'bulk-csv',
      afterState: { source, total: rows.length, imported, duplicates, failed },
    });

    return ok(
      c,
      {
        total: rows.length,
        imported,
        duplicates,
        failed,
        errors,
      },
      201,
    );
  },
);

enquiriesRoutes.post(
  '/enquiries/:id/resolve-duplicate',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 400, 'Invalid enquiry ID');

    const raw = await c.req.json().catch(() => null);
    const parsed = resolveDuplicateSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, 'Valid duplicate resolution is required', 'BadRequestException');
    }

    const dto = parsed.data;
    let linkedCustomerOid: ReturnType<typeof toObjectId> = null;
    if (dto.resolution === 'LINK_EXISTING') {
      linkedCustomerOid = toObjectId(dto.linkedCustomerId || '');
      if (!linkedCustomerOid) {
        return fail(c, 400, 'Valid linkedCustomerId required', 'BadRequestException');
      }
    }

    const db = new WorkerDb(c.env);
    const existing = await db.findOne(COLLECTIONS.ENQUIRIES, { _id: oid });
    if (!existing) return fail(c, 404, 'Enquiry not found');

    if (dto.resolution === 'LINK_EXISTING' && linkedCustomerOid) {
      const customer = await db.findOne(COLLECTIONS.CUSTOMERS, {
        _id: linkedCustomerOid,
      });
      if (!customer) {
        return fail(c, 404, 'Linked customer not found', 'NotFoundException');
      }
    }

    const now = new Date();
    const $set: Record<string, unknown> = {
      needsDuplicateReview: false,
      duplicateMatchReasons: [],
      updatedAt: now,
    };
    const $unset: Record<string, ''> = {
      duplicateOfEnquiryId: '',
    };

    if (dto.resolution === 'LINK_EXISTING' && linkedCustomerOid) {
      $set.convertedCustomerId = linkedCustomerOid;
      $set.leadStatus = LeadStatus.CONVERTED;
    }

    const updated = await db.findOneAndUpdate(
      COLLECTIONS.ENQUIRIES,
      { _id: oid },
      { $set, $unset },
    );
    if (!updated) return fail(c, 404, 'Enquiry not found');

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ENQUIRY_DUPLICATE_RESOLVED',
      entityType: 'Enquiry',
      entityId: id,
      afterState: dto,
    });

    return ok(c, serializeDoc(updated));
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

    const raw = await c.req.json().catch(() => null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return fail(c, 400, 'Invalid follow-up payload', 'BadRequestException');
    }
    const body = raw as {
      note?: unknown;
      nextFollowUpDate?: unknown;
      nextFollowUpAt?: unknown;
    };
    if (typeof body.note !== 'string' || body.note.trim().length < 2) {
      return fail(c, 400, 'Follow-up note must be at least 2 characters');
    }

    const parsedDate = parseFollowUpDateInput(body.nextFollowUpDate);
    if (!parsedDate.ok) {
      return fail(c, 400, parsedDate.message, 'BadRequestException');
    }
    const parsedAt = parseFollowUpDateInput(body.nextFollowUpAt);
    if (!parsedAt.ok) {
      return fail(c, 400, parsedAt.message, 'BadRequestException');
    }
    const nextDate = parsedDate.date ?? parsedAt.date;

    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const loggedAt = new Date();
    const actorOid = toObjectId(actor.userId);
    const entry = {
      note: body.note,
      loggedAt,
      createdAt: loggedAt,
      addedAt: loggedAt,
      ...(nextDate
        ? {
            nextFollowUpDate: nextDate,
            nextFollowUpAt: nextDate,
          }
        : {}),
      createdBy: actorOid,
      addedBy: actorOid,
    };
    const updated = await db.findOneAndUpdate(
      COLLECTIONS.ENQUIRIES,
      { _id: oid },
      {
        $push: { followUps: entry },
        $set: {
          updatedAt: loggedAt,
          ...(nextDate ? { nextFollowUpDate: nextDate } : {}),
        },
      },
    );
    if (!updated) return fail(c, 404, 'Enquiry not found');

    return ok(c, serializeDoc(updated), 201);
  },
);

enquiriesRoutes.post(
  '/enquiries/:id/convert',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 400, 'Invalid enquiry ID', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const enq = await db.findOne<Record<string, unknown>>(COLLECTIONS.ENQUIRIES, {
      _id: oid,
    });
    if (!enq) return fail(c, 404, 'Enquiry not found', 'NotFoundException');

    if (enq.convertedCustomerId) {
      const existingCustomer = await db.findOne<Record<string, unknown>>(
        COLLECTIONS.CUSTOMERS,
        { _id: enq.convertedCustomerId },
      );
      if (existingCustomer) {
        return ok(c, {
          enquiry: serializeDoc(enq),
          customer: serializeDoc(existingCustomer),
        });
      }
    }

    const actor = c.get('user')!;
    const now = new Date();
    const matchClauses: Array<Record<string, unknown>> = [];
    if (typeof enq.mobile === 'string' && enq.mobile) {
      matchClauses.push({ primaryMobile: enq.mobile });
    }
    if (typeof enq.email === 'string' && enq.email) {
      matchClauses.push({ email: enq.email.toLowerCase() });
    }

    if (matchClauses.length > 0) {
      const matched = await db.findOne<Record<string, unknown>>(
        COLLECTIONS.CUSTOMERS,
        { $or: matchClauses },
      );
      if (matched) {
        const updatedEnq = await db.findOneAndUpdate<Record<string, unknown>>(
          COLLECTIONS.ENQUIRIES,
          { _id: oid },
          {
            $set: {
              convertedCustomerId: matched._id,
              leadStatus: LeadStatus.CONVERTED,
              needsDuplicateReview: false,
              updatedAt: now,
            },
          },
        );
        await recordAuditLog(db, {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'ENQUIRY_LINKED_EXISTING_CUSTOMER',
          entityType: 'Enquiry',
          entityId: id,
          afterState: { customerId: String(matched._id) },
        });
        return ok(c, {
          enquiry: serializeDoc(updatedEnq || enq),
          customer: serializeDoc(matched),
        });
      }
    }

    if (typeof enq.mobile !== 'string' || !enq.mobile) {
      return fail(
        c,
        400,
        'Mobile number is required before creating a new customer record.',
        'BadRequestException',
      );
    }

    const customerCode = await db.nextCode('CUS', LCW_ID_PREFIXES.CUSTOMER);
    const customerDoc = {
      customerCode,
      name: String(enq.customerName || 'Customer'),
      primaryMobile: enq.mobile,
      ...(typeof enq.email === 'string' && enq.email ? { email: enq.email } : {}),
      ...(typeof enq.location === 'string' && enq.location
        ? { billingAddress: enq.location }
        : {}),
      sourceEnquiryId: oid,
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const insertedCustomer = await db.insertOne(COLLECTIONS.CUSTOMERS, customerDoc);
    const updatedEnq = await db.findOneAndUpdate<Record<string, unknown>>(
      COLLECTIONS.ENQUIRIES,
      { _id: oid },
      {
        $set: {
          convertedCustomerId: insertedCustomer.insertedId,
          leadStatus: LeadStatus.CONVERTED,
          needsDuplicateReview: false,
          updatedAt: now,
        },
      },
    );
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'ENQUIRY_CONVERTED_TO_CUSTOMER',
      entityType: 'Enquiry',
      entityId: id,
      afterState: { customerCode },
    });

    return ok(
      c,
      {
        enquiry: serializeDoc(updatedEnq || enq),
        customer: serializeDoc({ _id: insertedCustomer.insertedId, ...customerDoc }),
      },
      201,
    );
  },
);

enquiriesRoutes.get(
  '/enquiries/:id/attachments/signed-url',
  requireAuth,
  requirePermissions('enquiries.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Enquiry not found', 'NotFoundException');
    const storageKey = sanitizeStorageKey(c.req.query('storageKey') || '');

    const db = new WorkerDb(c.env);
    const enq = await db.findOne<{ attachmentKeys?: string[] }>(COLLECTIONS.ENQUIRIES, {
      _id: oid,
    });
    if (!enq) return fail(c, 404, 'Enquiry not found', 'NotFoundException');

    const keys = Array.isArray(enq.attachmentKeys) ? enq.attachmentKeys : [];
    if (!keys.includes(storageKey)) {
      return fail(c, 404, 'Attachment not found on enquiry', 'NotFoundException');
    }

    const mimeType = storageKey.endsWith('.png')
      ? 'image/png'
      : storageKey.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';

    const token = await signShortLivedToken(
      { bucket: 'private', storageKey, mimeType },
      getJwtAccessSecret(c.env),
      90,
    );
    return ok(c, {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 90,
    });
  },
);

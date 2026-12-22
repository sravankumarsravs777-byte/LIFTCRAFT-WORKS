import { EJSON, ObjectId } from 'bson';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
}));

import {
  EnquirySource,
  LeadPriority,
  LeadStatus,
  ServiceCategory,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import { createApp } from '../src';
import { signJwtHs256 } from '../src/lib/crypto';
import type { WorkerEnv } from '../src/types';

type Doc = Record<string, unknown>;

function sameScalar(left: unknown, right: unknown): boolean {
  if (left instanceof ObjectId || right instanceof ObjectId) {
    return String(left) === String(right);
  }
  if (left instanceof Date || right instanceof Date) {
    return new Date(left as Date).getTime() === new Date(right as Date).getTime();
  }
  return left === right;
}

function resolvePathValues(doc: Doc, path: string): unknown[] {
  const parts = path.split('.');
  let current: unknown[] = [doc];
  for (const part of parts) {
    const next: unknown[] = [];
    for (const item of current) {
      if (Array.isArray(item)) {
        for (const el of item) {
          if (el && typeof el === 'object' && part in el) {
            next.push((el as Doc)[part]);
          }
        }
      } else if (item && typeof item === 'object' && part in item) {
        const val = (item as Doc)[part];
        if (Array.isArray(val)) {
          next.push(...val);
        } else {
          next.push(val);
        }
      }
    }
    current = next;
  }
  return current;
}

function compareLte(actual: unknown, bound: unknown): boolean {
  if (actual === undefined || actual === null) return false;
  if (bound instanceof Date || actual instanceof Date) {
    const aMs = actual instanceof Date ? actual.getTime() : new Date(String(actual)).getTime();
    const bMs = bound instanceof Date ? bound.getTime() : new Date(String(bound)).getTime();
    return Number.isFinite(aMs) && Number.isFinite(bMs) && aMs <= bMs;
  }
  return Number(actual) <= Number(bound);
}

function matchesCondition(actualValues: unknown[], expected: unknown, hasDirectKey: boolean): boolean {
  if (expected && typeof expected === 'object' && !(expected instanceof ObjectId) && !(expected instanceof Date)) {
    const op = expected as Record<string, unknown>;
    if ('$in' in op) {
      const candidates = op.$in as unknown[];
      return actualValues.some((val) => candidates.some((item) => sameScalar(val, item)));
    }
    if ('$nin' in op) {
      const excluded = op.$nin as unknown[];
      return !actualValues.some((val) => excluded.some((item) => sameScalar(val, item)));
    }
    if ('$lte' in op) {
      return actualValues.some((val) => compareLte(val, op.$lte));
    }
    if ('$gt' in op) {
      return actualValues.some((val) => Number(val) > Number(op.$gt));
    }
  }
  if (!hasDirectKey && actualValues.length === 0) {
    return sameScalar(undefined, expected);
  }
  return actualValues.some((val) => sameScalar(val, expected));
}

function matchesFilter(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') {
      return (expected as Doc[]).some((branch) => matchesFilter(doc, branch));
    }
    if (key === '$and') {
      return (expected as Doc[]).every((branch) => matchesFilter(doc, branch));
    }
    if (key.includes('.')) {
      const vals = resolvePathValues(doc, key);
      return matchesCondition(vals, expected, vals.length > 0);
    }
    const hasKey = key in doc;
    return matchesCondition(hasKey ? [doc[key]] : [], expected, hasKey);
  });
}

function applyUpdate(doc: Doc, update: Doc): void {
  const set = (update.$set || {}) as Doc;
  const unset = (update.$unset || {}) as Doc;
  const push = (update.$push || {}) as Doc;
  Object.assign(doc, set);
  for (const key of Object.keys(unset)) {
    delete doc[key];
  }
  for (const [key, value] of Object.entries(push)) {
    const existing = Array.isArray(doc[key]) ? doc[key] : [];
    doc[key] = [...existing, value];
  }
}

class InMemoryEnquiryPool {
  readonly collections = new Map<string, Doc[]>();
  private counter = 0;

  checkRateLimit = vi.fn().mockResolvedValue({
    allowed: true,
    remaining: 99,
    resetAt: Date.now() + 60_000,
  });

  find = vi.fn(async (collection: string, filterJson?: string, options?: {
    sort?: Record<string, 1 | -1>;
    skip?: number;
    limit?: number;
  }) => {
    const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
    let rows = (this.collections.get(collection) || []).filter((doc) => matchesFilter(doc, filter));
    if (options?.sort) {
      const [[field, dir]] = Object.entries(options.sort);
      rows = [...rows].sort((a, b) => {
        const av = a[field] instanceof Date ? (a[field] as Date).getTime() : String(a[field] ?? '');
        const bv = b[field] instanceof Date ? (b[field] as Date).getTime() : String(b[field] ?? '');
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * dir;
      });
    }
    const skip = options?.skip ?? 0;
    const limit = options?.limit ?? rows.length;
    return EJSON.stringify(rows.slice(skip, skip + limit));
  });

  findOne = vi.fn(async (collection: string, filterJson: string, options?: { sort?: Record<string, 1 | -1> }) => {
    const filter = EJSON.parse(filterJson) as Doc;
    let rows = (this.collections.get(collection) || []).filter((doc) => matchesFilter(doc, filter));
    if (options?.sort) {
      const [[field, dir]] = Object.entries(options.sort);
      rows = [...rows].sort((a, b) => {
        const av = a[field] instanceof Date ? (a[field] as Date).getTime() : String(a[field] ?? '');
        const bv = b[field] instanceof Date ? (b[field] as Date).getTime() : String(b[field] ?? '');
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * dir;
      });
    }
    return rows[0] ? EJSON.stringify(rows[0]) : null;
  });

  count = vi.fn(async (collection: string, filterJson?: string) => {
    const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
    return (this.collections.get(collection) || []).filter((doc) => matchesFilter(doc, filter)).length;
  });

  insertOne = vi.fn(async (collection: string, docJson: string) => {
    const doc = EJSON.parse(docJson) as Doc;
    const insertedId = (doc._id as ObjectId) || new ObjectId();
    const list = this.collections.get(collection) || [];
    list.push({ ...doc, _id: insertedId });
    this.collections.set(collection, list);
    return EJSON.stringify({ insertedId, acknowledged: true });
  });

  findOneAndUpdate = vi.fn(async (collection: string, filterJson: string, updateJson: string) => {
    const filter = EJSON.parse(filterJson) as Doc;
    const update = EJSON.parse(updateJson) as Doc;
    const rows = this.collections.get(collection) || [];
    const target = rows.find((doc) => matchesFilter(doc, filter));
    if (!target) return null;
    applyUpdate(target, update);
    return EJSON.stringify(target);
  });

  nextCode = vi.fn(async (_key: string, prefix: string) => {
    this.counter += 1;
    return `${prefix}-${String(this.counter).padStart(4, '0')}`;
  });
}

function makeEnv(pool: InMemoryEnquiryPool): WorkerEnv {
  return {
    NODE_ENV: 'staging',
    MONGODB_URI: 'mongodb://test',
    MONGODB_DB_NAME: 'lcw_staging',
    JWT_ACCESS_SECRET: 's'.repeat(64),
    JWT_REFRESH_SECRET: 'r'.repeat(64),
    KYC_ENCRYPTION_KEY: 'k'.repeat(64),
    CORS_ORIGINS: 'https://staging.lcw-crm.pages.dev',
    MONGO_POOL: {
      idFromName: vi.fn(() => 'pool'),
      get: vi.fn(() => pool),
    } as unknown as WorkerEnv['MONGO_POOL'],
  };
}

async function seedStaffToken(
  pool: InMemoryEnquiryPool,
  permissions: string[],
  role = UserRole.MANAGER,
): Promise<string> {
  const roleId = new ObjectId();
  const userId = new ObjectId();
  pool.collections.set('roles', [{ _id: roleId, name: role, permissionKeys: permissions }]);
  pool.collections.set('users', [
    {
      _id: userId,
      fullName: 'Sales Manager',
      mobile: '9999988888',
      email: 'sales@liftcraftworks.in',
      passwordHash: 'unused',
      userType: UserType.CRM_STAFF,
      roleId,
      status: UserStatus.ACTIVE,
      refreshTokenHashes: [],
    },
  ]);
  return signJwtHs256({ sub: String(userId), userType: UserType.CRM_STAFF }, 's'.repeat(64), 900);
}

describe('enquiries Worker routes', () => {
  let pool: InMemoryEnquiryPool;
  let env: WorkerEnv;

  beforeEach(() => {
    pool = new InMemoryEnquiryPool();
    env = makeEnv(pool);
  });

  it('accepts website enquiries with no message and international contact numbers', async () => {
    const app = createApp();
    const base = { customerName: 'QA Website Enquiry', serviceCategory: ServiceCategory.HOME_ELEVATOR, location: 'Test City' };
    const submit = (payload: Record<string, unknown>) => app.fetch(new Request('https://api.example.com/api/v1/public/enquiries', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }), env);
    const domestic = await submit({ ...base, mobile: '+91 98765 43210' });
    expect(domestic.status).toBe(201);
    expect((await domestic.json() as { data: { enquiryCode: string } }).data.enquiryCode).toMatch(/^LCW-ENQ-/);
    const international = await submit({ ...base, mobile: '+1 202 555 0123', projectDescription: 'Quote' });
    expect(international.status).toBe(201);
    const rows = pool.collections.get('enquiries') || [];
    expect(rows).toHaveLength(2);
    expect(rows[0].mobile).toBe('9876543210');
    expect(rows[0].projectDescription).toBe('');
    expect(rows[1].mobile).toBe('+12025550123');
    expect(rows[1].projectDescription).toBe('Quote');
    for (const mobile of ['9876543210abc', '987654321', '+9198765432100', '+999123456789']) {
      const invalid = await submit({ ...base, mobile });
      expect(invalid.status).toBe(400);
    }
    expect(pool.collections.get('enquiries') || []).toHaveLength(2);
    const long = await submit({ ...base, mobile: '9876543210', projectDescription: 'x'.repeat(2001) });
    expect(long.status).toBe(400);
  });

  it('enforces auth and enquiries.read / enquiries.write permissions across enquiry endpoints', async () => {
    const app = createApp();
    const readOnlyToken = await seedStaffToken(pool, ['enquiries.read']);
    const noEnquiryToken = await signJwtHs256(
      { sub: String(new ObjectId()), userType: UserType.CRM_STAFF },
      's'.repeat(64),
      900,
    );

    const unauthStats = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries/stats'),
      env,
    );
    expect(unauthStats.status).toBe(401);

    // Seed a user with no permissions to check 403 explicitly
    const limitedRoleId = new ObjectId();
    const limitedUserId = new ObjectId();
    pool.collections.get('roles')?.push({ _id: limitedRoleId, name: UserRole.EMPLOYEE, permissionKeys: ['dashboard.read'] });
    pool.collections.get('users')?.push({
      _id: limitedUserId,
      fullName: 'Limited Employee',
      mobile: '9999977777',
      userType: UserType.CRM_STAFF,
      roleId: limitedRoleId,
      status: UserStatus.ACTIVE,
    });
    const limitedToken = await signJwtHs256(
      { sub: String(limitedUserId), userType: UserType.CRM_STAFF },
      's'.repeat(64),
      900,
    );
    void noEnquiryToken;

    const forbiddenStats = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries/stats', {
        headers: { Authorization: `Bearer ${limitedToken}` },
      }),
      env,
    );
    expect(forbiddenStats.status).toBe(403);

    const forbiddenImport = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries/import-csv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${readOnlyToken}`,
        },
        body: JSON.stringify({ source: EnquirySource.GOOGLE_ADS, rows: [] }),
      }),
      env,
    );
    expect(forbiddenImport.status).toBe(403);

    const forbiddenResolve = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${String(new ObjectId())}/resolve-duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${readOnlyToken}`,
        },
        body: JSON.stringify({ resolution: 'DISMISS_DUPLICATE' }),
      }),
      env,
    );
    expect(forbiddenResolve.status).toBe(403);
  });

  it('computes LeadStats accurately including unique followUpsDue across top-level and nested follow-up dates', async () => {
    const app = createApp();
    const token = await seedStaffToken(pool, ['enquiries.read']);
    const pastDate = new Date(Date.now() - 86_400_000);
    const futureDate = new Date(Date.now() + 86_400_000 * 5);

    pool.collections.set('enquiries', [
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0001',
        source: EnquirySource.WEBSITE,
        leadStatus: LeadStatus.NEW,
        nextFollowUpDate: pastDate, // Due via top-level date
        followUps: [{ note: 'Call 1', nextFollowUpAt: pastDate }], // Same enquiry -> must count ONCE
        needsDuplicateReview: false,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0002',
        source: EnquirySource.WHATSAPP,
        leadStatus: LeadStatus.CONTACTED,
        followUps: [
          { note: 'Due entry 1', nextFollowUpAt: pastDate },
          { note: 'Due entry 2', nextFollowUpDate: pastDate },
        ], // 2 nested due entries on same doc -> must still count as 1 unique enquiry
        needsDuplicateReview: true,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0003',
        source: EnquirySource.INSTAGRAM_DM,
        leadStatus: LeadStatus.NEW,
        nextFollowUpDate: futureDate,
        needsDuplicateReview: false,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0004',
        source: EnquirySource.FACEBOOK_LEAD_AD,
        leadStatus: LeadStatus.QUALIFIED,
        needsDuplicateReview: true,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0005',
        source: EnquirySource.INSTAGRAM_LEAD_AD,
        leadStatus: LeadStatus.NEW,
        needsDuplicateReview: false,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0006',
        source: EnquirySource.GOOGLE_ADS,
        leadStatus: LeadStatus.CONVERTED,
        nextFollowUpDate: pastDate, // Closed/converted -> must NOT count in followUpsDue
        needsDuplicateReview: false,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0007',
        source: EnquirySource.MANUAL_CRM,
        leadStatus: LeadStatus.NEW,
        needsDuplicateReview: false,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0008',
        source: EnquirySource.PHONE,
        leadStatus: LeadStatus.QUOTED,
        followUps: [{ note: 'Due via nested nextFollowUpAt', nextFollowUpAt: pastDate }],
        needsDuplicateReview: false,
      },
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0009',
        source: EnquirySource.REFERRAL,
        leadStatus: LeadStatus.LOST,
        nextFollowUpDate: pastDate, // Lost -> must NOT count in followUpsDue
        needsDuplicateReview: false,
      },
    ]);

    const res = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries/stats', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; data: Record<string, number> };
    expect(json.success).toBe(true);
    expect(json.data).toEqual({
      totalLeads: 9,
      newLeads: 4,
      websiteLeads: 1,
      whatsappLeads: 1,
      instagramLeads: 1,
      metaAdsLeads: 2,
      googleAdsLeads: 1,
      manualLeads: 3,
      followUpsDue: 3,
      duplicateReviewCount: 2,
    });
  });

  it('resolves duplicate review via POST /enquiries/:id/resolve-duplicate with validation, 404 handling, and audit logging', async () => {
    const app = createApp();
    const token = await seedStaffToken(pool, ['enquiries.write', 'enquiries.read']);
    const originalId = new ObjectId();
    const dupId = new ObjectId();

    pool.collections.set('enquiries', [
      {
        _id: originalId,
        enquiryCode: 'ENQ-0001',
        source: EnquirySource.WEBSITE,
        mobile: '9876543210',
        leadStatus: LeadStatus.NEW,
        needsDuplicateReview: false,
      },
      {
        _id: dupId,
        enquiryCode: 'ENQ-0002',
        source: EnquirySource.MANUAL_CRM,
        mobile: '9876543210',
        leadStatus: LeadStatus.NEW,
        duplicateOfEnquiryId: originalId,
        needsDuplicateReview: true,
        duplicateMatchReasons: ['PHONE_MATCH'],
      },
    ]);

    const badIdRes = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries/not-an-object-id/resolve-duplicate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ resolution: 'DISMISS_DUPLICATE' }),
      }),
      env,
    );
    expect(badIdRes.status).toBe(400);

    const badPayloadRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${String(dupId)}/resolve-duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ resolution: 'UNKNOWN_MODE' }),
      }),
      env,
    );
    expect(badPayloadRes.status).toBe(400);

    const missingRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${String(new ObjectId())}/resolve-duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ resolution: 'DISMISS_DUPLICATE' }),
      }),
      env,
    );
    expect(missingRes.status).toBe(404);

    const resolveRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${String(dupId)}/resolve-duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ resolution: 'DISMISS_DUPLICATE' }),
      }),
      env,
    );
    expect(resolveRes.status).toBe(200);
    const resolvedJson = (await resolveRes.json()) as {
      data: { needsDuplicateReview: boolean; duplicateMatchReasons: string[]; duplicateOfEnquiryId?: unknown };
    };
    expect(resolvedJson.data.needsDuplicateReview).toBe(false);
    expect(resolvedJson.data.duplicateMatchReasons).toEqual([]);
    expect(resolvedJson.data.duplicateOfEnquiryId).toBeUndefined();

    const auditLogs = pool.collections.get('auditLogs') || [];
    expect(auditLogs.some((l) => l.action === 'ENQUIRY_DUPLICATE_RESOLVED' && l.entityId === String(dupId))).toBe(true);
  });

  it('validates linkedCustomerId existence before linking in POST /enquiries/:id/resolve-duplicate', async () => {
    const app = createApp();
    const token = await seedStaffToken(pool, ['enquiries.write', 'enquiries.read']);
    const originalId = new ObjectId();
    const enquiryId = new ObjectId();
    const existingCustomerId = new ObjectId();
    const nonexistentCustomerId = new ObjectId();

    pool.collections.set('customers', [
      {
        _id: existingCustomerId,
        customerCode: 'LCW-CUS-0001',
        name: 'Verified Customer',
        primaryMobile: '9876543210',
      },
    ]);
    pool.collections.set('enquiries', [
      {
        _id: enquiryId,
        enquiryCode: 'ENQ-0010',
        source: EnquirySource.WEBSITE,
        mobile: '9876543210',
        leadStatus: LeadStatus.NEW,
        duplicateOfEnquiryId: originalId,
        needsDuplicateReview: true,
        duplicateMatchReasons: ['EXISTING_CUSTOMER_MATCH'],
      },
    ]);

    // 1. Invalid ObjectId -> HTTP 400 without modifying enquiry
    const invalidCustomerIdRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${String(enquiryId)}/resolve-duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          resolution: 'LINK_EXISTING',
          linkedCustomerId: 'not-a-valid-object-id',
        }),
      }),
      env,
    );
    expect(invalidCustomerIdRes.status).toBe(400);
    const unchangedAfter400 = (pool.collections.get('enquiries') || [])[0];
    expect(unchangedAfter400.needsDuplicateReview).toBe(true);
    expect(unchangedAfter400.leadStatus).toBe(LeadStatus.NEW);
    expect(unchangedAfter400.convertedCustomerId).toBeUndefined();

    // 2. Valid ObjectId but nonexistent customer -> HTTP 404 without modifying enquiry
    const missingCustomerRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${String(enquiryId)}/resolve-duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          resolution: 'LINK_EXISTING',
          linkedCustomerId: String(nonexistentCustomerId),
        }),
      }),
      env,
    );
    expect(missingCustomerRes.status).toBe(404);
    const unchangedAfter404 = (pool.collections.get('enquiries') || [])[0];
    expect(unchangedAfter404.needsDuplicateReview).toBe(true);
    expect(unchangedAfter404.leadStatus).toBe(LeadStatus.NEW);
    expect(unchangedAfter404.convertedCustomerId).toBeUndefined();

    // 3. Valid existing customer -> linking succeeds and saves customer ID
    const validLinkRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${String(enquiryId)}/resolve-duplicate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          resolution: 'LINK_EXISTING',
          linkedCustomerId: String(existingCustomerId),
        }),
      }),
      env,
    );
    expect(validLinkRes.status).toBe(200);
    const linkedJson = (await validLinkRes.json()) as {
      data: {
        leadStatus: string;
        needsDuplicateReview: boolean;
        convertedCustomerId?: string;
        duplicateOfEnquiryId?: unknown;
      };
    };
    expect(linkedJson.data.leadStatus).toBe(LeadStatus.CONVERTED);
    expect(linkedJson.data.needsDuplicateReview).toBe(false);
    expect(linkedJson.data.convertedCustomerId).toBe(String(existingCustomerId));
    expect(linkedJson.data.duplicateOfEnquiryId).toBeUndefined();

    const auditLogs = pool.collections.get('auditLogs') || [];
    expect(
      auditLogs.some(
        (l) =>
          l.action === 'ENQUIRY_DUPLICATE_RESOLVED' &&
          l.entityId === String(enquiryId),
      ),
    ).toBe(true);
  });

  it('imports valid CSV leads via POST /enquiries/import-csv, rejects invalid rows, and skips duplicates', async () => {
    const app = createApp();
    const token = await seedStaffToken(pool, ['enquiries.write']);

    pool.collections.set('enquiries', [
      {
        _id: new ObjectId(),
        enquiryCode: 'ENQ-0001',
        source: EnquirySource.GOOGLE_ADS,
        sourcePlatform: EnquirySource.GOOGLE_ADS,
        customerName: 'Existing Lead',
        mobile: '9876543210',
        email: 'existing@example.com',
        externalLeadId: 'EXT-100',
        leadStatus: LeadStatus.NEW,
      },
    ]);

    const invalidPayloadRes = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries/import-csv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ source: 'INVALID_SOURCE', rows: [] }),
      }),
      env,
    );
    expect(invalidPayloadRes.status).toBe(400);

    const res = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries/import-csv', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source: EnquirySource.GOOGLE_ADS,
          rows: [
            // 1. Valid Indian mobile (+91 spaced) + campaignName
            {
              customerName: 'Ramesh Nair',
              mobile: '+91 91234 56789',
              email: 'Ramesh.Nair@Example.com',
              location: 'Banjara Hills, Hyderabad',
              campaignName: 'GAds-Elevators-Q4',
              externalLeadId: 'EXT-201',
            },
            // 2. Valid email-only row
            {
              customerName: 'Ananya Rao',
              email: 'ananya@example.com',
              location: 'Madhapur',
            },
            // 3. Duplicate against existing DB mobile
            {
              customerName: 'Duplicate DB Mobile',
              mobile: '9876543210',
              location: 'Hyderabad',
            },
            // 4. Duplicate within same CSV batch
            {
              customerName: 'Duplicate Batch Row',
              mobile: '9123456789',
              location: 'Hyderabad',
            },
            // 5. Invalid mobile -> failed (must not insert)
            {
              customerName: 'Bad Mobile Lead',
              mobile: '5123456789',
              location: 'Hyderabad',
            },
            // 6. Invalid email -> failed (must not insert)
            {
              customerName: 'Bad Email Lead',
              mobile: '9888811111',
              email: 'not-an-email',
            },
            // 7. Missing contact details -> failed (must not insert)
            {
              customerName: 'No Contact Lead',
              location: 'Hyderabad',
            },
          ],
        }),
      }),
      env,
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      data: { total: number; imported: number; duplicates: number; failed: number };
    };
    expect(json.data.total).toBe(7);
    expect(json.data.imported).toBe(2);
    expect(json.data.duplicates).toBe(2);
    expect(json.data.failed).toBe(3);

    const enquiries = pool.collections.get('enquiries') || [];
    expect(enquiries).toHaveLength(3); // 1 existing + 2 imported
    const ramesh = enquiries.find((e) => e.customerName === 'Ramesh Nair');
    expect(ramesh?.mobile).toBe('9123456789');
    expect(ramesh?.email).toBe('ramesh.nair@example.com');
    expect(ramesh?.campaignName).toBe('GAds-Elevators-Q4');
  });

  it('saves campaignName and validated nextFollowUpDate on manual creation and rejects invalid follow-up dates', async () => {
    const app = createApp();
    const token = await seedStaffToken(pool, ['enquiries.write']);

    const badDateCreate = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          customerName: 'Invalid Date Lead',
          mobile: '9876543201',
          serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
          location: 'Secunderabad',
          projectDescription: '6 passenger elevator installation needed',
          campaignName: 'WalkIn-Expo',
          nextFollowUpDate: '2026-02-30',
        }),
      }),
      env,
    );
    expect(badDateCreate.status).toBe(400);
    expect(pool.collections.get('enquiries') || []).toHaveLength(0);

    const validCreate = await app.fetch(
      new Request('https://api.example.com/api/v1/enquiries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source: EnquirySource.GOOGLE_ADS,
          priority: LeadPriority.HIGH,
          customerName: 'Vikram Seth',
          mobile: '9876543202',
          email: 'vikram@example.com',
          serviceCategory: ServiceCategory.HOME_ELEVATOR,
          location: 'Jubilee Hills, Hyderabad',
          campaignName: 'Hyderabad-Villa-2026',
          projectDescription: 'G+3 villa home lift installation enquiry',
          nextFollowUpDate: '2026-12-28',
        }),
      }),
      env,
    );
    expect(validCreate.status).toBe(201);
    const createdJson = (await validCreate.json()) as {
      data: {
        _id: string;
        campaignName: string;
        nextFollowUpDate: string;
        leadStatus: string;
      };
    };
    expect(createdJson.data.campaignName).toBe('Hyderabad-Villa-2026');
    expect(createdJson.data.nextFollowUpDate).toBe('2026-12-28T00:00:00.000Z');
    expect(createdJson.data.leadStatus).toBe(LeadStatus.NEW);

    // Reject invalid date in follow-up without mutating status or history
    const badFollowUp = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${createdJson.data._id}/follow-ups`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          note: 'Called customer for site visit',
          nextFollowUpDate: 'not-a-valid-date',
        }),
      }),
      env,
    );
    expect(badFollowUp.status).toBe(400);

    const validFollowUp = await app.fetch(
      new Request(`https://api.example.com/api/v1/enquiries/${createdJson.data._id}/follow-ups`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          note: 'Confirmed site survey slot with builder',
          nextFollowUpDate: '2026-12-30T10:30:00.000Z',
        }),
      }),
      env,
    );
    expect(validFollowUp.status).toBe(201);
    const followUpJson = (await validFollowUp.json()) as {
      data: {
        leadStatus: string;
        nextFollowUpDate: string;
        followUps: Array<{ note: string; loggedAt: string; nextFollowUpDate: string; nextFollowUpAt: string }>;
      };
    };
    expect(followUpJson.data.leadStatus).toBe(LeadStatus.NEW);
    expect(followUpJson.data.nextFollowUpDate).toBe('2026-12-30T10:30:00.000Z');
    expect(followUpJson.data.followUps).toHaveLength(1);
    expect(followUpJson.data.followUps[0].note).toBe('Confirmed site survey slot with builder');
    expect(followUpJson.data.followUps[0].nextFollowUpDate).toBe('2026-12-30T10:30:00.000Z');
    expect(followUpJson.data.followUps[0].nextFollowUpAt).toBe('2026-12-30T10:30:00.000Z');
  });
});

import { EJSON, ObjectId } from 'bson';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
}));

import {
  TechnicianRegistrationStatus,
  UserRole,
  UserStatus,
  UserType,
  VerificationStatus,
} from '@lcw/shared';
import { createApp } from '../src';
import { hashPasswordPbkdf2, signJwtHs256 } from '../src/lib/crypto';
import type { WorkerEnv } from '../src/types';

type Doc = Record<string, unknown>;

function sameValue(left: unknown, right: unknown): boolean {
  if (left instanceof ObjectId || right instanceof ObjectId) {
    return String(left) === String(right);
  }
  if (left instanceof Date || right instanceof Date) {
    return new Date(left as Date).getTime() === new Date(right as Date).getTime();
  }
  return left === right;
}

function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') {
      return (expected as Doc[]).some((candidate) => matches(doc, candidate));
    }
    const actual = doc[key];
    if (expected && typeof expected === 'object' && !(expected instanceof ObjectId)) {
      const operator = expected as Record<string, unknown>;
      if ('$in' in operator) {
        return (operator.$in as unknown[]).some((item) => sameValue(actual, item));
      }
      if ('$ne' in operator) {
        return !sameValue(actual, operator.$ne);
      }
      if ('$gt' in operator) {
        return Number(actual) > Number(operator.$gt);
      }
    }
    return sameValue(actual, expected);
  });
}

function applyUpdate(doc: Doc, update: Doc): void {
  const set = (update.$set || {}) as Doc;
  const unset = (update.$unset || {}) as Doc;
  const push = (update.$push || {}) as Doc;
  Object.assign(doc, set);
  for (const key of Object.keys(unset)) delete doc[key];
  for (const [key, value] of Object.entries(push)) {
    const existing = Array.isArray(doc[key]) ? doc[key] : [];
    if (value && typeof value === 'object' && '$each' in value) {
      const operator = value as { $each: unknown[]; $slice?: number };
      const next = [...existing, ...operator.$each];
      doc[key] =
        typeof operator.$slice === 'number'
          ? next.slice(operator.$slice)
          : next;
    } else {
      doc[key] = [...existing, value];
    }
  }
}

class InMemoryMongoPool {
  readonly collections = new Map<string, Doc[]>();
  readonly counters = new Map<string, number>();

  constructor(initial: Record<string, Doc[]> = {}) {
    for (const [name, docs] of Object.entries(initial)) {
      this.collections.set(name, docs);
    }
  }

  checkRateLimit = vi.fn().mockResolvedValue({
    allowed: true,
    remaining: 99,
    resetAt: Date.now() + 60_000,
  });

  ensureTechnicianOnboardingIndexes = vi.fn().mockResolvedValue(undefined);

  find = vi.fn(async (collection: string, filterJson?: string, options?: {
    sort?: Record<string, 1 | -1>;
    skip?: number;
    limit?: number;
  }) => {
    const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
    let rows = (this.collections.get(collection) || []).filter((doc) =>
      matches(doc, filter),
    );
    if (options?.sort) {
      const [field, direction] = Object.entries(options.sort)[0];
      rows = [...rows].sort((a, b) =>
        String(a[field] || '').localeCompare(String(b[field] || '')) *
        direction,
      );
    }
    const skip = options?.skip || 0;
    const limit = options?.limit || rows.length;
    return EJSON.stringify(rows.slice(skip, skip + limit));
  });

  findOne = vi.fn(async (
    collection: string,
    filterJson: string,
    options?: { sort?: Record<string, 1 | -1> },
  ) => {
    const filter = EJSON.parse(filterJson) as Doc;
    const rows = (this.collections.get(collection) || []).filter((doc) =>
      matches(doc, filter),
    );
    if (options?.sort) {
      const [field, direction] = Object.entries(options.sort)[0];
      rows.sort((a, b) =>
        String(a[field] || '').localeCompare(String(b[field] || '')) *
        direction,
      );
    }
    return rows[0] ? EJSON.stringify(rows[0]) : null;
  });

  count = vi.fn(async (collection: string, filterJson?: string) => {
    const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
    return (this.collections.get(collection) || []).filter((doc) =>
      matches(doc, filter),
    ).length;
  });

  insertOne = vi.fn(async (collection: string, docJson: string) => {
    const doc = EJSON.parse(docJson) as Doc;
    const insertedId = new ObjectId();
    doc._id = insertedId;
    const rows = this.collections.get(collection) || [];
    rows.push(doc);
    this.collections.set(collection, rows);
    return EJSON.stringify({ insertedId, acknowledged: true });
  });

  updateOne = vi.fn(async (
    collection: string,
    filterJson: string,
    updateJson: string,
  ) => {
    const filter = EJSON.parse(filterJson) as Doc;
    const update = EJSON.parse(updateJson) as Doc;
    const doc = (this.collections.get(collection) || []).find((item) =>
      matches(item, filter),
    );
    if (!doc) return { matchedCount: 0, modifiedCount: 0 };
    applyUpdate(doc, update);
    return { matchedCount: 1, modifiedCount: 1 };
  });

  findOneAndUpdate = vi.fn(async (
    collection: string,
    filterJson: string,
    updateJson: string,
  ) => {
    const filter = EJSON.parse(filterJson) as Doc;
    const update = EJSON.parse(updateJson) as Doc;
    const doc = (this.collections.get(collection) || []).find((item) =>
      matches(item, filter),
    );
    if (!doc) return null;
    applyUpdate(doc, update);
    return EJSON.stringify(doc);
  });

  nextCode = vi.fn(async (key: string, prefix: string) => {
    const next = (this.counters.get(key) || 0) + 1;
    this.counters.set(key, next);
    return `${prefix}-${String(next).padStart(4, '0')}`;
  });

  updateMany = vi.fn();
  deleteOne = vi.fn();
}

function makeEnv(pool: InMemoryMongoPool): WorkerEnv {
  return {
    NODE_ENV: 'staging',
    MONGODB_URI: 'mongodb://test',
    MONGODB_DB_NAME: 'lcw_staging',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
    KYC_ENCRYPTION_KEY: 'c'.repeat(64),
    CORS_ORIGINS: 'https://staging.lcw-crm.pages.dev',
    WEBSITE_URL: 'https://staging.lcw-website.pages.dev',
    MONGO_POOL: {
      idFromName: vi.fn(() => 'pool'),
      get: vi.fn(() => pool),
    } as unknown as WorkerEnv['MONGO_POOL'],
  };
}

function registrationPayload(overrides: Record<string, unknown> = {}) {
  return {
    fullName: 'Ravi Kumar',
    mobile: '9876543210',
    email: 'ravi@example.com',
    address: '12 Main Road, Bengaluru',
    emergencyContact: '9876501234',
    experienceYears: 5,
    skills: ['Elevator maintenance'],
    preferredDepartment: 'Field Operations',
    consentAccepted: true,
    ...overrides,
  };
}

async function adminToken(pool: InMemoryMongoPool): Promise<string> {
  const adminRoleId = new ObjectId();
  const adminId = new ObjectId();
  pool.collections.set('roles', [
    { _id: adminRoleId, name: UserRole.ADMIN, permissionKeys: ['*'] },
    {
      _id: new ObjectId(),
      name: UserRole.TECHNICIAN,
      permissionKeys: [],
    },
  ]);
  pool.collections.set('users', [
    {
      _id: adminId,
      fullName: 'CRM Admin',
      mobile: '9999999999',
      email: 'admin@example.com',
      passwordHash: 'unused',
      userType: UserType.CRM_STAFF,
      roleId: adminRoleId,
      status: UserStatus.ACTIVE,
      refreshTokenHashes: [],
    },
  ]);
  return signJwtHs256(
    { sub: String(adminId), userType: UserType.CRM_STAFF },
    'a'.repeat(64),
    900,
  );
}

describe('technician onboarding routes', () => {
  let pool: InMemoryMongoPool;
  let env: WorkerEnv;

  beforeEach(() => {
    pool = new InMemoryMongoPool();
    env = makeEnv(pool);
  });

  it('creates a pending registration request without creating a login account', async () => {
    const response = await createApp().fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registrationPayload()),
      }),
      env,
    );
    expect(response.status).toBe(201);
    const json = (await response.json()) as {
      success: boolean;
      data: {
        request: { _id: string; requestCode: string; status: string };
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.request.requestCode).toMatch(/^LCW-REG-\d{4}$/);
    expect(json.data.request.status).toBe(
      TechnicianRegistrationStatus.PENDING_APPROVAL,
    );
    expect(pool.collections.get('users') || []).toHaveLength(0);
    expect(pool.collections.get('technicians') || []).toHaveLength(0);
    expect(JSON.stringify(json)).not.toContain('password');
    expect(JSON.stringify(json)).not.toContain('accessToken');
  });

  it('returns the existing pending request for repeated mobile or email submissions', async () => {
    const app = createApp();
    const request = new Request(
      'https://api.example.com/api/v1/auth/technician/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registrationPayload()),
      },
    );
    await app.fetch(request.clone(), env);
    const duplicateResponse = await app.fetch(
      new Request(request.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registrationPayload({
            fullName: 'Ravi K',
            email: 'ravi@example.com',
          }),
        ),
      }),
      env,
    );
    expect(duplicateResponse.status).toBe(200);
    expect(pool.collections.get('technicianRegistrationRequests')).toHaveLength(1);
  });

  it('does not allow a pending applicant to log in', async () => {
    await createApp().fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registrationPayload()),
      }),
      env,
    );
    const response = await createApp().fetch(
      new Request('https://api.example.com/api/v1/auth/technician/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: '9876543210', password: 'not-used' }),
      }),
      env,
    );
    expect(response.status).toBe(401);
  });

  it('rejects unauthorized approval and is idempotent for repeated admin approval', async () => {
    const app = createApp();
    const submit = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registrationPayload()),
      }),
      env,
    );
    const submitJson = (await submit.json()) as {
      data: { request: { _id: string } };
    };
    const requestId = submitJson.data.request._id;

    const unauthorized = await app.fetch(
      new Request(
        `https://api.example.com/api/v1/technician-registration-requests/${requestId}/approve`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      ),
      env,
    );
    expect(unauthorized.status).toBe(401);

    const token = await adminToken(pool);
    const approved = await app.fetch(
      new Request(
        `https://api.example.com/api/v1/technician-registration-requests/${requestId}/approve`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: '{}',
        },
      ),
      env,
    );
    expect(approved.status).toBe(201);
    expect(pool.collections.get('users')?.filter((user) => user.userType === UserType.TECHNICIAN)).toHaveLength(1);
    expect(pool.collections.get('technicians')).toHaveLength(1);

    const repeated = await app.fetch(
      new Request(
        `https://api.example.com/api/v1/technician-registration-requests/${requestId}/approve`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: '{}',
        },
      ),
      env,
    );
    expect(repeated.status).toBe(200);
    expect(pool.collections.get('users')?.filter((user) => user.userType === UserType.TECHNICIAN)).toHaveLength(1);
    expect(pool.collections.get('technicians')).toHaveLength(1);
  });

  it('rejects a request with a mandatory reason and prevents technician login', async () => {
    const app = createApp();
    const submit = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registrationPayload()),
      }),
      env,
    );
    const submitJson = (await submit.json()) as {
      data: { request: { _id: string } };
    };
    const token = await adminToken(pool);
    const rejected = await app.fetch(
      new Request(
        `https://api.example.com/api/v1/technician-registration-requests/${submitJson.data.request._id}/reject`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason: 'Identity details require clearer evidence.' }),
        },
      ),
      env,
    );
    expect(rejected.status).toBe(200);
    expect(pool.collections.get('technicians') || []).toHaveLength(0);
    const request = pool.collections.get('technicianRegistrationRequests')?.[0];
    expect(request?.status).toBe(TechnicianRegistrationStatus.REJECTED);
    expect(request?.rejectionReason).toBe(
      'Identity details require clearer evidence.',
    );
  });

  it('creates a manual technician with an active account and a one-time setup invitation', async () => {
    const app = createApp();
    const token = await adminToken(pool);
    const createResponse = await app.fetch(
      new Request('https://api.example.com/api/v1/technicians', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: 'Manual Technician',
          mobile: '9876543212',
          email: 'manual@example.com',
          address: '22 Service Road, Bengaluru',
          emergencyContact: '9876501235',
          joiningDate: '2026-12-12',
          department: 'Field Operations',
          designation: 'Senior Technician',
          serviceAreas: ['Bengaluru'],
        }),
      }),
      env,
    );
    expect(createResponse.status).toBe(201);
    const createJson = (await createResponse.json()) as {
      data: { technicianCode: string; setupUrl: string };
    };
    expect(createJson.data.technicianCode).toMatch(/^LCW-TECH-\d{4}$/);
    expect(createJson.data.setupUrl).toContain('/technician/setup-password?token=');
    expect(JSON.stringify(createJson)).not.toContain('passwordHash');

    const setupToken = new URL(createJson.data.setupUrl).searchParams.get('token');
    expect(setupToken).toBeTruthy();
    const setupPassword = 'Manual-Technician-Password!';
    const setupResponse = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/setup-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: setupToken, password: setupPassword }),
      }),
      env,
    );
    expect(setupResponse.status).toBe(201);

    const loginResponse = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: '9876543212',
          password: setupPassword,
        }),
      }),
      env,
    );
    expect(loginResponse.status).toBe(201);
    const technician = pool.collections.get('technicians')?.[0];
    expect(technician?.isActive).toBe(true);
    expect(technician?.verificationStatus).toBe(VerificationStatus.VERIFIED);
  });

  it('keeps existing technician login functional after password setup', async () => {
    const password = 'Existing-Technician-Password!';
    const passwordHash = await hashPasswordPbkdf2(password);
    const technicianId = new ObjectId();
    const userId = new ObjectId();
    const roleId = new ObjectId();
    pool.collections.set('roles', [
      { _id: roleId, name: UserRole.TECHNICIAN, permissionKeys: [] },
    ]);
    pool.collections.set('users', [
      {
        _id: userId,
        fullName: 'Existing Technician',
        mobile: '9876543211',
        email: 'existing@example.com',
        passwordHash,
        userType: UserType.TECHNICIAN,
        roleId,
        status: UserStatus.ACTIVE,
        refreshTokenHashes: [],
      },
    ]);
    pool.collections.set('technicians', [
      {
        _id: technicianId,
        technicianCode: 'LCW-TECH-0001',
        userId,
        firstName: 'Existing',
        lastName: 'Technician',
        mobile: '9876543211',
        email: 'existing@example.com',
        verificationStatus: VerificationStatus.VERIFIED,
        isActive: true,
      },
    ]);

    const response = await createApp().fetch(
      new Request('https://api.example.com/api/v1/auth/technician/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: '9876543211', password }),
      }),
      env,
    );
    expect(response.status).toBe(201);
    const json = (await response.json()) as {
      data: { technician: { technicianCode: string } };
    };
    expect(json.data.technician.technicianCode).toBe('LCW-TECH-0001');
  });

  it('accepts firstName + lastName, optional empty emergencyContact, and fractional experienceYears, preserving names on approval', async () => {
    const app = createApp();
    const { fullName: _removed, ...rest } = registrationPayload({
      mobile: '9123456789',
      email: 'Sravan.New@Example.com',
      emergencyContact: '',
      experienceYears: 2.5,
      preferredDepartment: 'CCTV & Security',
      skills: ['CCTV & Security'],
    });
    const submitRes = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...rest,
          firstName: 'Sravan',
          lastName: 'Reddy',
        }),
      }),
      env,
    );
    expect(submitRes.status).toBe(201);
    const submitJson = (await submitRes.json()) as {
      data: {
        request: {
          _id: string;
          firstName: string;
          lastName: string;
          fullName: string;
          email: string;
          experienceYears: number;
          emergencyContact?: string;
        };
      };
    };
    expect(submitJson.data.request.firstName).toBe('Sravan');
    expect(submitJson.data.request.lastName).toBe('Reddy');
    expect(submitJson.data.request.fullName).toBe('Sravan Reddy');
    expect(submitJson.data.request.email).toBe('sravan.new@example.com');
    expect(submitJson.data.request.experienceYears).toBe(2.5);
    expect(submitJson.data.request.emergencyContact).toBeUndefined();

    const token = await adminToken(pool);
    const approveRes = await app.fetch(
      new Request(
        `https://api.example.com/api/v1/technician-registration-requests/${submitJson.data.request._id}/approve`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: '{}',
        },
      ),
      env,
    );
    expect(approveRes.status).toBe(201);
    const tech = pool.collections.get('technicians')?.[0];
    expect(tech?.firstName).toBe('Sravan');
    expect(tech?.lastName).toBe('Reddy');
    expect(tech?.fullName).toBe('Sravan Reddy');
  });

  it('rejects invalid mobile, invalid optional emergencyContact, invalid email, missing name, duplicate email, and expired invite tokens', async () => {
    const app = createApp();

    const invalidEmergency = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registrationPayload({
            firstName: 'Test',
            lastName: 'User',
            emergencyContact: '12345',
          }),
        ),
      }),
      env,
    );
    expect(invalidEmergency.status).toBe(400);

    const invalidMobile = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registrationPayload({
            firstName: 'Test',
            lastName: 'User',
            mobile: '5123456789',
          }),
        ),
      }),
      env,
    );
    expect(invalidMobile.status).toBe(400);

    const missingLastName = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: 'OnlyFirst',
          lastName: '   ',
          mobile: '9876543210',
          email: 'onlyfirst@example.com',
          address: 'Hyderabad, India',
          experienceYears: 1,
          skills: ['Electrical Services'],
          preferredDepartment: 'Electrical Services',
          consentAccepted: true,
        }),
      }),
      env,
    );
    expect(missingLastName.status).toBe(400);

    // Duplicate email against existing verified technician -> 409
    pool.collections.set('technicians', [
      {
        _id: new ObjectId(),
        technicianCode: 'LCW-TECH-0099',
        userId: new ObjectId(),
        firstName: 'Existing',
        lastName: 'Tech',
        mobile: '9888877777',
        email: 'taken@example.com',
        verificationStatus: VerificationStatus.VERIFIED,
        isActive: true,
      },
    ]);
    const duplicateEmail = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registrationPayload({
            firstName: 'Another',
            lastName: 'Person',
            mobile: '9777766666',
            email: 'taken@example.com',
          }),
        ),
      }),
      env,
    );
    expect(duplicateEmail.status).toBe(409);

    // Expired invitation token rejected cleanly with 400
    const expiredRes = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/setup-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: 'b'.repeat(40),
          password: 'ValidLongPassword123!',
        }),
      }),
      env,
    );
    expect(expiredRes.status).toBe(400);
  });
});

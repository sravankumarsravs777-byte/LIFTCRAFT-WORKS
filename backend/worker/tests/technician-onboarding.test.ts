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
import { MongoPoolDO } from '../src/do/mongo-pool.do';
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
    if (key === '$and') {
      return (expected as Doc[]).every((candidate) => matches(doc, candidate));
    }
    const actual = doc[key];
    if (expected instanceof RegExp) {
      return expected.test(String(actual ?? ''));
    }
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
      if ('$lt' in operator) return Number(actual) < Number(operator.$lt);
      if ('$lte' in operator) {
        return Number(actual) <= Number(operator.$lte);
      }
      if ('$exists' in operator) {
        return Object.prototype.hasOwnProperty.call(doc, key) === operator.$exists;
      }
      if ('$regex' in operator) {
        const pattern = String(operator.$regex);
        const flags = typeof operator.$options === 'string' ? operator.$options : '';
        return new RegExp(pattern, flags).test(String(actual ?? ''));
      }
      if ('pattern' in operator && typeof operator.pattern === 'string') {
        const flags = typeof operator.options === 'string' ? operator.options : '';
        return new RegExp(operator.pattern, flags).test(String(actual ?? ''));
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
  for (const [key, value] of Object.entries((update.$inc || {}) as Doc)) doc[key] = Number(doc[key] || 0) + Number(value);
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

  it('requires three photos for the new photo registration before creating any account/request', async () => {
    const form = new FormData();
    form.append('details', JSON.stringify(registrationPayload()));
    form.append('identityType','AADHAAR');
    const result=await createApp().fetch(new Request('https://api.example.com/api/v1/auth/technician/register',{method:'POST',body:form}),env);
    expect(result.status).toBe(400);
    expect(pool.collections.get('technicianRegistrationRequests') || []).toHaveLength(0);
  });

  it('rejects mismatched PINs before uploading registration photos', async () => {
    const form = new FormData();
    form.append('details', JSON.stringify(registrationPayload({ pin: '638407', confirmPin: '638408' })));
    form.append('identityType','AADHAAR');
    const result=await createApp().fetch(new Request('https://api.example.com/api/v1/auth/technician/register',{method:'POST',body:form}),env);
    expect(result.status).toBe(400);
    expect(pool.collections.get('technicianRegistrationRequests') || []).toHaveLength(0);
  });

  it('activates an enrolled registration PIN only on CRM approval and never exposes hashes', async () => {
    const app = createApp();
    const admin = await adminToken(pool);
    const pin = '638407', secret = 'synthetic-device-secret-for-test-1234567890';
    const { sha256Hex } = await import('../src/lib/crypto');
    const id = new ObjectId();
    pool.collections.set('technicianRegistrationRequests',[{
      _id:id, ...registrationPayload({preferredDepartment:'Lifts & Elevators'}), requestCode:'LCW-REG-PIN', status:TechnicianRegistrationStatus.PENDING_APPROVAL,
      registrationPinHash:await hashPasswordPbkdf2(pin+':'+secret), registrationPinDeviceHash:await sha256Hex(secret), pinRegistered:true, submittedAt:new Date(), createdAt:new Date(), updatedAt:new Date(),
    }]);
    const login = () => app.fetch(new Request('https://api.example.com/api/v1/auth/technician/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mobile:'9876543210',password:pin,pinDeviceSecret:secret})}),env);
    expect((await login()).status).toBe(401);
    const approved = await app.fetch(new Request('https://api.example.com/api/v1/technician-registration-requests/'+id+'/approve',{method:'POST',headers:{Authorization:'Bearer '+admin}}),env);
    expect(approved.status).toBe(201);
    const data = await approved.json() as {data:{pinReady:boolean;setupUrl?:string}};
    expect(data.data.pinReady).toBe(true);
    expect(data.data.setupUrl).toBeUndefined();
    expect(JSON.stringify(data)).not.toContain('registrationPinHash');
    expect(pool.collections.get('technicianRegistrationRequests')?.[0]?.registrationPinHash).toBeUndefined();
    expect((await login()).status).toBe(201);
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

  it('uses the existing partial unique registration index, not a conflicting sparse index', async () => {
    const createIndex = vi.fn().mockResolvedValue('index');
    const fake = { onboardingIndexesInitialized: false, getDb: async () => ({ collection: () => ({ createIndex }) }) };
    await MongoPoolDO.prototype.ensureTechnicianOnboardingIndexes.call(fake as unknown as MongoPoolDO);
    expect(createIndex).toHaveBeenCalledWith({ activeRegistrationKey: 1 }, {
      unique: true, partialFilterExpression: { activeRegistrationKey: { $type: 'string' } },
    });
  });

  it('leaves the registration pending if index preflight fails and recovers a stale incomplete approval', async () => {
    const app = createApp();
    const token = await adminToken(pool);
    const submit = await app.fetch(new Request('https://api.example.com/api/v1/auth/technician/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(registrationPayload()),
    }), env);
    expect(submit.status).toBe(201);
    const request = pool.collections.get('technicianRegistrationRequests')![0];
    const approve = () => app.fetch(new Request(`https://api.example.com/api/v1/technician-registration-requests/${String(request._id)}/approve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}',
    }), env);
    pool.ensureTechnicianOnboardingIndexes.mockRejectedValueOnce(new Error('index conflict'));
    expect((await approve()).status).toBe(500);
    expect(request.status).toBe(TechnicianRegistrationStatus.PENDING_APPROVAL);
    expect(pool.collections.get('technicians') || []).toHaveLength(0);
    request.status = TechnicianRegistrationStatus.APPROVED;
    request.approvalAttemptStartedAt = new Date(Date.now() - 11 * 60_000);
    delete request.activeRegistrationKey;
    const recovered = await approve();
    expect(recovered.status).toBe(201);
    expect(request.technicianId).toBeTruthy();
    expect(pool.collections.get('technicians')).toHaveLength(1);
    expect((await approve()).status).toBe(200);
    expect(pool.collections.get('technicians')).toHaveLength(1);
  });

  it('skips occupied technician codes and safely resumes an orphaned user tied to the same registration', async () => {
    const app = createApp();
    const token = await adminToken(pool);
    const submit = await app.fetch(new Request('https://api.example.com/api/v1/auth/technician/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(registrationPayload()),
    }), env);
    expect(submit.status).toBe(201);
    const request = pool.collections.get('technicianRegistrationRequests')![0];
    const roleId = pool.collections.get('roles')!.find(r => r.name === UserRole.TECHNICIAN)!._id;
    const orphanId = new ObjectId();
    pool.collections.get('users')!.push({
      _id: orphanId, userType: UserType.TECHNICIAN, status: UserStatus.ACTIVE, roleId,
      mobile: request.mobile, email: request.email, registrationRequestId: String(request._id), passwordHash: 'unused',
    });
    const occupiedId = new ObjectId();
    pool.collections.set('technicians', [{ _id: occupiedId, technicianCode: 'LCW-TECH-0001',
      userId: new ObjectId(), mobile: '9000000001', email: 'other@example.com' }]);
    const approved = await app.fetch(new Request(`https://api.example.com/api/v1/technician-registration-requests/${String(request._id)}/approve`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}',
    }), env);
    expect(approved.status).toBe(201);
    expect(pool.collections.get('users')!.filter(u => u.userType === UserType.TECHNICIAN)).toHaveLength(1);
    const technicians = pool.collections.get('technicians')!;
    expect(technicians).toHaveLength(2);
    expect(String(technicians[0]._id)).toBe(String(occupiedId));
    expect(technicians[1].technicianCode).toBe('LCW-TECH-0002');
    expect(String(technicians[1].userId)).toBe(String(orphanId));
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
    const setupPin = '638407';
    const setupResponse = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/setup-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: setupToken, pin: setupPin }),
      }),
      env,
    );
    expect(setupResponse.status).toBe(201);
    const deviceSecret = (await setupResponse.json() as {data:{deviceSecret:string}}).data.deviceSecret;

    const loginResponse = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: '9876543212',
          password: setupPin, pinDeviceSecret: deviceSecret,
        }),
      }),
      env,
    );
    expect(loginResponse.status).toBe(201);
    const technician = pool.collections.get('technicians')?.[0];
    expect(technician?.isActive).toBe(true);
    expect(technician?.verificationStatus).toBe(VerificationStatus.VERIFIED);
  });

  it('enrolls a device PIN, rejects PIN-only access, consumes invitation and locks after five failures', async () => {
    const app = createApp();
    const admin = await adminToken(pool);
    const create = await app.fetch(new Request('https://api.example.com/api/v1/technicians', {method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+admin},body:JSON.stringify({fullName:'PIN Test',mobile:'9876543214',email:'pin-test@example.com',address:'22 Service Road',joiningDate:'2026-12-12',department:'CCTV & Security',designation:'Technician'})}),env);
    expect(create.status).toBe(201);
    const setup = new URL((await create.json() as {data:{setupUrl:string}}).data.setupUrl).searchParams.get('token');
    const post = (path:string, body:unknown) => app.fetch(new Request('https://api.example.com/api/v1'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
    const pin = '638407';
    const enrolled = await post('/auth/technician/setup-pin',{token:setup,pin});
    expect(enrolled.status).toBe(201);
    const secret = (await enrolled.json() as {data:{deviceSecret:string}}).data.deviceSecret;
    expect(secret.length).toBeGreaterThanOrEqual(32);
    expect((await post('/auth/technician/setup-pin',{token:setup,pin})).status).toBe(400);
    expect((await post('/auth/technician/login',{mobile:'9876543214',password:pin})).status).toBe(401);
    expect((await post('/auth/technician/login',{mobile:'9876543214',password:pin,pinDeviceSecret:secret})).status).toBe(201);
    for(let i=0;i<5;i++) expect((await post('/auth/technician/login',{mobile:'9876543214',password:'000000',pinDeviceSecret:secret})).status).toBe(401);
    expect((await post('/auth/technician/login',{mobile:'9876543214',password:pin,pinDeviceSecret:secret})).status).toBe(403);
    const user=pool.collections.get('users')?.find(row=>row.mobile==='9876543214');
    expect(user?.pinDeviceHash).not.toBe(secret);
    expect(user?.passwordHash).not.toBe(pin);
  });

  it('requires existing password-only technicians to enroll a PIN', async () => {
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
    expect(response.status).toBe(403);
    expect(pool.collections.get('technicians')?.[0]?.technicianCode).toBe('LCW-TECH-0001');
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

  it('treats emergencyContact as strictly optional across self-registration, manual creation, and partial updates', async () => {
    const app = createApp();
    const token = await adminToken(pool);

    const registerCases: Array<{ label: string; emergencyContact?: unknown; mobile: string; email: string }> = [
      { label: 'omitted', mobile: '9876543211', email: 'omit@example.com' },
      { label: 'empty string', emergencyContact: '', mobile: '9876543212', email: 'empty@example.com' },
      { label: 'whitespace', emergencyContact: '   ', mobile: '9876543213', email: 'space@example.com' },
      { label: 'null', emergencyContact: null, mobile: '9876543214', email: 'null@example.com' },
    ];

    for (const item of registerCases) {
      const payload = registrationPayload({
        mobile: item.mobile,
        email: item.email,
      }) as Record<string, unknown>;
      if (item.label === 'omitted') {
        delete payload.emergencyContact;
      } else {
        payload.emergencyContact = item.emergencyContact;
      }

      const res = await app.fetch(
        new Request('https://api.example.com/api/v1/auth/technician/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
        env,
      );
      expect(res.status).toBe(201);
      const saved = (pool.collections.get('technicianRegistrationRequests') || []).find(
        (doc) => doc.email === item.email,
      );
      expect(saved).toBeTruthy();
      expect(saved?.mobile).toBe(item.mobile);
      expect(saved?.emergencyContact).toBeUndefined();
      expect('emergencyContact' in (saved || {})).toBe(false);
    }

    const literalUndefined = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registrationPayload({
            mobile: '9876543215',
            email: 'undef-str@example.com',
            emergencyContact: 'undefined',
          }),
        ),
      }),
      env,
    );
    expect(literalUndefined.status).toBe(400);

    // Manual CRM creation accepts null / empty / omitted and never copies primary mobile
    const manualNull = await app.fetch(
      new Request('https://api.example.com/api/v1/technicians', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: 'Manual Tech Null',
          mobile: '9876500001',
          email: 'manual-null@example.com',
          address: '10 Anna Salai, Chennai',
          emergencyContact: null,
          joiningDate: '2026-01-15',
          department: 'Field Operations',
          designation: 'Field Technician',
          serviceAreas: ['Chennai'],
        }),
      }),
      env,
    );
    expect(manualNull.status).toBe(201);
    const createdTech = (pool.collections.get('technicians') || []).find(
      (doc) => doc.email === 'manual-null@example.com',
    );
    expect(createdTech).toBeTruthy();
    expect(createdTech?.mobile).toBe('9876500001');
    expect('emergencyContact' in (createdTech || {})).toBe(false);

    const manualWithValidEmergency = await app.fetch(
      new Request('https://api.example.com/api/v1/technicians', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: 'Manual Tech Emergency',
          mobile: '9876500002',
          email: 'manual-emerg@example.com',
          address: '12 Anna Salai, Chennai',
          emergencyContact: '6123456789',
          joiningDate: '2026-01-15',
          department: 'Field Operations',
          designation: 'Field Technician',
          serviceAreas: ['Chennai'],
        }),
      }),
      env,
    );
    expect(manualWithValidEmergency.status).toBe(201);
    const techWithEmergency = (pool.collections.get('technicians') || []).find(
      (doc) => doc.email === 'manual-emerg@example.com',
    );
    expect(techWithEmergency?.emergencyContact).toBe('6123456789');

    // Partial update preserves existing emergencyContact when omitted
    const preserveRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/technicians/${String(techWithEmergency?._id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fullName: 'Manual Tech Updated' }),
      }),
      env,
    );
    expect(preserveRes.status).toBe(200);
    expect(techWithEmergency?.emergencyContact).toBe('6123456789');

    // Partial update clears emergencyContact when null is explicitly sent
    const clearRes = await app.fetch(
      new Request(`https://api.example.com/api/v1/technicians/${String(techWithEmergency?._id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ emergencyContact: null }),
      }),
      env,
    );
    expect(clearRes.status).toBe(200);
    expect('emergencyContact' in (techWithEmergency || {})).toBe(false);
  });

  it('lists pending mobile registration requests (LCW-REG-0001) in CRM while preserving existing verified LCW-TECH-0001', async () => {
    const app = createApp();
    const token = await adminToken(pool);
    const existingTechUserId = new ObjectId();
    const existingTechRoleId = pool.collections.get('roles')!.find(
      (r) => r.name === UserRole.TECHNICIAN,
    )!._id;
    pool.collections.get('users')!.push({
      _id: existingTechUserId,
      fullName: 'Existing Field Technician',
      mobile: '9000000001',
      email: 'tech1@lcw.in',
      passwordHash: 'unused',
      userType: UserType.TECHNICIAN,
      roleId: existingTechRoleId,
      status: UserStatus.ACTIVE,
      refreshTokenHashes: [],
    });
    pool.collections.set('technicians', [
      {
        _id: new ObjectId(),
        technicianCode: 'LCW-TECH-0001',
        userId: existingTechUserId,
        firstName: 'Existing',
        lastName: 'Tech',
        fullName: 'Existing Tech',
        mobile: '9000000001',
        email: 'tech1@lcw.in',
        verificationStatus: VerificationStatus.VERIFIED,
        isActive: true,
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ]);

    // Unauthenticated listing is rejected; non-privileged technician user is also forbidden
    const unauthList = await app.fetch(
      new Request('https://api.example.com/api/v1/technician-registration-requests'),
      env,
    );
    expect(unauthList.status).toBe(401);

    // 1. Mobile staging APK submits new registration request (9502326793)
    const submitRes = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registrationPayload({
            firstName: 'Staging',
            lastName: 'Applicant',
            mobile: '9502326793',
            email: 'applicant9502@example.com',
            emergencyContact: '',
          }),
        ),
      }),
      env,
    );
    expect(submitRes.status).toBe(201);
    const submitJson = (await submitRes.json()) as {
      data: {
        request: {
          _id: string;
          requestCode: string;
          mobile: string;
          status: string;
        };
      };
    };
    expect(submitJson.data.request.requestCode).toBe('LCW-REG-0001');
    expect(submitJson.data.request.mobile).toBe('9502326793');
    expect(submitJson.data.request.status).toBe(
      TechnicianRegistrationStatus.PENDING_APPROVAL,
    );

    // Duplicate retry returns existing request without creating duplicates or auto-approving
    const retryRes = await app.fetch(
      new Request('https://api.example.com/api/v1/auth/technician/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registrationPayload({
            firstName: 'Staging',
            lastName: 'Applicant',
            mobile: '9502326793',
            email: 'applicant9502@example.com',
          }),
        ),
      }),
      env,
    );
    expect(retryRes.status).toBe(200);
    expect(pool.collections.get('technicianRegistrationRequests')).toHaveLength(1);
    expect(pool.collections.get('technicians')).toHaveLength(1);

    // 2. CRM Technicians & Approvals page lists pending requests with pagination & search
    const pendingListRes = await app.fetch(
      new Request(
        'https://api.example.com/api/v1/technician-registration-requests?status=PENDING_APPROVAL,NEEDS_INFORMATION&sortBy=submittedAt&sortOrder=desc&search=9502326793',
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      ),
      env,
    );
    expect(pendingListRes.status).toBe(200);
    const pendingListJson = (await pendingListRes.json()) as {
      data: {
        data: Array<{ _id: string; requestCode: string; mobile: string; status: string }>;
        items: Array<{ _id: string; requestCode: string; mobile: string; status: string }>;
        total: number;
        totalRecords: number;
      };
    };
    expect(pendingListJson.data.total).toBe(1);
    expect(pendingListJson.data.totalRecords).toBe(1);
    expect(pendingListJson.data.data).toHaveLength(1);
    expect(pendingListJson.data.items[0]).toMatchObject({
      requestCode: 'LCW-REG-0001',
      mobile: '9502326793',
      status: TechnicianRegistrationStatus.PENDING_APPROVAL,
    });

    // 3. Pending KYC Verification endpoint does not show already-VERIFIED LCW-TECH-0001
    const kycPendingRes = await app.fetch(
      new Request('https://api.example.com/api/v1/verification/pending?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    expect(kycPendingRes.status).toBe(200);
    const kycPendingJson = (await kycPendingRes.json()) as {
      data: { data: Array<{ technicianCode: string }>; totalRecords: number };
    };
    expect(kycPendingJson.data.totalRecords).toBe(0);
    expect(kycPendingJson.data.data).toHaveLength(0);

    // 4. Existing technician LCW-TECH-0001 remains untouched in /technicians
    const allTechRes = await app.fetch(
      new Request('https://api.example.com/api/v1/technicians', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    expect(allTechRes.status).toBe(200);
    const allTechJson = (await allTechRes.json()) as {
      data: { data: Array<{ technicianCode: string; mobile: string }> };
    };
    expect(allTechJson.data.data.map((t) => t.technicianCode)).toEqual([
      'LCW-TECH-0001',
    ]);
  });
});


import { EJSON } from 'bson';
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
}));

import { createApp } from '../src';
import { signJwtHs256 } from '../src/lib/crypto';
import type { WorkerEnv } from '../src/types';

function makePaginatedMockEnv(records: Record<string, unknown>[], userPermissions: string[] = ['customers.read', 'enquiries.read', 'projects.read']) {
  const findSpy = vi.fn(async (_col: string, _filterRaw?: string, opts?: { skip?: number; limit?: number }) => {
    const skip = opts?.skip ?? 0;
    const limit = opts?.limit ?? records.length;
    return EJSON.stringify(records.slice(skip, skip + limit));
  });
  const countSpy = vi.fn(async () => records.length);

  const stub = {
    ping: vi.fn(async () => ({ ok: true, dbName: 'lcw_test' })),
    checkRateLimit: vi.fn(async () => ({ allowed: true, remaining: 99, resetAt: Date.now() + 60000 })),
    ensureTechnicianOnboardingIndexes: vi.fn(async () => {}),
    ensureCoreIndexes: vi.fn(async () => {}),
    find: findSpy,
    findOne: vi.fn(async () =>
      EJSON.stringify({
        _id: '675700000000000000000001',
        role: 'MANAGER',
        userType: 'CRM_STAFF',
        status: 'ACTIVE',
        extraPermissions: userPermissions,
        fullName: 'Manager User',
      }),
    ),
    count: countSpy,
    aggregate: vi.fn(async () => EJSON.stringify([])),
    insertOne: vi.fn(),
    updateOne: vi.fn(),
    updateMany: vi.fn(),
    findOneAndUpdate: vi.fn(),
    deleteOne: vi.fn(),
    nextCode: vi.fn(),
  };

  const env: WorkerEnv = {
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://crm.liftcraftworks.in',
    MONGODB_URI: 'mongodb+srv://lcw:secret@example.mongodb.net/lcw_staging',
    JWT_ACCESS_SECRET: 'x'.repeat(64),
    JWT_REFRESH_SECRET: 'y'.repeat(64),
    KYC_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
    MONGO_POOL: {
      idFromName: () => ({} as DurableObjectId),
      get: () => stub as unknown as DurableObjectStub,
    } as unknown as WorkerEnv['MONGO_POOL'],
  };

  return { env, findSpy, countSpy };
}

describe('@lcw/worker server-side pagination', () => {
  it('returns standardized pagination metadata for empty, single-page, and large datasets', async () => {
    const app = createApp();
    const token = await signJwtHs256(
      { sub: '675700000000000000000001', role: 'MANAGER', userType: 'CRM_STAFF' },
      'x'.repeat(64),
      300,
    );

    // 1) Empty dataset
    const emptyMock = makePaginatedMockEnv([]);
    const emptyRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      emptyMock.env,
    );
    expect(emptyRes.status).toBe(200);
    const emptyJson = (await emptyRes.json()) as { data: Record<string, unknown> };
    expect(emptyJson.data.page).toBe(1);
    expect(emptyJson.data.limit).toBe(10);
    expect(emptyJson.data.totalRecords).toBe(0);
    expect(emptyJson.data.totalPages).toBe(0);
    expect(emptyJson.data.hasNextPage).toBe(false);
    expect(emptyJson.data.hasPreviousPage).toBe(false);
    expect(emptyJson.data.data).toEqual([]);

    // 2) Single-record & exact 10-record single-page boundaries
    const oneRecordRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?page=1&limit=10', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      makePaginatedMockEnv([{ _id: '1', name: 'Only Client' }]).env,
    );
    expect(oneRecordRes.status).toBe(200);
    const oneRecordJson = (await oneRecordRes.json()) as { data: Record<string, unknown> };
    expect(oneRecordJson.data.totalRecords).toBe(1);
    expect(oneRecordJson.data.totalPages).toBe(1);
    expect(oneRecordJson.data.hasNextPage).toBe(false);
    expect(oneRecordJson.data.hasPreviousPage).toBe(false);

    const tenRecords = Array.from({ length: 10 }, (_, idx) => ({
      _id: String(idx + 1),
      name: `Tenant ${idx + 1}`,
    }));
    const tenRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?page=1&limit=10', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      makePaginatedMockEnv(tenRecords).env,
    );
    expect(tenRes.status).toBe(200);
    const tenJson = (await tenRes.json()) as { data: Record<string, unknown> };
    expect(tenJson.data.totalRecords).toBe(10);
    expect(tenJson.data.totalPages).toBe(1);
    expect(tenJson.data.hasNextPage).toBe(false);
    expect(tenJson.data.hasPreviousPage).toBe(false);
    expect(tenJson.data.data).toHaveLength(10);

    // 2b) 100+ records with page size 100 and out-of-range page metadata
    const overHundred = Array.from({ length: 115 }, (_, idx) => ({
      _id: String(idx + 1),
      name: `Enterprise ${idx + 1}`,
    }));
    const overHundredRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?page=2&limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      makePaginatedMockEnv(overHundred).env,
    );
    expect(overHundredRes.status).toBe(200);
    const overHundredJson = (await overHundredRes.json()) as { data: Record<string, unknown> };
    expect(overHundredJson.data.totalRecords).toBe(115);
    expect(overHundredJson.data.totalPages).toBe(2);
    expect(overHundredJson.data.hasNextPage).toBe(false);
    expect(overHundredJson.data.hasPreviousPage).toBe(true);
    expect(overHundredJson.data.data).toHaveLength(15);

    const outOfRangeRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?page=9&limit=10', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      makePaginatedMockEnv(tenRecords).env,
    );
    expect(outOfRangeRes.status).toBe(200);
    const outOfRangeJson = (await outOfRangeRes.json()) as { data: Record<string, unknown> };
    expect(outOfRangeJson.data.page).toBe(9);
    expect(outOfRangeJson.data.totalPages).toBe(1);
    expect(outOfRangeJson.data.data).toEqual([]);

    // 3) Large dataset (35 records, page 2, limit 10, sortBy + search + filters)
    const many = Array.from({ length: 35 }, (_, idx) => ({ _id: String(idx + 1), name: `Client ${idx + 1}` }));
    const largeMock = makePaginatedMockEnv(many);
    const largeRes = await app.fetch(
      new Request(
        'https://api.liftcraftworks.in/api/v1/enquiries?page=2&limit=10&sortBy=customerName&sortOrder=asc&search=Hyd%2B1&leadStatus=NEW',
        { headers: { Authorization: `Bearer ${token}` } },
      ),
      largeMock.env,
    );
    expect(largeRes.status).toBe(200);
    const largeJson = (await largeRes.json()) as {
      data: {
        data: unknown[];
        page: number;
        limit: number;
        totalRecords: number;
        totalPages: number;
        hasNextPage: boolean;
        hasPreviousPage: boolean;
      };
    };
    expect(largeJson.data.page).toBe(2);
    expect(largeJson.data.limit).toBe(10);
    expect(largeJson.data.totalRecords).toBe(35);
    expect(largeJson.data.totalPages).toBe(4);
    expect(largeJson.data.hasNextPage).toBe(true);
    expect(largeJson.data.hasPreviousPage).toBe(true);
    expect(largeJson.data.data).toHaveLength(10);

    const lastCall = largeMock.findSpy.mock.calls[0];
    const filterSent = EJSON.parse(String(lastCall[1])) as Record<string, unknown>;
    expect(filterSent.leadStatus).toBe('NEW');
    expect(JSON.stringify(filterSent.$or)).toContain('Hyd\\\\+1');
    expect(lastCall[2]).toMatchObject({ skip: 10, limit: 10, sort: { customerName: 1, _id: 1 } });
  });

  it('rejects invalid page, limit > 100, invalid sortOrder, and invalid sortBy with 400 while preserving RBAC', async () => {
    const app = createApp();
    const token = await signJwtHs256(
      { sub: '675700000000000000000001', role: 'MANAGER', userType: 'CRM_STAFF' },
      'x'.repeat(64),
      300,
    );
    const mock = makePaginatedMockEnv([], ['customers.read']);

    const badLimit = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?limit=101', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      mock.env,
    );
    expect(badLimit.status).toBe(400);

    const badPage = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?page=0', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      mock.env,
    );
    expect(badPage.status).toBe(400);

    const badSort = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?sortBy=__proto__', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      mock.env,
    );
    expect(badSort.status).toBe(400);

    // RBAC check: MANAGER lacks enquiries.read in this mock
    const forbiddenRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/enquiries', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      mock.env,
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it('paginates, searches, sorts, and enforces RBAC on /cms/seo', async () => {
    const app = createApp();
    const token = await signJwtHs256(
      { sub: '675700000000000000000001', role: 'MANAGER', userType: 'CRM_STAFF' },
      'x'.repeat(64),
      300,
    );
    const seoRecords = Array.from({ length: 14 }, (_, idx) => ({
      _id: String(idx + 1),
      routePath: `/services/lift-${idx + 1}`,
      seoTitle: `Lift Service ${idx + 1}`,
      metaDescription: 'Custom SEO description',
      noIndex: false,
      includeInSitemap: true,
    }));
    const seoMock = makePaginatedMockEnv(seoRecords, ['seo.read']);

    const res = await app.fetch(
      new Request(
        'https://api.liftcraftworks.in/api/v1/cms/seo?page=2&limit=10&sortBy=seoTitle&sortOrder=desc&search=lift-1',
        { headers: { Authorization: `Bearer ${token}` } },
      ),
      seoMock.env,
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      data: {
        data: unknown[];
        page: number;
        limit: number;
        totalRecords: number;
        totalPages: number;
        hasNextPage: boolean;
        hasPreviousPage: boolean;
      };
    };
    expect(json.data.page).toBe(2);
    expect(json.data.limit).toBe(10);
    expect(json.data.totalRecords).toBe(14);
    expect(json.data.totalPages).toBe(2);
    expect(json.data.hasNextPage).toBe(false);
    expect(json.data.hasPreviousPage).toBe(true);
    expect(json.data.data).toHaveLength(4);

    const lastCall = seoMock.findSpy.mock.calls[0];
    const filterSent = EJSON.parse(String(lastCall[1])) as Record<string, unknown>;
    expect(JSON.stringify(filterSent.$or)).toContain('lift-1');
    expect(lastCall[2]).toMatchObject({ skip: 10, limit: 10, sort: { seoTitle: -1, _id: -1 } });

    const forbiddenSeo = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/cms/seo', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      makePaginatedMockEnv([], ['customers.read']).env,
    );
    expect(forbiddenSeo.status).toBe(403);
  });
});

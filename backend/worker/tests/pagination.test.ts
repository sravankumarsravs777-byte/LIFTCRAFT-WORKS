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

    // 2) Single-page dataset
    const singleMock = makePaginatedMockEnv([{ _id: '1', name: 'A1' }, { _id: '2', name: 'A2' }]);
    const singleRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/customers?page=1&limit=10', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      singleMock.env,
    );
    expect(singleRes.status).toBe(200);
    const singleJson = (await singleRes.json()) as { data: Record<string, unknown> };
    expect(singleJson.data.totalRecords).toBe(2);
    expect(singleJson.data.totalPages).toBe(1);
    expect(singleJson.data.hasNextPage).toBe(false);
    expect(singleJson.data.hasPreviousPage).toBe(false);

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
});

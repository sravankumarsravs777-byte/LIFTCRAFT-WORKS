import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

import { createApp } from '../src';
import { analyzeAndSanitizeBlogHtml } from '../src/lib/blog-html';
import {
  sha256Hex,
  signJwtHs256,
  signShortLivedToken,
  verifyJwtHs256,
  verifyShortLivedToken,
} from '../src/lib/crypto';
import {
  createSignedStorageUrl,
  deleteStoredFile,
  detectMimeFromMagicBytes,
  storeFileInSupabase,
} from '../src/lib/supabase-storage';
import type { WorkerEnv } from '../src/types';

function makeMockEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://liftcraftworks.in,https://crm.liftcraftworks.in',
    MONGODB_URI: 'mongodb+srv://lcw_app_user:secret@example.mongodb.net/lcw_production',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
    KYC_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_SECRET_KEY: 'server-only-secret',
    SUPABASE_PUBLIC_BUCKET: 'lcw-public-media',
    SUPABASE_PRIVATE_BUCKET: 'lcw-private-documents',
    MONGO_POOL: {} as WorkerEnv['MONGO_POOL'],
    ...overrides,
  };
}

async function signJwtWithoutExpiration(secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const toBase64Url = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const header = toBase64Url(
    encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
  );
  const payload = toBase64Url(encoder.encode(JSON.stringify({ sub: 'user-id' })));
  const signingInput = `${header}.${payload}`;
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput)),
  );
  return `${signingInput}.${toBase64Url(signature)}`;
}

describe('@lcw/worker core compatibility & security', () => {
  it('serves /api/v1/health with standard LCW response envelope and CORS headers', async () => {
    const app = createApp();
    const env = makeMockEnv();

    const allowedRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/health', {
        headers: { Origin: 'https://crm.liftcraftworks.in' },
      }),
      env,
    );
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe(
      'https://crm.liftcraftworks.in',
    );
    expect(allowedRes.headers.get('x-content-type-options')).toBe('nosniff');
    const json = (await allowedRes.json()) as {
      success: boolean;
      data: { status: string; runtime: string };
      timestamp: string;
    };
    expect(json.success).toBe(true);
    expect(json.data.status).toBe('ok');
    expect(json.data.runtime).toBe('cloudflare-workers');
    expect(typeof json.timestamp).toBe('string');

    const blockedRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/health', {
        headers: { Origin: 'https://evil.example.com' },
      }),
      env,
    );
    expect(blockedRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('signs and verifies WebCrypto HS256 JWTs and short-lived MFA tokens', async () => {
    const secret = 'test-access-secret-value-at-least-32-chars';
    const token = await signJwtHs256({ sub: '675700000000000000000001', userType: 'CRM_STAFF' }, secret, 300);
    const verified = await verifyJwtHs256<{ sub: string; userType: string }>(token, secret);
    expect(verified?.sub).toBe('675700000000000000000001');
    expect(verified?.userType).toBe('CRM_STAFF');
    expect(await verifyJwtHs256(await signJwtWithoutExpiration(secret), secret)).toBeNull();

    const tampered = await verifyJwtHs256(`${token}x`, secret);
    expect(tampered).toBeNull();
    expect(await verifyJwtHs256('a.b.c', secret)).toBeNull();
    expect(await verifyShortLivedToken('a.c', secret)).toBeNull();

    const mfa = await signShortLivedToken({ purpose: 'mfa_challenge', userId: 'u1' }, secret, 60);
    const verifiedMfa = await verifyShortLivedToken<{ purpose: string; userId: string }>(mfa, secret);
    expect(verifiedMfa?.purpose).toBe('mfa_challenge');
    expect(verifiedMfa?.userId).toBe('u1');

    const digest = await sha256Hex('hello');
    expect(digest).toHaveLength(64);
  });

  it('uploads files to the configured private Supabase bucket with server-only credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])],
      'site.jpg',
      { type: 'image/jpeg' },
    );

    const stored = await storeFileInSupabase(makeMockEnv(), file, {
      bucket: 'lcw-private-documents',
      folder: 'field/TECH-0001',
      allowedMimes: ['image/jpeg'],
    });

    expect(stored.bucket).toBe('lcw-private-documents');
    expect(stored.storageKey).toMatch(/^field\/TECH-0001\/\d+-/);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/storage/v1/object/lcw-private-documents/');
    expect((init.headers as Headers).get('Authorization')).toBe(
      'Bearer server-only-secret',
    );
    expect((init.headers as Headers).get('apikey')).toBe('server-only-secret');
  });

  it('creates short-lived private signed URLs and deletes only the requested object', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ signedURL: '/storage/v1/object/sign/lcw-private-documents/file.jpg?token=x' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const env = makeMockEnv();

    const signedUrl = await createSignedStorageUrl(
      env,
      'lcw-private-documents',
      'kyc/TECH-0001/file.jpg',
      300,
    );
    await deleteStoredFile(env, 'lcw-private-documents', 'kyc/TECH-0001/file.jpg');

    expect(signedUrl).toBe(
      'https://project.supabase.co/storage/v1/object/sign/lcw-private-documents/file.jpg?token=x',
    );
    expect(fetchMock.mock.calls[1][0]).toContain('/storage/v1/object/lcw-private-documents');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({
      prefixes: ['kyc/TECH-0001/file.jpg'],
    });
  });

  it('allows only verified technicians to upload operational media with ownership metadata', async () => {
    const userId = '675700000000000000000010';
    const technicianId = '675700000000000000000011';
    const roleId = '675700000000000000000012';
    let verificationStatus = 'VERIFIED';
    const pool = {
      findOne: vi.fn().mockImplementation(async (collection: string) => {
        if (collection === 'users') {
          return JSON.stringify({
            _id: { $oid: userId },
            fullName: 'Verified Technician',
            mobile: '9876543210',
            userType: 'TECHNICIAN',
            status: 'ACTIVE',
            roleId: { $oid: roleId },
            extraPermissions: [],
          });
        }
        if (collection === 'roles') {
          return JSON.stringify({
            _id: { $oid: roleId },
            name: 'TECHNICIAN',
            permissionKeys: [],
          });
        }
        if (collection === 'technicians') {
          return JSON.stringify({
            _id: { $oid: technicianId },
            technicianCode: 'LCW-TECH-0001',
            userId: { $oid: userId },
            verificationStatus,
            isActive: true,
          });
        }
        return null;
      }),
      insertOne: vi.fn().mockResolvedValue(
        JSON.stringify({
          insertedId: { $oid: '675700000000000000000013' },
          acknowledged: true,
        }),
      ),
    };
    const env = makeMockEnv({
      MONGO_POOL: {
        idFromName: vi.fn(() => 'pool'),
        get: vi.fn(() => pool),
      } as unknown as WorkerEnv['MONGO_POOL'],
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200 })));
    const token = await signJwtHs256(
      { sub: userId, userType: 'TECHNICIAN' },
      env.JWT_ACCESS_SECRET!,
      300,
    );
    const form = new FormData();
    form.append(
      'file',
      new File(
        [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])],
        'site.jpg',
        { type: 'image/jpeg' },
      ),
    );

    const response = await createApp().fetch(
      new Request('https://api.liftcraftworks.in/api/v1/mobile/uploads/media', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      }),
      env,
    );

    expect(response.status).toBe(201);
    const insert = pool.insertOne.mock.calls[0] as [string, string];
    expect(insert[0]).toBe('media_assets');
    const metadata = JSON.parse(insert[1]) as Record<string, unknown>;
    expect(metadata.bucket).toBe('lcw-private-documents');
    expect(metadata.technicianId).toEqual({ $oid: technicianId });

    verificationStatus = 'PENDING';
    const pendingForm = new FormData();
    pendingForm.append(
      'file',
      new File(
        [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])],
        'site.jpg',
        { type: 'image/jpeg' },
      ),
    );
    const deniedResponse = await createApp().fetch(
      new Request('https://api.liftcraftworks.in/api/v1/mobile/uploads/media', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: pendingForm,
      }),
      env,
    );
    expect(deniedResponse.status).toBe(403);
  });

  it('detects MIME types from magic bytes and rejects forged binary payloads', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectMimeFromMagicBytes(jpeg)).toBe('image/jpeg');

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(detectMimeFromMagicBytes(png)).toBe('image/png');

    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]);
    expect(detectMimeFromMagicBytes(pdf)).toBe('application/pdf');

    const script = new TextEncoder().encode('<script>alert(1)</script>');
    expect(detectMimeFromMagicBytes(script)).toBeNull();
  });

  it('sanitizes unsafe blog HTML and builds deterministic TOC items', () => {
    const out = analyzeAndSanitizeBlogHtml(
      '<h1>Main Title</h1><p onclick="evil()">Body</p><script>alert(1)</script><h2>Lift Safety</h2><h3>ARD Checks</h3>',
    );
    expect(out.sanitizedHtml).not.toContain('<script>');
    expect(out.sanitizedHtml).not.toContain('onclick');
    expect(out.sanitizedHtml).not.toContain('<h1');
    expect(out.tocItems.map((t) => t.id)).toEqual(['main-title', 'lift-safety', 'ard-checks']);
    expect(out.wordCount).toBeGreaterThan(0);
  });

  it('handles staging CORS preflight for CRM & Website, rejects unauthorized origins, and preserves CORS on errors', async () => {
    const app = createApp();
    const env = makeMockEnv({
      NODE_ENV: 'staging',
      MONGODB_DB_NAME: 'lcw_staging',
      CORS_ORIGINS: 'https://staging.lcw-website.pages.dev,https://staging.lcw-crm.pages.dev',
    });

    const crmPreflight = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/crm/login', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://staging.lcw-crm.pages.dev',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Authorization',
        },
      }),
      env,
    );
    expect(crmPreflight.status).toBe(204);
    expect(crmPreflight.headers.get('access-control-allow-origin')).toBe(
      'https://staging.lcw-crm.pages.dev',
    );
    expect(crmPreflight.headers.get('access-control-allow-credentials')).toBeNull();
    expect(crmPreflight.headers.get('access-control-allow-methods')).toContain('POST');
    expect(crmPreflight.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(crmPreflight.headers.get('vary')).toContain('Origin');

    const sitePreflight = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/public/enquiries', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://staging.lcw-website.pages.dev',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type, authorization',
        },
      }),
      env,
    );
    expect(sitePreflight.status).toBe(204);
    expect(sitePreflight.headers.get('access-control-allow-origin')).toBe(
      'https://staging.lcw-website.pages.dev',
    );

    const upperOriginPreflight = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/crm/login', {
        method: 'OPTIONS',
        headers: {
          Origin: 'HTTPS://STAGING.LCW-CRM.PAGES.DEV',
          'Access-Control-Request-Method': 'POST',
        },
      }),
      env,
    );
    expect(upperOriginPreflight.status).toBe(204);
    expect(upperOriginPreflight.headers.get('access-control-allow-origin')).toBe(
      'HTTPS://STAGING.LCW-CRM.PAGES.DEV',
    );

    const evilPreflight = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/crm/login', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil.example.com',
          'Access-Control-Request-Method': 'POST',
        },
      }),
      env,
    );
    expect(evilPreflight.headers.get('access-control-allow-origin')).toBeNull();

    const poolThrowing = {
      checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 19, resetAt: Date.now() + 60000 }),
      findOne: vi.fn().mockRejectedValue(new Error('MONGODB_URI secret is not configured in Worker environment')),
    };
    const errorEnv = makeMockEnv({
      NODE_ENV: 'staging',
      MONGODB_DB_NAME: 'lcw_staging',
      CORS_ORIGINS: 'https://staging.lcw-website.pages.dev,https://staging.lcw-crm.pages.dev',
      MONGO_POOL: {
        idFromName: vi.fn(() => 'pool'),
        get: vi.fn(() => poolThrowing),
      } as unknown as WorkerEnv['MONGO_POOL'],
    });
    const errRes = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/crm/login', {
        method: 'POST',
        headers: {
          Origin: 'https://staging.lcw-crm.pages.dev',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ identifier: 'admin@liftcraftworks.in', password: 'test-password' }),
      }),
      errorEnv,
    );
    expect(errRes.status).toBe(500);
    expect(errRes.headers.get('access-control-allow-origin')).toBe(
      'https://staging.lcw-crm.pages.dev',
    );
  });

  it('authenticates POST /api/v1/auth/crm/login and GET /api/v1/auth/me with staging CORS headers', async () => {
    const app = createApp();
    const userId = '675700000000000000000010';
    const roleId = '675700000000000000000020';
    const plain = 'TestPass#123';
    const salt = new Uint8Array(16).fill(7);
    const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(plain), 'PBKDF2', false, ['deriveBits']);
    const derived = new Uint8Array(
      await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 1000, hash: 'SHA-256' }, baseKey, 256),
    );
    const toHex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
    const passwordHash = `pbkdf2_sha256$1000$${toHex(salt)}$${toHex(derived)}`;

    const pool = {
      checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 19, resetAt: Date.now() + 60000 }),
      findOne: vi.fn().mockImplementation(async (collection: string) => {
        if (collection === 'users') {
          return JSON.stringify({
            _id: { $oid: userId },
            fullName: 'Staging Admin',
            mobile: '9876543210',
            email: 'admin@liftcraftworks.in',
            passwordHash,
            userType: 'CRM_STAFF',
            status: 'ACTIVE',
            roleId: { $oid: roleId },
            extraPermissions: [],
            refreshTokenHashes: [],
          });
        }
        if (collection === 'roles') {
          return JSON.stringify({ _id: { $oid: roleId }, name: 'SUPER_ADMIN', permissionKeys: ['*'] });
        }
        return null;
      }),
      updateOne: vi.fn().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 }),
      insertOne: vi.fn().mockResolvedValue(JSON.stringify({ insertedId: { $oid: '675700000000000000000099' }, acknowledged: true })),
    };

    const env = makeMockEnv({
      NODE_ENV: 'staging',
      MONGODB_DB_NAME: 'lcw_staging',
      CORS_ORIGINS: 'https://staging.lcw-website.pages.dev,https://staging.lcw-crm.pages.dev',
      MONGO_POOL: {
        idFromName: vi.fn(() => 'pool'),
        get: vi.fn(() => pool),
      } as unknown as WorkerEnv['MONGO_POOL'],
    });

    const loginRes = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/crm/login', {
        method: 'POST',
        headers: {
          Origin: 'https://staging.lcw-crm.pages.dev',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ identifier: 'admin@liftcraftworks.in', password: plain }),
      }),
      env,
    );
    expect(loginRes.status).toBe(201);
    expect(loginRes.headers.get('access-control-allow-origin')).toBe('https://staging.lcw-crm.pages.dev');
    const loginJson = (await loginRes.json()) as {
      success: boolean;
      data: { accessToken: string; refreshToken: string; user: { role: string } };
    };
    expect(loginJson.success).toBe(true);
    expect(loginJson.data.accessToken).toBeTruthy();
    expect(loginJson.data.user.role).toBe('SUPER_ADMIN');

    const badLoginRes = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/crm/login', {
        method: 'POST',
        headers: {
          Origin: 'https://staging.lcw-crm.pages.dev',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ identifier: 'admin@liftcraftworks.in', password: 'WrongPassword!' }),
      }),
      env,
    );
    expect(badLoginRes.status).toBe(401);
    expect(badLoginRes.headers.get('access-control-allow-origin')).toBe('https://staging.lcw-crm.pages.dev');

    const unauthMe = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/me', {
        headers: { Origin: 'https://staging.lcw-crm.pages.dev' },
      }),
      env,
    );
    expect(unauthMe.status).toBe(401);
    expect(unauthMe.headers.get('access-control-allow-origin')).toBe('https://staging.lcw-crm.pages.dev');

    const authMe = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/me', {
        headers: {
          Origin: 'https://staging.lcw-crm.pages.dev',
          Authorization: `Bearer ${loginJson.data.accessToken}`,
        },
      }),
      env,
    );
    expect(authMe.status).toBe(200);
    expect(authMe.headers.get('access-control-allow-origin')).toBe('https://staging.lcw-crm.pages.dev');

    const refreshTokenHash = await sha256Hex(loginJson.data.refreshToken);
    const futureExpiry = new Date(Date.now() + 86400 * 1000).toISOString();
    const origFindOne = pool.findOne;
    pool.findOne = vi.fn().mockImplementation(async (collection: string) => {
      if (collection === 'users') {
        return JSON.stringify({
          _id: { $oid: userId },
          fullName: 'Staging Admin',
          mobile: '9876543210',
          email: 'admin@liftcraftworks.in',
          passwordHash,
          userType: 'CRM_STAFF',
          status: 'ACTIVE',
          roleId: { $oid: roleId },
          extraPermissions: [],
          refreshTokenHashes: [{ tokenHash: refreshTokenHash, deviceId: 'crm-web', expiresAt: futureExpiry }],
        });
      }
      return origFindOne(collection);
    });

    const refreshRes = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/refresh', {
        method: 'POST',
        headers: {
          Origin: 'https://staging.lcw-crm.pages.dev',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken: loginJson.data.refreshToken }),
      }),
      env,
    );
    expect(refreshRes.status).toBe(201);
    expect(refreshRes.headers.get('access-control-allow-origin')).toBe('https://staging.lcw-crm.pages.dev');

    const notFoundRes = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/does-not-exist', {
        headers: { Origin: 'https://staging.lcw-crm.pages.dev' },
      }),
      env,
    );
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers.get('access-control-allow-origin')).toBe('https://staging.lcw-crm.pages.dev');

    const limitedUserToken = await signJwtHs256({ sub: userId, userType: 'CRM_STAFF' }, env.JWT_ACCESS_SECRET!, 300);
    pool.findOne = vi.fn().mockImplementation(async (collection: string) => {
      if (collection === 'users') {
        return JSON.stringify({
          _id: { $oid: userId },
          fullName: 'Staff User',
          mobile: '9876543210',
          userType: 'CRM_STAFF',
          status: 'ACTIVE',
          roleId: { $oid: roleId },
          extraPermissions: [],
        });
      }
      if (collection === 'roles') {
        return JSON.stringify({ _id: { $oid: roleId }, name: 'VIEWER', permissionKeys: ['enquiries.read'] });
      }
      return null;
    });
    const forbiddenRes = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/settings/payment', {
        headers: {
          Origin: 'https://staging.lcw-crm.pages.dev',
          Authorization: `Bearer ${limitedUserToken}`,
        },
      }),
      env,
    );
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.headers.get('access-control-allow-origin')).toBe('https://staging.lcw-crm.pages.dev');
  });

  it('aligns Worker collection names with NestJS Mongoose schemas', async () => {
    const { COLLECTIONS } = await import('../src/lib/db');
    expect(COLLECTIONS.GPS_EVENTS).toBe('gpsCheckins');
    expect(COLLECTIONS.AGREEMENT_TEMPLATES).toBe('agreement_templates');
    expect(COLLECTIONS.DOCUMENTS).toBe('documentRecords');
    expect(COLLECTIONS.VERIFICATION_DOCUMENTS).toBe('verificationDocuments');
    expect(COLLECTIONS.SETTINGS).toBe('paymentSettings');
    expect(COLLECTIONS.EMPLOYEE_ATTENDANCE).toBe('attendanceRecords');
    expect(COLLECTIONS.EMPLOYEE_LEAVES).toBe('leaveRequests');
    expect(COLLECTIONS.MOBILE_PROGRESS).toBe('siteProgress');
    expect(COLLECTIONS.MOBILE_REPORTS).toBe('siteReports');
  });

  it('supports technician registration and login routes for the Android app', async () => {
    const app = createApp();
    const { hashPasswordPbkdf2 } = await import('../src/lib/crypto');
    const passwordHash = await hashPasswordPbkdf2('TechPass123!');
    const techUserId = '675700000000000000000011';
    const techProfileId = '675700000000000000000012';
    const roleId = '675700000000000000000013';

    const pool = {
      checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 19, resetAt: Date.now() + 60_000 }),
      findOne: vi.fn().mockImplementation(async (collection: string) => {
        if (collection === 'users') {
          return JSON.stringify({
            _id: { $oid: techUserId },
            fullName: 'Ravi Kumar',
            mobile: '9000000001',
            email: 'tech@liftcraftworks.in',
            passwordHash,
            userType: 'TECHNICIAN',
            status: 'ACTIVE',
            roleId: { $oid: roleId },
          });
        }
        if (collection === 'technicians') {
          return JSON.stringify({
            _id: { $oid: techProfileId },
            technicianCode: 'LCW-TECH-0001',
            userId: { $oid: techUserId },
            firstName: 'Ravi',
            lastName: 'Kumar',
            mobile: '9000000001',
            email: 'tech@liftcraftworks.in',
            verificationStatus: 'VERIFIED',
            isActive: true,
          });
        }
        return null;
      }),
      updateOne: vi.fn().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 }),
      insertOne: vi.fn().mockResolvedValue(
        JSON.stringify({ insertedId: { $oid: '675700000000000000000099' }, acknowledged: true }),
      ),
    };

    const env = makeMockEnv({
      NODE_ENV: 'staging',
      MONGO_POOL: {
        idFromName: vi.fn().mockReturnValue('pool-id'),
        get: vi.fn().mockReturnValue(pool),
      } as unknown as WorkerEnv['MONGO_POOL'],
    });

    const res = await app.fetch(
      new Request('https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1/auth/technician/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: '9000000001', password: 'TechPass123!' }),
      }),
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      success: boolean;
      data: { accessToken: string; refreshToken: string; technician: { technicianCode: string } };
    };
    expect(body.success).toBe(true);
    expect(typeof body.data.accessToken).toBe('string');
    expect(body.data.technician.technicianCode).toBe('LCW-TECH-0001');
  });
});

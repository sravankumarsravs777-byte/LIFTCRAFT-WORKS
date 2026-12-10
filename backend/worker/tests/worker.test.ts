import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
}));

import { createApp } from '../src';
import { analyzeAndSanitizeBlogHtml } from '../src/lib/blog-html';
import {
  sha256Hex,
  signJwtHs256,
  signShortLivedToken,
  verifyJwtHs256,
  verifyShortLivedToken,
} from '../src/lib/crypto';
import { detectMimeFromMagicBytes, resolveR2Bucket } from '../src/lib/r2-storage';
import type { WorkerEnv } from '../src/types';

function makeMockEnv(overrides: Partial<WorkerEnv> = {}): WorkerEnv {
  return {
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://liftcraftworks.in,https://crm.liftcraftworks.in',
    MONGODB_URI: 'mongodb+srv://lcw_app_user:secret@example.mongodb.net/lcw_production',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
    KYC_ENCRYPTION_KEY: '0123456789abcdef'.repeat(4),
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

    const mfa = await signShortLivedToken({ purpose: 'mfa_challenge', userId: 'u1' }, secret, 60);
    const verifiedMfa = await verifyShortLivedToken<{ purpose: string; userId: string }>(mfa, secret);
    expect(verifiedMfa?.purpose).toBe('mfa_challenge');
    expect(verifiedMfa?.userId).toBe('u1');

    const digest = await sha256Hex('hello');
    expect(digest).toHaveLength(64);
  });

  it('does not resolve unknown R2 bucket names to the private KYC bucket', () => {
    expect(() => resolveR2Bucket(makeMockEnv(), 'unexpected-bucket')).toThrow(
      'Unsupported R2 bucket',
    );
  });

  it('never serves a private KYC object through the public media endpoint', async () => {
    const privateBucket = { get: vi.fn() } as unknown as R2Bucket;
    const pool = {
      findOne: vi.fn().mockResolvedValue(
        JSON.stringify({
          bucket: 'lcw-private-kyc',
          storageKey: 'private/document.pdf',
          mimeType: 'application/pdf',
        }),
      ),
    };
    const env = makeMockEnv({
      MONGO_POOL: {
        idFromName: vi.fn(() => 'pool'),
        get: vi.fn(() => pool),
      } as unknown as WorkerEnv['MONGO_POOL'],
      R2_KYC: privateBucket,
    });

    const response = await createApp().fetch(
      new Request('https://api.liftcraftworks.in/api/v1/public/media/675700000000000000000001/file'),
      env,
    );

    expect(response.status).toBe(404);
    expect(privateBucket.get).not.toHaveBeenCalled();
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
});

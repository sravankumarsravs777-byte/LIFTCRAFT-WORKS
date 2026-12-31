import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveSupabaseBucket, supabaseConfig } from '../src/lib/supabase-storage';
import type { WorkerEnv } from '../src/types';

const env = {
  NODE_ENV: 'production',
  MONGODB_DB_NAME: 'lcw_production',
  SUPABASE_URL: 'https://testproject.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_test_only',
  SUPABASE_PUBLIC_BUCKET: 'lcw-production-public-media',
  SUPABASE_PRIVATE_BUCKET: 'lcw-production-private-documents',
} as WorkerEnv;

afterEach(() => vi.unstubAllGlobals());

describe('Supabase storage routing and security', () => {
  it('writes only to the configured public bucket and never overwrites', async () => {
    const request = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', request);
    await resolveSupabaseBucket(env, 'lcw-public-website').put('test/file.png', new Uint8Array([1]), { httpMetadata: { contentType: 'image/png' } });
    const [url, init] = request.mock.calls[0];
    expect(url).toBe('https://testproject.supabase.co/storage/v1/object/lcw-production-public-media/test/file.png');
    expect(init.headers.get('apikey')).toBe('sb_secret_test_only');
    expect(init.headers.get('Authorization')).toBeNull();
    expect(init.headers.get('x-upsert')).toBe('false');
    expect(init.redirect).toBe('error');
  });
  it('downloads private KYC only via authenticated object API', async () => {
    const request = vi.fn().mockResolvedValue(new Response('test'));
    vi.stubGlobal('fetch', request);
    const bucket = resolveSupabaseBucket(env, 'lcw-private-kyc');
    expect(await bucket.get('kyc/file.pdf')).not.toBeNull();
    expect(request.mock.calls[0][0]).toBe('https://testproject.supabase.co/storage/v1/object/authenticated/lcw-production-private-documents/kyc/file.pdf');
  });
  it('rejects unsafe project URLs, mixed environments, unknown buckets, and traversal', async () => {
    expect(() => supabaseConfig({ ...env, SUPABASE_URL: 'https://testproject.supabase.co.evil.example' })).toThrow();
    expect(() => supabaseConfig({ ...env, SUPABASE_PRIVATE_BUCKET: env.SUPABASE_PUBLIC_BUCKET })).toThrow();
    expect(() => supabaseConfig({ ...env, MONGODB_DB_NAME: 'lcw_staging' })).toThrow();
    expect(() => supabaseConfig({ ...env, SUPABASE_PUBLIC_BUCKET: 'lcw-public-media' })).toThrow();
    expect(() => resolveSupabaseBucket(env, 'untrusted-bucket')).toThrow();
    await expect(resolveSupabaseBucket(env, 'lcw-private-kyc').get('../public')).rejects.toThrow();
  });
  it('removes only the requested object and masks upstream errors', async () => {
    const request = vi.fn().mockResolvedValueOnce(new Response('[]')).mockResolvedValueOnce(new Response('private details', { status: 500 }));
    vi.stubGlobal('fetch', request);
    const bucket = resolveSupabaseBucket(env, 'lcw-public-website');
    await bucket.delete('test/only.png');
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ prefixes: ['test/only.png'] });
    await expect(bucket.get('test/only.png')).rejects.toThrow('Storage temporarily unavailable');
  });
});

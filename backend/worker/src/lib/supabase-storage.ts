import { HttpApiError } from './http';
import type { WorkerEnv } from '../types';

type Bucket = 'lcw-private-kyc' | 'lcw-operations-media' | 'lcw-public-website';

export interface StorageBucket {
  put(key: string, bytes: Uint8Array, options: {
    httpMetadata?: { contentType?: string };
    customMetadata?: Record<string, string>;
  }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | null } | null>;
  delete(key: string): Promise<unknown>;
}

function unavailable(): HttpApiError {
  return new HttpApiError(503, 'Storage temporarily unavailable', 'ServiceUnavailableException');
}

export function supabaseConfig(env: WorkerEnv) {
  let url: URL;
  try { url = new URL(env.SUPABASE_URL || ''); } catch { throw unavailable(); }
  const secret = env.SUPABASE_SECRET_KEY?.trim();
  const publicBucket = env.SUPABASE_PUBLIC_BUCKET?.trim();
  const privateBucket = env.SUPABASE_PRIVATE_BUCKET?.trim();
  // LCW uses hosted Supabase only. Never forward credentials to arbitrary URLs or redirects.
  if (url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) ||
      url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      !secret || !publicBucket || !privateBucket || publicBucket === privateBucket ||
      !/^[a-z0-9-]+$/.test(publicBucket) || !/^[a-z0-9-]+$/.test(privateBucket)) {
    throw unavailable();
  }
  // Fail closed if a production Worker is accidentally given the known staging storage names.
  if (env.NODE_ENV === 'production' &&
      (env.MONGODB_DB_NAME !== 'lcw_production' ||
       publicBucket !== 'lcw-production-public-media' ||
       privateBucket !== 'lcw-production-private-documents')) {
    throw unavailable();
  }
  if (env.NODE_ENV === 'staging' && (env.MONGODB_DB_NAME !== 'lcw_staging' || publicBucket !== 'lcw-public-media' || privateBucket !== 'lcw-private-documents')) throw unavailable();
  return { origin: url.origin, secret, publicBucket, privateBucket };
}

function encodeKey(key: string): string {
  const parts = key.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part.includes('\\'))) {
    throw new HttpApiError(400, 'Invalid storage object key', 'BadRequestException');
  }
  return parts.map(encodeURIComponent).join('/');
}

export function resolveSupabaseBucket(env: WorkerEnv, name: string): StorageBucket {
  if (!['lcw-public-website', 'lcw-operations-media', 'lcw-private-kyc'].includes(name)) {
    throw new HttpApiError(400, 'Unsupported storage bucket', 'BadRequestException');
  }
  const logical = name as Bucket;
  const config = supabaseConfig(env);
  const bucket = encodeURIComponent(logical === 'lcw-public-website' ? config.publicBucket : config.privateBucket);
  const root = config.origin + '/storage/v1/object';
  async function call(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('apikey', config.secret);
    // Legacy service-role keys are JWTs; new sb_secret keys are sent as apikey only.
    if (!config.secret.startsWith('sb_secret_')) headers.set('Authorization', 'Bearer ' + config.secret);
    try {
      return await fetch(root + path, { ...init, headers, redirect: 'error' });
    } catch { throw unavailable(); }
  }
  return {
    async put(key, bytes, options) {
      const response = await call('/' + bucket + '/' + encodeKey(key), {
        method: 'POST',
        headers: {
          'Content-Type': options.httpMetadata?.contentType || 'application/octet-stream',
          'x-upsert': 'false',
        },
        body: new Uint8Array(bytes).buffer,
      });
      if (!response.ok) throw unavailable();
    },
    async get(key) {
      const response = await call('/authenticated/' + bucket + '/' + encodeKey(key), { method: 'GET' });
      if (response.status === 404) return null;
      if (!response.ok) throw unavailable();
      return { body: response.body };
    },
    async delete(key) {
      encodeKey(key);
      const response = await call('/' + bucket, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: [key] }),
      });
      if (!response.ok) throw unavailable();
    },
  };
}

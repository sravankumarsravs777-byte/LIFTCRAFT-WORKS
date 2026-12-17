import { UPLOAD_LIMITS } from '@lcw/shared';
import { sha256Hex } from './crypto';
import { HttpApiError } from './http';
import type { WorkerEnv } from '../types';

export type StorageBucketName =
  | 'lcw-private-kyc'
  | 'lcw-operations-media'
  | 'lcw-public-website';

const BUCKETS: Record<StorageBucketName, string> = {
  'lcw-public-website': 'lcw-public-media',
  'lcw-operations-media': 'lcw-public-media',
  'lcw-private-kyc': 'lcw-private-documents',
};

function storageConfig(env: WorkerEnv) {
  const base = env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.SUPABASE_SECRET_KEY;
  if (!base || !key) {
    throw new HttpApiError(
      503,
      'Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY on this Worker.',
      'ServiceUnavailableException',
    );
  }
  return { base, key };
}

function objectUrl(base: string, bucket: string, key: string): string {
  const encodedPath = key.split('/').map(encodeURIComponent).join('/');
  return `${base}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
}

async function storageRequest(
  env: WorkerEnv,
  bucket: string,
  key: string,
  init: RequestInit,
): Promise<Response> {
  const { base, key: secret } = storageConfig(env);
  const response = await fetch(objectUrl(base, bucket, key), {
    ...init,
    headers: {
      apikey: secret,
      Authorization: `Bearer ${secret}`,
      ...(init.headers || {}),
    },
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new HttpApiError(
      response.status === 404 ? 404 : response.status >= 500 ? 503 : 502,
      `Supabase Storage request failed (${response.status}): ${detail || response.statusText}`,
      response.status === 404 ? 'NotFoundException' : 'ServiceUnavailableException',
    );
  }
  return response;
}

export async function uploadToSupabase(
  env: WorkerEnv,
  file: File,
  options: {
    bucket: StorageBucketName;
    folder: string;
    allowedMimes: readonly string[];
  },
): Promise<{
  bucket: StorageBucketName;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
}> {
  if (file.size === 0) throw new HttpApiError(400, 'File upload is empty');

  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const detectedMime = detectMimeFromMagicBytes(header);
  if (!detectedMime || !options.allowedMimes.includes(detectedMime)) {
    throw new HttpApiError(
      400,
      `Unsupported or invalid file content. Allowed types: ${options.allowedMimes.join(', ')}`,
    );
  }

  const maxSize = detectedMime.startsWith('video/')
    ? UPLOAD_LIMITS.MAX_VIDEO_BYTES
    : detectedMime === 'application/pdf'
      ? UPLOAD_LIMITS.MAX_PDF_BYTES
      : UPLOAD_LIMITS.MAX_IMAGE_BYTES;
  if (file.size > maxSize) {
    throw new HttpApiError(400, `File exceeds maximum size limit of ${Math.round(maxSize / (1024 * 1024))} MB`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const cleanFolder = options.folder.replace(/^\\/+|\\/+$/g, '');
  const storageKey = `${cleanFolder}/${Date.now()}-${crypto.randomUUID()}${extensionForMime(detectedMime)}`;
  const sha256Checksum = await sha256Hex(bytes);
  const bucket = BUCKETS[options.bucket];

  await storageRequest(env, bucket, storageKey, {
    method: 'POST',
    headers: {
      'Content-Type': detectedMime,
      'Cache-Control': '3600',
      'x-upsert': 'false',
      'x-metadata': JSON.stringify({
        originalName: (file.name || 'upload').slice(0, 120),
        sha256: sha256Checksum,
      }),
    },
    body: bytes,
  });

  return {
    bucket: options.bucket,
    storageKey,
    mimeType: detectedMime,
    sizeBytes: bytes.byteLength,
    sha256Checksum,
  };
}

export async function downloadFromSupabase(
  env: WorkerEnv,
  bucketName: string,
  storageKey: string,
): Promise<Response> {
  const mapped = Object.prototype.hasOwnProperty.call(BUCKETS, bucketName)
    ? BUCKETS[bucketName as StorageBucketName]
    : bucketName;
  return storageRequest(env, mapped, storageKey, { method: 'GET' });
}

export async function deleteFromSupabase(
  env: WorkerEnv,
  bucketName: string,
  storageKey: string,
): Promise<void> {
  const mapped = Object.prototype.hasOwnProperty.call(BUCKETS, bucketName)
    ? BUCKETS[bucketName as StorageBucketName]
    : bucketName;
  const { base, key } = storageConfig(env);
  const response = await fetch(`${base}/storage/v1/object/${encodeURIComponent(mapped)}`, {
    method: 'DELETE',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefixes: [storageKey] }),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new HttpApiError(
      response.status === 404 ? 404 : response.status >= 500 ? 503 : 502,
      `Supabase Storage delete failed (${response.status}): ${detail || response.statusText}`,
      response.status === 404 ? 'NotFoundException' : 'ServiceUnavailableException',
    );
  }
}

export function detectMimeFromMagicBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return 'application/pdf';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'video/webm';
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (brand === 'qt  ') return 'video/quicktime';
    return 'video/mp4';
  }
  return null;
}

export function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg': return '.jpg';
    case 'image/png': return '.png';
    case 'image/webp': return '.webp';
    case 'image/avif': return '.avif';
    case 'application/pdf': return '.pdf';
    case 'video/mp4': return '.mp4';
    case 'video/webm': return '.webm';
    case 'video/quicktime': return '.mov';
    default: return '.bin';
  }
}

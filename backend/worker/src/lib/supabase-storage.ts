import { UPLOAD_LIMITS } from '@lcw/shared';
import { sha256Hex } from './crypto';
import { HttpApiError } from './http';
import type { WorkerEnv } from '../types';

export type CanonicalSupabaseBucket = 'lcw-public-media' | 'lcw-private-documents';
export type StorageBucketRef =
  | 'public'
  | 'private'
  | CanonicalSupabaseBucket
  | 'lcw-public-website'
  | 'lcw-operations-media'
  | 'lcw-private-kyc';

const DEFAULT_PUBLIC_BUCKET = 'lcw-public-media';
const DEFAULT_PRIVATE_BUCKET = 'lcw-private-documents';

export interface SupabaseUploadedObject {
  bucket: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  isPublic: boolean;
  publicUrl?: string;
}

export interface SupabaseDownloadedObject {
  body: ReadableStream<Uint8Array> | null;
  contentType: string;
  contentLength?: string;
}

export function detectMimeFromMagicBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  // WebM: 1A 45 DF A3
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return 'video/webm';
  }
  // ISO-BMFF (MP4 / MOV / AVIF): ....ftyp<brand>
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(
      bytes[8],
      bytes[9],
      bytes[10],
      bytes[11],
    ).toLowerCase();
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (brand === 'qt  ') return 'video/quicktime';
    return 'video/mp4';
  }
  return null;
}

export function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/avif':
      return '.avif';
    case 'application/pdf':
      return '.pdf';
    case 'video/mp4':
      return '.mp4';
    case 'video/webm':
      return '.webm';
    case 'video/quicktime':
      return '.mov';
    default:
      return '.bin';
  }
}

export function sanitizeStorageKey(rawKey: string): string {
  const cleaned = rawKey.trim().replace(/^\/+/, '');
  if (
    !cleaned ||
    cleaned.includes('..') ||
    cleaned.includes('\\') ||
    /[\x00-\x1f\x7f]/.test(cleaned)
  ) {
    throw new HttpApiError(400, 'Invalid storage object key', 'BadRequestException');
  }
  return cleaned;
}

function encodeStoragePath(storageKey: string): string {
  return sanitizeStorageKey(storageKey)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function isPrivateBucketName(env: WorkerEnv, bucketRef: string): boolean {
  const configuredPublic = (env.SUPABASE_PUBLIC_BUCKET || DEFAULT_PUBLIC_BUCKET).trim();
  const configuredPrivate = (env.SUPABASE_PRIVATE_BUCKET || DEFAULT_PRIVATE_BUCKET).trim();
  if (
    bucketRef === 'public' ||
    bucketRef === 'lcw-public-website' ||
    bucketRef === DEFAULT_PUBLIC_BUCKET ||
    bucketRef === configuredPublic
  ) {
    return false;
  }
  if (
    bucketRef === 'private' ||
    bucketRef === 'lcw-private-kyc' ||
    bucketRef === 'lcw-operations-media' ||
    bucketRef === DEFAULT_PRIVATE_BUCKET ||
    bucketRef === configuredPrivate
  ) {
    return true;
  }
  return true;
}

export function resolveSupabaseBucket(
  env: WorkerEnv,
  bucketRef: string,
): { bucketName: string; isPublic: boolean } {
  const publicBucket = (env.SUPABASE_PUBLIC_BUCKET || DEFAULT_PUBLIC_BUCKET).trim();
  const privateBucket = (env.SUPABASE_PRIVATE_BUCKET || DEFAULT_PRIVATE_BUCKET).trim();

  switch (bucketRef) {
    case 'public':
    case DEFAULT_PUBLIC_BUCKET:
    case 'lcw-public-website':
      return { bucketName: publicBucket, isPublic: true };
    case 'private':
    case DEFAULT_PRIVATE_BUCKET:
    case 'lcw-operations-media':
    case 'lcw-private-kyc':
      return { bucketName: privateBucket, isPublic: false };
    default:
      if (bucketRef === publicBucket) {
        return { bucketName: publicBucket, isPublic: true };
      }
      if (bucketRef === privateBucket) {
        return { bucketName: privateBucket, isPublic: false };
      }
      throw new HttpApiError(400, 'Unsupported storage bucket', 'BadRequestException');
  }
}

export function assertSupabaseConfigured(env: WorkerEnv): {
  url: string;
  secretKey: string;
} {
  const url = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const secretKey = (env.SUPABASE_SECRET_KEY || '').trim();
  const looksPlaceholder =
    /^(replace|your-|placeholder|<|dummy)/i.test(secretKey) ||
    secretKey.includes('REPLACE_WITH');

  if (!url || !/^https?:\/\//i.test(url) || !secretKey || looksPlaceholder) {
    throw new HttpApiError(
      503,
      'Supabase Storage is not configured in Worker runtime (set SUPABASE_URL and SUPABASE_SECRET_KEY).',
      'ServiceUnavailableException',
    );
  }
  return { url, secretKey };
}

function supabaseAuthHeaders(
  secretKey: string,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    ...extra,
  };
}

export function buildPublicObjectUrl(
  env: WorkerEnv,
  bucketRef: string,
  storageKey: string,
): string | undefined {
  const { url } = assertSupabaseConfigured(env);
  const resolved = resolveSupabaseBucket(env, bucketRef);
  if (!resolved.isPublic) return undefined;
  return `${url}/storage/v1/object/public/${encodeURIComponent(resolved.bucketName)}/${encodeStoragePath(storageKey)}`;
}

export async function uploadFileToSupabase(
  env: WorkerEnv,
  file: File,
  options: {
    bucket: StorageBucketRef;
    folder: string;
    allowedMimes: readonly string[];
  },
): Promise<SupabaseUploadedObject> {
  const { url, secretKey } = assertSupabaseConfigured(env);
  const resolved = resolveSupabaseBucket(env, options.bucket);

  if (file.size === 0) {
    throw new HttpApiError(400, 'File upload is empty', 'BadRequestException');
  }

  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const detectedMime = detectMimeFromMagicBytes(header);
  if (!detectedMime || !options.allowedMimes.includes(detectedMime)) {
    throw new HttpApiError(
      400,
      `Unsupported or invalid file content. Allowed types: ${options.allowedMimes.join(', ')}`,
      'BadRequestException',
    );
  }

  const maxSize = detectedMime.startsWith('video/')
    ? UPLOAD_LIMITS.MAX_VIDEO_BYTES
    : detectedMime === 'application/pdf'
      ? UPLOAD_LIMITS.MAX_PDF_BYTES
      : UPLOAD_LIMITS.MAX_IMAGE_BYTES;

  if (file.size > maxSize) {
    throw new HttpApiError(
      400,
      `File exceeds maximum size limit of ${Math.round(maxSize / (1024 * 1024))} MB`,
      'BadRequestException',
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const cleanFolder = options.folder
    .replace(/[^a-zA-Z0-9/_-]/g, '')
    .replace(/^\/+|\/+$/g, '');
  const storageKey = sanitizeStorageKey(
    `${cleanFolder ? `${cleanFolder}/` : ''}${Date.now()}-${crypto.randomUUID()}${extensionForMime(detectedMime)}`,
  );
  const sha256Checksum = await sha256Hex(bytes);

  const uploadUrl = `${url}/storage/v1/object/${encodeURIComponent(resolved.bucketName)}/${encodeStoragePath(storageKey)}`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: supabaseAuthHeaders(secretKey, {
      'Content-Type': detectedMime,
      'x-upsert': 'false',
      'cache-control': resolved.isPublic ? '3600' : 'no-store',
    }),
    body: bytes,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new HttpApiError(
      res.status >= 400 && res.status < 500 ? 400 : 502,
      `Supabase Storage upload failed (${res.status})${errText ? `: ${errText.slice(0, 180)}` : ''}`,
      res.status >= 400 && res.status < 500 ? 'BadRequestException' : 'ServiceUnavailableException',
    );
  }

  return {
    bucket: resolved.bucketName,
    storageKey,
    mimeType: detectedMime,
    sizeBytes: bytes.byteLength,
    sha256Checksum,
    isPublic: resolved.isPublic,
    ...(resolved.isPublic
      ? {
          publicUrl: `${url}/storage/v1/object/public/${encodeURIComponent(resolved.bucketName)}/${encodeStoragePath(storageKey)}`,
        }
      : {}),
  };
}

export async function downloadFromSupabase(
  env: WorkerEnv,
  bucketRef: string,
  storageKey: string,
): Promise<SupabaseDownloadedObject | null> {
  const { url, secretKey } = assertSupabaseConfigured(env);
  const resolved = resolveSupabaseBucket(env, bucketRef);
  const encodedKey = encodeStoragePath(storageKey);

  const objectUrl = resolved.isPublic
    ? `${url}/storage/v1/object/public/${encodeURIComponent(resolved.bucketName)}/${encodedKey}`
    : `${url}/storage/v1/object/authenticated/${encodeURIComponent(resolved.bucketName)}/${encodedKey}`;

  const res = await fetch(objectUrl, {
    method: 'GET',
    headers: supabaseAuthHeaders(secretKey),
  });

  if (res.status === 404 || res.status === 400) {
    const errBody = await res.text().catch(() => '');
    if (res.status === 404 || /not[_\s-]*found/i.test(errBody)) {
      return null;
    }
    throw new HttpApiError(502, `Supabase Storage download failed (${res.status})`, 'ServiceUnavailableException');
  }
  if (!res.ok) {
    throw new HttpApiError(502, `Supabase Storage download failed (${res.status})`, 'ServiceUnavailableException');
  }

  return {
    body: res.body,
    contentType: res.headers.get('Content-Type') || 'application/octet-stream',
    contentLength: res.headers.get('Content-Length') || undefined,
  };
}

export async function createSupabaseSignedUrl(
  env: WorkerEnv,
  bucketRef: string,
  storageKey: string,
  expiresInSeconds = 90,
): Promise<string> {
  const { url, secretKey } = assertSupabaseConfigured(env);
  const resolved = resolveSupabaseBucket(env, bucketRef);
  const signUrl = `${url}/storage/v1/object/sign/${encodeURIComponent(resolved.bucketName)}/${encodeStoragePath(storageKey)}`;

  const res = await fetch(signUrl, {
    method: 'POST',
    headers: supabaseAuthHeaders(secretKey, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });

  if (!res.ok) {
    throw new HttpApiError(
      res.status === 404 ? 404 : 502,
      `Failed to generate Supabase signed URL (${res.status})`,
      res.status === 404 ? 'NotFoundException' : 'ServiceUnavailableException',
    );
  }

  const json = (await res.json()) as { signedURL?: string; signedUrl?: string };
  const rawSigned = json.signedURL || json.signedUrl || '';
  if (!rawSigned) {
    throw new HttpApiError(502, 'Supabase returned empty signed URL', 'ServiceUnavailableException');
  }
  if (rawSigned.startsWith('http://') || rawSigned.startsWith('https://')) {
    return rawSigned;
  }
  const normalizedPath = rawSigned.startsWith('/storage/v1')
    ? rawSigned
    : `/storage/v1${rawSigned.startsWith('/') ? '' : '/'}${rawSigned}`;
  return `${url}${normalizedPath}`;
}

export async function deleteFromSupabase(
  env: WorkerEnv,
  bucketRef: string,
  storageKey: string,
): Promise<void> {
  const { url, secretKey } = assertSupabaseConfigured(env);
  const resolved = resolveSupabaseBucket(env, bucketRef);
  const cleanKey = sanitizeStorageKey(storageKey);

  const res = await fetch(
    `${url}/storage/v1/object/${encodeURIComponent(resolved.bucketName)}`,
    {
      method: 'DELETE',
      headers: supabaseAuthHeaders(secretKey, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [cleanKey] }),
    },
  );

  if (!res.ok && res.status !== 404) {
    const errText = await res.text().catch(() => '');
    if (!/not[_\s-]*found/i.test(errText)) {
      throw new HttpApiError(
        502,
        `Supabase Storage delete failed (${res.status})`,
        'ServiceUnavailableException',
      );
    }
  }
}

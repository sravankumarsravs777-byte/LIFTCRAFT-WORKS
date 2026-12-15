import { UPLOAD_LIMITS } from '@lcw/shared';
import { HttpApiError } from './http';
import type { WorkerEnv } from '../types';

export type StorageBucketName =
  | 'lcw-public-media'
  | 'lcw-private-documents';

interface SupabaseStorageConfig {
  projectUrl: string;
  secretKey: string;
  publicBucket: string;
  privateBucket: string;
}

export interface StoredFileResult {
  bucket: StorageBucketName;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
}

function getConfig(env: WorkerEnv): SupabaseStorageConfig {
  const projectUrl = env.SUPABASE_URL?.trim();
  const secretKey = env.SUPABASE_SECRET_KEY?.trim();
  if (!projectUrl || !secretKey) {
    throw new HttpApiError(
      503,
      'Supabase Storage is not configured',
      'ServiceUnavailableException',
    );
  }

  try {
    const parsed = new URL(projectUrl);
    if (parsed.protocol !== 'https:') {
      throw new Error('Supabase URL must use HTTPS');
    }
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    return {
      projectUrl: parsed.toString().replace(/\/+$/, ''),
      secretKey,
      publicBucket: env.SUPABASE_PUBLIC_BUCKET || 'lcw-public-media',
      privateBucket: env.SUPABASE_PRIVATE_BUCKET || 'lcw-private-documents',
    };
  } catch {
    throw new HttpApiError(
      503,
      'Supabase Storage configuration is invalid',
      'ServiceUnavailableException',
    );
  }
}

function encodeObjectPath(storageKey: string): string {
  return storageKey
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function storageHeaders(config: SupabaseStorageConfig): Headers {
  return new Headers({
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
  });
}

async function assertStorageResponse(response: Response, operation: string): Promise<void> {
  if (response.ok) return;
  if (response.status === 401 || response.status === 403) {
    throw new HttpApiError(
      503,
      'Supabase Storage credentials are not authorized',
      'ServiceUnavailableException',
    );
  }
  throw new HttpApiError(
    502,
    `Supabase Storage ${operation} failed (${response.status})`,
    'BadGatewayException',
  );
}

export function detectMimeFromMagicBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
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
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }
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
  return null;
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'application/pdf':
      return '.pdf';
    default:
      return '.bin';
  }
}

export async function storeFileInSupabase(
  env: WorkerEnv,
  file: File,
  options: {
    bucket: StorageBucketName;
    folder: string;
    allowedMimes: readonly string[];
  },
): Promise<StoredFileResult> {
  if (file.size === 0) {
    throw new HttpApiError(400, 'File upload is empty');
  }

  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const detectedMime = detectMimeFromMagicBytes(header);
  if (!detectedMime || !options.allowedMimes.includes(detectedMime)) {
    throw new HttpApiError(
      400,
      `Unsupported or invalid file content. Allowed types: ${options.allowedMimes.join(', ')}`,
    );
  }

  const maxSize =
    detectedMime === 'application/pdf'
      ? UPLOAD_LIMITS.MAX_PDF_BYTES
      : UPLOAD_LIMITS.MAX_IMAGE_BYTES;
  if (file.size > maxSize) {
    throw new HttpApiError(
      400,
      `File exceeds maximum size limit of ${Math.round(maxSize / (1024 * 1024))} MB`,
    );
  }

  const config = getConfig(env);
  const bucket =
    options.bucket === 'lcw-public-media'
      ? config.publicBucket
      : config.privateBucket;
  const cleanFolder = options.folder.replace(/[^a-zA-Z0-9/_-]/g, '');
  const storageKey = `${cleanFolder}/${Date.now()}-${crypto.randomUUID()}${extensionForMime(detectedMime)}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const headers = storageHeaders(config);
  headers.set('Content-Type', detectedMime);
  headers.set('x-upsert', 'false');

  const response = await fetch(
    `${config.projectUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectPath(storageKey)}`,
    {
      method: 'POST',
      headers,
      body: bytes,
    },
  );
  await assertStorageResponse(response, 'upload');

  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return {
    bucket: options.bucket,
    storageKey,
    mimeType: detectedMime,
    sizeBytes: bytes.byteLength,
    sha256Checksum: Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join(''),
  };
}

export async function createSignedStorageUrl(
  env: WorkerEnv,
  bucket: StorageBucketName,
  storageKey: string,
  expiresInSeconds = 300,
): Promise<string> {
  if (bucket === 'lcw-public-media') {
    throw new HttpApiError(400, 'Public media does not require a signed URL');
  }
  const config = getConfig(env);
  const response = await fetch(
    `${config.projectUrl}/storage/v1/object/sign/${encodeURIComponent(config.privateBucket)}/${encodeObjectPath(storageKey)}`,
    {
      method: 'POST',
      headers: {
        ...Object.fromEntries(storageHeaders(config)),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    },
  );
  await assertStorageResponse(response, 'signed URL creation');
  const json = (await response.json()) as { signedURL?: string; signedUrl?: string };
  const signedUrl = json.signedURL || json.signedUrl;
  if (!signedUrl) {
    throw new HttpApiError(502, 'Supabase Storage returned an invalid signed URL');
  }
  return signedUrl.startsWith('http')
    ? signedUrl
    : `${config.projectUrl}${signedUrl.startsWith('/') ? '' : '/'}${signedUrl}`;
}

export async function deleteStoredFile(
  env: WorkerEnv,
  bucket: StorageBucketName,
  storageKey: string,
): Promise<void> {
  const config = getConfig(env);
  const bucketName =
    bucket === 'lcw-public-media'
      ? config.publicBucket
      : config.privateBucket;
  const response = await fetch(
    `${config.projectUrl}/storage/v1/object/${encodeURIComponent(bucketName)}`,
    {
      method: 'DELETE',
      headers: {
        ...Object.fromEntries(storageHeaders(config)),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [storageKey] }),
    },
  );
  await assertStorageResponse(response, 'deletion');
}

export function publicStorageUrl(
  env: WorkerEnv,
  storageKey: string,
): string {
  const config = getConfig(env);
  return `${config.projectUrl}/storage/v1/object/public/${encodeURIComponent(config.publicBucket)}/${encodeObjectPath(storageKey)}`;
}

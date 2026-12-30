import { UPLOAD_LIMITS } from '@lcw/shared';
import { sha256Hex } from './crypto';
import { HttpApiError } from './http';
import type { WorkerEnv } from '../types';
import { resolveSupabaseBucket, type StorageBucket } from './supabase-storage';

export type StorageBucketName =
  | 'lcw-private-kyc'
  | 'lcw-operations-media'
  | 'lcw-public-website';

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
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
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

export function resolveR2Bucket(env: WorkerEnv, bucketName: string): R2Bucket {
  const bucket = (() => {
    switch (bucketName) {
      case 'lcw-public-website':
        return env.R2_PUBLIC;
      case 'lcw-operations-media':
        return env.R2_MEDIA;
      case 'lcw-private-kyc':
        return env.R2_KYC;
      default:
        throw new HttpApiError(400, 'Unsupported R2 bucket', 'BadRequestException');
    }
  })();

  if (!bucket) {
    throw new HttpApiError(
      503,
      `Cloudflare R2 binding for "${bucketName}" is not attached. Provision the R2 bucket in Cloudflare and uncomment its [[r2_buckets]] binding in wrangler.toml.`,
      'ServiceUnavailableException',
    );
  }
  return bucket;
}

export function resolveStorageBucket(env: WorkerEnv, bucketName: string): StorageBucket {
  if (env.STORAGE_DRIVER === 'supabase') return resolveSupabaseBucket(env, bucketName);
  if (env.STORAGE_DRIVER && env.STORAGE_DRIVER !== 'r2') {
    throw new HttpApiError(503, 'Storage temporarily unavailable', 'ServiceUnavailableException');
  }
  return resolveR2Bucket(env, bucketName);
}

export async function storeFile(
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

  const maxSize = detectedMime.startsWith('video/')
    ? UPLOAD_LIMITS.MAX_VIDEO_BYTES
    : detectedMime === 'application/pdf'
      ? UPLOAD_LIMITS.MAX_PDF_BYTES
      : UPLOAD_LIMITS.MAX_IMAGE_BYTES;

  if (file.size > maxSize) {
    throw new HttpApiError(
      400,
      `File exceeds maximum size limit of ${Math.round(maxSize / (1024 * 1024))} MB`,
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const cleanFolder = options.folder.replace(/^\/+|\/+$/g, '');
  const storageKey = `${cleanFolder}/${Date.now()}-${crypto.randomUUID()}${extensionForMime(detectedMime)}`;
  const sha256Checksum = await sha256Hex(bytes);

  const bucket = resolveStorageBucket(env, options.bucket);
  await bucket.put(storageKey, bytes, {
    httpMetadata: { contentType: detectedMime },
    customMetadata: {
      originalName: (file.name || 'upload').slice(0, 120),
      sha256: sha256Checksum,
    },
  });

  return {
    bucket: options.bucket,
    storageKey,
    mimeType: detectedMime,
    sizeBytes: bytes.byteLength,
    sha256Checksum,
  };
}

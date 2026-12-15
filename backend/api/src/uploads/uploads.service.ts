import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { UPLOAD_LIMITS } from '@lcw/shared';
import * as crypto from 'crypto';
import * as path from 'path';
import { EncryptionService } from '../common/crypto/encryption.service';
import { getAppConfig, SupabaseStorageConfig } from '../config/env.config';

export type StorageBucket =
  | 'lcw-public-media'
  | 'lcw-private-documents';

export interface StoredFileResult {
  bucket: StorageBucket;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  encrypted: boolean;
}

@Injectable()
export class UploadsService {
  private readonly supabase?: SupabaseStorageConfig;

  constructor(private readonly encryptionService: EncryptionService) {
    this.supabase = getAppConfig().supabase;
  }

  private requireSupabase(): SupabaseStorageConfig {
    if (!this.supabase) {
      throw new InternalServerErrorException(
        'Supabase Storage is not configured',
      );
    }
    return this.supabase;
  }

  private bucketName(bucket: StorageBucket): string {
    const config = this.requireSupabase();
    return bucket === 'lcw-public-media'
      ? config.publicBucket
      : config.privateBucket;
  }

  private objectUrl(bucket: StorageBucket, storageKey: string): string {
    const config = this.requireSupabase();
    const encodedKey = storageKey
      .split('/')
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return `${config.url}/storage/v1/object/${encodeURIComponent(this.bucketName(bucket))}/${encodedKey}`;
  }

  private headers(): Record<string, string> {
    const config = this.requireSupabase();
    return {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
    };
  }

  detectMimeFromMagicBytes(buf: Buffer): string | null {
    if (buf.length < 12) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    if (
      buf.subarray(4, 8).toString('ascii') === 'ftyp' &&
      buf.subarray(8, 12).toString('ascii') === 'avif'
    ) {
      return 'image/avif';
    }
    if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      return 'video/mp4';
    }
    if (
      buf[0] === 0x1a &&
      buf[1] === 0x45 &&
      buf[2] === 0xdf &&
      buf[3] === 0xa3
    ) {
      return 'video/webm';
    }
    if (buf.subarray(0, 4).toString('ascii') === '%PDF') {
      return 'application/pdf';
    }
    return null;
  }

  validateFile(
    file: Express.Multer.File,
    allowedMimes: readonly string[],
  ): string {
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Empty file upload is not allowed');
    }
    const detectedMime = this.detectMimeFromMagicBytes(file.buffer);
    if (!detectedMime || !allowedMimes.includes(detectedMime)) {
      throw new BadRequestException(
        `Invalid or unsupported file format. Allowed: ${allowedMimes.join(', ')}`,
      );
    }

    const maxBytes =
      detectedMime === 'application/pdf'
        ? UPLOAD_LIMITS.MAX_PDF_BYTES
        : detectedMime.startsWith('video/')
          ? UPLOAD_LIMITS.MAX_VIDEO_BYTES
          : UPLOAD_LIMITS.MAX_IMAGE_BYTES;
    if (file.buffer.length > maxBytes) {
      throw new BadRequestException(
        `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`,
      );
    }
    return detectedMime;
  }

  async storeBuffer(params: {
    buffer: Buffer;
    bucket: StorageBucket;
    folder: string;
    fileName: string;
    mimeType: string;
    encrypt?: boolean;
  }): Promise<StoredFileResult> {
    const allowedMimes =
      params.mimeType === 'application/pdf'
        ? UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES
        : UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES;
    return this.storeFile(
      {
        buffer: params.buffer,
        originalname: params.fileName,
        mimetype: params.mimeType,
        size: params.buffer.length,
      } as Express.Multer.File,
      {
        bucket: params.bucket,
        folder: params.folder,
        allowedMimes,
        encrypt: Boolean(params.encrypt),
      },
    );
  }

  async storeFile(
    file: Express.Multer.File,
    options: {
      bucket: StorageBucket;
      folder: string;
      allowedMimes: readonly string[];
      encrypt: boolean;
    },
  ): Promise<StoredFileResult> {
    const mimeType = this.validateFile(file, options.allowedMimes);
    const sha256Checksum = crypto
      .createHash('sha256')
      .update(file.buffer)
      .digest('hex');
    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/avif': '.avif',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'application/pdf': '.pdf',
    };
    const ext = extMap[mimeType] || '.bin';
    const randomName = `${Date.now()}-${crypto.randomUUID()}${ext}${options.encrypt ? '.enc' : ''}`;
    const safeFolder = options.folder.replace(/[^a-zA-Z0-9/_-]/g, '');
    const storageKey = path.posix.join(safeFolder, randomName);
    const payload = options.encrypt
      ? this.encryptionService.encryptBuffer(file.buffer)
      : file.buffer;

    const response = await fetch(this.objectUrl(options.bucket, storageKey), {
      method: 'POST',
      headers: {
        ...this.headers(),
        'Content-Type': options.encrypt ? 'application/octet-stream' : mimeType,
        'x-upsert': 'false',
      },
      body: new Uint8Array(payload),
    });
    if (!response.ok) {
      throw new InternalServerErrorException(
        `Supabase Storage upload failed (${response.status})`,
      );
    }

    return {
      bucket: options.bucket,
      storageKey,
      mimeType,
      sizeBytes: file.buffer.length,
      sha256Checksum,
      encrypted: options.encrypt,
    };
  }

  createSignedDownloadToken(params: {
    bucket: StorageBucket;
    storageKey: string;
    mimeType: string;
    encrypted: boolean;
    ttlSeconds?: number;
  }): string {
    return this.encryptionService.signShortLivedToken(
      {
        bucket: params.bucket,
        storageKey: params.storageKey,
        mimeType: params.mimeType,
        encrypted: params.encrypted,
      },
      params.ttlSeconds ?? 120,
    );
  }

  async readFileBuffer(
    bucket: StorageBucket,
    storageKey: string,
    encrypted = false,
  ): Promise<Buffer> {
    const response = await fetch(this.objectUrl(bucket, storageKey), {
      method: 'GET',
      headers: this.headers(),
    });
    if (response.status === 404) {
      throw new NotFoundException('Stored document not found');
    }
    if (!response.ok) {
      throw new InternalServerErrorException(
        `Supabase Storage download failed (${response.status})`,
      );
    }
    const fileData = Buffer.from(await response.arrayBuffer());
    return encrypted
      ? this.encryptionService.decryptBuffer(fileData)
      : fileData;
  }

  async readBySignedToken(token: string): Promise<{
    buffer: Buffer;
    mimeType: string;
  }> {
    const payload = this.encryptionService.verifyShortLivedToken<{
      bucket: StorageBucket;
      storageKey: string;
      mimeType: string;
      encrypted: boolean;
    }>(token);
    if (!payload) {
      throw new UnauthorizedException('Signed media link is invalid or expired');
    }
    const buffer = await this.readFileBuffer(
      payload.bucket,
      payload.storageKey,
      payload.encrypted,
    );
    return { buffer, mimeType: payload.mimeType };
  }

  async deleteFile(bucket: StorageBucket, storageKey: string): Promise<void> {
    const response = await fetch(
      `${this.requireSupabase().url}/storage/v1/object/${encodeURIComponent(this.bucketName(bucket))}`,
      {
        method: 'DELETE',
        headers: {
          ...this.headers(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: [storageKey] }),
      },
    );
    if (!response.ok) {
      throw new InternalServerErrorException(
        `Supabase Storage deletion failed (${response.status})`,
      );
    }
  }
}

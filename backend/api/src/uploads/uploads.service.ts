import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { UPLOAD_LIMITS } from '@lcw/shared';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { EncryptionService } from '../common/crypto/encryption.service';
import { getAppConfig, S3StorageConfig, SupabaseStorageConfig } from '../config/env.config';

export type StorageBucket =
  | 'lcw-private-documents'
  | 'lcw-public-media'
  | 'lcw-private-kyc'
  | 'lcw-operations-media'
  | 'lcw-public-website';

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
  private readonly rootDir: string;
  private readonly storageDriver: 'local' | 's3' | 'supabase';
  private readonly s3Config?: S3StorageConfig;
  private readonly supabaseConfig?: SupabaseStorageConfig;

  constructor(private readonly encryptionService: EncryptionService) {
    const cfg = getAppConfig();
    this.storageDriver = cfg.storageDriver;
    this.s3Config = cfg.s3;
    this.supabaseConfig = cfg.supabase;
    this.rootDir = path.resolve(cfg.localStorageRoot);
  }

  isPrivateBucket(bucket: string): boolean {
    if (
      bucket === 'lcw-public-website' ||
      bucket === 'lcw-public-media' ||
      bucket === this.supabaseConfig?.publicBucket
    ) {
      return false;
    }
    return true;
  }

  resolveSupabaseTarget(bucket: StorageBucket | string): {
    bucketName: string;
    isPublic: boolean;
  } {
    const publicBucket = this.supabaseConfig?.publicBucket || 'lcw-public-media';
    const privateBucket =
      this.supabaseConfig?.privateBucket || 'lcw-private-documents';
    if (
      bucket === 'lcw-public-website' ||
      bucket === 'lcw-public-media' ||
      bucket === publicBucket
    ) {
      return { bucketName: publicBucket, isPublic: true };
    }
    return { bucketName: privateBucket, isPublic: false };
  }

  private encodeKeyPath(storageKey: string): string {
    const clean = storageKey.trim().replace(/^\/+/, '');
    if (!clean || clean.includes('..') || clean.includes('\\')) {
      throw new BadRequestException('Invalid storage key');
    }
    return clean
      .split('/')
      .map((s) => encodeURIComponent(s))
      .join('/');
  }

  private signS3Request(params: {
    method: 'PUT' | 'GET' | 'DELETE';
    bucket: StorageBucket;
    storageKey: string;
    body: Buffer;
    contentType?: string;
  }): { url: string; headers: Record<string, string> } {
    if (!this.s3Config) {
      throw new InternalServerErrorException('S3 storage is not configured');
    }
    const cleanKey = params.storageKey.replace(/^\/+/, '');
    const objectUrl = new URL(
      `${this.s3Config.endpoint}/${params.bucket}/${cleanKey}`,
    );
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = crypto
      .createHash('sha256')
      .update(params.body)
      .digest('hex');

    const headerMap: Record<string, string> = {
      host: objectUrl.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (params.contentType) {
      headerMap['content-type'] = params.contentType;
    }

    const sortedKeys = Object.keys(headerMap).sort();
    const canonicalHeaders = sortedKeys
      .map((k) => `${k}:${headerMap[k]}\n`)
      .join('');
    const signedHeaders = sortedKeys.join(';');
    const canonicalRequest = [
      params.method,
      objectUrl.pathname,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const scope = `${dateStamp}/${this.s3Config.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    const hmac = (key: Buffer | string, data: string) =>
      crypto.createHmac('sha256', key).update(data).digest();
    const kDate = hmac(`AWS4${this.s3Config.secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, this.s3Config.region);
    const kService = hmac(kRegion, 's3');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto
      .createHmac('sha256', kSigning)
      .update(stringToSign)
      .digest('hex');

    return {
      url: objectUrl.toString(),
      headers: {
        ...headerMap,
        Authorization: `AWS4-HMAC-SHA256 Credential=${this.s3Config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
      },
    };
  }

  detectMimeFromMagicBytes(buf: Buffer): string | null {
    if (buf.length < 12) return null;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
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
    // WebP: RIFF....WEBP
    if (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    // AVIF: ....ftypavif
    if (
      buf.subarray(4, 8).toString('ascii') === 'ftyp' &&
      buf.subarray(8, 12).toString('ascii') === 'avif'
    ) {
      return 'image/avif';
    }
    // MP4: ....ftyp
    if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      return 'video/mp4';
    }
    // WebM: 1A 45 DF A3 (EBML header)
    if (
      buf[0] === 0x1a &&
      buf[1] === 0x45 &&
      buf[2] === 0xdf &&
      buf[3] === 0xa3
    ) {
      return 'video/webm';
    }
    // PDF: %PDF
    if (buf.subarray(0, 4).toString('ascii') === '%PDF') {
      return 'application/pdf';
    }
    return null;
  }

  validateFile(
    file: Express.Multer.File,
    allowedMimes: readonly string[],
  ): string {
    if (!file || !file.buffer || file.buffer.length === 0) {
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
    const pseudoFile = {
      buffer: params.buffer,
      originalname: params.fileName,
      mimetype: params.mimeType,
      size: params.buffer.length,
    } as Express.Multer.File;
    return this.storeFile(pseudoFile, {
      bucket: params.bucket,
      folder: params.folder,
      allowedMimes,
      encrypt: Boolean(params.encrypt),
    });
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
    const payloadToWrite = options.encrypt
      ? this.encryptionService.encryptBuffer(file.buffer)
      : file.buffer;

    let savedBucket: StorageBucket = options.bucket;

    if (this.storageDriver === 'supabase') {
      if (!this.supabaseConfig) {
        throw new InternalServerErrorException('Supabase Storage is not configured');
      }
      const target = this.resolveSupabaseTarget(options.bucket);
      savedBucket = target.bucketName as StorageBucket;
      const encodedKey = this.encodeKeyPath(storageKey);
      const uploadUrl = `${this.supabaseConfig.url}/storage/v1/object/${encodeURIComponent(target.bucketName)}/${encodedKey}`;
      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          apikey: this.supabaseConfig.secretKey,
          Authorization: `Bearer ${this.supabaseConfig.secretKey}`,
          'Content-Type': options.encrypt ? 'application/octet-stream' : mimeType,
          'x-upsert': 'false',
          'cache-control': target.isPublic ? '3600' : 'no-store',
        },
        body: new Uint8Array(payloadToWrite),
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => '');
        throw new InternalServerErrorException(
          `Supabase Storage upload failed (${res.status})${msg ? `: ${msg.slice(0, 160)}` : ''}`,
        );
      }
    } else if (this.storageDriver === 's3') {
      const signed = this.signS3Request({
        method: 'PUT',
        bucket: options.bucket,
        storageKey,
        body: payloadToWrite,
        contentType: options.encrypt ? 'application/octet-stream' : mimeType,
      });
      const res = await fetch(signed.url, {
        method: 'PUT',
        headers: signed.headers,
        body: new Uint8Array(payloadToWrite),
      });
      if (!res.ok) {
        throw new InternalServerErrorException(
          `Object storage upload failed (${res.status})`,
        );
      }
    } else {
      const targetPath = path.join(this.rootDir, options.bucket, storageKey);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, payloadToWrite);
    }

    return {
      bucket: savedBucket,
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
    let fileData: Buffer;
    if (this.storageDriver === 'supabase') {
      if (!this.supabaseConfig) {
        throw new InternalServerErrorException('Supabase Storage is not configured');
      }
      const target = this.resolveSupabaseTarget(bucket);
      const encodedKey = this.encodeKeyPath(storageKey);
      const objectUrl = target.isPublic
        ? `${this.supabaseConfig.url}/storage/v1/object/public/${encodeURIComponent(target.bucketName)}/${encodedKey}`
        : `${this.supabaseConfig.url}/storage/v1/object/authenticated/${encodeURIComponent(target.bucketName)}/${encodedKey}`;
      const res = await fetch(objectUrl, {
        method: 'GET',
        headers: {
          apikey: this.supabaseConfig.secretKey,
          Authorization: `Bearer ${this.supabaseConfig.secretKey}`,
        },
      });
      if (res.status === 404 || res.status === 400) {
        const text = await res.text().catch(() => '');
        if (res.status === 404 || /not[_\s-]*found/i.test(text)) {
          throw new NotFoundException('Stored document not found');
        }
      }
      if (!res.ok) {
        throw new InternalServerErrorException(
          `Supabase Storage download failed (${res.status})`,
        );
      }
      fileData = Buffer.from(await res.arrayBuffer());
    } else if (this.storageDriver === 's3') {
      const signed = this.signS3Request({
        method: 'GET',
        bucket,
        storageKey,
        body: Buffer.alloc(0),
      });
      const res = await fetch(signed.url, {
        method: 'GET',
        headers: signed.headers,
      });
      if (res.status === 404) {
        throw new NotFoundException('Stored document not found');
      }
      if (!res.ok) {
        throw new InternalServerErrorException(
          `Object storage download failed (${res.status})`,
        );
      }
      fileData = Buffer.from(await res.arrayBuffer());
    } else {
      const resolved = path.resolve(this.rootDir, bucket, storageKey);
      const bucketRoot = path.resolve(this.rootDir, bucket);
      const bucketRootPrefix = bucketRoot.endsWith(path.sep)
        ? bucketRoot
        : `${bucketRoot}${path.sep}`;
      if (!resolved.startsWith(bucketRootPrefix)) {
        throw new UnauthorizedException('Invalid storage path');
      }

      try {
        fileData = await fs.readFile(resolved);
      } catch {
        throw new NotFoundException('Stored document not found');
      }
    }

    if (!encrypted) return fileData;
    // Legacy compatibility: Worker-uploaded files in lcw-private-documents are stored unencrypted
    // (raw magic bytes), while NestJS-uploaded KYC documents are AES-256-GCM encrypted.
    if (this.detectMimeFromMagicBytes(fileData)) {
      return fileData;
    }
    return this.encryptionService.decryptBuffer(fileData);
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
    if (this.storageDriver === 'supabase') {
      if (!this.supabaseConfig) return;
      const target = this.resolveSupabaseTarget(bucket);
      const cleanKey = storageKey.trim().replace(/^\/+/, '');
      if (!cleanKey || cleanKey.includes('..') || cleanKey.includes('\\')) return;
      await fetch(
        `${this.supabaseConfig.url}/storage/v1/object/${encodeURIComponent(target.bucketName)}`,
        {
          method: 'DELETE',
          headers: {
            apikey: this.supabaseConfig.secretKey,
            Authorization: `Bearer ${this.supabaseConfig.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prefixes: [cleanKey] }),
        },
      ).catch(() => undefined);
      return;
    }
    if (this.storageDriver === 's3') {
      const signed = this.signS3Request({
        method: 'DELETE',
        bucket,
        storageKey,
        body: Buffer.alloc(0),
      });
      await fetch(signed.url, {
        method: 'DELETE',
        headers: signed.headers,
      }).catch(() => undefined);
      return;
    }

    const resolved = path.resolve(this.rootDir, bucket, storageKey);
    const bucketRoot = path.resolve(this.rootDir, bucket);
    const bucketRootPrefix = bucketRoot.endsWith(path.sep)
      ? bucketRoot
      : `${bucketRoot}${path.sep}`;
    if (!resolved.startsWith(bucketRootPrefix)) return;
    await fs.unlink(resolved).catch(() => undefined);
  }
}

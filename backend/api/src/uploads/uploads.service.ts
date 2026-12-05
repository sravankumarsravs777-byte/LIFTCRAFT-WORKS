import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { UPLOAD_LIMITS } from '@lcw/shared';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { EncryptionService } from '../common/crypto/encryption.service';
import { getAppConfig } from '../config/env.config';

export type StorageBucket =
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

  constructor(private readonly encryptionService: EncryptionService) {
    const cfg = getAppConfig();
    if (cfg.storageDriver !== 'local') {
      throw new Error(
        `Unsupported STORAGE_DRIVER="${cfg.storageDriver}": only local storage is currently implemented`,
      );
    }
    this.rootDir = path.resolve(cfg.localStorageRoot);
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
        : UPLOAD_LIMITS.MAX_IMAGE_BYTES;
    if (file.buffer.length > maxBytes) {
      throw new BadRequestException(
        `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)`,
      );
    }
    return detectedMime;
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
      'application/pdf': '.pdf',
    };
    const ext = extMap[mimeType] || '.bin';
    const randomName = `${Date.now()}-${crypto.randomUUID()}${ext}${options.encrypt ? '.enc' : ''}`;
    const safeFolder = options.folder.replace(/[^a-zA-Z0-9/_-]/g, '');
    const storageKey = path.posix.join(safeFolder, randomName);
    const targetPath = path.join(this.rootDir, options.bucket, storageKey);

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    const payloadToWrite = options.encrypt
      ? this.encryptionService.encryptBuffer(file.buffer)
      : file.buffer;
    await fs.writeFile(targetPath, payloadToWrite);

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

    const resolved = path.resolve(
      this.rootDir,
      payload.bucket,
      payload.storageKey,
    );
    const bucketRoot = path.resolve(this.rootDir, payload.bucket);
    const bucketRootPrefix = bucketRoot.endsWith(path.sep)
      ? bucketRoot
      : `${bucketRoot}${path.sep}`;
    if (!resolved.startsWith(bucketRootPrefix)) {
      throw new UnauthorizedException('Invalid storage path');
    }

    let fileData: Buffer;
    try {
      fileData = await fs.readFile(resolved);
    } catch {
      throw new NotFoundException('Stored document not found');
    }

    const buffer = payload.encrypted
      ? this.encryptionService.decryptBuffer(fileData)
      : fileData;

    return { buffer, mimeType: payload.mimeType };
  }

  async deleteFile(bucket: StorageBucket, storageKey: string): Promise<void> {
    const resolved = path.resolve(this.rootDir, bucket, storageKey);
    const bucketRoot = path.resolve(this.rootDir, bucket);
    const bucketRootPrefix = bucketRoot.endsWith(path.sep)
      ? bucketRoot
      : `${bucketRoot}${path.sep}`;
    if (!resolved.startsWith(bucketRootPrefix)) return;
    await fs.unlink(resolved).catch(() => undefined);
  }
}

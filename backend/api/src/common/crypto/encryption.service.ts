import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { getAppConfig } from '../../config/env.config';

@Injectable()
export class EncryptionService {
  private readonly key: Buffer;
  private readonly signingSecret: string;

  constructor() {
    const cfg = getAppConfig();
    // Derive a deterministic 32-byte AES-256 key from configured KYC_ENCRYPTION_KEY
    this.key = crypto
      .createHash('sha256')
      .update(cfg.kycEncryptionKey)
      .digest();
    this.signingSecret = cfg.jwtAccessSecret;
  }

  encryptBuffer(plain: Buffer): Buffer {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const authTag = cipher.getAuthTag();
    // Format: [12-byte IV][16-byte AuthTag][Ciphertext]
    return Buffer.concat([iv, authTag, encrypted]);
  }

  decryptBuffer(payload: Buffer): Buffer {
    if (payload.length < 28) {
      throw new Error('Invalid encrypted payload');
    }
    const iv = payload.subarray(0, 12);
    const authTag = payload.subarray(12, 28);
    const ciphertext = payload.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  encryptText(plaintext: string): string {
    return this.encryptBuffer(Buffer.from(plaintext, 'utf8')).toString('base64');
  }

  decryptText(encoded: string): string {
    return this.decryptBuffer(Buffer.from(encoded, 'base64')).toString('utf8');
  }

  hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  signShortLivedToken(payload: Record<string, unknown>, ttlSeconds = 120): string {
    const body = {
      ...payload,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    };
    const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifyShortLivedToken<T extends Record<string, unknown>>(token: string): T | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & {
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  }
}

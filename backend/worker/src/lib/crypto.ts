import * as bcrypt from 'bcryptjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function safeBase64UrlToBytes(input: string): Uint8Array | null {
  try {
    return base64UrlToBytes(input);
  } catch {
    return null;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? encoder.encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

export async function signShortLivedToken(
  payload: Record<string, unknown>,
  secret: string,
  ttlSeconds = 300,
): Promise<string> {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const encoded = bytesToBase64Url(encoder.encode(JSON.stringify(body)));
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(encoded));
  return `${encoded}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifyShortLivedToken<T extends Record<string, unknown>>(
  token: string,
  secret: string,
): Promise<T | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const sigBytes = safeBase64UrlToBytes(sig);
  if (!sigBytes) return null;
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    encoder.encode(encoded),
  );
  if (!valid) return null;
  try {
    const parsed = JSON.parse(decoder.decode(base64UrlToBytes(encoded))) as T & {
      exp?: number;
    };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function signJwtHs256(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds: number,
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const fullPayload = { ...payload, iat: nowSec, exp: nowSec + expiresInSeconds };

  const headerPart = bytesToBase64Url(encoder.encode(JSON.stringify(header)));
  const payloadPart = bytesToBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const signingInput = `${headerPart}.${payloadPart}`;

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  return `${signingInput}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifyJwtHs256<T extends Record<string, unknown>>(
  token: string,
  secret: string,
): Promise<T | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;
  const sigBytes = safeBase64UrlToBytes(sigPart);
  if (!sigBytes) return null;
  const signingInput = `${headerPart}.${payloadPart}`;

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    encoder.encode(signingInput),
  );
  if (!valid) return null;

  try {
    const payload = JSON.parse(decoder.decode(base64UrlToBytes(payloadPart))) as T & {
      exp?: number;
    };
    if (
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function importAesKeyFromKycSecret(kycSecret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(kycSecret));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/**
 * Byte-compatible with NestJS EncryptionService ([12-byte IV][16-byte AuthTag][Ciphertext]).
 */
export async function encryptTextCompat(plaintext: string, kycSecret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importAesKeyFromKycSecret(kycSecret);
  const encryptedBuf = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 },
      key,
      encoder.encode(plaintext) as BufferSource,
    ),
  );
  const tagStart = encryptedBuf.length - 16;
  const ciphertext = encryptedBuf.subarray(0, tagStart);
  const authTag = encryptedBuf.subarray(tagStart);

  const combined = new Uint8Array(12 + 16 + ciphertext.length);
  combined.set(iv, 0);
  combined.set(authTag, 12);
  combined.set(ciphertext, 28);

  let binary = '';
  for (let i = 0; i < combined.length; i += 1) {
    binary += String.fromCharCode(combined[i]);
  }
  return btoa(binary);
}

export async function decryptBufferCompat(payload: Uint8Array, kycSecret: string): Promise<Uint8Array> {
  if (payload.length < 28) {
    throw new Error('Invalid encrypted payload');
  }
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const combined = new Uint8Array(ciphertext.length + authTag.length);
  combined.set(ciphertext, 0);
  combined.set(authTag, ciphertext.length);

  const key = await importAesKeyFromKycSecret(kycSecret);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 },
    key,
    combined as BufferSource,
  );
  return new Uint8Array(plainBuf);
}

export async function decryptTextCompat(encodedBase64: string, kycSecret: string): Promise<string> {
  const binary = atob(encodedBase64);
  const payload = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    payload[i] = binary.charCodeAt(i);
  }
  if (payload.length < 28) {
    throw new Error('Invalid encrypted payload');
  }
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const combined = new Uint8Array(ciphertext.length + authTag.length);
  combined.set(ciphertext, 0);
  combined.set(authTag, ciphertext.length);

  const key = await importAesKeyFromKycSecret(kycSecret);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 },
    key,
    combined as BufferSource,
  );
  return decoder.decode(plainBuf);
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

export async function verifyTotpCode(
  base32Secret: string,
  codeInput: string,
  windowSteps = 1,
): Promise<boolean> {
  const normalized = codeInput.trim();
  if (!/^\d{6}$/.test(normalized)) return false;

  const secretBytes = decodeBase32(base32Secret);
  if (secretBytes.length === 0) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    secretBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );

  const nowStep = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const counter = BigInt(nowStep + delta);
    const buf = new ArrayBuffer(8);
    new DataView(buf).setBigUint64(0, counter, false);
    const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    const otp = String(binary % 1_000_000).padStart(6, '0');
    if (otp === normalized) return true;
  }
  return false;
}

export async function hashPasswordPbkdf2(
  plainPassword: string,
  iterations = 10_000,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(plainPassword),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return `pbkdf2_sha256$${iterations}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

/**
 * Verifies both NestJS bcryptjs hashes ($2a$/$2b$) and WebCrypto PBKDF2-SHA256 hashes.
 * Note: bcryptjs ($2b$12$) and high-iteration PBKDF2 exceed Workers Free's 10 ms CPU cap
 * on deployed edge workers (see docs/api-contract-workers.md).
 */
export async function verifyPasswordHash(
  plainPassword: string,
  storedHash: string,
): Promise<boolean> {
  if (!storedHash) return false;

  if (storedHash.startsWith('pbkdf2_sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = hexToBytes(parts[2]);
    const expected = hexToBytes(parts[3]);
    if (!Number.isInteger(iterations) || iterations < 1000 || expected.length === 0) {
      return false;
    }
    const baseKey = await crypto.subtle.importKey(
      'raw',
      encoder.encode(plainPassword),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations,
        hash: 'SHA-256',
      },
      baseKey,
      expected.length * 8,
    );
    return constantTimeEqual(new Uint8Array(bits), expected);
  }

  return bcrypt.compare(plainPassword, storedHash);
}

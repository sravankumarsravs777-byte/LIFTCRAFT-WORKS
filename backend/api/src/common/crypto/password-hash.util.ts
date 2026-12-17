import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';

/**
 * Verifies both NestJS bcryptjs ($2a$/$2b$) and Worker PBKDF2-SHA256
 * (`pbkdf2_sha256$<iterations>$<saltHex>$<digestHex>`) password hashes.
 */
export async function verifyCompatPasswordHash(
  plainPassword: string,
  storedHash: string,
): Promise<boolean> {
  if (!plainPassword || !storedHash) return false;

  if (storedHash.startsWith('pbkdf2_sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = Buffer.from(parts[2], 'hex');
    const expected = Buffer.from(parts[3], 'hex');
    if (
      !Number.isInteger(iterations) ||
      iterations < 1000 ||
      salt.length === 0 ||
      expected.length === 0
    ) {
      return false;
    }

    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.pbkdf2(
        plainPassword,
        salt,
        iterations,
        expected.length,
        'sha256',
        (err, key) => {
          if (err) reject(err);
          else resolve(key);
        },
      );
    });

    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  return bcrypt.compare(plainPassword, storedHash);
}

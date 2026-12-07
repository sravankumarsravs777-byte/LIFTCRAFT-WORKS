import { EncryptionService } from './encryption.service';

describe('EncryptionService', () => {
  process.env.MONGODB_URI ??= 'mongodb://unit-test.invalid:27017/lcw-unit';
  const service = new EncryptionService();

  it('encrypts and decrypts binary buffers cleanly with AES-256-GCM', () => {
    const original = Buffer.from('LCW-SENSITIVE-KYC-DOCUMENT-BYTES');
    const encrypted = service.encryptBuffer(original);
    expect(encrypted.equals(original)).toBe(false);
    const decrypted = service.decryptBuffer(encrypted);
    expect(decrypted.equals(original)).toBe(true);
  });

  it('signs and verifies short-lived tokens and rejects tampered tokens', () => {
    const token = service.signShortLivedToken({ docId: 'abc123' }, 60);
    const decoded = service.verifyShortLivedToken<{ docId: string }>(token);
    expect(decoded?.docId).toBe('abc123');

    const tampered = `${token}x`;
    expect(service.verifyShortLivedToken(tampered)).toBeNull();
  });
});

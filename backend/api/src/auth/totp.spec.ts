import {
  buildOtpAuthUri,
  decodeBase32,
  encodeBase32,
  generateBase32Secret,
  generateRecoveryCodes,
  generateTotpCode,
  verifyTotpCode,
} from './totp';

describe('TOTP MFA utility', () => {
  it('round-trips base32 encoding and decoding', () => {
    const raw = Buffer.from('LIFTCRAFT-WORKS-SECRET');
    const encoded = encodeBase32(raw);
    expect(decodeBase32(encoded).toString('utf8')).toBe('LIFTCRAFT-WORKS-SECRET');
  });

  it('generates and verifies 6-digit TOTP codes within window tolerance', () => {
    const secret = generateBase32Secret();
    const now = 1_765_000_000_000;
    const code = generateTotpCode(secret, now);

    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, 1, now)).toBe(true);
    expect(verifyTotpCode(secret, code, 1, now + 30_000)).toBe(true);
    expect(verifyTotpCode(secret, code, 1, now + 120_000)).toBe(false);
    expect(verifyTotpCode(secret, 'abcdef', 1, now)).toBe(false);
  });

  it('builds otpauth URIs and unique recovery codes', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const uri = buildOtpAuthUri({
      secret,
      accountName: 'owner@liftcraftworks.test',
    });
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain('LIFTCRAFT+WORKS');

    const codes = generateRecoveryCodes(8);
    expect(codes).toHaveLength(8);
    for (const c of codes) {
      expect(c).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    }
  });
});

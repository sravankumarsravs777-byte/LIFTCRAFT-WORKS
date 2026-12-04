import {
  formatLcwCode,
  IdentityDocumentType,
  identityDocUsuallyHasAddress,
  isValidOptionalEmail,
  LCW_BRAND,
  LCW_ID_PREFIXES,
  maskDocumentNumber,
  normalizeIndianMobile,
} from '../src';

describe('@lcw/shared constants & validation', () => {
  it('preserves strict LCW brand colors', () => {
    expect(LCW_BRAND.COLORS.PRIMARY_NAVY).toBe('#1A2C43');
    expect(LCW_BRAND.COLORS.SECONDARY_BLUE).toBe('#1E95D0');
    expect(LCW_BRAND.COLORS.WHITE).toBe('#FFFFFF');
    expect(LCW_BRAND.COLORS.LIGHT_BACKGROUND).toBe('#F5F7FA');
  });

  it('formats business reference IDs accurately', () => {
    expect(formatLcwCode(LCW_ID_PREFIXES.CUSTOMER, 1)).toBe('LCW-CUS-0001');
    expect(formatLcwCode(LCW_ID_PREFIXES.TECHNICIAN, 42)).toBe('LCW-TECH-0042');
    expect(() => formatLcwCode(LCW_ID_PREFIXES.JOB, 0)).toThrow();
  });

  it('normalizes valid Indian mobile numbers and rejects invalid ones', () => {
    expect(normalizeIndianMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeIndianMobile('09876543210')).toBe('9876543210');
    expect(normalizeIndianMobile('1234567890')).toBeNull();
  });

  it('validates optional emails and masks KYC numbers', () => {
    expect(isValidOptionalEmail(undefined)).toBe(true);
    expect(isValidOptionalEmail('')).toBe(true);
    expect(isValidOptionalEmail('ops@liftcraftworks.com')).toBe(true);
    expect(isValidOptionalEmail('not-an-email')).toBe(false);
    expect(maskDocumentNumber('1234 5678 9012')).toBe('XXXXXXXX9012');
    expect(identityDocUsuallyHasAddress(IdentityDocumentType.PAN)).toBe(false);
    expect(identityDocUsuallyHasAddress(IdentityDocumentType.PASSPORT)).toBe(true);
  });
});

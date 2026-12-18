import {
  amountInWordsInr,
  EnquirySource,
  formatLcwCode,
  formatMonthlyLcwCode,
  IdentityDocumentType,
  identityDocUsuallyHasAddress,
  isValidIfsc,
  isValidOptionalEmail,
  isValidUpiId,
  LCW_BRAND,
  LCW_ID_PREFIXES,
  maskDocumentNumber,
  normalizeIndianMobile,
  normalizeEnquiryMobile,
  editEnquiryMobile,
  UserRole,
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
    expect(formatLcwCode(LCW_ID_PREFIXES.QUOTATION, 7)).toBe('LCW-QUO-0007');
    expect(formatLcwCode(LCW_ID_PREFIXES.INVOICE, 12)).toBe('LCW-INV-0012');
    expect(
      formatMonthlyLcwCode('QUO', 1, new Date('2026-12-07T06:00:00+05:30')),
    ).toBe('LCW-QUO-DEC-2026-0001');
    expect(
      formatMonthlyLcwCode('RCP', 15, new Date('2026-11-30T19:00:00Z')),
    ).toBe('LCW-RCP-DEC-2026-0015');
    expect(UserRole.MANAGER).toBe('MANAGER');
    expect(EnquirySource.WHATSAPP).toBe('WHATSAPP');
    expect(EnquirySource.PHONE).toBe('PHONE');
    expect(() => formatLcwCode(LCW_ID_PREFIXES.JOB, 0)).toThrow();
  });

  it('normalizes valid Indian mobile numbers and rejects invalid ones', () => {
    expect(normalizeIndianMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeIndianMobile('09876543210')).toBe('9876543210');
    expect(normalizeIndianMobile('1234567890')).toBeNull();
  });

  it('accepts domestic and valid international enquiry numbers without relaxing Indian login validation', () => {
    expect(normalizeEnquiryMobile('9876543210')).toBe('9876543210');
    expect(normalizeEnquiryMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeEnquiryMobile('+1 202 555 0123')).toBe('+12025550123');
    expect(normalizeEnquiryMobile('+971 50 123 4567')).toBe('+971501234567');
    expect(normalizeEnquiryMobile('+91987654321')).toBeNull();
    expect(normalizeEnquiryMobile('+9198765432100')).toBeNull();
    expect(normalizeEnquiryMobile('9876543210abc')).toBeNull();
    expect(normalizeEnquiryMobile('+1202555')).toBeNull();
    expect(normalizeEnquiryMobile('+999123456789')).toBeNull();
    expect(normalizeEnquiryMobile('2025550123')).toBeNull();
    expect(normalizeIndianMobile('+12025550123')).toBeNull();
  });

  it('keeps phone entry numeric, supports pasted prefixes and never cuts an overlong number', () => {
    expect(editEnquiryMobile('9876543210', false)).toBe('9876543210');
    expect(editEnquiryMobile('98765432101', false)).toBeNull();
    expect(editEnquiryMobile('98765abc', false)).toBeNull();
    expect(editEnquiryMobile('+91 98765 43210', false)).toBe('9876543210');
    expect(editEnquiryMobile('919876543210', false)).toBe('9876543210');
    expect(editEnquiryMobile('+1 202 555 0123', false)).toBe('+12025550123');
    expect(editEnquiryMobile('971501234567', true)).toBe('+971501234567');
    expect(editEnquiryMobile('1234567890123456', true)).toBeNull();
  });

  it('validates optional emails and masks KYC numbers', () => {
    expect(isValidOptionalEmail(undefined)).toBe(true);
    expect(isValidOptionalEmail('')).toBe(true);
    expect(isValidOptionalEmail('ops@liftcraftworks.com')).toBe(true);
    expect(isValidOptionalEmail('not-an-email')).toBe(false);
    expect(maskDocumentNumber('1234 5678 9012')).toBe('XXXXXXXX9012');
    expect(identityDocUsuallyHasAddress(IdentityDocumentType.PAN)).toBe(false);
    expect(identityDocUsuallyHasAddress(IdentityDocumentType.PASSPORT)).toBe(true);
    expect(amountInWordsInr(548700)).toBe('Rupees Five Lakh Forty Eight Thousand Seven Hundred Only.');
    expect(amountInWordsInr(10500000.5)).toBe(
      'Rupees One Crore Five Lakh and Fifty Paise Only.',
    );
    expect(isValidUpiId('liftcraft@hdfcbank')).toBe(true);
    expect(isValidUpiId('invalid-upi')).toBe(false);
    expect(isValidIfsc('HDFC0001234')).toBe(true);
    expect(isValidIfsc('INVALID123')).toBe(false);
  });
});

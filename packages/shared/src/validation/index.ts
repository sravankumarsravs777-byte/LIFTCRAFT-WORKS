import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { IdentityDocumentType } from '../enums';

const INDIAN_MOBILE_REGEX = /^(?:\+91|91|0)?([6-9]\d{9})$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalizes an Indian mobile number to 10-digit format (or returns null if invalid).
 */
export function normalizeIndianMobile(input: string): string | null {
  const cleaned = input.replace(/[\s()-]/g, '');
  const match = INDIAN_MOBILE_REGEX.exec(cleaned);
  return match ? match[1] : null;
}

export function isValidIndianMobile(input: string): boolean {
  return normalizeIndianMobile(input) !== null;
}

export function isValidOptionalEmail(input?: string | null): boolean {
  if (input === undefined || input === null || input.trim() === '') {
    return true;
  }
  return EMAIL_REGEX.test(input.trim());
}

/**
 * Masks sensitive ID numbers (e.g., Aadhaar/PAN) so raw values are never displayed or logged.
 */
export function maskDocumentNumber(raw: string): string {
  const cleaned = raw.replace(/\s+/g, '');
  if (cleaned.length <= 4) {
    return 'X'.repeat(cleaned.length);
  }
  const visible = cleaned.slice(-4);
  return `${'X'.repeat(cleaned.length - 4)}${visible}`;
}

/**
 * PAN never contains a residential address; requires separate Address Proof.
 */
export function identityDocUsuallyHasAddress(docType: IdentityDocumentType): boolean {
  return docType !== IdentityDocumentType.PAN;
}

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function isValidUpiId(input: string): boolean {
  return UPI_ID_REGEX.test(input.trim());
}

export function isValidIfsc(input: string): boolean {
  return IFSC_REGEX.test(input.trim().toUpperCase());
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(num: number): string {
  if (num < 20) return ONES[num];
  const ten = Math.floor(num / 10);
  const one = num % 10;
  return one ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const remainder = num % 100;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (remainder > 0) parts.push(twoDigitsToWords(remainder));

  return parts.join(' ').trim();
}

/**
 * Formats an INR monetary figure into words using the Indian numbering system
 * (Crore / Lakh / Thousand / Hundred + Paise).
 */
export function amountInWordsInr(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return 'Rupees Zero Only.';
  const rounded = Math.round(amount * 100) / 100;
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);
  const rupeeWords = `Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeWords} and ${twoDigitsToWords(paise)} Paise Only.`;
  }
  return `${rupeeWords} Only.`;
}

/**
 * Public enquiries may use international contact numbers; authentication
 * continues to use the existing Indian-mobile validator.
 * Keep domestic numbers in their existing 10-digit DB format.
 */
export function normalizeEnquiryMobile(input: string): string | null {
  const trimmed = input.trim();
  if (!/^[+\d\s()-]+$/.test(trimmed)) return null;
  const compact = trimmed.replace(/[\s()-]/g, '');
  if (!compact.startsWith('+')) return normalizeIndianMobile(compact);
  if (!/^\+[1-9]\d{6,14}$/.test(compact)) return null;
  if (compact.startsWith('+91')) return normalizeIndianMobile(compact);
  const parsed = parsePhoneNumberFromString(compact, { extract: false });
  return parsed?.isValid() && parsed.number === compact ? parsed.number : null;
}

/**
 * Edit locally, without a network call. India uses at most 10 digits,
 * international mode includes the country code (max E.164 15 digits).
 * Accept formatted phone autofill; do not truncate overlong numbers.
 * null means keep the previous controlled input value.
 */
export function editEnquiryMobile(raw: string, international: boolean): string | null {
  if (!/^[+\d\s()-]*$/.test(raw)) return null;
  const compact = raw.replace(/[\s()-]/g, '');
  if (compact.startsWith('+91') && (!international || compact.length === 13)) {
    const national = compact.slice(3);
    return /^\d{0,10}$/.test(national) ? national : null;
  }
  if (compact.startsWith('+')) {
    return /^\+\d{0,15}$/.test(compact) ? compact : null;
  }
  if (!/^\d*$/.test(compact)) return null;
  if (international) return compact.length <= 15 ? '+' + compact : null;
  if (compact.length <= 10) return compact;
  // Full domestic number pasted without a plus or with the trunk prefix.
  return normalizeIndianMobile(compact);
}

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

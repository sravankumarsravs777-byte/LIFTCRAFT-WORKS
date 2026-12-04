export const LCW_ID_PREFIXES = {
  CUSTOMER: 'LCW-CUS',
  PROJECT: 'LCW-PRJ',
  SITE: 'LCW-SITE',
  JOB: 'LCW-JOB',
  TECHNICIAN: 'LCW-TECH',
  MATERIAL_REQUEST: 'LCW-MAT',
  ENQUIRY: 'LCW-ENQ',
} as const;

export type LcwIdPrefixKey = keyof typeof LCW_ID_PREFIXES;

/**
 * Formats an atomic sequence number into a standardized LCW business reference ID
 * (e.g., LCW-CUS-0001).
 */
export function formatLcwCode(prefix: string, sequenceNumber: number, padLength = 4): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new RangeError('Sequence number must be a positive integer');
  }
  return `${prefix}-${String(sequenceNumber).padStart(padLength, '0')}`;
}

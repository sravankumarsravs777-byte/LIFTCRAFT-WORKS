export const LCW_ID_PREFIXES = {
  CUSTOMER: 'LCW-CUS',
  ENQUIRY: 'LCW-ENQ',
  QUOTATION: 'LCW-QUO',
  AGREEMENT: 'LCW-AGR',
  ADVANCE: 'LCW-ADV',
  PROJECT: 'LCW-PRJ',
  SITE: 'LCW-SITE',
  JOB: 'LCW-JOB',
  TECHNICIAN: 'LCW-TECH',
  TECHNICIAN_REGISTRATION: 'LCW-REG',
  EMPLOYEE: 'LCW-EMP',
  MATERIAL_REQUEST: 'LCW-MAT',
  INVOICE: 'LCW-INV',
  RECEIPT: 'LCW-RCP',
  CREDIT_NOTE: 'LCW-CN',
  DEBIT_NOTE: 'LCW-DN',
  COMPLETION_CERT: 'LCW-WCC',
  SERVICE_REPORT: 'LCW-SRV',
  AMC_RENEWAL: 'LCW-AMCR',
  DOCUMENT: 'LCW-DOC',
  PAYMENT: 'LCW-PAY',
  AMC: 'LCW-AMC',
  PORTFOLIO: 'LCW-PRF',
  TESTIMONIAL: 'LCW-TST',
  BLOG: 'LCW-BLG',
  MEDIA: 'LCW-MED',
  SITE_SURVEY: 'LCW-SUR',
  WORK_ORDER: 'LCW-WO',
  SUPPLIER: 'LCW-SUP',
  PURCHASE_ORDER: 'LCW-PO',
  MATERIAL_RECEIPT: 'LCW-MRN',
  STOCK_TRANSFER: 'LCW-STN',
  DELIVERY_CHALLAN: 'LCW-CHLN',
  TECHNICIAN_PAYMENT: 'LCW-TPAY',
  TECHNICIAN_PAYMENT_SLIP: 'LCW-TSLP',
  TECHNICIAN_VOUCHER: 'LCW-TVCH',
  EXPENSE_CLAIM: 'LCW-EXC',
  HANDOVER_CERT: 'LCW-PHC',
  WARRANTY_CERT: 'LCW-WRC',
  REFUND_VOUCHER: 'LCW-RFV',
} as const;

export type LcwIdPrefixKey = keyof typeof LCW_ID_PREFIXES;

export const LCW_MONTHLY_MONTH_CODES = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

export const LCW_BUSINESS_TIMEZONE = 'Asia/Kolkata';

export function getBusinessMonthYear(
  date: Date = new Date(),
  timeZone = LCW_BUSINESS_TIMEZONE,
): { month: number; year: number; monthCode: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(date);

  const month = Number(parts.find((p) => p.type === 'month')?.value || 1);
  const year = Number(parts.find((p) => p.type === 'year')?.value || date.getFullYear());
  const monthCode = LCW_MONTHLY_MONTH_CODES[Math.max(0, Math.min(11, month - 1))];
  return { month, year, monthCode };
}

/**
 * Formats an atomic monthly sequential number into LCW-{DOCUMENT_TYPE}-{MMM}-{YYYY}-{SEQUENCE}
 * (e.g., LCW-INV-DEC-2026-0001).
 */
export function formatMonthlyLcwCode(
  documentType: string,
  sequenceNumber: number,
  issueDate: Date = new Date(),
  timeZone = LCW_BUSINESS_TIMEZONE,
  padLength = 4,
): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new RangeError('Sequence number must be a positive integer');
  }
  const { year, monthCode } = getBusinessMonthYear(issueDate, timeZone);
  const normalizedType = documentType.trim().toUpperCase().replace(/^LCW-/, '');
  return `LCW-${normalizedType}-${monthCode}-${year}-${String(sequenceNumber).padStart(padLength, '0')}`;
}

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

export interface EnquiryFollowUpItem {
  note: string;
  loggedAt?: string;
  createdAt?: string;
  addedAt?: string;
  nextFollowUpDate?: string;
  nextFollowUpAt?: string;
}

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Strictly parses a user or API date value, returning null for invalid or rolled-over dates.
 */
export function parseValidIsoOrDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = DATE_ONLY_REGEX.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    const localDate = new Date(year, month - 1, day, 0, 0, 0, 0);
    return Number.isNaN(localDate.getTime()) ? null : localDate;
  }

  const dtMatch = ISO_DATETIME_REGEX.exec(trimmed);
  if (dtMatch) {
    const year = Number(dtMatch[1]);
    const month = Number(dtMatch[2]);
    const day = Number(dtMatch[3]);
    const hour = Number(dtMatch[4]);
    const minute = Number(dtMatch[5]);
    const second = dtMatch[6] ? Number(dtMatch[6]) : 0;
    if (
      !isValidCalendarDate(year, month, day) ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

/**
 * Validates and converts an optional follow-up date input to a UTC ISO 8601 string.
 * Throws an explicit error when a non-empty input cannot be parsed as a real date.
 */
export function serializeFollowUpDateInputToUtcIso(
  input?: string | null,
): string | undefined {
  if (input == null) return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const parsed = parseValidIsoOrDate(trimmed);
  if (!parsed) {
    throw new Error('Please enter a valid follow-up date.');
  }
  return parsed.toISOString();
}

/**
 * Validates and constructs the follow-up API payload, preserving the entered note verbatim.
 */
export function buildFollowUpPayload(
  note: string,
  nextFollowUpInput?: string | null,
): {
  note: string;
  nextFollowUpDate?: string;
  nextFollowUpAt?: string;
} {
  if (typeof note !== 'string' || note.trim().length < 2) {
    throw new Error('Follow-up note must be at least 2 characters.');
  }

  const nextIso = serializeFollowUpDateInputToUtcIso(nextFollowUpInput);
  return {
    note,
    ...(nextIso
      ? {
          nextFollowUpDate: nextIso,
          nextFollowUpAt: nextIso,
        }
      : {}),
  };
}

export function getFollowUpDisplayNote(
  entry: Partial<EnquiryFollowUpItem> | null | undefined,
): string {
  if (!entry || typeof entry.note !== 'string') return '';
  return entry.note;
}

export function formatFollowUpLoggedAt(
  entry: Partial<EnquiryFollowUpItem> | null | undefined,
  locale?: string,
): string {
  if (!entry) return 'Date unavailable';
  const raw = entry.loggedAt ?? entry.createdAt ?? entry.addedAt;
  const parsed = parseValidIsoOrDate(raw);
  if (!parsed) return 'Date unavailable';
  return parsed.toLocaleString(locale);
}

export function formatNextFollowUpDate(
  entry: Partial<EnquiryFollowUpItem> | null | undefined,
  locale?: string,
): string | null {
  if (!entry) return null;
  const raw = entry.nextFollowUpDate ?? entry.nextFollowUpAt;
  const parsed = parseValidIsoOrDate(raw);
  if (!parsed) return null;
  return parsed.toLocaleDateString(locale);
}

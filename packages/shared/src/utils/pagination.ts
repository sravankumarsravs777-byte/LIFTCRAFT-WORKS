import type {
  PaginatedResponseData,
  PaginationQueryParams,
  SortOrder,
} from '../types/api';

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
export type StandardPageSize = (typeof PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_PAGE_SIZE: StandardPageSize = 10;
export const MAX_PAGE_SIZE = 100;

export type PaginationRangeToken = number | 'ellipsis-left' | 'ellipsis-right';

export function parsePositiveIntParam(
  raw: unknown,
  defaultValue: number,
  options: { fieldName: string; max?: number },
): { ok: true; value: number } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: defaultValue };
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    return {
      ok: false,
      error: `${options.fieldName} must be a positive integer`,
    };
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num < 1) {
    return {
      ok: false,
      error: `${options.fieldName} must be at least 1`,
    };
  }
  if (options.max !== undefined && num > options.max) {
    return {
      ok: false,
      error: `${options.fieldName} cannot exceed ${options.max}`,
    };
  }
  return { ok: true, value: num };
}

export function normalizeSortOrder(
  raw: unknown,
  fallback: SortOrder = 'desc',
): { ok: true; value: SortOrder } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: fallback };
  }
  const lowered = String(raw).trim().toLowerCase();
  if (lowered === 'asc' || lowered === 'desc') {
    return { ok: true, value: lowered };
  }
  return { ok: false, error: 'sortOrder must be either "asc" or "desc"' };
}

export function parsePaginationQuery(
  raw: Record<string, unknown>,
  defaults: { limit?: number; defaultSortBy?: string; defaultSortOrder?: SortOrder } = {},
):
  | {
      ok: true;
      page: number;
      limit: number;
      search: string;
      sortBy: string;
      sortOrder: SortOrder;
    }
  | { ok: false; error: string } {
  const defaultLimit = defaults.limit ?? DEFAULT_PAGE_SIZE;
  const pageRes = parsePositiveIntParam(raw.page, 1, { fieldName: 'page' });
  if (!pageRes.ok) return pageRes;

  const limitRes = parsePositiveIntParam(raw.limit, defaultLimit, {
    fieldName: 'limit',
    max: MAX_PAGE_SIZE,
  });
  if (!limitRes.ok) return limitRes;

  const orderInput = raw.sortOrder ?? raw.order;
  const orderRes = normalizeSortOrder(
    orderInput,
    defaults.defaultSortOrder ?? 'desc',
  );
  if (!orderRes.ok) return orderRes;

  const sortByRaw = raw.sortBy ?? raw.sort;
  const sortBy =
    typeof sortByRaw === 'string' && sortByRaw.trim()
      ? sortByRaw.trim().replace(/[^a-zA-Z0-9_.]/g, '')
      : defaults.defaultSortBy ?? 'createdAt';

  const search = typeof raw.search === 'string' ? raw.search.trim() : '';

  return {
    ok: true,
    page: pageRes.value,
    limit: limitRes.value,
    search,
    sortBy,
    sortOrder: orderRes.value,
  };
}

export function buildPaginatedResponse<T>(
  records: T[],
  totalRecords: number,
  page: number,
  limit: number,
): PaginatedResponseData<T> {
  const safeTotal = Math.max(0, Number.isFinite(totalRecords) ? Math.trunc(totalRecords) : 0);
  const safeLimit = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(limit || DEFAULT_PAGE_SIZE)));
  const safePage = Math.max(1, Math.trunc(page || 1));
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / safeLimit);
  const hasNextPage = totalPages > 0 && safePage < totalPages;
  const hasPreviousPage = totalPages > 0 && safePage > 1;
  const safeData = Array.isArray(records) ? records : [];

  return {
    data: safeData,
    items: safeData,
    page: safePage,
    limit: safeLimit,
    total: safeTotal,
    totalRecords: safeTotal,
    totalPages,
    hasNextPage,
    hasPreviousPage,
  };
}

export function normalizePaginatedPayload<T>(
  payload: unknown,
  fallbackPage = 1,
  fallbackLimit: number = DEFAULT_PAGE_SIZE,
): PaginatedResponseData<T> {
  if (Array.isArray(payload)) {
    return buildPaginatedResponse(payload as T[], payload.length, fallbackPage, fallbackLimit);
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const meta =
      record.meta && typeof record.meta === 'object'
        ? (record.meta as Record<string, unknown>)
        : undefined;
    const rows = Array.isArray(record.data)
      ? (record.data as T[])
      : Array.isArray(record.items)
        ? (record.items as T[])
        : [];
    const totalRecords =
      typeof record.totalRecords === 'number'
        ? record.totalRecords
        : typeof record.total === 'number'
          ? record.total
          : typeof meta?.totalRecords === 'number'
            ? meta.totalRecords
            : typeof meta?.total === 'number'
              ? meta.total
              : rows.length;
    const rawPage =
      typeof record.page === 'number'
        ? record.page
        : typeof meta?.page === 'number'
          ? meta.page
          : fallbackPage;
    const page = rawPage >= 1 ? rawPage : fallbackPage;
    const rawLimit =
      typeof record.limit === 'number'
        ? record.limit
        : typeof meta?.limit === 'number'
          ? meta.limit
          : fallbackLimit;
    const limit =
      rawLimit >= 1 ? Math.min(MAX_PAGE_SIZE, rawLimit) : fallbackLimit;
    return buildPaginatedResponse(rows, totalRecords, page, limit);
  }
  return buildPaginatedResponse([], 0, fallbackPage, fallbackLimit);
}

export function computePaginationRange(
  currentPage: number,
  totalPages: number,
  siblingCount = 1,
): PaginationRangeToken[] {
  if (totalPages <= 0) return [];
  const safeCurrent = Math.min(Math.max(1, currentPage), totalPages);
  const totalNumbers = siblingCount * 2 + 5;
  if (totalPages <= totalNumbers) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const leftSibling = Math.max(safeCurrent - siblingCount, 1);
  const rightSibling = Math.min(safeCurrent + siblingCount, totalPages);
  const showLeftDots = leftSibling > 2;
  const showRightDots = rightSibling < totalPages - 1;

  if (!showLeftDots && showRightDots) {
    const leftCount = 3 + 2 * siblingCount;
    const leftRange = Array.from({ length: leftCount }, (_, i) => i + 1);
    return [...leftRange, 'ellipsis-right', totalPages];
  }

  if (showLeftDots && !showRightDots) {
    const rightCount = 3 + 2 * siblingCount;
    const rightStart = totalPages - rightCount + 1;
    const rightRange = Array.from({ length: rightCount }, (_, i) => rightStart + i);
    return [1, 'ellipsis-left', ...rightRange];
  }

  const middleRange = Array.from(
    { length: rightSibling - leftSibling + 1 },
    (_, i) => leftSibling + i,
  );
  return [1, 'ellipsis-left', ...middleRange, 'ellipsis-right', totalPages];
}

export function buildPaginationQueryString(params: PaginationQueryParams): string {
  const parts: string[] = [];
  const push = (k: string, v: string) => {
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  };
  if (params.page && params.page >= 1) push('page', String(params.page));
  if (params.limit && params.limit >= 1) {
    push('limit', String(Math.min(MAX_PAGE_SIZE, params.limit)));
  }
  if (params.search && params.search.trim()) push('search', params.search.trim());
  if (params.sortBy && params.sortBy.trim()) push('sortBy', params.sortBy.trim());
  if (params.sortOrder) push('sortOrder', params.sortOrder);
  if (params.filters) {
    for (const [k, v] of Object.entries(params.filters)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        push(k, String(v).trim());
      }
    }
  }
  return parts.join('&');
}

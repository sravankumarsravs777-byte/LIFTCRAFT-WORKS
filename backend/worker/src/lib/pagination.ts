import {
  buildPaginatedResponse,
  DEFAULT_PAGE_SIZE,
  parsePaginationQuery,
  type PaginatedResponseData,
  type SortOrder,
} from '@lcw/shared';
import type { WorkerContext } from './http';
import { HttpApiError, ok } from './http';

export interface WorkerPaginationConfig {
  defaultLimit?: number;
  defaultSortBy?: string;
  defaultSortOrder?: SortOrder;
  allowedSortFields?: readonly string[];
  searchFields?: readonly string[];
}

export interface ParsedWorkerListQuery {
  page: number;
  limit: number;
  skip: number;
  search: string;
  sortBy: string;
  sortOrder: SortOrder;
  sort: Record<string, 1 | -1>;
  searchRegex?: { $regex: string; $options: 'i' };
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseWorkerPagination(
  c: WorkerContext,
  config: WorkerPaginationConfig = {},
): ParsedWorkerListQuery {
  const rawQuery: Record<string, unknown> = {
    page: c.req.query('page'),
    limit: c.req.query('limit'),
    search: c.req.query('search'),
    sortBy: c.req.query('sortBy'),
    sort: c.req.query('sort'),
    sortOrder: c.req.query('sortOrder'),
    order: c.req.query('order'),
  };

  const parsed = parsePaginationQuery(rawQuery, {
    limit: config.defaultLimit ?? DEFAULT_PAGE_SIZE,
    defaultSortBy: config.defaultSortBy ?? 'createdAt',
    defaultSortOrder: config.defaultSortOrder ?? 'desc',
  });

  if (!parsed.ok) {
    throw new HttpApiError(400, parsed.error, 'BadRequestException');
  }

  let sortBy = parsed.sortBy;
  if (
    config.allowedSortFields &&
    config.allowedSortFields.length > 0 &&
    !config.allowedSortFields.includes(sortBy)
  ) {
    const rawSortParam = c.req.query('sortBy') ?? c.req.query('sort');
    if (rawSortParam && rawSortParam.trim() !== '') {
      throw new HttpApiError(
        400,
        `Invalid sortBy field "${sortBy}". Allowed fields: ${config.allowedSortFields.join(', ')}`,
        'BadRequestException',
      );
    }
    sortBy = config.allowedSortFields[0];
  }

  const sortDirection: 1 | -1 = parsed.sortOrder === 'asc' ? 1 : -1;
  const sort: Record<string, 1 | -1> = { [sortBy]: sortDirection };
  if (sortBy !== '_id') {
    sort._id = sortDirection;
  }

  return {
    page: parsed.page,
    limit: parsed.limit,
    skip: (parsed.page - 1) * parsed.limit,
    search: parsed.search,
    sortBy,
    sortOrder: parsed.sortOrder,
    sort,
    searchRegex: parsed.search
      ? { $regex: escapeRegex(parsed.search), $options: 'i' }
      : undefined,
  };
}

export function applySearchFilter(
  filter: Record<string, unknown>,
  searchRegex: { $regex: string; $options: 'i' } | undefined,
  searchFields: readonly string[],
): void {
  if (!searchRegex || searchFields.length === 0) return;
  const clauses = searchFields.map((field) => ({ [field]: searchRegex }));
  if (Array.isArray(filter.$or) && filter.$or.length > 0) {
    filter.$and = [
      ...(Array.isArray(filter.$and) ? filter.$and : []),
      { $or: filter.$or },
      { $or: clauses },
    ];
    delete filter.$or;
  } else {
    filter.$or = clauses;
  }
}

export function buildPaginatedEnvelope<T>(
  items: T[],
  totalRecords: number,
  page: number,
  limit: number,
): PaginatedResponseData<T> {
  return buildPaginatedResponse(items, totalRecords, page, limit);
}

export function paginatedOk<T, R = T>(
  c: WorkerContext,
  items: T[],
  totalRecords: number,
  page: number,
  limit: number,
  mapper?: (item: T) => R,
) {
  const mapped = mapper ? items.map(mapper) : (items as unknown as R[]);
  const payload = buildPaginatedResponse(mapped, totalRecords, page, limit);
  return ok(c, payload, 200, {
    page: payload.page,
    limit: payload.limit,
    total: payload.totalRecords,
    totalRecords: payload.totalRecords,
    totalPages: payload.totalPages,
    hasNextPage: payload.hasNextPage,
    hasPreviousPage: payload.hasPreviousPage,
  });
}

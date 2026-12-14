import { BadRequestException } from '@nestjs/common';
import {
  buildPaginatedResponse,
  DEFAULT_PAGE_SIZE,
  parsePaginationQuery,
  type PaginatedResponseData,
  type SortOrder,
} from '@lcw/shared';

export interface NestPaginationOptions {
  defaultLimit?: number;
  defaultSortBy?: string;
  defaultSortOrder?: SortOrder;
  allowedSortFields?: readonly string[];
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(search?: string): { $regex: string; $options: 'i' } | undefined {
  const trimmed = search?.trim();
  if (!trimmed) return undefined;
  return { $regex: escapeRegex(trimmed), $options: 'i' };
}

export function resolveNestPagination(
  query: Record<string, unknown>,
  options: NestPaginationOptions = {},
) {
  const parsed = parsePaginationQuery(query, {
    limit: options.defaultLimit ?? DEFAULT_PAGE_SIZE,
    defaultSortBy: options.defaultSortBy ?? 'createdAt',
    defaultSortOrder: options.defaultSortOrder ?? 'desc',
  });
  if (!parsed.ok) {
    throw new BadRequestException(parsed.error);
  }
  let sortBy = parsed.sortBy;
  if (
    options.allowedSortFields &&
    options.allowedSortFields.length > 0 &&
    !options.allowedSortFields.includes(sortBy)
  ) {
    const rawSortParam = query.sortBy ?? query.sort;
    if (rawSortParam !== undefined && String(rawSortParam).trim() !== '') {
      throw new BadRequestException(
        `Invalid sortBy field "${sortBy}". Allowed fields: ${options.allowedSortFields.join(', ')}`,
      );
    }
    sortBy = options.allowedSortFields[0];
  }
  const sortDirection: 1 | -1 = parsed.sortOrder === 'asc' ? 1 : -1;
  return {
    page: parsed.page,
    limit: parsed.limit,
    skip: (parsed.page - 1) * parsed.limit,
    search: parsed.search,
    sortBy,
    sortOrder: parsed.sortOrder,
    sort: { [sortBy]: sortDirection, _id: sortDirection } as Record<string, 1 | -1>,
  };
}

export function formatNestPaginated<T>(
  records: T[],
  totalRecords: number,
  page: number,
  limit: number,
): PaginatedResponseData<T> & {
  meta: {
    page: number;
    limit: number;
    total: number;
    totalRecords: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
} {
  const payload = buildPaginatedResponse(records, totalRecords, page, limit);
  return {
    ...payload,
    meta: {
      page: payload.page,
      limit: payload.limit,
      total: payload.totalRecords,
      totalRecords: payload.totalRecords,
      totalPages: payload.totalPages,
      hasNextPage: payload.hasNextPage,
      hasPreviousPage: payload.hasPreviousPage,
    },
  };
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildPaginationQueryString,
  DEFAULT_PAGE_SIZE,
  type PaginatedResponseData,
  SortOrder,
} from '@lcw/shared';
import { fetchPaginated } from '../modules/api-client';

export interface UsePaginatedQueryOptions<
  F extends Record<string, string> = Record<string, string>,
> {
  initialLimit?: number;
  initialSortBy?: string;
  initialSortOrder?: SortOrder;
  initialFilters?: F;
  syncUrl?: boolean;
  urlPrefix?: string;
}

function readInitialFromUrl<F extends Record<string, string>>(
  opts: UsePaginatedQueryOptions<F>,
) {
  const defaultLimit = opts.initialLimit ?? DEFAULT_PAGE_SIZE;
  const defaultSortBy = opts.initialSortBy ?? 'createdAt';
  const defaultSortOrder = opts.initialSortOrder ?? 'desc';
  const baseFilters = { ...(opts.initialFilters || ({} as F)) };

  if (typeof window === 'undefined' || opts.syncUrl === false) {
    return {
      page: 1,
      limit: defaultLimit,
      search: '',
      sortBy: defaultSortBy,
      sortOrder: defaultSortOrder,
      filters: baseFilters,
    };
  }

  const params = new URLSearchParams(window.location.search);
  const pPrefix = opts.urlPrefix ? `${opts.urlPrefix}_` : '';
  const rawPage = Number(params.get(`${pPrefix}page`) || 1);
  const rawLimit = Number(params.get(`${pPrefix}limit`) || defaultLimit);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit = [10, 25, 50, 100].includes(rawLimit) ? rawLimit : defaultLimit;
  const search = params.get(`${pPrefix}search`) || '';
  const sortBy = params.get(`${pPrefix}sortBy`) || defaultSortBy;
  const rawOrder = params.get(`${pPrefix}sortOrder`);
  const sortOrder: SortOrder =
    rawOrder === 'asc' || rawOrder === 'desc' ? rawOrder : defaultSortOrder;

  const filters = { ...baseFilters } as F;
  for (const key of Object.keys(baseFilters)) {
    const val = params.get(`${pPrefix}${key}`);
    if (val !== null) {
      (filters as Record<string, string>)[key] = val;
    }
  }

  return { page, limit, search, sortBy, sortOrder, filters };
}

export function usePaginatedQuery<
  F extends Record<string, string> = Record<string, string>,
>(options: UsePaginatedQueryOptions<F> = {}) {
  const {
    initialLimit = DEFAULT_PAGE_SIZE,
    initialSortBy = 'createdAt',
    initialSortOrder = 'desc',
    syncUrl = true,
    urlPrefix = '',
  } = options;

  const initialFiltersRef = useRef(options.initialFilters || ({} as F));
  const initialState = useMemo(
    () => readInitialFromUrl(options),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [page, setPageState] = useState<number>(initialState.page);
  const [limit, setLimitState] = useState<number>(initialState.limit);
  const [search, setSearchState] = useState<string>(initialState.search);
  const [sortBy, setSortByState] = useState<string>(initialState.sortBy);
  const [sortOrder, setSortOrderState] = useState<SortOrder>(initialState.sortOrder);
  const [filters, setFiltersState] = useState<F>(initialState.filters);

  useEffect(() => {
    if (typeof window === 'undefined' || !syncUrl) return;
    const params = new URLSearchParams(window.location.search);
    const pPrefix = urlPrefix ? `${urlPrefix}_` : '';

    const setOrDel = (k: string, val: string, defaultVal?: string) => {
      if (!val || (defaultVal !== undefined && val === defaultVal)) {
        params.delete(`${pPrefix}${k}`);
      } else {
        params.set(`${pPrefix}${k}`, val);
      }
    };

    setOrDel('page', String(page), '1');
    setOrDel('limit', String(limit), String(initialLimit));
    setOrDel('search', search.trim());
    setOrDel('sortBy', sortBy, initialSortBy);
    setOrDel('sortOrder', sortOrder, initialSortOrder);

    for (const key of Object.keys(initialFiltersRef.current)) {
      setOrDel(key, (filters as Record<string, string>)[key] || '', '');
    }

    const nextQs = params.toString();
    const nextUrl = nextQs ? `${window.location.pathname}?${nextQs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [
    page,
    limit,
    search,
    sortBy,
    sortOrder,
    filters,
    syncUrl,
    urlPrefix,
    initialLimit,
    initialSortBy,
    initialSortOrder,
  ]);

  const setPage = useCallback((next: number) => {
    setPageState(Math.max(1, Math.trunc(next)));
  }, []);

  const setLimit = useCallback((nextLimit: number) => {
    setLimitState(nextLimit);
    setPageState(1);
  }, []);

  const setSearch = useCallback((nextSearch: string) => {
    setSearchState((prev) => {
      if (prev !== nextSearch) {
        setPageState(1);
      }
      return nextSearch;
    });
  }, []);

  const setFilter = useCallback((key: keyof F | string, value: string) => {
    setFiltersState((prev) => {
      if (prev[key as keyof F] === value) return prev;
      setPageState(1);
      return { ...prev, [key]: value };
    });
  }, []);

  const setSort = useCallback((columnKey: string, nextOrder?: SortOrder) => {
    setPageState(1);
    setSortByState((prevKey) => {
      if (nextOrder) {
        setSortOrderState(nextOrder);
      } else if (prevKey === columnKey) {
        setSortOrderState((prevOrd) => (prevOrd === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortOrderState('asc');
      }
      return columnKey;
    });
  }, []);

  const resetAll = useCallback(() => {
    setPageState(1);
    setLimitState(initialLimit);
    setSearchState('');
    setSortByState(initialSortBy);
    setSortOrderState(initialSortOrder);
    setFiltersState({ ...initialFiltersRef.current });
  }, [initialLimit, initialSortBy, initialSortOrder]);

  const queryString = useMemo(
    () =>
      buildPaginationQueryString({
        page,
        limit,
        search,
        sortBy,
        sortOrder,
        filters,
      }),
    [page, limit, search, sortBy, sortOrder, filters],
  );

  return {
    page,
    limit,
    search,
    sortBy,
    sortOrder,
    filters,
    queryString,
    setPage,
    setLimit,
    setSearch,
    setFilter,
    setSort,
    resetAll,
  };
}

/**
 * Computes a safe target page when the requested page exceeds the backend's
 * available `totalPages` (e.g., after filtering or record deletion).
 */
export function resolveOutOfRangePage(
  currentPage: number,
  totalPages: number,
): number | null {
  if (!Number.isFinite(currentPage) || currentPage <= 1) return null;
  if (totalPages === 0) return 1;
  if (totalPages > 0 && currentPage > totalPages) {
    return totalPages;
  }
  return null;
}

export interface UseServerTableOptions<
  F extends Record<string, string> = Record<string, string>,
> extends UsePaginatedQueryOptions<F> {
  endpoint: string;
  enabled?: boolean;
}

export function useServerTable<
  T,
  F extends Record<string, string> = Record<string, string>,
>(options: UseServerTableOptions<F>) {
  const { endpoint, enabled = true, ...queryOptions } = options;
  const query = usePaginatedQuery<F>(queryOptions);
  const [rows, setRows] = useState<T[]>([]);
  const [meta, setMeta] = useState<Omit<PaginatedResponseData<T>, 'data' | 'items'>>({
    page: query.page,
    limit: query.limit,
    total: 0,
    totalRecords: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => {
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let recovering = false;
    setLoading(true);
    setError(null);
    fetchPaginated<T>(endpoint, {
      page: query.page,
      limit: query.limit,
      search: query.search,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      filters: query.filters,
    })
      .then((res) => {
        if (!active) return;
        const recoveredPage = resolveOutOfRangePage(query.page, res.totalPages);
        if (recoveredPage !== null && recoveredPage !== query.page) {
          recovering = true;
          query.setPage(recoveredPage);
          return;
        }
        setRows(res.data);
        setMeta({
          page: res.page,
          limit: res.limit,
          total: res.total,
          totalRecords: res.totalRecords,
          totalPages: res.totalPages,
          hasNextPage: res.hasNextPage,
          hasPreviousPage: res.hasPreviousPage,
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load records');
      })
      .finally(() => {
        if (active && !recovering) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    endpoint,
    enabled,
    query.page,
    query.limit,
    query.search,
    query.sortBy,
    query.sortOrder,
    query.filters,
    tick,
  ]);

  return {
    ...query,
    rows,
    loading,
    error,
    setError,
    reload,
    totalRecords: meta.totalRecords,
    totalPages: meta.totalPages,
    hasNextPage: meta.hasNextPage,
    hasPreviousPage: meta.hasPreviousPage,
    tableProps: {
      rows,
      loading,
      error,
      serverSide: true,
      page: query.page,
      pageSize: query.limit,
      totalRecords: meta.totalRecords,
      totalPages: meta.totalPages,
      hasNextPage: meta.hasNextPage,
      hasPreviousPage: meta.hasPreviousPage,
      onPageChange: query.setPage,
      onPageSizeChange: query.setLimit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      onSortChange: query.setSort,
    },
  };
}

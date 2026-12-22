'use client';

import React, { useMemo, useState } from 'react';
import { DEFAULT_PAGE_SIZE, SortOrder } from '@lcw/shared';
import { EmptyState } from './ui/EmptyState';
import { LoadingSkeleton } from './ui/LoadingSkeleton';
import { Pagination } from './ui/Pagination';
import { TableColumnSort } from './ui/TableColumnSort';
import { LCWInlineLoader } from './loaders/LcwLoaders';

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
  /** Enables server-side sorting (or overrides key sent as sortBy). */
  sortable?: boolean;
  sortKey?: string;
}

export interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  rows?: T[] | null;
  rowKey: (row: T) => string;
  emptyMessage?: string;
  emptyTitle?: string;
  pageSize?: number;
  loading?: boolean;
  error?: string | null;
  toolbar?: React.ReactNode;
  onRefresh?: () => void;
  showPagination?: boolean;
  showPageSizeSelector?: boolean;
  /** Enable server-side pagination & sorting mode. */
  serverSide?: boolean;
  page?: number;
  totalRecords?: number;
  totalPages?: number;
  hasNextPage?: boolean;
  hasPreviousPage?: boolean;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  sortBy?: string | null;
  sortOrder?: SortOrder;
  onSortChange?: (sortBy: string, sortOrder: SortOrder) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage = 'No records found.',
  emptyTitle,
  pageSize: propPageSize = DEFAULT_PAGE_SIZE,
  loading = false,
  error = null,
  toolbar,
  onRefresh,
  showPagination = true,
  showPageSizeSelector = true,
  serverSide = false,
  page: controlledPage,
  totalRecords: controlledTotalRecords,
  totalPages: controlledTotalPages,
  hasNextPage: controlledHasNext,
  hasPreviousPage: controlledHasPrev,
  onPageChange,
  onPageSizeChange,
  sortBy: controlledSortBy,
  sortOrder: controlledSortOrder = 'desc',
  onSortChange,
}: DataTableProps<T>) {
  const [localSortKey, setLocalSortKey] = useState<string | null>(null);
  const [localSortOrder, setLocalSortOrder] = useState<SortOrder>('asc');
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(propPageSize);

  const activePageSize = serverSide ? propPageSize : localPageSize;
  const activeSortKey = serverSide ? (controlledSortBy ?? null) : localSortKey;
  const activeSortOrder = serverSide ? controlledSortOrder : localSortOrder;

  const safeRows = useMemo<T[]>(
    () => (Array.isArray(rows) ? rows : []),
    [rows],
  );

  const sortedRows = useMemo<T[]>(() => {
    if (serverSide || !localSortKey) return safeRows;
    const col = columns.find((c) => (c.sortKey || c.key) === localSortKey);
    if (!col?.sortValue) return safeRows;
    const getter = col.sortValue;
    return [...safeRows].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return localSortOrder === 'asc' ? av - bv : bv - av;
      }
      return localSortOrder === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [serverSide, safeRows, columns, localSortKey, localSortOrder]);

  const effectiveTotalRecords = serverSide
    ? (controlledTotalRecords ?? safeRows.length)
    : sortedRows.length;

  const effectiveTotalPages = serverSide
    ? (controlledTotalPages ??
        (effectiveTotalRecords === 0 ? 0 : Math.ceil(effectiveTotalRecords / activePageSize)))
    : effectiveTotalRecords === 0
      ? 0
      : Math.ceil(effectiveTotalRecords / activePageSize);

  const rawPage = serverSide ? (controlledPage ?? 1) : localPage;
  const safePage =
    effectiveTotalPages === 0 ? 1 : Math.min(Math.max(1, rawPage), effectiveTotalPages);

  const pagedRows = useMemo(() => {
    if (serverSide) return safeRows;
    if (sortedRows.length <= activePageSize) return sortedRows;
    const start = (safePage - 1) * activePageSize;
    return sortedRows.slice(start, start + activePageSize);
  }, [serverSide, safeRows, sortedRows, activePageSize, safePage]);

  function handleSortClick(col: ColumnDef<T>) {
    const key = col.sortKey || col.key;
    if (serverSide && onSortChange) {
      const nextOrder: SortOrder =
        activeSortKey === key ? (activeSortOrder === 'asc' ? 'desc' : 'asc') : 'asc';
      onSortChange(key, nextOrder);
      return;
    }
    setLocalPage(1);
    if (localSortKey === key) {
      setLocalSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setLocalSortKey(key);
      setLocalSortOrder('asc');
    }
  }

  function handlePageChange(nextPage: number) {
    if (serverSide) {
      onPageChange?.(nextPage);
    } else {
      setLocalPage(nextPage);
    }
  }

  function handlePageSizeChange(nextSize: number) {
    if (serverSide) {
      onPageSizeChange?.(nextSize);
    } else {
      setLocalPageSize(nextSize);
      setLocalPage(1);
    }
  }

  const renderContent = () => {
    if (loading && safeRows.length === 0) {
      return (
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
            <LCWInlineLoader size="xs" message="Loading CRM records..." />
          </div>
          <LoadingSkeleton variant="table" count={5} />
        </div>
      );
    }

    if (error && safeRows.length === 0) {
      return (
        <div className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      );
    }

    if (safeRows.length === 0) {
      return (
        <div className="p-4">
          <EmptyState title={emptyTitle} description={emptyMessage} />
        </div>
      );
    }

    return (
      <>
        {loading && (
          <div className="border-b border-slate-100 bg-blue-50/40 px-4 py-2">
            <LCWInlineLoader size="xs" message="Updating table page..." />
          </div>
        )}

        {/* Mobile Card List View (< 768px) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {pagedRows.map((row) => {
            const primaryCol = columns[0];
            const secondaryCols = columns.slice(1);
            return (
              <div key={rowKey(row)} className="space-y-2.5 p-4">
                {primaryCol && (
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                    <div className="min-w-0 flex-1 text-sm font-bold text-lcw-navy">
                      {primaryCol.render(row)}
                    </div>
                  </div>
                )}
                <div className="space-y-1.5">
                  {secondaryCols.map((col) => (
                    <div
                      key={col.key}
                      className="flex items-start justify-between gap-3 text-xs"
                    >
                      <span className="shrink-0 font-semibold text-slate-500">
                        {col.header}
                      </span>
                      <div className="min-w-0 text-right text-slate-700">
                        {col.render(row)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop / Tablet Clean Data Table (>= 768px) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-[#F5F6F8]">
              <tr>
                {columns.map((col) => {
                  const colSortKey = col.sortKey || col.key;
                  const canSort = serverSide
                    ? Boolean((col.sortable || col.sortKey || col.sortValue) && onSortChange)
                    : Boolean(col.sortValue);
                  const ariaSort =
                    activeSortKey === colSortKey
                      ? activeSortOrder === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none';

                  return (
                    <th
                      key={col.key}
                      aria-sort={canSort ? ariaSort : undefined}
                      className="whitespace-nowrap px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-600"
                    >
                      {canSort ? (
                        <TableColumnSort
                          label={col.header}
                          columnKey={colSortKey}
                          activeSortKey={activeSortKey}
                          sortOrder={activeSortOrder}
                          onSort={() => handleSortClick(col)}
                        />
                      ) : (
                        col.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-lcw-white">
              {pagedRows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="transition-colors hover:bg-[#F5F6F8]/80"
                >
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3.5 text-slate-700">
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showPagination && (
          <Pagination
            page={safePage}
            limit={activePageSize}
            totalRecords={effectiveTotalRecords}
            totalPages={effectiveTotalPages}
            hasNextPage={controlledHasNext}
            hasPreviousPage={controlledHasPrev}
            onPageChange={handlePageChange}
            onPageSizeChange={
              serverSide ? (onPageSizeChange ? handlePageSizeChange : undefined) : handlePageSizeChange
            }
            showPageSizeSelector={showPageSizeSelector}
            disabled={loading}
          />
        )}
      </>
    );
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-lcw-white shadow-[0_1px_4px_rgba(7,26,50,0.05)]">
      {(toolbar || onRefresh) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-3">
          {toolbar && <div className="min-w-0 flex-1">{toolbar}</div>}
          {onRefresh && <button type="button" onClick={onRefresh} disabled={loading} className="ml-auto rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue disabled:opacity-50">{loading ? 'Loading…' : 'Refresh'}</button>}
        </div>
      )}
      {renderContent()}
    </div>
  );
}

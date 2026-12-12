'use client';

import React, { useMemo, useState } from 'react';
import { EmptyState } from './ui/EmptyState';
import { LoadingSkeleton } from './ui/LoadingSkeleton';

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  rows?: T[] | null;
  rowKey: (row: T) => string;
  emptyMessage?: string;
  pageSize?: number;
  loading?: boolean;
  error?: string | null;
  mobileCardRender?: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage = 'No records found.',
  pageSize = 25,
  loading = false,
  error = null,
  mobileCardRender,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const safeRows = useMemo<T[]>(
    () => (Array.isArray(rows) ? rows : []),
    [rows],
  );

  const sortedRows = useMemo<T[]>(() => {
    if (!sortKey) return safeRows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return safeRows;
    const getter = col.sortValue;
    return [...safeRows].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      return sortDir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [safeRows, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    if (sortedRows.length <= pageSize) return sortedRows;
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, pageSize, safePage]);

  if (loading && safeRows.length === 0) {
    return <LoadingSkeleton variant="table" count={5} />;
  }

  if (error && safeRows.length === 0) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
        {error}
      </div>
    );
  }

  if (safeRows.length === 0) {
    return <EmptyState description={emptyMessage} />;
  }

  function toggleSort(key: string) {
    setPage(1);
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  return (
    <div className="min-w-0">
      <div className="space-y-3 md:hidden">
        {pagedRows.map((row) => (
          <article
            key={rowKey(row)}
            className="rounded-xl border border-slate-200 bg-lcw-white p-4 shadow-[0_1px_3px_rgba(7,26,50,0.04)]"
          >
            {mobileCardRender ? (
              mobileCardRender(row)
            ) : (
              <dl className="space-y-3">
                {columns.map((column) => (
                  <div
                    key={column.key}
                    className="grid grid-cols-[minmax(6rem,0.4fr)_minmax(0,1fr)] gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0"
                  >
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {column.header}
                    </dt>
                    <dd className="min-w-0 text-xs text-lcw-navy">
                      {column.render(row)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </article>
        ))}
      </div>

      <div className="hidden overflow-hidden rounded-xl border border-slate-200/90 bg-lcw-white shadow-[0_1px_3px_rgba(7,26,50,0.04)] md:block">
        <div
          className="max-w-full overflow-x-auto"
          role="region"
          aria-label="Data table"
          tabIndex={0}
        >
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-lcw-bg">
            <tr>
              {columns.map((col) => {
                const sortable = Boolean(col.sortValue);
                const active = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    className="whitespace-nowrap px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-600"
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="inline-flex items-center gap-1 hover:text-lcw-navy"
                      >
                        <span>{col.header}</span>
                        <span className="text-[10px] text-lcw-orange">
                          {active ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}
                        </span>
                      </button>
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
                className="transition-colors hover:bg-lcw-bg/70"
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
      </div>

      {totalPages > 1 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-lcw-bg/50 px-3 py-2.5 text-xs text-slate-600 md:mt-0 md:rounded-t-none">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, sortedRows.length)} of{' '}
            {sortedRows.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-11 rounded-lg border border-slate-200 bg-lcw-white px-3 py-2 font-semibold text-lcw-navy hover:border-lcw-blue disabled:opacity-40"
            >
              Prev
            </button>
            <span className="px-2 font-semibold text-lcw-navy">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-11 rounded-lg border border-slate-200 bg-lcw-white px-3 py-2 font-semibold text-lcw-navy hover:border-lcw-blue disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

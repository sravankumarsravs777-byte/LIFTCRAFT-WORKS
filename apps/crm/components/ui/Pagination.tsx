'use client';

import React, { useMemo } from 'react';
import { computePaginationRange } from '@lcw/shared';
import { PageSizeSelector } from './PageSizeSelector';

export interface PaginationProps {
  page: number;
  limit: number;
  totalRecords: number;
  totalPages?: number;
  hasNextPage?: boolean;
  hasPreviousPage?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextLimit: number) => void;
  showPageSizeSelector?: boolean;
  disabled?: boolean;
  className?: string;
}

export function Pagination({
  page,
  limit,
  totalRecords,
  totalPages: propTotalPages,
  hasNextPage: propHasNext,
  hasPreviousPage: propHasPrev,
  onPageChange,
  onPageSizeChange,
  showPageSizeSelector = true,
  disabled = false,
  className = '',
}: PaginationProps) {
  const safeLimit = Math.max(1, limit || 10);
  const safeTotalRecords = Math.max(0, totalRecords || 0);
  const computedTotalPages =
    typeof propTotalPages === 'number'
      ? Math.max(0, propTotalPages)
      : safeTotalRecords === 0
        ? 0
        : Math.ceil(safeTotalRecords / safeLimit);

  const safePage =
    computedTotalPages === 0 ? 1 : Math.min(Math.max(1, page || 1), computedTotalPages);
  const canPrev =
    typeof propHasPrev === 'boolean' ? propHasPrev : computedTotalPages > 0 && safePage > 1;
  const canNext =
    typeof propHasNext === 'boolean'
      ? propHasNext
      : computedTotalPages > 0 && safePage < computedTotalPages;

  const startRecord = safeTotalRecords === 0 ? 0 : (safePage - 1) * safeLimit + 1;
  const endRecord =
    safeTotalRecords === 0 ? 0 : Math.min(safePage * safeLimit, safeTotalRecords);

  const pageTokens = useMemo(
    () => computePaginationRange(safePage, computedTotalPages, 1),
    [safePage, computedTotalPages],
  );

  function goTo(targetPage: number) {
    if (disabled || computedTotalPages === 0) return;
    const bounded = Math.min(Math.max(1, targetPage), computedTotalPages);
    if (bounded !== safePage) {
      onPageChange(bounded);
    }
  }

  function handleNavKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowLeft' && canPrev) {
      e.preventDefault();
      goTo(safePage - 1);
    } else if (e.key === 'ArrowRight' && canNext) {
      e.preventDefault();
      goTo(safePage + 1);
    }
  }

  return (
    <div
      className={`flex flex-col gap-3 border-t border-slate-100 bg-[#F5F6F8]/80 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-start">
        <span className="font-medium text-slate-600">
          {safeTotalRecords === 0 ? (
            '0 records'
          ) : (
            <>
              Showing <strong className="text-lcw-navy">{startRecord}</strong>–
              <strong className="text-lcw-navy">{endRecord}</strong> of{' '}
              <strong className="text-lcw-navy">{safeTotalRecords}</strong>{' '}
              {safeTotalRecords === 1 ? 'record' : 'records'}
              {computedTotalPages > 0 && (
                <span className="hidden text-slate-500 sm:inline">
                  {' '}
                  &bull; Page {safePage} of {computedTotalPages}
                </span>
              )}
            </>
          )}
        </span>
        {showPageSizeSelector && onPageSizeChange && (
          <PageSizeSelector
            value={safeLimit}
            onChange={onPageSizeChange}
            disabled={disabled}
          />
        )}
      </div>

      <nav
        aria-label="Table pagination"
        onKeyDown={handleNavKeyDown}
        className="flex flex-wrap items-center justify-between gap-1.5 sm:justify-end"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={disabled || !canPrev}
            onClick={() => goTo(1)}
            aria-label="First page"
            title="First page"
            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2 font-bold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue disabled:cursor-not-allowed disabled:opacity-40"
          >
            &laquo;
          </button>
          <button
            type="button"
            disabled={disabled || !canPrev}
            onClick={() => goTo(safePage - 1)}
            aria-label="Previous page"
            className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue disabled:cursor-not-allowed disabled:opacity-40"
          >
            Prev
          </button>
        </div>

        {/* Mobile compact page readout */}
        <span className="px-2 font-bold text-lcw-navy sm:hidden">
          {computedTotalPages === 0 ? '0 / 0' : `${safePage} / ${computedTotalPages}`}
        </span>

        {/* Tablet & Desktop numbered page buttons with ellipsis */}
        <div className="hidden items-center gap-1 sm:flex">
          {pageTokens.map((token) =>
            typeof token === 'number' ? (
              <button
                key={token}
                type="button"
                disabled={disabled}
                onClick={() => goTo(token)}
                aria-label={`Page ${token}`}
                aria-current={token === safePage ? 'page' : undefined}
                className={`inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border px-2 font-bold transition-colors ${
                  token === safePage
                    ? 'border-lcw-blue bg-lcw-blue text-white shadow-sm'
                    : 'border-slate-200 bg-white text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue'
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                {token}
              </button>
            ) : (
              <span
                key={token}
                aria-hidden="true"
                className="px-1.5 font-bold text-slate-400"
              >
                &hellip;
              </span>
            ),
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={disabled || !canNext}
            onClick={() => goTo(safePage + 1)}
            aria-label="Next page"
            className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
          <button
            type="button"
            disabled={disabled || !canNext}
            onClick={() => goTo(computedTotalPages)}
            aria-label="Last page"
            title="Last page"
            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2 font-bold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue disabled:cursor-not-allowed disabled:opacity-40"
          >
            &raquo;
          </button>
        </div>
      </nav>
    </div>
  );
}

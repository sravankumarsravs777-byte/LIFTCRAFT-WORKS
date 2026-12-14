'use client';

import React from 'react';
import { SortOrder } from '@lcw/shared';

export interface TableColumnSortProps {
  label: string;
  columnKey: string;
  activeSortKey: string | null;
  sortOrder: SortOrder;
  onSort: (columnKey: string) => void;
}

export function TableColumnSort({
  label,
  columnKey,
  activeSortKey,
  sortOrder,
  onSort,
}: TableColumnSortProps) {
  const isActive = activeSortKey === columnKey;

  return (
    <button
      type="button"
      onClick={() => onSort(columnKey)}
      aria-label={`Sort by ${label}`}
      className={`inline-flex items-center gap-1 rounded px-0.5 py-0.5 transition-colors hover:text-lcw-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue ${
        isActive ? 'text-lcw-navy' : ''
      }`}
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={`text-[10px] ${isActive ? 'text-lcw-blue' : 'text-slate-400'}`}
      >
        {isActive ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}
      </span>
    </button>
  );
}

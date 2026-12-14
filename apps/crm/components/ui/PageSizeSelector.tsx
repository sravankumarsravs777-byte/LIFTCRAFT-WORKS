'use client';

import React from 'react';
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from '@lcw/shared';

export interface PageSizeSelectorProps {
  value: number;
  onChange: (nextSize: number) => void;
  options?: readonly number[];
  disabled?: boolean;
  className?: string;
}

export function PageSizeSelector({
  value = DEFAULT_PAGE_SIZE,
  onChange,
  options = PAGE_SIZE_OPTIONS,
  disabled = false,
  className = '',
}: PageSizeSelectorProps) {
  const safeValue = options.includes(value) ? value : DEFAULT_PAGE_SIZE;

  return (
    <label className={`inline-flex items-center gap-2 text-xs text-slate-600 ${className}`}>
      <span className="whitespace-nowrap font-semibold text-slate-500">Rows</span>
      <select
        aria-label="Rows per page"
        disabled={disabled}
        value={safeValue}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-lcw-navy focus:border-lcw-blue focus:outline-none focus:ring-2 focus:ring-lcw-blue/20 disabled:opacity-50"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt} / page
          </option>
        ))}
      </select>
    </label>
  );
}

'use client';

import React from 'react';
import { FilterOption } from './FilterDropdown';

export interface TableFilterField {
  key: string;
  label: string;
  type?: 'select' | 'date' | 'text';
  value: string;
  options?: FilterOption[];
  allLabel?: string;
  placeholder?: string;
}

export interface TableFiltersProps {
  fields: TableFilterField[];
  onFilterChange: (key: string, value: string) => void;
  onResetFilters?: () => void;
  className?: string;
}

export function TableFilters({
  fields,
  onFilterChange,
  onResetFilters,
  className = '',
}: TableFiltersProps) {
  const hasActive = fields.some((f) => Boolean(f.value));

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {fields.map((field) => {
        const type = field.type || 'select';
        if (type === 'date') {
          return (
            <label key={field.key} className="inline-flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500">
                {field.label}
              </span>
              <input
                type="date"
                aria-label={field.label}
                value={field.value}
                onChange={(e) => onFilterChange(field.key, e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-lcw-white px-2.5 py-1.5 text-xs font-semibold text-lcw-navy focus:border-lcw-blue focus:outline-none focus:ring-2 focus:ring-lcw-blue/20"
              />
            </label>
          );
        }

        if (type === 'text') {
          return (
            <input
              key={field.key}
              type="text"
              aria-label={field.label}
              placeholder={field.placeholder || field.label}
              value={field.value}
              onChange={(e) => onFilterChange(field.key, e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-lcw-white px-3 py-1.5 text-xs font-semibold text-lcw-navy placeholder:text-slate-400 focus:border-lcw-blue focus:outline-none focus:ring-2 focus:ring-lcw-blue/20"
            />
          );
        }

        return (
          <label key={field.key} className="inline-flex items-center gap-1.5">
            <span className="sr-only sm:not-sr-only sm:text-xs sm:font-semibold sm:text-slate-500">
              {field.label}
            </span>
            <select
              aria-label={field.label}
              value={field.value}
              onChange={(e) => onFilterChange(field.key, e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-200 bg-lcw-white px-3 py-1.5 text-xs font-semibold text-lcw-navy focus:border-lcw-blue focus:outline-none focus:ring-2 focus:ring-lcw-blue/20"
            >
              <option value="">{field.allLabel || `All ${field.label}`}</option>
              {(field.options || []).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        );
      })}

      {hasActive && onResetFilters && (
        <button
          type="button"
          onClick={onResetFilters}
          className="min-h-[38px] rounded-xl border border-slate-200 bg-[#F5F6F8] px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:border-lcw-blue hover:text-lcw-navy"
        >
          Reset Filters
        </button>
      )}
    </div>
  );
}

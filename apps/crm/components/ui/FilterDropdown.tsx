'use client';

import React from 'react';

export interface FilterOption {
  label: string;
  value: string;
}

interface FilterDropdownProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  allLabel?: string;
  className?: string;
}

export function FilterDropdown({
  label,
  value,
  onChange,
  options,
  allLabel = 'All',
  className = '',
}: FilterDropdownProps) {
  return (
    <label className={`inline-flex items-center gap-2 ${className}`}>
      {label && (
        <span className="text-xs font-semibold text-slate-500">{label}</span>
      )}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-xl border border-slate-200 bg-lcw-white px-3 py-2 text-xs font-semibold text-lcw-navy focus:border-lcw-orange focus:outline-none focus:ring-2 focus:ring-lcw-orange/20"
      >
        <option value="">{allLabel}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

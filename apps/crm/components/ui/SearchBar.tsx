'use client';

import React from 'react';
import { CrmIcon } from '../CrmIcons';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Search...',
  ariaLabel = 'Search',
  className = '',
}: SearchBarProps) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <span className="pointer-events-none absolute left-3 text-slate-400">
        <CrmIcon name="search" className="h-4 w-4" />
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full rounded-xl border border-slate-200 bg-lcw-white py-2 pl-9 pr-8 text-sm text-lcw-navy placeholder:text-slate-400 focus:border-lcw-orange focus:outline-none focus:ring-2 focus:ring-lcw-orange/20"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-lcw-navy"
        >
          <CrmIcon name="close" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

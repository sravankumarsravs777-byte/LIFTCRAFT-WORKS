'use client';

import React, { useEffect, useState } from 'react';
import { CrmIcon } from '../CrmIcons';

export interface TableSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  debounceMs?: number;
  className?: string;
}

export function TableSearch({
  value,
  onChange,
  placeholder = 'Search records...',
  ariaLabel = 'Search records',
  debounceMs = 280,
  className = '',
}: TableSearchProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (draft === value) return;
    if (debounceMs <= 0) {
      onChange(draft);
      return;
    }
    const timer = window.setTimeout(() => {
      onChange(draft);
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [draft, value, debounceMs, onChange]);

  return (
    <div className={`relative flex w-full items-center ${className}`}>
      <span className="pointer-events-none absolute left-3 text-slate-400">
        <CrmIcon name="search" className="h-4 w-4" />
      </span>
      <input
        type="search"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onChange(draft);
          } else if (e.key === 'Escape' && draft) {
            e.preventDefault();
            setDraft('');
            onChange('');
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-lcw-white py-2 pl-9 pr-8 text-sm text-lcw-navy placeholder:text-slate-400 focus:border-lcw-blue focus:outline-none focus:ring-2 focus:ring-lcw-blue/20"
      />
      {draft && (
        <button
          type="button"
          onClick={() => {
            setDraft('');
            onChange('');
          }}
          aria-label="Clear search"
          className="absolute right-2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-lcw-navy"
        >
          <CrmIcon name="close" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

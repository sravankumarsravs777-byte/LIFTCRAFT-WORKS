'use client';

import React from 'react';
import { editEnquiryMobile } from '@lcw/shared';

interface EnquiryPhoneFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
  disabled?: boolean;
}

export function EnquiryPhoneField({
  id, value, onChange, compact = false, disabled,
}: EnquiryPhoneFieldProps) {
  const international = value.startsWith('+');
  const digits = international ? value.slice(1) : value;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={compact ? 'block text-xs font-bold text-lcw-navy' : 'block text-xs font-semibold uppercase tracking-wider text-lcw-navy'}>
        Mobile Number *
      </label>
      <div className={`flex min-w-0 overflow-hidden border focus-within:border-lcw-blue focus-within:bg-lcw-white ${compact ? 'mt-1 rounded-xl border-slate-200 bg-lcw-bg' : 'mt-1.5 rounded-lg border-slate-300 bg-lcw-white'}`}>
        <select
          aria-label="Phone country code"
          value={international ? 'international' : 'india'}
          onChange={(e) => onChange(e.target.value === 'india' ? '' : '+')}
          disabled={disabled}
          className="min-h-[44px] w-[5.5rem] shrink-0 border-r border-slate-200 bg-transparent px-2 text-xs font-bold text-lcw-navy focus:outline-none"
        >
          <option value="india">IN +91</option>
          <option value="international">INTL +</option>
        </select>
        <input
          id={id}
          name="mobile"
          type="tel"
          inputMode="numeric"
          required
          autoComplete="tel"
          disabled={disabled}
          value={digits}
          onChange={(e) => {
            const next = editEnquiryMobile(e.target.value, international);
            if (next !== null) onChange(next);
          }}
          placeholder={international ? 'Country code + number' : '98765 43210'}
          aria-describedby={international ? `${id}-hint` : undefined}
          className="min-h-[44px] min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-lcw-navy placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      {international && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">Include your country code.</p>}
    </div>
  );
}

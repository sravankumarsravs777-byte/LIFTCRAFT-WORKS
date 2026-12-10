'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';

interface PasswordInputProps {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  hasError?: boolean;
  minLength?: number;
}

export function PasswordInput({
  id,
  label = 'Password',
  value,
  onChange,
  placeholder = 'Enter your password',
  autoComplete = 'current-password',
  disabled = false,
  hasError = false,
  minLength,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-[#172033]"
      >
        {label}
      </label>
      <div className="relative mt-1.5">
        <Lock
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          required
          minLength={minLength}
          disabled={disabled}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full rounded-xl border bg-[#F8FAFC] py-2.5 pl-10 pr-11 text-sm text-[#172033] placeholder:text-slate-400 transition focus:bg-white focus:outline-none focus:ring-2 ${
            hasError
              ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
              : 'border-slate-300/90 focus:border-[#2563EB] focus:ring-[#2563EB]/15'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-[#071A32] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}

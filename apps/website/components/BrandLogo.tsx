'use client';

import React, { useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  className?: string;
}

/**
 * Renders the original supplied LIFTCRAFT WORKS logo from /brand/lcw-logo.png.
 * Never redraws the logo mark; provides a clean typographic fallback only until
 * the binary logo asset is placed in public/brand/lcw-logo.png.
 */
export function BrandLogo({ variant = 'light', className = '' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  if (!imgError) {
    return (
      <span
        className={`inline-flex items-center rounded bg-lcw-white px-2.5 py-1.5 ${className}`}
      >
        <img
          src="/brand/lcw-logo.png"
          alt={LCW_BRAND.COMPANY_NAME}
          className="h-9 w-auto object-contain"
          onError={() => setImgError(true)}
        />
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span
        className={`flex h-9 w-9 items-center justify-center rounded border-2 text-xs font-extrabold tracking-tight ${
          variant === 'dark'
            ? 'border-lcw-white bg-lcw-white text-lcw-navy'
            : 'border-lcw-navy bg-lcw-navy text-lcw-white'
        }`}
      >
        {LCW_BRAND.SHORT_NAME}
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={`text-sm font-bold tracking-wider ${
            variant === 'dark' ? 'text-lcw-white' : 'text-lcw-navy'
          }`}
        >
          LIFTCRAFT
        </span>
        <span
          className={`text-[11px] font-medium tracking-[0.22em] ${
            variant === 'dark' ? 'text-lcw-blue' : 'text-lcw-navy'
          }`}
        >
          WORKS
        </span>
      </span>
    </span>
  );
}

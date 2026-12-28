'use client';

import React, { useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  symbolOnly?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Renders the original supplied LIFTCRAFT WORKS logo from centralized brand assets.
 * Never redraws, distorts, or recolours the official logo.
 */
export function BrandLogo({
  variant = 'light',
  symbolOnly = false,
  compact = false,
  className = '',
}: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  if (!imgError) {
    const src = symbolOnly ? '/brand/lcw-logo-symbol-small.webp' : '/brand/lcw-logo-horizontal-small.webp';
    const sizeClass = symbolOnly
      ? compact
        ? 'h-8 w-8 object-contain'
        : 'h-9 w-9 object-contain'
      : compact
        ? 'h-8 w-auto object-contain'
        : 'h-9 w-auto object-contain';

    return (
      <span
        className={`inline-flex items-center rounded bg-lcw-white ${
          symbolOnly ? 'p-1' : 'px-2.5 py-1.5'
        } ${className}`}
      >
        <img
          src={src}
          alt={LCW_BRAND.COMPANY_NAME}
          width={symbolOnly ? 128 : 320}
          height={symbolOnly ? 128 : 108}
          decoding="async"
          className={sizeClass}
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
      {!symbolOnly && (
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
      )}
    </span>
  );
}

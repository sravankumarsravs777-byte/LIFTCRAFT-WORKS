'use client';

import React, { useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';

interface BrandLogoProps {
  compact?: boolean;
  tone?: 'light' | 'dark';
  showBadge?: boolean;
  symbolOnly?: boolean;
}

export function BrandLogo({
  compact = false,
  tone = 'light',
  showBadge = false,
  symbolOnly = false,
}: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  if (!imgError) {
    const src = symbolOnly
      ? LCW_BRAND.ASSETS.SYMBOL_LOGO
      : LCW_BRAND.ASSETS.HORIZONTAL_LOGO;
    const imgSizeClass = symbolOnly
      ? compact
        ? 'h-7 w-7 object-contain'
        : 'h-8 w-8 object-contain'
      : compact
        ? 'h-7 w-auto object-contain'
        : 'h-9 w-auto object-contain';

    return (
      <span className="inline-flex items-center gap-2.5">
        <span
          className={
            tone === 'dark' || symbolOnly
              ? `inline-flex items-center rounded-lg bg-lcw-white shadow-sm ${
                  symbolOnly ? 'p-1' : 'px-2.5 py-1'
                }`
              : 'inline-flex items-center'
          }
        >
          <img
            src={src}
            alt={LCW_BRAND.COMPANY_NAME}
            className={imgSizeClass}
            onError={() => setImgError(true)}
          />
        </span>
        {showBadge && !symbolOnly && (
          <span className="hidden border-l border-slate-200 pl-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-lcw-blue sm:inline-block">
            CRM Workspace
          </span>
        )}
      </span>
    );
  }

  const titleColor = tone === 'dark' ? 'text-lcw-white' : 'text-lcw-navy';

  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-lcw-navy/15 bg-lcw-light text-xs font-extrabold text-lcw-navy">
        {LCW_BRAND.SHORT_NAME}
      </span>
      {!symbolOnly && (
        <span className="flex flex-col leading-none">
          <span className={`text-xs font-extrabold tracking-wider ${titleColor}`}>
            LIFTCRAFT
          </span>
          <span className="mt-0.5 text-[10px] font-semibold tracking-[0.18em] text-lcw-blue">
            WORKS CRM
          </span>
        </span>
      )}
    </span>
  );
}

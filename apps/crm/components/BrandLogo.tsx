'use client';

import React, { useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';

interface BrandLogoProps {
  compact?: boolean;
  tone?: 'light' | 'dark';
  showBadge?: boolean;
}

export function BrandLogo({
  compact = false,
  tone = 'light',
  showBadge = false,
}: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  if (!imgError) {
    return (
      <span className="inline-flex items-center gap-2.5">
        <span
          className={
            tone === 'dark'
              ? 'inline-flex items-center rounded-lg bg-lcw-white px-2.5 py-1 shadow-sm'
              : 'inline-flex items-center'
          }
        >
          <img
            src="/brand/lcw-logo.png"
            alt={LCW_BRAND.COMPANY_NAME}
            className={compact ? 'h-7 w-auto object-contain' : 'h-9 w-auto object-contain'}
            onError={() => setImgError(true)}
          />
        </span>
        {showBadge && (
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
      <span className="flex flex-col leading-none">
        <span className={`text-xs font-extrabold tracking-wider ${titleColor}`}>
          LIFTCRAFT
        </span>
        <span className="mt-0.5 text-[10px] font-semibold tracking-[0.18em] text-lcw-blue">
          WORKS CRM
        </span>
      </span>
    </span>
  );
}

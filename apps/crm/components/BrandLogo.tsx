'use client';

import React, { useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  const [imgError, setImgError] = useState(false);

  if (!imgError) {
    return (
      <span className="inline-flex items-center rounded bg-lcw-white px-2 py-1">
        <img
          src="/brand/lcw-logo.png"
          alt={LCW_BRAND.COMPANY_NAME}
          className={compact ? 'h-7 w-auto' : 'h-9 w-auto'}
          onError={() => setImgError(true)}
        />
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded border border-lcw-white bg-lcw-white text-xs font-extrabold text-lcw-navy">
        {LCW_BRAND.SHORT_NAME}
      </span>
      <span className="flex flex-col leading-none">
        <span className="text-xs font-bold tracking-wider text-lcw-white">
          LIFTCRAFT
        </span>
        <span className="text-[10px] font-medium tracking-[0.2em] text-lcw-blue">
          WORKS CRM
        </span>
      </span>
    </span>
  );
}

'use client';

import React, { useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';

interface BrandHeaderProps {
  compact?: boolean;
}

export function BrandHeader({ compact = false }: BrandHeaderProps) {
  const [logoSrc, setLogoSrc] = useState<'/images/lcw-logo.png' | '/brand/lcw-logo.png' | null>(
    '/images/lcw-logo.png',
  );

  return (
    <div className={`flex flex-col ${compact ? 'items-center text-center' : 'items-start'}`}>
      <div className="flex items-center gap-3">
        {logoSrc ? (
          <img
            src={logoSrc}
            alt={LCW_BRAND.COMPANY_NAME}
            onError={() =>
              setLogoSrc((prev) =>
                prev === '/images/lcw-logo.png' ? '/brand/lcw-logo.png' : null,
              )
            }
            className={compact ? 'h-10 w-auto object-contain' : 'h-12 w-auto object-contain'}
          />
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#071A32] text-sm font-extrabold text-white shadow-sm">
              {LCW_BRAND.SHORT_NAME}
            </span>
            <span className="text-xl font-extrabold tracking-tight text-[#071A32]">
              {LCW_BRAND.COMPANY_NAME}
            </span>
          </div>
        )}
      </div>

      <div
        className={`mt-2.5 flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#102641] ${
          compact ? 'justify-center' : ''
        }`}
      >
        <span>Elevators</span>
        <span className="h-3 w-0.5 rounded-full bg-[#FF8A00]" aria-hidden="true" />
        <span>Security</span>
        <span className="h-3 w-0.5 rounded-full bg-[#FF8A00]" aria-hidden="true" />
        <span>Electrical</span>
      </div>
    </div>
  );
}

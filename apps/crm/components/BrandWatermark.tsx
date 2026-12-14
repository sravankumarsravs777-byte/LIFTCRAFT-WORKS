import React from 'react';
import { LCW_BRAND } from '@lcw/shared';

type WatermarkPosition = 'top-right' | 'bottom-right' | 'bottom-left' | 'center';
type WatermarkSize = 'sm' | 'md' | 'lg';

interface BrandWatermarkProps {
  variant?: 'symbol' | 'horizontal';
  opacity?: number;
  position?: WatermarkPosition;
  size?: WatermarkSize;
  className?: string;
}

const POSITION_CLASSES: Record<WatermarkPosition, string> = {
  'top-right': '-right-8 -top-8 sm:right-6 sm:top-6',
  'bottom-right': '-bottom-8 -right-8 sm:bottom-6 sm:right-8',
  'bottom-left': '-bottom-8 -left-8 sm:bottom-6 sm:left-8',
  center: 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
};

const SIZE_CLASSES: Record<'symbol' | 'horizontal', Record<WatermarkSize, string>> = {
  symbol: {
    sm: 'h-32 w-32 sm:h-40 sm:w-40',
    md: 'h-48 w-48 sm:h-64 sm:w-64',
    lg: 'h-60 w-60 sm:h-72 sm:w-72',
  },
  horizontal: {
    sm: 'h-14 w-auto sm:h-16',
    md: 'h-20 w-auto sm:h-28',
    lg: 'h-28 w-auto sm:h-36',
  },
};

/**
 * Reusable non-blocking LCW watermark for CRM dashboard, reports, login, and print views.
 */
export function BrandWatermark({
  variant = 'symbol',
  opacity = LCW_BRAND.WATERMARK_OPACITY.CRM_DASHBOARD,
  position = 'bottom-right',
  size = 'lg',
  className = '',
}: BrandWatermarkProps) {
  const safeOpacity = Math.min(Math.max(opacity, 0.02), 0.1);
  const src =
    variant === 'symbol'
      ? LCW_BRAND.ASSETS.SYMBOL_LOGO
      : LCW_BRAND.ASSETS.HORIZONTAL_LOGO;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute z-0 ${POSITION_CLASSES[position]} ${className}`}
      style={{ opacity: safeOpacity }}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className={`${SIZE_CLASSES[variant][size]} object-contain`}
      />
    </div>
  );
}

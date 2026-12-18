import React from 'react';
import { LCW_BRAND } from '@lcw/shared';

type WatermarkPosition =
  | 'top-right'
  | 'bottom-right'
  | 'bottom-left'
  | 'center';

type WatermarkSize = 'sm' | 'md' | 'lg';

interface BrandWatermarkProps {
  variant?: 'symbol' | 'horizontal';
  opacity?: number;
  position?: WatermarkPosition;
  size?: WatermarkSize;
  className?: string;
}

const POSITION_CLASSES: Record<WatermarkPosition, string> = {
  'top-right': '-right-10 -top-10 sm:right-6 sm:top-6',
  'bottom-right': '-bottom-10 -right-10 sm:bottom-6 sm:right-8',
  'bottom-left': '-bottom-10 -left-10 sm:bottom-6 sm:left-8',
  center: 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
};

const SIZE_CLASSES: Record<'symbol' | 'horizontal', Record<WatermarkSize, string>> = {
  symbol: {
    sm: 'h-32 w-32 sm:h-40 sm:w-40',
    md: 'h-48 w-48 sm:h-64 sm:w-64',
    lg: 'h-64 w-64 sm:h-80 sm:w-80',
  },
  horizontal: {
    sm: 'h-14 w-auto sm:h-16',
    md: 'h-20 w-auto sm:h-28',
    lg: 'h-28 w-auto sm:h-36',
  },
};

/**
 * Subtle transparent background watermark using the untouched official LCW logo asset.
 * Non-interactive (pointer-events-none) and opacity-controlled via CSS so text contrast stays clean.
 */
export function BrandWatermark({
  variant = 'symbol',
  opacity = LCW_BRAND.WATERMARK_OPACITY.WEBSITE,
  position = 'bottom-right',
  size = 'md',
  className = '',
}: BrandWatermarkProps) {
  const safeOpacity = Math.min(Math.max(opacity, 0.02), 0.1);
  const isSymbol = variant === 'symbol';
  const avifSrc = isSymbol
    ? '/brand/lcw-logo-symbol.avif'
    : '/brand/lcw-logo-horizontal-sm.avif';
  const webpSrc = isSymbol
    ? '/brand/lcw-logo-symbol.webp'
    : '/brand/lcw-logo-horizontal-sm.webp';
  const src = isSymbol
    ? LCW_BRAND.ASSETS.SYMBOL_LOGO
    : '/brand/lcw-logo-horizontal-sm.png';
  const width = isSymbol ? 320 : 320;
  const height = isSymbol ? 320 : 108;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute z-0 ${POSITION_CLASSES[position]} ${className}`}
      style={{ opacity: safeOpacity }}
    >
      <picture>
        <source type="image/avif" srcSet={avifSrc} />
        <source type="image/webp" srcSet={webpSrc} />
        <img
          src={src}
          alt=""
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          className={`${SIZE_CLASSES[variant][size]} object-contain`}
        />
      </picture>
    </div>
  );
}

import React from 'react';
import { LCW_BRAND } from '@lcw/shared';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  symbolOnly?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Renders the original supplied LIFTCRAFT WORKS logo from centralized brand assets
 * with explicit dimensions and modern AVIF/WebP sources to prevent layout shift.
 */
export function BrandLogo({
  symbolOnly = false,
  compact = false,
  className = '',
}: BrandLogoProps) {
  const width = symbolOnly ? (compact ? 32 : 36) : compact ? 95 : 107;
  const height = compact ? 32 : 36;
  const sizeClass = symbolOnly
    ? compact
      ? 'h-8 w-8 object-contain'
      : 'h-9 w-9 object-contain'
    : compact
      ? 'h-8 w-[95px] object-contain'
      : 'h-9 w-[107px] object-contain';

  const avifSrc = symbolOnly
    ? '/brand/lcw-logo-symbol.avif'
    : '/brand/lcw-logo-horizontal-sm.avif';
  const webpSrc = symbolOnly
    ? '/brand/lcw-logo-symbol.webp'
    : '/brand/lcw-logo-horizontal-sm.webp';
  const fallbackSrc = symbolOnly
    ? LCW_BRAND.ASSETS.SYMBOL_LOGO
    : '/brand/lcw-logo-horizontal-sm.png';

  return (
    <span
      className={`inline-flex items-center rounded bg-lcw-white ${
        symbolOnly ? 'p-1' : 'px-2.5 py-1.5'
      } ${className}`}
    >
      <picture>
        <source type="image/avif" srcSet={avifSrc} />
        <source type="image/webp" srcSet={webpSrc} />
        <img
          src={fallbackSrc}
          alt={LCW_BRAND.COMPANY_NAME}
          width={width}
          height={height}
          decoding="async"
          fetchPriority="low"
          className={sizeClass}
        />
      </picture>
    </span>
  );
}

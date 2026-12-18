'use client';

import React, { useEffect, useState } from 'react';
import { LCW_BRAND } from '@lcw/shared';

export type LoaderSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
export type LoaderBackgroundMode =
  | 'transparent'
  | 'white'
  | 'light-grey'
  | 'navy'
  | 'dark';
export type LoaderDisplayMode = 'inline' | 'fullscreen';

export interface LcwLoaderProps {
  size?: LoaderSize;
  speed?: number;
  backgroundMode?: LoaderBackgroundMode;
  mode?: LoaderDisplayMode;
  message?: string;
  reducedMotion?: boolean;
  className?: string;
  lazy?: boolean;
}

const SIZE_WIDTH_MAP: Record<Exclude<LoaderSize, number>, number> = {
  xs: 112,
  sm: 156,
  md: 210,
  lg: 268,
  xl: 320,
};

function resolveWidthPx(size: LoaderSize): number {
  return typeof size === 'number' ? Math.max(72, size) : SIZE_WIDTH_MAP[size];
}

function getContainerBgClass(backgroundMode: LoaderBackgroundMode): string {
  switch (backgroundMode) {
    case 'white':
      return 'bg-white text-[#071A32]';
    case 'light-grey':
      return 'bg-[#F5F6F8] text-[#071A32]';
    case 'navy':
      return 'bg-[#071A32] text-white';
    case 'dark':
      return 'bg-[#0B1424] text-white';
    case 'transparent':
    default:
      return 'bg-transparent text-inherit';
  }
}

function usePrefersReducedMotion(explicit?: boolean): boolean {
  const [prefers, setPrefers] = useState(Boolean(explicit));

  useEffect(() => {
    if (explicit !== undefined) {
      setPrefers(explicit);
      return;
    }
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefers(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefers(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [explicit]);

  return prefers;
}

/**
 * Primary reusable transparent animated LIFTCRAFT WORKS logo loader.
 * Uses true-alpha animated WebP with automatic GIF & static PNG fallbacks
 * and respects prefers-reduced-motion.
 */
export function LCWLogoLoader({
  size = 'md',
  speed = 1,
  backgroundMode = 'transparent',
  mode = 'inline',
  message,
  reducedMotion,
  className = '',
  lazy = false,
}: LcwLoaderProps) {
  const isReduced = usePrefersReducedMotion(reducedMotion);
  const [fallbackLevel, setFallbackLevel] = useState<'webp' | 'gif' | 'static'>('webp');

  const widthPx = resolveWidthPx(size);
  const isDarkBg = backgroundMode === 'navy' || backgroundMode === 'dark';

  // Keep reserved aspect ratio matching 560x231 animated canvas (prevents layout shift)
  const heightPx = Math.round((widthPx * 231) / 560);
  const effectiveSrc = isReduced
    ? isDarkBg
      ? '/brand/lcw-logo-static-on-dark.png'
      : '/brand/lcw-logo-static.png'
    : fallbackLevel === 'webp'
      ? isDarkBg
        ? '/brand/lcw-logo-loader-on-dark.webp'
        : '/brand/lcw-logo-loader.webp'
      : fallbackLevel === 'gif'
        ? '/brand/lcw-logo-loader.gif'
        : isDarkBg
          ? '/brand/lcw-logo-static-on-dark.png'
          : '/brand/lcw-logo-static.png';

  const core = (
    <div
      role="status"
      aria-live="polite"
      aria-label={message || `${LCW_BRAND.COMPANY_NAME} loading`}
      className={`inline-flex flex-col items-center justify-center gap-2 select-none ${
        mode === 'inline' ? getContainerBgClass(backgroundMode) : ''
      } ${className}`}
    >
      <div
        style={{ width: widthPx, height: heightPx }}
        className="relative flex items-center justify-center overflow-hidden bg-transparent"
      >
        <img
          src={effectiveSrc}
          alt={LCW_BRAND.COMPANY_NAME}
          width={widthPx}
          height={heightPx}
          loading={lazy ? 'lazy' : 'eager'}
          decoding="async"
          onError={() => {
            setFallbackLevel((prev) =>
              prev === 'webp' ? 'gif' : prev === 'gif' ? 'static' : 'static',
            );
          }}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            animationDuration: speed !== 1 ? `${(5.4 / Math.max(0.25, speed)).toFixed(2)}s` : undefined,
          }}
          className="block bg-transparent"
        />
      </div>
      {message && (
        <p
          className={`max-w-xs text-center text-xs font-medium tracking-wide ${
            isDarkBg ? 'text-slate-200' : 'text-slate-600'
          }`}
        >
          {message}
        </p>
      )}
    </div>
  );

  if (mode === 'fullscreen') {
    const overlayBg =
      backgroundMode === 'navy'
        ? 'bg-[#071A32]/95'
        : backgroundMode === 'dark'
          ? 'bg-[#0B1424]/95'
          : backgroundMode === 'light-grey'
            ? 'bg-[#F5F6F8]/95'
            : backgroundMode === 'white'
              ? 'bg-white/95'
              : 'bg-white/85 backdrop-blur-sm';

    return (
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center px-6 ${overlayBg}`}
      >
        {core}
      </div>
    );
  }

  return core;
}

/**
 * Full-screen or container-level splash overlay that never blocks user input
 * once dismissed or when used softly during app bootstrap.
 */
export function LCWSplashLoader({
  backgroundMode = 'white',
  message = 'Preparing LIFTCRAFT WORKS...',
  size = 'lg',
  reducedMotion,
}: Omit<LcwLoaderProps, 'mode'>) {
  return (
    <LCWLogoLoader
      mode="fullscreen"
      size={size}
      backgroundMode={backgroundMode}
      message={message}
      reducedMotion={reducedMotion}
    />
  );
}

/** Route / section loader with generous breathing room and zero layout shift. */
export function LCWPageLoader({
  message = 'Loading content...',
  backgroundMode = 'transparent',
  size = 'md',
  className = '',
  reducedMotion,
}: Omit<LcwLoaderProps, 'mode'>) {
  return (
    <div
      className={`flex min-h-[260px] w-full items-center justify-center rounded-2xl px-4 py-10 ${getContainerBgClass(
        backgroundMode,
      )} ${className}`}
    >
      <LCWLogoLoader
        size={size}
        backgroundMode={backgroundMode}
        message={message}
        reducedMotion={reducedMotion}
      />
    </div>
  );
}

/** Compact non-blocking inline loader for forms, buttons, and small panels. */
export function LCWInlineLoader({
  message = 'Processing...',
  backgroundMode = 'transparent',
  size = 'xs',
  className = '',
  reducedMotion,
}: Omit<LcwLoaderProps, 'mode'>) {
  const isReduced = usePrefersReducedMotion(reducedMotion);
  const isDarkBg = backgroundMode === 'navy' || backgroundMode === 'dark';
  const imgW = typeof size === 'number' ? Math.max(24, size) : size === 'xs' ? 74 : 96;
  const imgH = Math.round((imgW * 288) / 851);

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
    >
      <picture>
        <source
          type="image/webp"
          srcSet={
            isDarkBg
              ? '/brand/lcw-logo-static-on-dark.webp'
              : '/brand/lcw-logo-static.webp'
          }
        />
        <img
          src={
            isDarkBg
              ? '/brand/lcw-logo-static-on-dark.png'
              : '/brand/lcw-logo-static.png'
          }
          alt={LCW_BRAND.COMPANY_NAME}
          width={imgW}
          height={imgH}
          decoding="async"
          className={`block shrink-0 object-contain ${
            isReduced ? '' : 'animate-pulse'
          }`}
        />
      </picture>
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        <span
          className={`h-1.5 w-1.5 rounded-full bg-[#1E95D0] ${
            isReduced ? '' : 'animate-bounce'
          }`}
        />
        <span
          style={isReduced ? undefined : { animationDelay: '150ms' }}
          className={`h-1.5 w-1.5 rounded-full ${
            isDarkBg ? 'bg-white' : 'bg-[#071A32]'
          } ${isReduced ? '' : 'animate-bounce'}`}
        />
        <span
          style={isReduced ? undefined : { animationDelay: '300ms' }}
          className={`h-1.5 w-1.5 rounded-full bg-[#1E95D0] ${
            isReduced ? '' : 'animate-bounce'
          }`}
        />
      </span>
      {message && (
        <span
          className={`text-xs font-semibold ${
            isDarkBg ? 'text-slate-100' : 'text-[#071A32]'
          }`}
        >
          {message}
        </span>
      )}
    </span>
  );
}

/** Compact background sync indicator for live API / data refresh status. */
export function LCWSyncLoader({
  message = 'Syncing...',
  backgroundMode = 'transparent',
  className = '',
  reducedMotion,
}: Omit<LcwLoaderProps, 'mode' | 'size'>) {
  return (
    <LCWInlineLoader
      size="xs"
      message={message}
      backgroundMode={backgroundMode}
      className={`rounded-full border border-[#1E95D0]/25 bg-[#1E95D0]/10 px-3 py-1 ${className}`}
      reducedMotion={reducedMotion}
    />
  );
}

import React from 'react';

interface LocalImageMeta {
  widths: readonly number[];
  width: number;
  height: number;
}

const LOCAL_RESPONSIVE_IMAGES: Record<string, LocalImageMeta> = {
  '/images/hero-elevator.jpg': {
    widths: [640, 1024, 1376],
    width: 1376,
    height: 768,
  },
  '/images/svc-passenger.jpg': {
    widths: [400, 800, 1200],
    width: 1200,
    height: 896,
  },
  '/images/svc-home.jpg': {
    widths: [400, 800, 1200],
    width: 1200,
    height: 896,
  },
  '/images/svc-hospital.jpg': {
    widths: [400, 800, 1200],
    width: 1200,
    height: 896,
  },
  '/images/svc-goods.jpg': {
    widths: [400, 800, 1200],
    width: 1200,
    height: 896,
  },
  '/images/svc-cctv.jpg': {
    widths: [400, 800, 1200],
    width: 1200,
    height: 896,
  },
  '/images/svc-electrical.jpg': {
    widths: [400, 800, 1200],
    width: 1200,
    height: 896,
  },
};

export function getResponsiveImageSources(src: string): {
  avifSrcSet: string;
  webpSrcSet: string;
  width: number;
  height: number;
} | null {
  const meta = LOCAL_RESPONSIVE_IMAGES[src];
  if (!meta) return null;
  const base = src.replace(/\.jpg$/, '');
  return {
    avifSrcSet: meta.widths.map((w) => `${base}-${w}w.avif ${w}w`).join(', '),
    webpSrcSet: meta.widths.map((w) => `${base}-${w}w.webp ${w}w`).join(', '),
    width: meta.width,
    height: meta.height,
  };
}

interface ResponsivePictureProps {
  src: string;
  alt: string;
  sizes?: string;
  width?: number;
  height?: number;
  priority?: boolean;
  loading?: 'eager' | 'lazy';
  decoding?: 'sync' | 'async' | 'auto';
  fetchPriority?: 'high' | 'low' | 'auto';
  className?: string;
  pictureClassName?: string;
  style?: React.CSSProperties;
}

/**
 * Renders responsive AVIF/WebP <picture> sources for static local assets
 * with explicit intrinsic dimensions and safe fallback for external CMS URLs.
 */
export function ResponsivePicture({
  src,
  alt,
  sizes = '100vw',
  width,
  height,
  priority = false,
  loading,
  decoding = 'async',
  fetchPriority,
  className,
  pictureClassName,
  style,
}: ResponsivePictureProps) {
  const responsive = getResponsiveImageSources(src);
  const resolvedWidth = width ?? responsive?.width;
  const resolvedHeight = height ?? responsive?.height;
  const resolvedLoading = priority ? 'eager' : (loading ?? 'lazy');
  const resolvedFetchPriority = priority ? 'high' : fetchPriority;

  if (!responsive) {
    return (
      <img
        src={src}
        alt={alt}
        width={resolvedWidth}
        height={resolvedHeight}
        loading={resolvedLoading}
        decoding={decoding}
        fetchPriority={resolvedFetchPriority}
        className={className}
        style={style}
      />
    );
  }

  return (
    <picture className={pictureClassName}>
      <source type="image/avif" srcSet={responsive.avifSrcSet} sizes={sizes} />
      <source type="image/webp" srcSet={responsive.webpSrcSet} sizes={sizes} />
      <img
        src={src}
        alt={alt}
        width={resolvedWidth}
        height={resolvedHeight}
        loading={resolvedLoading}
        decoding={decoding}
        fetchPriority={resolvedFetchPriority}
        className={className}
        style={style}
      />
    </picture>
  );
}

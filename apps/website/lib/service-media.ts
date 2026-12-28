import generatedSlides from './service-slides.json';

const slides = generatedSlides as Record<string, string[]>;

/** CMS overrides take precedence; static slides are local assets, never an API poll. */
export function getServiceImages(slug: string, fallback: string, cmsImage?: string): string[] {
  const items = [cmsImage, ...(slides[slug] || [])].filter((item): item is string => Boolean(item));
  return [...new Set(items.length ? items : [fallback])];
}

export const featuredServiceSlugs = [
  'passenger-elevators', 'home-elevators', 'hospital-elevators',
  'goods-elevators', 'cctv-security', 'electrical-services',
] as const;

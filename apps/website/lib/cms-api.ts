import { BlogCategory, BusinessDivision, TestimonialCategory, safeCmsUrl } from '@lcw/shared';
import { resolveWebsiteApiBaseUrl, resolveWebsiteApiOrigin } from './api-base';

const API_BASE = resolveWebsiteApiBaseUrl();

const API_ORIGIN = resolveWebsiteApiOrigin();

export function resolveCmsMediaUrl(url?: string): string | undefined {
  url = safeCmsUrl(url);
  if (!url) return undefined;
  if (url.startsWith('/api/')) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
}

export interface PublicWebsiteSection {
  key: string;
  type: string;
  heading?: string;
  subheading?: string;
  body?: string;
  ctaLabel?: string;
  ctaHref?: string;
  mediaUrl?: string;
  videoUrl?: string;
  mediaAlt?: string;
  items?: Array<{ label: string; value?: string; href?: string; description?: string }>;
}

export interface PublicWebsitePage {
  slug: string;
  title: string;
  pageType: string;
  sections: PublicWebsiteSection[];
  publishedAt?: string;
  updatedAt?: string;
}

export interface PublicPortfolioProject {
  projectCode: string;
  title: string;
  slug: string;
  category: BusinessDivision;
  description: string;
  location: string;
  completionDate?: string;
  coverImageUrl?: string;
  galleryItems: Array<{ url: string; caption: string; sortOrder: number }>;
  videoItems: Array<{ url: string; thumbnailUrl?: string; caption: string }>;
  beforeAfterPairs: Array<{ label: string; beforeUrl: string; afterUrl: string }>;
  seoTitle?: string;
  metaDescription?: string;
  featured: boolean;
  publishedAt?: string;
}

export interface PublicTestimonial {
  testimonialCode: string;
  category: TestimonialCategory;
  customerDisplayName: string;
  serviceCategory: string;
  projectReference?: string;
  projectLocation?: string;
  quote: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  photoUrl?: string;
  captionsVtt?: string;
  featured: boolean;
  publishedAt?: string;
}

export interface PublicBlogTocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface PublicBlogCategory {
  _id: string;
  slug: string;
  name: string;
  enumKey?: BlogCategory;
  description?: string;
}

export interface PublicBlogPost {
  postCode: string;
  title: string;
  slug: string;
  category: BlogCategory;
  categorySlug?: string;
  excerpt: string;
  contentHtml?: string;
  coverImageUrl?: string;
  coverAlt?: string;
  coverCaption?: string;
  coverCredit?: string;
  coverFocalPoint?: { x: number; y: number };
  authorName: string;
  authorRoleTitle?: string;
  authorAvatarUrl?: string;
  tags: string[];
  relatedServiceSlugs?: string[];
  downloadableResources?: Array<{ label: string; url: string }>;
  tocItems?: PublicBlogTocItem[];
  wordCount?: number;
  readingTimeMinutes?: number;
  featured?: boolean;
  seoTitle?: string;
  metaDescription?: string;
  canonicalUrl?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  noIndex?: boolean;
  includeInSitemap?: boolean;
  publishedAt?: string;
  updatedAt?: string;
}

export interface PublicBlogDetail {
  post: PublicBlogPost;
  related: PublicBlogPost[];
}

export interface PublicSeoSetting {
  routePath: string;
  seoTitle: string;
  metaDescription: string;
  canonicalUrl?: string;
  ogImageUrl?: string;
  socialDescription?: string;
  noIndex: boolean;
  includeInSitemap: boolean;
  updatedAt?: string;
}

// Coalesce only concurrent requests. A later page entry or explicit Load/Refresh
// must read the current published CMS state, including updates and deletions.
const publicCmsInFlight = new Map<string, Promise<unknown>>();

async function requestPublicCms(path: string): Promise<unknown> {
  const controller = new AbortController();
  // Published media can require a cold-start database read. One bounded request,
  // not retry/polling, gives the public page a chance to distinguish empty from offline.
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...(typeof window !== 'undefined' ? { cache: 'no-store' as RequestCache } : {}),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Public CMS request failed');
    const json = await response.json();
    if (!json?.success || json.data === undefined) throw new Error('Invalid CMS response');
    return json.data;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPublicCms<T>(path: string, fallback: T): Promise<T> {
  try {
    if (typeof window === 'undefined') return (await requestPublicCms(path)) as T;
    let pending = publicCmsInFlight.get(path);
    if (!pending) {
      pending = requestPublicCms(path)
        .finally(() => publicCmsInFlight.delete(path));
      publicCmsInFlight.set(path, pending);
    }
    return (await pending) as T;
  } catch {
    return fallback;
  }
}

export async function getPublishedWebsitePage(
  slug: string,
): Promise<PublicWebsitePage | null> {
  return fetchPublicCms<PublicWebsitePage | null>(
    `/public/cms/pages/${encodeURIComponent(slug)}`,
    null,
  );
}

export async function getPublishedPortfolio(
  category?: BusinessDivision,
  limit?: number,
): Promise<PublicPortfolioProject[]> {
  return (await readPublishedPortfolio(category, limit)) ?? [];
}

/** null means unavailable, [] means the CMS has no published projects. */
export async function readPublishedPortfolio(
  category?: BusinessDivision,
  limit?: number,
): Promise<PublicPortfolioProject[] | null> {
  const params = [category ? `category=${encodeURIComponent(category)}` : '', limit ? `limit=${encodeURIComponent(String(limit))}` : ''].filter(Boolean);
  const qs = params.length ? `?${params.join('&')}` : '';
  const result = await fetchPublicCms<PublicPortfolioProject[] | null>(
    `/public/cms/portfolio${qs}`,
    null,
  );
  return Array.isArray(result) ? result : null;
}

export async function getPublishedTestimonials(
  category?: TestimonialCategory,
  limit?: number,
): Promise<PublicTestimonial[]> {
  return (await readPublishedTestimonials(category, limit)) ?? [];
}

/** Only the public, consent-approved CMS projection is read. */
export async function readPublishedTestimonials(
  category?: TestimonialCategory,
  limit?: number,
): Promise<PublicTestimonial[] | null> {
  const params = [category ? `category=${encodeURIComponent(category)}` : '', limit ? `limit=${encodeURIComponent(String(limit))}` : ''].filter(Boolean);
  const qs = params.length ? `?${params.join('&')}` : '';
  const result = await fetchPublicCms<PublicTestimonial[] | null>(
    `/public/cms/testimonials${qs}`,
    null,
  );
  return Array.isArray(result) ? result : null;
}

export async function getPublishedBlogCategories(): Promise<
  PublicBlogCategory[]
> {
  return fetchPublicCms<PublicBlogCategory[]>(
    '/public/cms/blog-categories',
    [],
  );
}

export async function getPublishedBlogPosts(
  category?: BlogCategory | string,
): Promise<PublicBlogPost[]> {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return fetchPublicCms<PublicBlogPost[]>(`/public/cms/blog${qs}`, []);
}

export async function getPublishedBlogPost(
  slug: string,
): Promise<PublicBlogDetail | null> {
  return fetchPublicCms<PublicBlogDetail | null>(
    `/public/cms/blog/${encodeURIComponent(slug)}`,
    null,
  );
}

export async function getPublishedSeoSettings(): Promise<PublicSeoSetting[]> {
  return fetchPublicCms<PublicSeoSetting[]>('/public/cms/seo', []);
}

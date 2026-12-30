import type { MetadataRoute } from 'next';
import { GUIDE_ROUTES } from '../lib/buyer-guides';
import { BLOG_CATEGORIES } from '../lib/blog-categories';
import { getPublishedBlogPosts, getPublishedSeoSettings } from '../lib/cms-api';
import { LCW_CONTACT } from '../lib/contact-config';
import { REGIONAL_ROUTES } from '../lib/regional-seo';
import { SERVICE_PAGES } from '../lib/services-data';

export const dynamic = 'force-static';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = LCW_CONTACT.website;
  const [blogPosts, seoSettings] = await Promise.all([
    getPublishedBlogPosts(),
    getPublishedSeoSettings(),
  ]);
  const excludedRoutes = new Set(
    seoSettings
      .filter((s) => s.noIndex || s.includeInSitemap === false)
      .map((s) => s.routePath),
  );
  // Only indexable page URLs, not duplicate aliases or in-page project anchors.
  // Omit lastModified for static pages without a reliable content update date.
  const routes = [
    '/', '/about', '/services', '/products', '/projects', '/testimonials',
    '/testimonials/lifts', '/testimonials/cctv', '/testimonials/electrical',
    '/blog', ...BLOG_CATEGORIES.map((c) => `/blog/category/${c.slug}`),
    '/amc-services', '/quote', '/contact', '/privacy-policy', '/terms-and-conditions',
    ...REGIONAL_ROUTES,
    ...GUIDE_ROUTES,
    ...SERVICE_PAGES.map((svc) => `/services/${svc.slug}`),
  ];
  const entries = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const route of routes) {
    if (excludedRoutes.has(route)) continue;
    const url = route === '/' ? baseUrl + '/' : baseUrl + route;
    entries.set(url, { url });
  }
  for (const post of blogPosts) {
    const route = `/blog/${post.slug}`;
    if (post.slug === 'read' || post.noIndex || post.includeInSitemap === false || excludedRoutes.has(route)) continue;
    const url = baseUrl + route;
    if (post.canonicalUrl && post.canonicalUrl.replace(/\/+$/, '') !== url) continue;
    const timestamp = post.updatedAt || post.publishedAt;
    const lastModified = timestamp ? new Date(timestamp) : undefined;
    entries.set(url, {
      url,
      ...(lastModified && Number.isFinite(lastModified.getTime()) ? { lastModified } : {}),
    });
  }
  return Array.from(entries.values());
}

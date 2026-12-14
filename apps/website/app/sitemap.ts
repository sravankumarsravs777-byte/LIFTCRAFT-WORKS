import type { MetadataRoute } from 'next';
import { BLOG_CATEGORIES } from '../lib/blog-categories';
import {
  getPublishedBlogPosts,
  getPublishedPortfolio,
  getPublishedSeoSettings,
} from '../lib/cms-api';
import { LCW_CONTACT } from '../lib/contact-config';
import { SERVICE_PAGES } from '../lib/services-data';

export const dynamic = 'force-static';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = LCW_CONTACT.website;
  const now = new Date();

  const [blogPosts, portfolioProjects, seoSettings] = await Promise.all([
    getPublishedBlogPosts(),
    getPublishedPortfolio(),
    getPublishedSeoSettings(),
  ]);

  const excludedRoutes = new Set(
    seoSettings
      .filter((s) => s.noIndex || s.includeInSitemap === false)
      .map((s) => s.routePath),
  );

  const staticRoutes = [
    '',
    '/about',
    '/about-us',
    '/services',
    '/products',
    '/projects',
    '/testimonials',
    '/testimonials/lifts',
    '/testimonials/cctv',
    '/testimonials/electrical',
    '/blog',
    ...BLOG_CATEGORIES.map((c) => `/blog/category/${c.slug}`),
    '/amc-services',
    '/quote',
    '/contact',
    '/privacy-policy',
    '/terms-and-conditions',
  ].filter((route) => !excludedRoutes.has(route || '/'));

  const staticEntries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
    changeFrequency: route === '' || route === '/blog' ? 'weekly' : 'monthly',
    priority: route === '' ? 1 : route === '/about' ? 0.9 : 0.8,
  }));

  const serviceEntries: MetadataRoute.Sitemap = SERVICE_PAGES.filter(
    (svc) => !excludedRoutes.has(`/services/${svc.slug}`),
  ).map((svc) => ({
    url: `${baseUrl}/services/${svc.slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  const blogEntries: MetadataRoute.Sitemap = blogPosts
    .filter(
      (post) =>
        !post.noIndex &&
        post.includeInSitemap !== false &&
        !excludedRoutes.has(`/blog/${post.slug}`),
    )
    .map((post) => ({
      url: `${baseUrl}/blog/${post.slug}`,
      lastModified: post.updatedAt
        ? new Date(post.updatedAt)
        : post.publishedAt
          ? new Date(post.publishedAt)
          : now,
      changeFrequency: 'weekly',
      priority: 0.75,
    }));

  const portfolioEntries: MetadataRoute.Sitemap = portfolioProjects.map((p) => ({
    url: `${baseUrl}/projects#${p.projectCode}`,
    lastModified: p.publishedAt ? new Date(p.publishedAt) : now,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));

  return [...staticEntries, ...serviceEntries, ...blogEntries, ...portfolioEntries];
}

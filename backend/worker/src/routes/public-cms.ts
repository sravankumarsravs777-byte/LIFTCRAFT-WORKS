import {
  BlogCategory,
  BusinessDivision,
  TestimonialCategory,
  WebsiteContentStatus,
} from '@lcw/shared';
import { Hono } from 'hono';
import { analyzeAndSanitizeBlogHtml } from '../lib/blog-html';
import { COLLECTIONS, serializeDoc, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import type { AppVariables, WorkerEnv } from '../types';

export function normalizeSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// A public GET must remain read-only. Scheduled content becomes visible when due.
function publicStatusFilter(): Record<string, unknown> {
  return { $or: [
    { status: WebsiteContentStatus.PUBLISHED },
    { status: WebsiteContentStatus.SCHEDULED, scheduledPublishAt: { $lte: new Date() } },
  ] };
}

export const publicCmsRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

// Public website content must reflect every published edit or deletion on the next request.
publicCmsRoutes.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

publicCmsRoutes.get('/pages/:slug', async (c) => {
  const slug = normalizeSlug(c.req.param('slug'));
  const db = new WorkerDb(c.env);

  const page = await db.findOne(
    COLLECTIONS.WEBSITE_PAGES,
    { slug, ...publicStatusFilter() },
    {
      projection: {
        slug: 1,
        title: 1,
        pageType: 1,
        sections: 1,
        publishedAt: 1,
        updatedAt: 1,
      },
    },
  );
  if (!page) {
    return fail(c, 404, 'Published page not found', 'NotFoundException');
  }
  return ok(c, serializeDoc(page));
});

publicCmsRoutes.get('/portfolio', async (c) => {
  const limit = Math.min(50, Math.max(1, Number(c.req.query('limit')) || 50));
  const category = c.req.query('category');
  const filter: Record<string, unknown> = {
    status: WebsiteContentStatus.PUBLISHED,
  };
  if (category && Object.values(BusinessDivision).includes(category as BusinessDivision)) {
    filter.category = category;
  }

  const db = new WorkerDb(c.env);
  const items = await db.find(COLLECTIONS.PORTFOLIO_PROJECTS, filter, {
    limit,
    sort: { featured: -1, publishedAt: -1 },
    projection: {
      projectCode: 1,
      title: 1,
      slug: 1,
      category: 1,
      description: 1,
      location: 1,
      completionDate: 1,
      coverImageUrl: 1,
      galleryItems: 1,
      videoItems: 1,
      beforeAfterPairs: 1,
      seoTitle: 1,
      metaDescription: 1,
      featured: 1,
      publishedAt: 1,
    },
  });

  return ok(c, items.map((item) => serializeDoc(item)));
});

publicCmsRoutes.get('/testimonials', async (c) => {
  const limit = Math.min(50, Math.max(1, Number(c.req.query('limit')) || 50));
  const category = c.req.query('category');
  const filter: Record<string, unknown> = {
    status: WebsiteContentStatus.PUBLISHED,
    consentApproved: true,
  };
  if (
    category &&
    Object.values(TestimonialCategory).includes(category as TestimonialCategory)
  ) {
    filter.category = category;
  }

  const db = new WorkerDb(c.env);
  const items = await db.find(COLLECTIONS.TESTIMONIALS, filter, {
    limit,
    sort: { featured: -1, publishedAt: -1 },
    projection: {
      testimonialCode: 1,
      category: 1,
      customerDisplayName: 1,
      serviceCategory: 1,
      projectReference: 1,
      projectLocation: 1,
      quote: 1,
      videoUrl: 1,
      thumbnailUrl: 1,
      photoUrl: 1,
      captionsVtt: 1,
      featured: 1,
      publishedAt: 1,
    },
  });

  return ok(c, items.map((item) => serializeDoc(item)));
});

publicCmsRoutes.get('/blog-categories', async (c) => {
  const db = new WorkerDb(c.env);
  const items = await db.find(
    COLLECTIONS.BLOG_CATEGORIES,
    { isActive: true },
    { sort: { sortOrder: 1, name: 1 } },
  );
  return ok(c, items.map((item) => serializeDoc(item)));
});

publicCmsRoutes.get('/blog-authors', async (c) => {
  const db = new WorkerDb(c.env);
  const items = await db.find(
    COLLECTIONS.BLOG_AUTHORS,
    { isActive: true },
    { sort: { name: 1 } },
  );
  return ok(c, items.map((item) => serializeDoc(item)));
});

publicCmsRoutes.get('/blog', async (c) => {
  const categoryOrSlug = c.req.query('category');
  const db = new WorkerDb(c.env);

  const filter: Record<string, unknown> = { $and: [publicStatusFilter()] };
  if (categoryOrSlug) {
    if (Object.values(BlogCategory).includes(categoryOrSlug as BlogCategory)) {
      filter.category = categoryOrSlug;
    } else {
      (filter.$and as Record<string, unknown>[]).push({ $or: [
        { categorySlug: normalizeSlug(categoryOrSlug) },
        { category: categoryOrSlug.toUpperCase().replace(/-/g, '_') },
      ] });
    }
  }

  const items = await db.find(COLLECTIONS.BLOG_POSTS, filter, {
    sort: { featured: -1, publishedAt: -1 },
    projection: {
      postCode: 1,
      title: 1,
      slug: 1,
      category: 1,
      categorySlug: 1,
      excerpt: 1,
      coverImageUrl: 1,
      coverAlt: 1,
      coverFocalPoint: 1,
      authorName: 1,
      authorRoleTitle: 1,
      authorAvatarUrl: 1,
      tags: 1,
      featured: 1,
      readingTimeMinutes: 1,
      seoTitle: 1,
      metaDescription: 1,
      noIndex: 1,
      includeInSitemap: 1,
      publishedAt: 1,
      updatedAt: 1,
    },
  });

  return ok(c, items.map((item) => serializeDoc(item)));
});

publicCmsRoutes.get('/blog/:slug', async (c) => {
  const slug = normalizeSlug(c.req.param('slug'));
  const db = new WorkerDb(c.env);

  const post = await db.findOne<{
    _id: unknown;
    category: string;
    contentHtml?: string;
    tocItems?: unknown[];
    wordCount?: number;
    readingTimeMinutes?: number;
  }>(COLLECTIONS.BLOG_POSTS, {
    slug,
    ...publicStatusFilter(),
  }, {
    projection: {
      postCode:1,title:1,slug:1,category:1,categorySlug:1,excerpt:1,contentHtml:1,
      coverImageUrl:1,coverAlt:1,coverCaption:1,coverCredit:1,coverFocalPoint:1,
      authorName:1,authorRoleTitle:1,authorAvatarUrl:1,tags:1,relatedServiceSlugs:1,
      downloadableResources:1,tocItems:1,wordCount:1,readingTimeMinutes:1,featured:1,
      seoTitle:1,metaDescription:1,canonicalUrl:1,ogTitle:1,ogDescription:1,ogImageUrl:1,
      noIndex:1,includeInSitemap:1,publishedAt:1,updatedAt:1,
    },
  });
  if (!post) {
    return fail(c, 404, 'Blog article not found', 'NotFoundException');
  }

  const analyzed = analyzeAndSanitizeBlogHtml(post.contentHtml || '');
  const related = await db.find(
    COLLECTIONS.BLOG_POSTS,
    {
      _id: { $ne: post._id },
      category: post.category,
      status: WebsiteContentStatus.PUBLISHED,
    },
    {
      sort: { featured: -1, publishedAt: -1 },
      limit: 3,
      projection: {
        postCode: 1,
        title: 1,
        slug: 1,
        category: 1,
        categorySlug: 1,
        excerpt: 1,
        coverImageUrl: 1,
        coverAlt: 1,
        authorName: 1,
        readingTimeMinutes: 1,
        publishedAt: 1,
      },
    },
  );

  return ok(c, {
    post: {
      ...serializeDoc(post as unknown as Record<string, unknown>),
      contentHtml: analyzed.sanitizedHtml,
      tocItems:
        post.tocItems && post.tocItems.length > 0 ? post.tocItems : analyzed.tocItems,
      wordCount: post.wordCount || analyzed.wordCount,
      readingTimeMinutes: post.readingTimeMinutes || analyzed.readingTimeMinutes,
    },
    related: related.map((item) => serializeDoc(item)),
  });
});

publicCmsRoutes.post('/blog/:slug/view', async (c) => {
  const clean = normalizeSlug(c.req.param('slug'));
  if (!clean) return ok(c, { counted: false }, 201);

  const db = new WorkerDb(c.env);
  await db.updateOne(
    COLLECTIONS.BLOG_POSTS,
    { slug: clean, status: WebsiteContentStatus.PUBLISHED },
    { $inc: { viewCount: 1 }, $set: { lastViewedAt: new Date() } },
  );
  return ok(c, { counted: true }, 201);
});

publicCmsRoutes.get('/seo', async (c) => {
  const db = new WorkerDb(c.env);
  const items = await db.find(
    COLLECTIONS.SEO_SETTINGS,
    {},
    {
      projection: {
        routePath: 1,
        seoTitle: 1,
        metaDescription: 1,
        canonicalUrl: 1,
        ogImageUrl: 1,
        socialDescription: 1,
        noIndex: 1,
        includeInSitemap: 1,
        updatedAt: 1,
      },
    },
  );
  return ok(c, items.map((item) => serializeDoc(item)));
});

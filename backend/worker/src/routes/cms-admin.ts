import {
  BlogCategory,
  BusinessDivision,
  LCW_ID_PREFIXES,
  TestimonialCategory,
  WebsiteContentStatus,
  UserRole,
  safeCmsUrl,
  isCmsVideoUrl,
} from '@lcw/shared';
import { Hono } from 'hono';
import { recordAuditLog } from '../lib/audit';
import { analyzeAndSanitizeBlogHtml } from '../lib/blog-html';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import { requireAuth, requirePermissions } from '../middleware/auth';
import { normalizeSlug } from './public-cms';
import type { AppVariables, WorkerEnv } from '../types';

export const cmsAdminRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

cmsAdminRoutes.use('*', requireAuth);
cmsAdminRoutes.use('*', async (ctx, next) => {
  if (ctx.req.method !== 'GET' && ctx.req.method !== 'HEAD' && ctx.get('user')?.role !== UserRole.SUPER_ADMIN) {
    return fail(ctx, 403, 'Only Super Admin can change website content', 'ForbiddenException');
  }
  await next();
});

function validSections(sections: unknown): boolean {
  if (!Array.isArray(sections) || sections.length > 80 || JSON.stringify(sections).length > 180000) return false;
  const keys = new Set<string>();
  return sections.every(section => {
    if (!section || typeof section !== 'object' || typeof section.key !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(section.key) || keys.has(section.key) || typeof section.type !== 'string') return false;
    keys.add(section.key);
    for (const field of ['heading', 'subheading', 'body', 'ctaLabel', 'mediaAlt']) {
      if (section[field] != null && typeof section[field] !== 'string') return false;
    }
    for (const field of ['mediaUrl', 'ctaHref']) if (section[field] && !safeCmsUrl(section[field])) return false;
    if (section.videoUrl && !isCmsVideoUrl(section.videoUrl)) return false;
    return section.items == null || (Array.isArray(section.items) && section.items.length <= 100 &&
      section.items.every((item: Record<string, unknown>) => item && typeof item.label === 'string' &&
        ['value','description'].every(key => item[key] == null || typeof item[key] === 'string') &&
        (!item.href || (typeof item.href === 'string' && safeCmsUrl(item.href)))));
  });
}

function validVideos(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 50 && value.every(item => item &&
    typeof item.url === 'string' && isCmsVideoUrl(item.url) &&
    (!item.thumbnailUrl || safeCmsUrl(item.thumbnailUrl)));
}


cmsAdminRoutes.get('/stats', requirePermissions('cms.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const [
    totalPages,
    publishedPages,
    totalPortfolio,
    publishedPortfolio,
    totalTestimonials,
    publishedTestimonials,
    totalBlogs,
    publishedBlogs,
    mediaAssets,
    enquiriesCount,
  ] = await Promise.all([
    db.count(COLLECTIONS.WEBSITE_PAGES),
    db.count(COLLECTIONS.WEBSITE_PAGES, { status: WebsiteContentStatus.PUBLISHED }),
    db.count(COLLECTIONS.PORTFOLIO_PROJECTS),
    db.count(COLLECTIONS.PORTFOLIO_PROJECTS, { status: WebsiteContentStatus.PUBLISHED }),
    db.count(COLLECTIONS.TESTIMONIALS),
    db.count(COLLECTIONS.TESTIMONIALS, { status: WebsiteContentStatus.PUBLISHED }),
    db.count(COLLECTIONS.BLOG_POSTS),
    db.count(COLLECTIONS.BLOG_POSTS, { status: WebsiteContentStatus.PUBLISHED }),
    db.count(COLLECTIONS.MEDIA_ASSETS),
    db.count(COLLECTIONS.ENQUIRIES),
  ]);

  return ok(c, {
    totalPages,
    publishedPages,
    totalPortfolio,
    publishedPortfolio,
    totalTestimonials,
    publishedTestimonials,
    totalBlogs,
    publishedBlogs,
    mediaAssets,
    enquiriesCount,
    pages: { total: totalPages, published: publishedPages },
    portfolio: { total: totalPortfolio, published: publishedPortfolio },
    testimonials: { total: totalTestimonials, published: publishedTestimonials },
    blogs: { total: totalBlogs, published: publishedBlogs },
    seoConfigs: await db.count(COLLECTIONS.SEO_SETTINGS),
  });
});

// ---- Pages ----
cmsAdminRoutes.get('/pages', requirePermissions('cms.read'), async (c) => {
  const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
    defaultLimit: 10,
    defaultSortBy: 'updatedAt',
    defaultSortOrder: 'desc',
    allowedSortFields: ['updatedAt', 'createdAt', 'title', 'slug', 'status', 'pageType'],
  });
  const filter: Record<string, unknown> = {};
  const status = c.req.query('status');
  const pageType = c.req.query('pageType');
  if (status) filter.status = status;
  if (pageType) filter.pageType = pageType;
  applySearchFilter(filter, searchRegex, ['title', 'slug', 'pageType']);

  const db = new WorkerDb(c.env);
  const [items, total] = await Promise.all([
    db.find(COLLECTIONS.WEBSITE_PAGES, filter, { sort, skip, limit }),
    db.count(COLLECTIONS.WEBSITE_PAGES, filter),
  ]);
  return paginatedOk(c, items, total, page, limit, (i) => serializeDoc(i));
});

cmsAdminRoutes.get('/pages/:id', requirePermissions('cms.read'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid page ID');
  const db = new WorkerDb(c.env);
  const page = await db.findOne(COLLECTIONS.WEBSITE_PAGES, { _id: oid });
  if (!page) return fail(c, 404, 'Page not found');
  return ok(c, serializeDoc(page));
});

cmsAdminRoutes.get('/pages/:id/revisions', requirePermissions('cms.read'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid page ID');
  const db = new WorkerDb(c.env);
  const revs = await db.find(
    COLLECTIONS.CONTENT_REVISIONS,
    { entityType: 'WebsitePage', entityId: oid },
    { sort: { revisionNumber: -1, createdAt: -1 }, limit: 50 },
  );
  return ok(c, revs.map((r) => serializeDoc(r)));
});

cmsAdminRoutes.post('/pages/:id/revisions/:revId/restore', requirePermissions('cms.write'), async (c) => {
  const pageOid = toObjectId(c.req.param('id'));
  const revOid = toObjectId(c.req.param('revId'));
  if (!pageOid || !revOid) return fail(c, 400, 'Invalid ID');
  const db = new WorkerDb(c.env);
  const rev = await db.findOne<Record<string, unknown>>(COLLECTIONS.CONTENT_REVISIONS, {
    _id: revOid,
    entityType: 'WebsitePage',
    entityId: pageOid,
  });
  if (!rev?.snapshot) return fail(c, 404, 'Revision not found');
  const snap = rev.snapshot as Record<string, unknown>;
  const updated = await db.findOneAndUpdate(
    COLLECTIONS.WEBSITE_PAGES,
    { _id: pageOid },
    {
      $set: {
        ...(snap.title ? { title: snap.title } : {}),
        ...(snap.sections ? { sections: snap.sections } : {}),
        updatedAt: new Date(),
      },
      $inc: { revisionNumber: 1 },
    },
  );
  if (!updated) return fail(c, 404, 'Page not found');
  return ok(c, serializeDoc(updated), 201);
});

cmsAdminRoutes.post('/pages', requirePermissions('cms.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const slug = normalizeSlug(String(body.slug || ''));
  const title = String(body.title || '').trim();
  if (!slug || !title) return fail(c, 400, 'slug and title are required');
  if (!validSections(body.sections ?? [])) return fail(c, 400, 'Invalid page sections or media links');
  if (body.status && !Object.values(WebsiteContentStatus).includes(body.status as WebsiteContentStatus)) return fail(c, 400, 'Invalid publication status');

  const db = new WorkerDb(c.env);
  const existing = await db.findOne(COLLECTIONS.WEBSITE_PAGES, { slug });
  if (existing && body.openExisting === true) return ok(c, serializeDoc(existing));
  if (existing) return fail(c, 409, `Page slug "${slug}" already exists`, 'ConflictException');

  const actor = c.get('user')!;
  const now = new Date();
  const status = (body.status as WebsiteContentStatus) || WebsiteContentStatus.DRAFT;
  const doc = {
    slug,
    title,
    pageType: String(body.pageType || 'CUSTOM'),
    sections: Array.isArray(body.sections) ? body.sections : [],
    isSystemPage: Boolean(body.isSystemPage),
    status,
    scheduledPublishAt: body.scheduledPublishAt ? new Date(String(body.scheduledPublishAt)) : undefined,
    publishedAt: status === WebsiteContentStatus.PUBLISHED ? now : undefined,
    revisionNumber: 1,
    createdBy: toObjectId(actor.userId),
    updatedBy: toObjectId(actor.userId),
    createdAt: now,
    updatedAt: now,
  };

  const inserted = await db.insertOne(COLLECTIONS.WEBSITE_PAGES, doc);
  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: 'CMS_PAGE_CREATED',
    entityType: 'WebsitePage',
    entityId: String(inserted.insertedId),
    afterState: { slug, status },
  });

  return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
});

cmsAdminRoutes.patch('/pages/:id', requirePermissions('cms.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid page ID');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const actor = c.get('user')!;
  const now = new Date();

  const $set: Record<string, unknown> = {
    updatedBy: toObjectId(actor.userId),
    updatedAt: now,
  };
  if (typeof body.title === 'string') $set.title = body.title.trim();
  if (typeof body.pageType === 'string') $set.pageType = body.pageType;
  if ('sections' in body) {
    if (!validSections(body.sections)) return fail(c, 400, 'Invalid page sections or media links');
    $set.sections = body.sections;
  }
  if (body.status && !Object.values(WebsiteContentStatus).includes(body.status as WebsiteContentStatus)) return fail(c, 400, 'Invalid publication status');
  if (body.status) {
    $set.status = body.status;
    if (body.status === WebsiteContentStatus.PUBLISHED) $set.publishedAt = now;
  }

  const db = new WorkerDb(c.env);
  const previous = await db.findOne<Record<string, unknown>>(COLLECTIONS.WEBSITE_PAGES, { _id: oid });
  if (!previous) return fail(c, 404, 'Page not found');
  await db.insertOne(COLLECTIONS.CONTENT_REVISIONS, {
    entityType: 'WebsitePage', entityId: oid, revisionNumber: previous.revisionNumber || 1,
    snapshot: { title: previous.title, sections: previous.sections },
    note: 'Before edit', changedBy: toObjectId(actor.userId), createdAt: now,
  });
  const updated = await db.findOneAndUpdate(
    COLLECTIONS.WEBSITE_PAGES,
    { _id: oid, revisionNumber: previous.revisionNumber },
    { $set, $inc: { revisionNumber: 1 } },
  );
  if (!updated) return fail(c, 409, 'Page changed; reload before editing');
  return ok(c, serializeDoc(updated));
});

cmsAdminRoutes.post('/pages/:id/publish-status', requirePermissions('cms.publish'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid page ID');
  const body = (await c.req.json().catch(() => ({}))) as {
    status?: WebsiteContentStatus;
    scheduledPublishAt?: string;
  };
  if (!body.status || !Object.values(WebsiteContentStatus).includes(body.status)) {
    return fail(c, 400, 'Valid status is required');
  }

  const now = new Date();
  const actor = c.get('user')!;
  const $set: Record<string, unknown> = {
    status: body.status,
    updatedBy: toObjectId(actor.userId),
    updatedAt: now,
  };
  if (body.status === WebsiteContentStatus.PUBLISHED) $set.publishedAt = now;
  if (body.scheduledPublishAt) $set.scheduledPublishAt = new Date(body.scheduledPublishAt);

  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(
    COLLECTIONS.WEBSITE_PAGES,
    { _id: oid },
    { $set },
  );
  if (!updated) return fail(c, 404, 'Page not found');
  return ok(c, serializeDoc(updated), 201);
});

cmsAdminRoutes.delete('/pages/:id', requirePermissions('cms.delete'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid page ID');
  const db = new WorkerDb(c.env);
  const page = await db.findOne<{ isSystemPage?: boolean }>(COLLECTIONS.WEBSITE_PAGES, { _id: oid });
  if (!page) return fail(c, 404, 'Page not found');
  if (page.isSystemPage) return fail(c, 400, 'System pages cannot be deleted');
  await db.deleteOne(COLLECTIONS.WEBSITE_PAGES, { _id: oid });
  return ok(c, { deleted: true });
});

// ---- Portfolio ----
cmsAdminRoutes.get('/portfolio', requirePermissions('portfolio.read'), async (c) => {
  const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
    defaultLimit: 10,
    defaultSortBy: 'updatedAt',
    defaultSortOrder: 'desc',
    allowedSortFields: ['updatedAt', 'createdAt', 'title', 'projectCode', 'category', 'status'],
  });
  const filter: Record<string, unknown> = {};
  const status = c.req.query('status');
  const category = c.req.query('category');
  if (status) filter.status = status;
  if (category) filter.category = category;
  applySearchFilter(filter, searchRegex, ['title', 'projectCode', 'location', 'customerReference']);

  const db = new WorkerDb(c.env);
  const [items, total] = await Promise.all([
    db.find(COLLECTIONS.PORTFOLIO_PROJECTS, filter, { sort, skip, limit }),
    db.count(COLLECTIONS.PORTFOLIO_PROJECTS, filter),
  ]);
  return paginatedOk(c, items, total, page, limit, (i) => serializeDoc(i));
});

cmsAdminRoutes.post('/portfolio', requirePermissions('portfolio.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if ('videoItems' in body && !validVideos(body.videoItems)) return fail(c, 400, 'Use a valid YouTube or uploaded video URL');
  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const location = String(body.location || '').trim();
  const category = body.category as BusinessDivision;
  if (!title || !description || !location || !Object.values(BusinessDivision).includes(category)) {
    return fail(c, 400, 'title, category, description, and location are required');
  }

  const db = new WorkerDb(c.env);
  const projectCode = await db.nextCode('PORT', LCW_ID_PREFIXES.PORTFOLIO);
  const slug = normalizeSlug(String(body.slug || `${title}-${projectCode}`));
  const actor = c.get('user')!;
  const now = new Date();
  const status = (body.status as WebsiteContentStatus) || WebsiteContentStatus.DRAFT;

  const doc = {
    projectCode,
    title,
    slug,
    category,
    description,
    location,
    completionDate: body.completionDate ? new Date(String(body.completionDate)) : undefined,
    customerReference: body.customerReference ? String(body.customerReference) : undefined,
    coverImageUrl: body.coverImageUrl ? String(body.coverImageUrl) : undefined,
    galleryItems: Array.isArray(body.galleryItems) ? body.galleryItems : [],
    videoItems: Array.isArray(body.videoItems) ? body.videoItems : [],
    beforeAfterPairs: Array.isArray(body.beforeAfterPairs) ? body.beforeAfterPairs : [],
    seoTitle: body.seoTitle ? String(body.seoTitle) : undefined,
    metaDescription: body.metaDescription ? String(body.metaDescription) : undefined,
    featured: Boolean(body.featured),
    status,
    publishedAt: status === WebsiteContentStatus.PUBLISHED ? now : undefined,
    createdBy: toObjectId(actor.userId),
    updatedAt: now,
    createdAt: now,
  };

  const inserted = await db.insertOne(COLLECTIONS.PORTFOLIO_PROJECTS, doc);
  return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
});

cmsAdminRoutes.patch('/portfolio/:id', requirePermissions('portfolio.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid portfolio ID');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const now = new Date();
  const $set: Record<string, unknown> = { updatedAt: now };

  for (const field of [
    'title', 'category', 'description', 'location', 'customerReference',
    'coverImageUrl', 'seoTitle', 'metaDescription', 'featured', 'status',
  ]) {
    if (body[field] !== undefined) $set[field] = body[field];
  }
  if (typeof body.slug === 'string') $set.slug = normalizeSlug(body.slug);
  if (Array.isArray(body.galleryItems)) $set.galleryItems = body.galleryItems;
  if ('videoItems' in body) {
    if (!validVideos(body.videoItems)) return fail(c, 400, 'Use a valid YouTube or uploaded MP4/WebM video URL');
    $set.videoItems = body.videoItems;
  }
  if (Array.isArray(body.beforeAfterPairs)) $set.beforeAfterPairs = body.beforeAfterPairs;
  if (body.status === WebsiteContentStatus.PUBLISHED) $set.publishedAt = now;

  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(COLLECTIONS.PORTFOLIO_PROJECTS, { _id: oid }, { $set });
  if (!updated) return fail(c, 404, 'Portfolio project not found');
  return ok(c, serializeDoc(updated));
});

cmsAdminRoutes.delete('/portfolio/:id', requirePermissions('portfolio.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid portfolio ID');
  const db = new WorkerDb(c.env);
  const res = await db.deleteOne(COLLECTIONS.PORTFOLIO_PROJECTS, { _id: oid });
  if (res.deletedCount === 0) return fail(c, 404, 'Portfolio project not found');
  return ok(c, { deleted: true });
});

// ---- Testimonials ----
cmsAdminRoutes.get('/testimonials', requirePermissions('testimonials.read'), async (c) => {
  const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
    defaultLimit: 10,
    defaultSortBy: 'updatedAt',
    defaultSortOrder: 'desc',
    allowedSortFields: ['updatedAt', 'createdAt', 'customerDisplayName', 'testimonialCode', 'status'],
  });
  const filter: Record<string, unknown> = {};
  const status = c.req.query('status');
  const category = c.req.query('category');
  if (status) filter.status = status;
  if (category) filter.category = category;
  applySearchFilter(filter, searchRegex, ['testimonialCode', 'customerDisplayName', 'companyName', 'serviceCategory']);

  const db = new WorkerDb(c.env);
  const [items, total] = await Promise.all([
    db.find(COLLECTIONS.TESTIMONIALS, filter, { sort, skip, limit }),
    db.count(COLLECTIONS.TESTIMONIALS, filter),
  ]);
  return paginatedOk(c, items, total, page, limit, (i) => serializeDoc(i));
});

cmsAdminRoutes.post('/testimonials', requirePermissions('testimonials.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.videoUrl && (typeof body.videoUrl !== 'string' || !isCmsVideoUrl(body.videoUrl))) return fail(c, 400, 'Use a valid YouTube or uploaded video URL');
  const category = body.category as TestimonialCategory;
  const customerDisplayName = String(body.customerDisplayName || '').trim();
  const serviceCategory = String(body.serviceCategory || '').trim();
  const quote = String(body.quote || '').trim();
  if (
    !Object.values(TestimonialCategory).includes(category) ||
    !customerDisplayName ||
    !serviceCategory ||
    !quote
  ) {
    return fail(c, 400, 'category, customerDisplayName, serviceCategory, and quote are required');
  }

  const db = new WorkerDb(c.env);
  const testimonialCode = await db.nextCode('TEST', LCW_ID_PREFIXES.TESTIMONIAL);
  const actor = c.get('user')!;
  const now = new Date();
  const consentApproved = Boolean(body.consentApproved);
  const requestedStatus = (body.status as WebsiteContentStatus) || WebsiteContentStatus.DRAFT;
  const status =
    requestedStatus === WebsiteContentStatus.PUBLISHED && !consentApproved
      ? WebsiteContentStatus.DRAFT
      : requestedStatus;

  const doc = {
    testimonialCode,
    category,
    customerDisplayName,
    serviceCategory,
    projectReference: body.projectReference ? String(body.projectReference) : undefined,
    projectLocation: body.projectLocation ? String(body.projectLocation) : undefined,
    quote,
    videoUrl: body.videoUrl ? String(body.videoUrl) : undefined,
    thumbnailUrl: body.thumbnailUrl ? String(body.thumbnailUrl) : undefined,
    photoUrl: body.photoUrl ? String(body.photoUrl) : undefined,
    captionsVtt: body.captionsVtt ? String(body.captionsVtt) : undefined,
    featured: Boolean(body.featured),
    consentApproved,
    consentRecordedAt: consentApproved ? now : undefined,
    status,
    publishedAt: status === WebsiteContentStatus.PUBLISHED ? now : undefined,
    createdBy: toObjectId(actor.userId),
    createdAt: now,
    updatedAt: now,
  };

  const inserted = await db.insertOne(COLLECTIONS.TESTIMONIALS, doc);
  return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
});

cmsAdminRoutes.post('/testimonials/:id/approve', requirePermissions('testimonials.approve'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid testimonial ID');
  const body = (await c.req.json().catch(() => ({}))) as {
    consentApproved?: boolean;
    publish?: boolean;
  };
  const consentApproved = Boolean(body.consentApproved);
  const now = new Date();
  const actor = c.get('user')!;
  const $set: Record<string, unknown> = {
    consentApproved,
    approvedBy: toObjectId(actor.userId),
    updatedAt: now,
  };
  if (consentApproved) {
    $set.consentRecordedAt = now;
    if (body.publish) {
      $set.status = WebsiteContentStatus.PUBLISHED;
      $set.publishedAt = now;
    }
  } else {
    $set.status = WebsiteContentStatus.DRAFT;
  }

  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(COLLECTIONS.TESTIMONIALS, { _id: oid }, { $set });
  if (!updated) return fail(c, 404, 'Testimonial not found');
  return ok(c, serializeDoc(updated), 201);
});

cmsAdminRoutes.patch('/testimonials/:id', requirePermissions('testimonials.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid testimonial ID');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.videoUrl && (typeof body.videoUrl !== 'string' || !isCmsVideoUrl(body.videoUrl))) return fail(c, 400, 'Use a valid YouTube or uploaded video URL');
  const now = new Date();
  const $set: Record<string, unknown> = { updatedAt: now };

  for (const field of [
    'category', 'customerDisplayName', 'serviceCategory', 'projectReference',
    'projectLocation', 'quote', 'videoUrl', 'thumbnailUrl', 'photoUrl',
    'captionsVtt', 'featured', 'consentApproved', 'status',
  ]) {
    if (body[field] !== undefined) $set[field] = body[field];
  }
  if (body.status === WebsiteContentStatus.PUBLISHED) {
    if (body.consentApproved === false) {
      return fail(c, 400, 'Customer consent must be approved before publishing', 'BadRequestException');
    }
    if (body.consentApproved === undefined) {
      const dbCheck = new WorkerDb(c.env);
      const current = await dbCheck.findOne<{ consentApproved?: boolean }>(
        COLLECTIONS.TESTIMONIALS,
        { _id: oid },
      );
      if (current && !current.consentApproved) {
        return fail(c, 400, 'Customer consent must be approved before publishing', 'BadRequestException');
      }
    }
    $set.publishedAt = now;
  }

  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(COLLECTIONS.TESTIMONIALS, { _id: oid }, { $set });
  if (!updated) return fail(c, 404, 'Testimonial not found');
  return ok(c, serializeDoc(updated));
});

cmsAdminRoutes.delete('/testimonials/:id', requirePermissions('testimonials.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid testimonial ID');
  const db = new WorkerDb(c.env);
  const res = await db.deleteOne(COLLECTIONS.TESTIMONIALS, { _id: oid });
  if (res.deletedCount === 0) return fail(c, 404, 'Testimonial not found');
  return ok(c, { deleted: true });
});

// ---- Blog ----
cmsAdminRoutes.get('/blog/categories', requirePermissions('blog.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const items = await db.find(COLLECTIONS.BLOG_CATEGORIES, {}, { sort: { sortOrder: 1, name: 1 } });
  return ok(c, items.map((i) => serializeDoc(i)));
});

cmsAdminRoutes.post('/blog/categories', requirePermissions('blog.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name || '').trim();
  if (!name) return fail(c, 400, 'Category name is required');
  const slug = normalizeSlug(String(body.slug || name));
  const db = new WorkerDb(c.env);
  const now = new Date();
  const doc = {
    name,
    slug,
    description: body.description ? String(body.description).trim() : '',
    ...(body.enumKey ? { enumKey: String(body.enumKey).trim() } : {}),
    isActive: body.isActive ?? true,
    sortOrder: Number(body.sortOrder || 0),
    createdAt: now,
    updatedAt: now,
  };
  const ins = await db.insertOne(COLLECTIONS.BLOG_CATEGORIES, doc);
  return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
});

cmsAdminRoutes.patch('/blog/categories/:id', requirePermissions('blog.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid category ID');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const $set: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof body.name === 'string') $set.name = body.name.trim();
  if (typeof body.description === 'string') $set.description = body.description.trim();
  if (typeof body.isActive === 'boolean') $set.isActive = body.isActive;
  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(COLLECTIONS.BLOG_CATEGORIES, { _id: oid }, { $set });
  if (!updated) return fail(c, 404, 'Category not found');
  return ok(c, serializeDoc(updated));
});

cmsAdminRoutes.get('/blog/authors', requirePermissions('blog.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const items = await db.find(COLLECTIONS.BLOG_AUTHORS, {}, { sort: { name: 1 } });
  return ok(c, items.map((i) => serializeDoc(i)));
});

cmsAdminRoutes.post('/blog/authors', requirePermissions('blog.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name || '').trim();
  if (!name) return fail(c, 400, 'Author name is required');
  const db = new WorkerDb(c.env);
  const now = new Date();
  const doc = {
    name,
    roleTitle: body.roleTitle ? String(body.roleTitle).trim() : '',
    bio: body.bio ? String(body.bio).trim() : '',
    ...(body.avatarMediaId ? { avatarMediaId: body.avatarMediaId } : {}),
    ...(body.avatarUrl ? { avatarUrl: body.avatarUrl } : {}),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  const ins = await db.insertOne(COLLECTIONS.BLOG_AUTHORS, doc);
  return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
});

cmsAdminRoutes.patch('/blog/authors/:id', requirePermissions('blog.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid author ID');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const $set: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ['name', 'roleTitle', 'bio', 'avatarMediaId', 'avatarUrl', 'isActive']) {
    if (body[k] !== undefined) $set[k] = body[k];
  }
  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(COLLECTIONS.BLOG_AUTHORS, { _id: oid }, { $set });
  if (!updated) return fail(c, 404, 'Author not found');
  return ok(c, serializeDoc(updated));
});

cmsAdminRoutes.post('/blog/ai-assist', requirePermissions('blog.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    title?: string;
    category?: string;
    focusKeyword?: string;
    contentHtml?: string;
  };
  const title = String(body.title || 'LCW Engineering Guide').trim();
  const kw = String(body.focusKeyword || title).trim();
  const catLabel = String(body.category || 'Engineering').replace(/_/g, ' ');
  return ok(
    c,
    {
      suggestedSeoTitle: `${title} | LiftCraft Works`,
      suggestedMetaDescription: `Expert ${catLabel.toLowerCase()} guidance on ${kw} by LiftCraft Works engineers across residential, commercial, and industrial installations.`,
      suggestedAltText: `${title} — LiftCraft Works engineering overview`,
      outlineHtml: `<h2>Overview of ${kw}</h2><p>Key engineering considerations and site requirements.</p><h2>Best Practices & Safety Standards</h2><ul><li>Inspection & load readiness</li><li>Preventive AMC schedule</li></ul>`,
    },
    201,
  );
});

cmsAdminRoutes.get('/blog/check-slug', requirePermissions('blog.read'), async (c) => {
  const clean = normalizeSlug(c.req.query('slug') || '');
  const excludeId = c.req.query('excludeId');
  const filter: Record<string, unknown> = { slug: clean };
  const excludeOid = excludeId ? toObjectId(excludeId) : null;
  if (excludeOid) filter._id = { $ne: excludeOid };

  const db = new WorkerDb(c.env);
  const conflict = await db.findOne(COLLECTIONS.BLOG_POSTS, filter);
  return ok(c, { slug: clean, available: !conflict });
});

cmsAdminRoutes.get('/blog', requirePermissions('blog.read'), async (c) => {
  const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
    defaultLimit: 10,
    defaultSortBy: 'updatedAt',
    defaultSortOrder: 'desc',
    allowedSortFields: ['updatedAt', 'createdAt', 'publishedAt', 'title', 'postCode', 'status'],
  });
  const filter: Record<string, unknown> = {};
  const status = c.req.query('status');
  const category = c.req.query('category');
  if (status) filter.status = status;
  if (category) filter.category = category;
  applySearchFilter(filter, searchRegex, ['title', 'postCode', 'slug', 'authorName', 'excerpt']);

  const db = new WorkerDb(c.env);
  const [items, total] = await Promise.all([
    db.find(COLLECTIONS.BLOG_POSTS, filter, { sort, skip, limit }),
    db.count(COLLECTIONS.BLOG_POSTS, filter),
  ]);
  return paginatedOk(c, items, total, page, limit, (i) => serializeDoc(i));
});

cmsAdminRoutes.get('/blog/:id', requirePermissions('blog.read'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid blog ID');
  const db = new WorkerDb(c.env);
  const post = await db.findOne(COLLECTIONS.BLOG_POSTS, { _id: oid });
  if (!post) return fail(c, 404, 'Blog post not found');
  return ok(c, serializeDoc(post));
});

cmsAdminRoutes.post('/blog', requirePermissions('blog.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = String(body.title || '').trim();
  const category = body.category as BlogCategory;
  const excerpt = String(body.excerpt || '').trim();
  if (!title || !excerpt || !Object.values(BlogCategory).includes(category)) {
    return fail(c, 400, 'title, category, and excerpt are required');
  }

  const db = new WorkerDb(c.env);
  const postCode = await db.nextCode('BLG', LCW_ID_PREFIXES.BLOG);
  const slug = normalizeSlug(String(body.slug || `${title}-${postCode}`));
  const analyzed = analyzeAndSanitizeBlogHtml(String(body.contentHtml || ''));
  const actor = c.get('user')!;
  const now = new Date();
  const status = (body.status as WebsiteContentStatus) || WebsiteContentStatus.DRAFT;

  const doc = {
    postCode,
    title,
    slug,
    category,
    categorySlug: category.toLowerCase().replace(/_/g, '-'),
    excerpt,
    contentHtml: analyzed.sanitizedHtml,
    contentJson: body.contentJson,
    tocItems: analyzed.tocItems,
    wordCount: analyzed.wordCount,
    charCount: analyzed.charCount,
    readingTimeMinutes: analyzed.readingTimeMinutes,
    coverImageUrl: body.coverImageUrl,
    coverAlt: body.coverAlt,
    coverCaption: body.coverCaption,
    coverCredit: body.coverCredit,
    coverFocalPoint: body.coverFocalPoint,
    authorName: String(body.authorName || actor.fullName || 'LCW Engineering Team'),
    authorRoleTitle: body.authorRoleTitle,
    authorAvatarUrl: body.authorAvatarUrl,
    tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
    relatedServiceSlugs: Array.isArray(body.relatedServiceSlugs)
      ? body.relatedServiceSlugs.map(String)
      : [],
    downloadableResources: Array.isArray(body.downloadableResources)
      ? body.downloadableResources
      : [],
    featured: Boolean(body.featured),
    seoTitle: body.seoTitle,
    metaDescription: body.metaDescription,
    canonicalUrl: body.canonicalUrl,
    ogTitle: body.ogTitle,
    ogDescription: body.ogDescription,
    ogImageUrl: body.ogImageUrl,
    noIndex: Boolean(body.noIndex),
    includeInSitemap: body.includeInSitemap ?? true,
    status,
    publishedAt: status === WebsiteContentStatus.PUBLISHED ? now : undefined,
    revisionNumber: 1,
    createdBy: toObjectId(actor.userId),
    updatedBy: toObjectId(actor.userId),
    createdAt: now,
    updatedAt: now,
  };

  const inserted = await db.insertOne(COLLECTIONS.BLOG_POSTS, doc);
  return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
});

cmsAdminRoutes.patch('/blog/:id', requirePermissions('blog.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid blog ID');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const actor = c.get('user')!;
  const now = new Date();
  const $set: Record<string, unknown> = {
    updatedBy: toObjectId(actor.userId),
    updatedAt: now,
  };

  if (typeof body.contentHtml === 'string') {
    const analyzed = analyzeAndSanitizeBlogHtml(body.contentHtml);
    $set.contentHtml = analyzed.sanitizedHtml;
    $set.tocItems = analyzed.tocItems;
    $set.wordCount = analyzed.wordCount;
    $set.charCount = analyzed.charCount;
    $set.readingTimeMinutes = analyzed.readingTimeMinutes;
  }
  for (const field of [
    'title', 'category', 'excerpt', 'contentJson', 'coverMediaId', 'coverImageUrl', 'coverAlt',
    'coverCaption', 'coverCredit', 'coverFocalPoint', 'authorId', 'authorName', 'authorRoleTitle',
    'authorAvatarUrl', 'tags', 'relatedServiceSlugs', 'downloadableResources', 'featured', 'seoTitle',
    'metaDescription', 'canonicalUrl', 'ogTitle', 'ogDescription', 'ogImageUrl',
    'noIndex', 'includeInSitemap', 'status',
  ]) {
    if (body[field] !== undefined) $set[field] = body[field];
  }
  if (typeof body.category === 'string' && body.category.trim()) {
    $set.categorySlug = body.category.trim().toLowerCase().replace(/_/g, '-');
  }
  if (typeof body.scheduledPublishAt === 'string' && body.scheduledPublishAt.trim()) {
    $set.scheduledPublishAt = new Date(body.scheduledPublishAt);
  }
  if (typeof body.slug === 'string') $set.slug = normalizeSlug(body.slug);
  if (body.status === WebsiteContentStatus.PUBLISHED) $set.publishedAt = now;

  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate<Record<string, unknown>>(
    COLLECTIONS.BLOG_POSTS,
    { _id: oid },
    { $set, $inc: { revisionNumber: 1 } },
  );
  if (!updated) return fail(c, 404, 'Blog post not found');
  await db.insertOne(COLLECTIONS.CONTENT_REVISIONS, {
    entityType: 'BlogPost',
    entityId: oid,
    revisionNumber: Number(updated.revisionNumber || 1),
    note: typeof body.note === 'string' ? body.note : 'Updated',
    snapshot: { title: updated.title, contentHtml: updated.contentHtml, excerpt: updated.excerpt },
    createdAt: now,
  });
  return ok(c, serializeDoc(updated));
});

cmsAdminRoutes.get('/blog/:id/revisions', requirePermissions('blog.read'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid blog ID');
  const db = new WorkerDb(c.env);
  const revs = await db.find(
    COLLECTIONS.CONTENT_REVISIONS,
    { entityType: 'BlogPost', entityId: oid },
    { sort: { revisionNumber: -1, createdAt: -1 }, limit: 50 },
  );
  return ok(c, revs.map((r) => serializeDoc(r)));
});

cmsAdminRoutes.post('/blog/:id/revisions/:revId/restore', requirePermissions('blog.write'), async (c) => {
  const blogOid = toObjectId(c.req.param('id'));
  const revOid = toObjectId(c.req.param('revId'));
  if (!blogOid || !revOid) return fail(c, 400, 'Invalid ID');
  const db = new WorkerDb(c.env);
  const rev = await db.findOne<Record<string, unknown>>(COLLECTIONS.CONTENT_REVISIONS, {
    _id: revOid,
    entityType: 'BlogPost',
    entityId: blogOid,
  });
  if (!rev?.snapshot) return fail(c, 404, 'Revision not found');
  const snap = rev.snapshot as Record<string, unknown>;
  const updated = await db.findOneAndUpdate(
    COLLECTIONS.BLOG_POSTS,
    { _id: blogOid },
    {
      $set: {
        ...(snap.title ? { title: snap.title } : {}),
        ...(snap.contentHtml ? { contentHtml: snap.contentHtml } : {}),
        ...(snap.excerpt ? { excerpt: snap.excerpt } : {}),
        updatedAt: new Date(),
      },
      $inc: { revisionNumber: 1 },
    },
  );
  if (!updated) return fail(c, 404, 'Blog post not found');
  return ok(c, serializeDoc(updated), 201);
});

cmsAdminRoutes.delete('/blog/:id', requirePermissions('blog.write'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid blog ID');
  const db = new WorkerDb(c.env);
  const res = await db.deleteOne(COLLECTIONS.BLOG_POSTS, { _id: oid });
  if (res.deletedCount === 0) return fail(c, 404, 'Blog post not found');
  return ok(c, { deleted: true });
});

cmsAdminRoutes.post('/blog/:id/publish-status', requirePermissions('blog.publish'), async (c) => {
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 400, 'Invalid blog ID');
  const body = (await c.req.json().catch(() => ({}))) as {
    status?: WebsiteContentStatus;
    scheduledPublishAt?: string;
  };
  if (!body.status || !Object.values(WebsiteContentStatus).includes(body.status)) {
    return fail(c, 400, 'Valid status is required');
  }

  const now = new Date();
  const actor = c.get('user')!;
  const $set: Record<string, unknown> = {
    status: body.status,
    updatedBy: toObjectId(actor.userId),
    updatedAt: now,
  };
  if (body.status === WebsiteContentStatus.PUBLISHED) $set.publishedAt = now;
  if (body.scheduledPublishAt) $set.scheduledPublishAt = new Date(body.scheduledPublishAt);

  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(COLLECTIONS.BLOG_POSTS, { _id: oid }, { $set });
  if (!updated) return fail(c, 404, 'Blog post not found');
  return ok(c, serializeDoc(updated), 201);
});

// ---- SEO ----
cmsAdminRoutes.get('/seo', requirePermissions('seo.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const items = await db.find(COLLECTIONS.SEO_SETTINGS, {}, { sort: { routePath: 1 } });
  return ok(c, items.map((i) => serializeDoc(i)));
});

cmsAdminRoutes.post('/seo', requirePermissions('seo.write'), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const routePath =
    `/${String(body.routePath || '').trim().replace(/^\/+/, '').toLowerCase()}`.replace(
      /\/+$/,
      '',
    ) || '/';
  const seoTitle = String(body.seoTitle || '').trim();
  const metaDescription = String(body.metaDescription || '').trim();
  if (!seoTitle || !metaDescription) {
    return fail(c, 400, 'seoTitle and metaDescription are required');
  }

  const actor = c.get('user')!;
  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate(
    COLLECTIONS.SEO_SETTINGS,
    { routePath },
    {
      $set: {
        routePath,
        seoTitle,
        metaDescription,
        canonicalUrl: body.canonicalUrl ? String(body.canonicalUrl).trim() : undefined,
        ogImageUrl: body.ogImageUrl ? String(body.ogImageUrl).trim() : undefined,
        socialDescription: body.socialDescription ? String(body.socialDescription).trim() : undefined,
        defaultImageAlt: body.defaultImageAlt ? String(body.defaultImageAlt).trim() : undefined,
        noIndex: Boolean(body.noIndex),
        includeInSitemap: body.includeInSitemap ?? true,
        updatedBy: toObjectId(actor.userId),
        updatedAt: new Date(),
      },
    },
    true,
  );
  return ok(c, serializeDoc(updated || { routePath }), 201);
});

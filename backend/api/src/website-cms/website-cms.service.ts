import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BlogCategory,
  BusinessDivision,
  LCW_ID_PREFIXES,
  TestimonialCategory,
  UserRole,
  WebsiteContentStatus,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  buildSearchRegex,
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { CounterService } from '../database/counter.service';
import {
  analyzeAndSanitizeBlogHtml,
  extractReferencedMediaIdsFromHtml,
} from './blog-html.util';
import { BlogAuthor, BlogAuthorDocument } from './schemas/blog-author.schema';
import {
  BlogCategoryConfig,
  BlogCategoryDocDocument,
} from './schemas/blog-category.schema';
import { BlogPost, BlogPostDocument } from './schemas/blog-post.schema';
import {
  ContentRevision,
  ContentRevisionDocument,
} from './schemas/content-revision.schema';
import {
  PortfolioProject,
  PortfolioProjectDocument,
} from './schemas/portfolio-project.schema';
import { SeoSetting, SeoSettingDocument } from './schemas/seo-setting.schema';
import { Testimonial, TestimonialDocument } from './schemas/testimonial.schema';
import { WebsitePage, WebsitePageDocument } from './schemas/website-page.schema';

function normalizeSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const DEFAULT_BLOG_CATEGORIES: Array<{
  slug: string;
  name: string;
  enumKey: BlogCategory;
  description: string;
  sortOrder: number;
}> = [
  {
    slug: 'elevator-knowledge',
    name: 'Elevator Knowledge',
    enumKey: BlogCategory.ELEVATOR_KNOWLEDGE,
    description:
      'Engineering buyer guides, shaft planning, passenger capacity sizing, and elevator modernization insights.',
    sortOrder: 1,
  },
  {
    slug: 'elevator-maintenance',
    name: 'Elevator Maintenance',
    enumKey: BlogCategory.ELEVATOR_MAINTENANCE,
    description:
      'Preventive maintenance checklists, AMC coverage guides, and SLA reliability benchmarks.',
    sortOrder: 2,
  },
  {
    slug: 'home-elevators',
    name: 'Home Elevators',
    enumKey: BlogCategory.HOME_ELEVATORS,
    description:
      'Pitless, MRL, and villa lift planning guides for independent residences and duplex homes.',
    sortOrder: 3,
  },
  {
    slug: 'cctv-security',
    name: 'CCTV & Security',
    enumKey: BlogCategory.CCTV_SECURITY,
    description:
      'IP vs HD surveillance comparison, NVR retention planning, access control, and biometric security guides.',
    sortOrder: 4,
  },
  {
    slug: 'electrical-services',
    name: 'Electrical Services',
    enumKey: BlogCategory.ELECTRICAL_SERVICES,
    description:
      'Residential, commercial, and industrial wiring, DB panel architecture, and HT/LT electrical execution.',
    sortOrder: 5,
  },
  {
    slug: 'electrical-safety',
    name: 'Electrical Safety',
    enumKey: BlogCategory.ELECTRICAL_SAFETY,
    description:
      'Earthing best practices, DB panel safety, surge protection, and commercial load auditing.',
    sortOrder: 6,
  },
  {
    slug: 'industry-updates',
    name: 'Industry Updates',
    enumKey: BlogCategory.INDUSTRY_UPDATES,
    description:
      'Updates on smart vertical mobility, surveillance compliance, and building electrical standards.',
    sortOrder: 7,
  },
  {
    slug: 'project-updates',
    name: 'Project Updates',
    enumKey: BlogCategory.PROJECT_UPDATES,
    description:
      'Commissioning notes, site engineering milestones, and field execution briefings.',
    sortOrder: 8,
  },
  {
    slug: 'customer-guides',
    name: 'Customer Guides',
    enumKey: BlogCategory.CUSTOMER_GUIDES,
    description:
      'Step-by-step property owner checklists for quotations, inspections, and lifecycle AMC selection.',
    sortOrder: 9,
  },
];

@Injectable()
export class WebsiteCmsService implements OnModuleInit {
  constructor(
    @InjectModel(WebsitePage.name)
    private readonly pageModel: Model<WebsitePageDocument>,
    @InjectModel(PortfolioProject.name)
    private readonly portfolioModel: Model<PortfolioProjectDocument>,
    @InjectModel(Testimonial.name)
    private readonly testimonialModel: Model<TestimonialDocument>,
    @InjectModel(BlogPost.name)
    private readonly blogModel: Model<BlogPostDocument>,
    @InjectModel(BlogCategoryConfig.name)
    private readonly blogCategoryModel: Model<BlogCategoryDocDocument>,
    @InjectModel(BlogAuthor.name)
    private readonly blogAuthorModel: Model<BlogAuthorDocument>,
    @InjectModel(SeoSetting.name)
    private readonly seoModel: Model<SeoSettingDocument>,
    @InjectModel(ContentRevision.name)
    private readonly revisionModel: Model<ContentRevisionDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async onModuleInit() {
    await this.ensureBlogDefaultsSeeded();
    await this.ensureHomePageSeeded();
  }

  private async ensureHomePageSeeded() {
    const existing = await this.pageModel.exists({ slug: 'home' });
    if (existing) return;

    await this.pageModel.create({
      slug: 'home',
      title: 'LIFTCRAFT WORKS — Front Page',
      pageType: 'HOME',
      isSystemPage: true,
      status: WebsiteContentStatus.PUBLISHED,
      publishedAt: new Date(),
      revisionNumber: 1,
      sections: [
        {
          key: 'hero',
          type: 'HERO',
          heading: 'Moving People. Powering Buildings. Building Trust.',
          subheading: 'ENGINEERING • INSTALLATION • MAINTENANCE',
          body: 'Reliable elevator, security and electrical solutions engineered to make every building safer, smarter and more efficient.',
          ctaLabel: 'Explore Our Services',
          ctaHref: '#services',
          mediaUrl: '/images/hero-elevator.jpg',
        },
        {
          key: 'services',
          type: 'SERVICES',
          heading: 'Complete Building Solutions',
          subheading: 'OUR SERVICES',
          body: 'Six specialized engineering offerings across vertical mobility, intelligent surveillance, and electrical distribution — backed by turnkey installation and lifecycle AMC.',
        },
        {
          key: 'portfolio',
          type: 'PORTFOLIO',
          heading: 'Engineering Projects That Matter',
          subheading: 'PORTFOLIO',
          body: 'Live projects and verified engineering deployments across Lifts & Elevators, CCTV & Security Systems, and Electrical Services.',
        },
        {
          key: 'gallery',
          type: 'GALLERY',
          heading: 'Engineering & Installation Gallery',
          subheading: 'VISUAL PORTFOLIO',
          body: 'Real project photos and site walkthrough videos alongside reference engineering visuals across Elevators, CCTV Security, and Electrical installations.',
        },
        {
          key: 'testimonials',
          type: 'TESTIMONIALS',
          heading: 'Customer Video Testimonials',
          subheading: 'VERIFIED CUSTOMER STORIES',
          body: 'Verified customer feedback and project handover video testimonials across Lifts & Elevators, CCTV & Security Systems, and Electrical Services.',
        },
        {
          key: 'sectors',
          type: 'SECTORS',
          heading: 'Industries We Serve Across Telangana, Andhra Pradesh & India',
          subheading: 'SECTORS & APPLICATIONS',
        },
        {
          key: 'about',
          type: 'ABOUT',
          heading: 'Engineering Reliable Building Solutions',
          subheading: 'ABOUT LIFTCRAFT WORKS',
          body: 'LIFTCRAFT WORKS (LCW) is an integrated building solutions company uniting Lifts & Elevators, CCTV & Security Systems, and Electrical Services under one disciplined field execution and operations team.',
        },
      ],
    });
  }

  private async ensureBlogDefaultsSeeded() {
    for (const cat of DEFAULT_BLOG_CATEGORIES) {
      await this.blogCategoryModel.updateOne(
        { slug: cat.slug },
        {
          $setOnInsert: {
            slug: cat.slug,
            name: cat.name,
            enumKey: cat.enumKey,
            description: cat.description,
            sortOrder: cat.sortOrder,
            isActive: true,
            isSystem: true,
          },
        },
        { upsert: true },
      );
    }

    await this.blogAuthorModel.updateOne(
      { slug: 'lcw-engineering-team' },
      {
        $setOnInsert: {
          slug: 'lcw-engineering-team',
          name: 'LIFTCRAFT WORKS Engineering Team',
          roleTitle: 'Elevators, CCTV Security & Electrical Engineering Desk',
          bio: 'Integrated engineering specialists delivering compliant lift installations, IP surveillance, and electrical safety inspections across Hyderabad & Telangana.',
          isActive: true,
        },
      },
      { upsert: true },
    );
  }

  private hasBlogPublishPermission(actor: AuthenticatedUser): boolean {
    return (
      actor.role === UserRole.SUPER_ADMIN ||
      actor.permissions.includes('*') ||
      actor.permissions.includes('blog.publish')
    );
  }

  private isSuperAdminActor(actor: AuthenticatedUser): boolean {
    return actor.role === UserRole.SUPER_ADMIN || actor.permissions.includes('*');
  }

  private async saveRevision(params: {
    entityType: 'WEBSITE_PAGE' | 'PORTFOLIO_PROJECT' | 'BLOG_POST' | 'TESTIMONIAL';
    entityId: Types.ObjectId;
    revisionNumber: number;
    snapshot: Record<string, unknown>;
    actorId: string;
    note?: string;
  }) {
    await this.revisionModel.create({
      entityType: params.entityType,
      entityId: params.entityId,
      revisionNumber: params.revisionNumber,
      snapshot: params.snapshot,
      changedBy: new Types.ObjectId(params.actorId),
      note: params.note,
    });
  }

  private async promoteDueScheduledContent() {
    const now = new Date();
    await Promise.all([
      this.pageModel.updateMany(
        {
          status: WebsiteContentStatus.SCHEDULED,
          scheduledPublishAt: { $lte: now },
        },
        {
          $set: {
            status: WebsiteContentStatus.PUBLISHED,
            publishedAt: now,
          },
        },
      ),
      this.blogModel.updateMany(
        {
          status: WebsiteContentStatus.SCHEDULED,
          scheduledPublishAt: { $lte: now },
        },
        {
          $set: {
            status: WebsiteContentStatus.PUBLISHED,
            publishedAt: now,
          },
        },
      ),
    ]);
  }

  // ==================== OVERVIEW ====================

  async getCmsDashboardStats() {
    const [
      pagesCount,
      publishedPagesCount,
      portfolioCount,
      publishedPortfolioCount,
      testimonialsCount,
      publishedTestimonialsCount,
      blogCount,
      publishedBlogCount,
      seoCount,
    ] = await Promise.all([
      this.pageModel.countDocuments(),
      this.pageModel.countDocuments({ status: WebsiteContentStatus.PUBLISHED }),
      this.portfolioModel.countDocuments(),
      this.portfolioModel.countDocuments({ status: WebsiteContentStatus.PUBLISHED }),
      this.testimonialModel.countDocuments(),
      this.testimonialModel.countDocuments({
        status: WebsiteContentStatus.PUBLISHED,
        consentApproved: true,
      }),
      this.blogModel.countDocuments(),
      this.blogModel.countDocuments({ status: WebsiteContentStatus.PUBLISHED }),
      this.seoModel.countDocuments(),
    ]);

    return {
      pages: { total: pagesCount, published: publishedPagesCount },
      portfolio: { total: portfolioCount, published: publishedPortfolioCount },
      testimonials: {
        total: testimonialsCount,
        published: publishedTestimonialsCount,
      },
      blogs: { total: blogCount, published: publishedBlogCount },
      seoConfigs: seoCount,
    };
  }

  // ==================== WEBSITE PAGES ====================

  async listPages(status?: WebsiteContentStatus) {
    const filter: FilterQuery<WebsitePageDocument> = {};
    if (status) filter.status = status;
    return this.pageModel
      .find(filter)
      .sort({ updatedAt: -1 })
      .populate('updatedBy', 'fullName')
      .lean();
  }

  async createPage(
    dto: {
      slug: string;
      title: string;
      pageType?: string;
      sections?: Array<Record<string, unknown>>;
      isSystemPage?: boolean;
      status?: WebsiteContentStatus;
      scheduledPublishAt?: string;
    },
    actor: AuthenticatedUser,
  ) {
    const slug = normalizeSlug(dto.slug);
    if (!slug) throw new BadRequestException('Valid page slug is required');

    const exists = await this.pageModel.exists({ slug });
    if (exists) {
      throw new ConflictException(`Page slug '${slug}' already exists`);
    }

    const status = dto.status || WebsiteContentStatus.DRAFT;
    const page = await this.pageModel.create({
      slug,
      title: dto.title.trim(),
      pageType: dto.pageType?.trim() || 'CUSTOM',
      sections: dto.sections || [],
      isSystemPage: Boolean(dto.isSystemPage),
      status,
      scheduledPublishAt: dto.scheduledPublishAt
        ? new Date(dto.scheduledPublishAt)
        : undefined,
      publishedAt:
        status === WebsiteContentStatus.PUBLISHED ? new Date() : undefined,
      revisionNumber: 1,
      updatedBy: new Types.ObjectId(actor.userId),
    });

    await this.saveRevision({
      entityType: 'WEBSITE_PAGE',
      entityId: page._id,
      revisionNumber: 1,
      snapshot: page.toObject() as unknown as Record<string, unknown>,
      actorId: actor.userId,
      note: 'Initial version',
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'WEBSITE_PAGE_CREATED',
      entityType: 'WebsitePage',
      entityId: page._id.toString(),
      afterState: { slug, title: page.title, status },
    });

    return page;
  }

  async updatePage(
    id: string,
    dto: {
      title?: string;
      pageType?: string;
      sections?: Array<Record<string, unknown>>;
      status?: WebsiteContentStatus;
      scheduledPublishAt?: string;
      note?: string;
    },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Website page not found');
    }
    const page = await this.pageModel.findById(id);
    if (!page) throw new NotFoundException('Website page not found');

    if (dto.title !== undefined) page.title = dto.title.trim();
    if (dto.pageType !== undefined) page.pageType = dto.pageType.trim();
    if (dto.sections !== undefined) page.sections = dto.sections as never;
    if (dto.scheduledPublishAt !== undefined) {
      page.scheduledPublishAt = dto.scheduledPublishAt
        ? new Date(dto.scheduledPublishAt)
        : undefined;
    }
    if (dto.status !== undefined) {
      page.status = dto.status;
      if (dto.status === WebsiteContentStatus.PUBLISHED) {
        page.publishedAt = new Date();
      }
    }

    page.revisionNumber += 1;
    page.updatedBy = new Types.ObjectId(actor.userId);
    await page.save();

    await this.saveRevision({
      entityType: 'WEBSITE_PAGE',
      entityId: page._id,
      revisionNumber: page.revisionNumber,
      snapshot: page.toObject() as unknown as Record<string, unknown>,
      actorId: actor.userId,
      note: dto.note || 'Updated page',
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'WEBSITE_PAGE_UPDATED',
      entityType: 'WebsitePage',
      entityId: id,
      afterState: { slug: page.slug, revisionNumber: page.revisionNumber, status: page.status },
    });

    return page;
  }

  async setPagePublishStatus(
    id: string,
    status: WebsiteContentStatus,
    actor: AuthenticatedUser,
    scheduledPublishAt?: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Website page not found');
    }
    const page = await this.pageModel.findById(id);
    if (!page) throw new NotFoundException('Website page not found');

    if (status === WebsiteContentStatus.SCHEDULED && !scheduledPublishAt) {
      throw new BadRequestException(
        'scheduledPublishAt is required for scheduled publishing',
      );
    }

    page.status = status;
    if (status === WebsiteContentStatus.PUBLISHED) {
      page.publishedAt = new Date();
      page.scheduledPublishAt = undefined;
    } else if (status === WebsiteContentStatus.SCHEDULED && scheduledPublishAt) {
      page.scheduledPublishAt = new Date(scheduledPublishAt);
    }
    page.updatedBy = new Types.ObjectId(actor.userId);
    await page.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: `WEBSITE_PAGE_${status}`,
      entityType: 'WebsitePage',
      entityId: id,
      afterState: { slug: page.slug, status },
    });

    return page;
  }

  async getRevisions(
    entityType: 'WEBSITE_PAGE' | 'PORTFOLIO_PROJECT' | 'BLOG_POST' | 'TESTIMONIAL',
    entityId: string,
  ) {
    if (!Types.ObjectId.isValid(entityId)) {
      throw new NotFoundException('Entity not found');
    }
    return this.revisionModel
      .find({ entityType, entityId: new Types.ObjectId(entityId) })
      .sort({ revisionNumber: -1 })
      .limit(25)
      .populate('changedBy', 'fullName')
      .lean();
  }

  async restorePageRevision(
    pageId: string,
    revisionId: string,
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(pageId) || !Types.ObjectId.isValid(revisionId)) {
      throw new NotFoundException('Page or revision not found');
    }
    const page = await this.pageModel.findById(pageId);
    const rev = await this.revisionModel.findOne({
      _id: new Types.ObjectId(revisionId),
      entityType: 'WEBSITE_PAGE',
      entityId: new Types.ObjectId(pageId),
    });
    if (!page || !rev) throw new NotFoundException('Page or revision not found');

    const snap = rev.snapshot as {
      title?: string;
      pageType?: string;
      sections?: Array<Record<string, unknown>>;
    };
    if (snap.title) page.title = snap.title;
    if (snap.pageType) page.pageType = snap.pageType;
    if (Array.isArray(snap.sections)) page.sections = snap.sections as never;
    page.revisionNumber += 1;
    page.updatedBy = new Types.ObjectId(actor.userId);
    await page.save();

    await this.saveRevision({
      entityType: 'WEBSITE_PAGE',
      entityId: page._id,
      revisionNumber: page.revisionNumber,
      snapshot: page.toObject() as unknown as Record<string, unknown>,
      actorId: actor.userId,
      note: `Restored from revision #${rev.revisionNumber}`,
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'WEBSITE_PAGE_REVISION_RESTORED',
      entityType: 'WebsitePage',
      entityId: pageId,
      afterState: { restoredRevision: rev.revisionNumber },
    });

    return page;
  }

  async deletePage(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Website page not found');
    }
    const page = await this.pageModel.findById(id);
    if (!page) throw new NotFoundException('Website page not found');
    if (page.isSystemPage || ['home', 'about', 'services', 'contact'].includes(page.slug)) {
      throw new BadRequestException(
        'System pages cannot be deleted; unpublish instead.',
      );
    }
    await page.deleteOne();
    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'WEBSITE_PAGE_DELETED',
      entityType: 'WebsitePage',
      entityId: id,
      beforeState: { slug: page.slug, title: page.title },
    });
    return { deleted: true, id };
  }

  // ==================== PORTFOLIO ====================

  async listPortfolio(query: {
    category?: BusinessDivision;
    status?: WebsiteContentStatus;
    featured?: boolean;
    search?: string;
  }) {
    const filter: FilterQuery<PortfolioProjectDocument> = {};
    if (query.category) filter.category = query.category;
    if (query.status) filter.status = query.status;
    if (query.featured !== undefined) filter.featured = query.featured;
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { location: rx }, { projectCode: rx }];
    }
    return this.portfolioModel
      .find(filter)
      .sort({ featured: -1, updatedAt: -1 })
      .lean();
  }

  async createPortfolio(
    dto: {
      title: string;
      slug?: string;
      category: BusinessDivision;
      description: string;
      location: string;
      completionDate?: string;
      customerReference?: string;
      coverImageId?: string;
      coverImageUrl?: string;
      galleryItems?: Array<{
        mediaId?: string;
        url: string;
        caption?: string;
        sortOrder?: number;
      }>;
      videoItems?: Array<{
        mediaId?: string;
        url: string;
        thumbnailUrl?: string;
        caption?: string;
      }>;
      beforeAfterPairs?: Array<{
        label: string;
        beforeUrl: string;
        afterUrl: string;
      }>;
      seoTitle?: string;
      metaDescription?: string;
      featured?: boolean;
      status?: WebsiteContentStatus;
    },
    actor: AuthenticatedUser,
  ) {
    const slug = normalizeSlug(dto.slug || dto.title);
    if (!slug) throw new BadRequestException('Valid portfolio slug is required');
    const exists = await this.portfolioModel.exists({ slug });
    if (exists) {
      throw new ConflictException(`Portfolio slug '${slug}' already exists`);
    }

    const projectCode = await this.counterService.nextCode(
      'PRF',
      LCW_ID_PREFIXES.PORTFOLIO,
    );
    const status = dto.status || WebsiteContentStatus.DRAFT;

    const created = await this.portfolioModel.create({
      projectCode,
      title: dto.title.trim(),
      slug,
      category: dto.category,
      description: dto.description.trim(),
      location: dto.location.trim(),
      completionDate: dto.completionDate ? new Date(dto.completionDate) : undefined,
      customerReference: dto.customerReference?.trim(),
      coverImageId: dto.coverImageId ? new Types.ObjectId(dto.coverImageId) : undefined,
      coverImageUrl: dto.coverImageUrl?.trim(),
      galleryItems: (dto.galleryItems || []).map((g, idx) => ({
        mediaId: g.mediaId ? new Types.ObjectId(g.mediaId) : undefined,
        url: g.url,
        caption: g.caption || '',
        sortOrder: g.sortOrder ?? idx,
      })),
      videoItems: (dto.videoItems || []).map((v) => ({
        mediaId: v.mediaId ? new Types.ObjectId(v.mediaId) : undefined,
        url: v.url,
        thumbnailUrl: v.thumbnailUrl,
        caption: v.caption || '',
      })),
      beforeAfterPairs: dto.beforeAfterPairs || [],
      seoTitle: dto.seoTitle?.trim(),
      metaDescription: dto.metaDescription?.trim(),
      featured: Boolean(dto.featured),
      status,
      publishedAt: status === WebsiteContentStatus.PUBLISHED ? new Date() : undefined,
      revisionNumber: 1,
      updatedBy: new Types.ObjectId(actor.userId),
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PORTFOLIO_PROJECT_CREATED',
      entityType: 'PortfolioProject',
      entityId: created._id.toString(),
      afterState: { projectCode, slug, status },
    });

    return created;
  }

  async updatePortfolio(
    id: string,
    dto: Partial<Parameters<WebsiteCmsService['createPortfolio']>[0]>,
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Portfolio project not found');
    }
    const proj = await this.portfolioModel.findById(id);
    if (!proj) throw new NotFoundException('Portfolio project not found');

    if (dto.title !== undefined) proj.title = dto.title.trim();
    if (dto.category !== undefined) proj.category = dto.category;
    if (dto.description !== undefined) proj.description = dto.description.trim();
    if (dto.location !== undefined) proj.location = dto.location.trim();
    if (dto.completionDate !== undefined) {
      proj.completionDate = dto.completionDate ? new Date(dto.completionDate) : undefined;
    }
    if (dto.customerReference !== undefined) {
      proj.customerReference = dto.customerReference?.trim();
    }
    if (dto.coverImageUrl !== undefined) proj.coverImageUrl = dto.coverImageUrl;
    if (dto.galleryItems !== undefined) {
      proj.galleryItems = dto.galleryItems.map((g, idx) => ({
        mediaId: g.mediaId ? new Types.ObjectId(g.mediaId) : undefined,
        url: g.url,
        caption: g.caption || '',
        sortOrder: g.sortOrder ?? idx,
      }));
    }
    if (dto.videoItems !== undefined) {
      proj.videoItems = dto.videoItems.map((v) => ({
        mediaId: v.mediaId ? new Types.ObjectId(v.mediaId) : undefined,
        url: v.url,
        thumbnailUrl: v.thumbnailUrl,
        caption: v.caption || '',
      }));
    }
    if (dto.beforeAfterPairs !== undefined) {
      proj.beforeAfterPairs = dto.beforeAfterPairs;
    }
    if (dto.seoTitle !== undefined) proj.seoTitle = dto.seoTitle?.trim();
    if (dto.metaDescription !== undefined) {
      proj.metaDescription = dto.metaDescription?.trim();
    }
    if (dto.featured !== undefined) proj.featured = dto.featured;
    if (dto.status !== undefined) {
      proj.status = dto.status;
      if (dto.status === WebsiteContentStatus.PUBLISHED && !proj.publishedAt) {
        proj.publishedAt = new Date();
      }
    }

    proj.revisionNumber += 1;
    proj.updatedBy = new Types.ObjectId(actor.userId);
    await proj.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PORTFOLIO_PROJECT_UPDATED',
      entityType: 'PortfolioProject',
      entityId: id,
      afterState: { projectCode: proj.projectCode, status: proj.status },
    });

    return proj;
  }

  async deletePortfolio(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Portfolio project not found');
    }
    const proj = await this.portfolioModel.findById(id);
    if (!proj) throw new NotFoundException('Portfolio project not found');

    await proj.deleteOne();
    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PORTFOLIO_PROJECT_DELETED',
      entityType: 'PortfolioProject',
      entityId: id,
      beforeState: { projectCode: proj.projectCode, title: proj.title },
    });
    return { deleted: true, id };
  }

  // ==================== TESTIMONIALS ====================

  async listTestimonials(query: {
    category?: TestimonialCategory;
    status?: WebsiteContentStatus;
  }) {
    const filter: FilterQuery<TestimonialDocument> = {};
    if (query.category) filter.category = query.category;
    if (query.status) filter.status = query.status;
    return this.testimonialModel
      .find(filter)
      .sort({ featured: -1, createdAt: -1 })
      .populate('approvedBy', 'fullName')
      .lean();
  }

  async createTestimonial(
    dto: {
      category: TestimonialCategory;
      customerDisplayName: string;
      serviceCategory: string;
      projectReference?: string;
      projectLocation?: string;
      quote: string;
      videoMediaId?: string;
      videoUrl?: string;
      thumbnailMediaId?: string;
      thumbnailUrl?: string;
      photoUrl?: string;
      captionsVtt?: string;
      consentApproved?: boolean;
      featured?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    const testimonialCode = await this.counterService.nextCode(
      'TST',
      LCW_ID_PREFIXES.TESTIMONIAL,
    );

    const created = await this.testimonialModel.create({
      testimonialCode,
      category: dto.category,
      customerDisplayName: dto.customerDisplayName.trim(),
      serviceCategory: dto.serviceCategory.trim(),
      projectReference: dto.projectReference?.trim(),
      projectLocation: dto.projectLocation?.trim(),
      quote: dto.quote.trim(),
      videoMediaId: dto.videoMediaId ? new Types.ObjectId(dto.videoMediaId) : undefined,
      videoUrl: dto.videoUrl?.trim(),
      thumbnailMediaId: dto.thumbnailMediaId
        ? new Types.ObjectId(dto.thumbnailMediaId)
        : undefined,
      thumbnailUrl: dto.thumbnailUrl?.trim(),
      photoUrl: dto.photoUrl?.trim(),
      captionsVtt: dto.captionsVtt?.trim(),
      consentApproved: Boolean(dto.consentApproved),
      featured: Boolean(dto.featured),
      status: WebsiteContentStatus.DRAFT,
      updatedBy: new Types.ObjectId(actor.userId),
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TESTIMONIAL_CREATED',
      entityType: 'Testimonial',
      entityId: created._id.toString(),
      afterState: { testimonialCode, category: dto.category },
    });

    return created;
  }

  async approveAndPublishTestimonial(
    id: string,
    dto: {
      consentApproved: boolean;
      publish: boolean;
      featured?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Testimonial not found');
    }
    const item = await this.testimonialModel.findById(id);
    if (!item) throw new NotFoundException('Testimonial not found');

    if (dto.publish && !dto.consentApproved) {
      throw new BadRequestException(
        'Explicit customer publication consent (consentApproved) is required before publishing',
      );
    }

    item.consentApproved = dto.consentApproved;
    if (dto.consentApproved) {
      item.approvedBy = new Types.ObjectId(actor.userId);
      item.approvedAt = new Date();
    }
    if (dto.featured !== undefined) item.featured = dto.featured;
    item.status = dto.publish
      ? WebsiteContentStatus.PUBLISHED
      : WebsiteContentStatus.UNPUBLISHED;
    if (dto.publish) {
      item.publishedAt = new Date();
    }
    item.updatedBy = new Types.ObjectId(actor.userId);
    await item.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: dto.publish ? 'TESTIMONIAL_PUBLISHED' : 'TESTIMONIAL_UNPUBLISHED',
      entityType: 'Testimonial',
      entityId: id,
      afterState: {
        consentApproved: item.consentApproved,
        status: item.status,
      },
    });

    return item;
  }

  async updateTestimonial(
    id: string,
    dto: Partial<Parameters<WebsiteCmsService['createTestimonial']>[0]> & {
      status?: WebsiteContentStatus;
    },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Testimonial not found');
    }
    const item = await this.testimonialModel.findById(id);
    if (!item) throw new NotFoundException('Testimonial not found');

    if (dto.category !== undefined) item.category = dto.category;
    if (dto.customerDisplayName !== undefined) {
      item.customerDisplayName = dto.customerDisplayName.trim();
    }
    if (dto.serviceCategory !== undefined) {
      item.serviceCategory = dto.serviceCategory.trim();
    }
    if (dto.projectReference !== undefined) {
      item.projectReference = dto.projectReference?.trim();
    }
    if (dto.projectLocation !== undefined) {
      item.projectLocation = dto.projectLocation?.trim();
    }
    if (dto.quote !== undefined) item.quote = dto.quote.trim();
    if (dto.videoUrl !== undefined) item.videoUrl = dto.videoUrl?.trim();
    if (dto.thumbnailUrl !== undefined) item.thumbnailUrl = dto.thumbnailUrl?.trim();
    if (dto.photoUrl !== undefined) item.photoUrl = dto.photoUrl?.trim();
    if (dto.captionsVtt !== undefined) item.captionsVtt = dto.captionsVtt?.trim();
    if (dto.consentApproved !== undefined) item.consentApproved = dto.consentApproved;
    if (dto.featured !== undefined) item.featured = dto.featured;
    if (dto.status !== undefined) {
      if (dto.status === WebsiteContentStatus.PUBLISHED && !item.consentApproved) {
        throw new BadRequestException(
          'Explicit customer publication consent (consentApproved) is required before publishing',
        );
      }
      item.status = dto.status;
      if (dto.status === WebsiteContentStatus.PUBLISHED && !item.publishedAt) {
        item.publishedAt = new Date();
      }
    }

    item.updatedBy = new Types.ObjectId(actor.userId);
    await item.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TESTIMONIAL_UPDATED',
      entityType: 'Testimonial',
      entityId: id,
      afterState: { testimonialCode: item.testimonialCode, status: item.status },
    });

    return item;
  }

  async deleteTestimonial(id: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Testimonial not found');
    }
    const item = await this.testimonialModel.findById(id);
    if (!item) throw new NotFoundException('Testimonial not found');

    await item.deleteOne();
    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TESTIMONIAL_DELETED',
      entityType: 'Testimonial',
      entityId: id,
      beforeState: {
        testimonialCode: item.testimonialCode,
        customerDisplayName: item.customerDisplayName,
      },
    });

    return { deleted: true, id };
  }

  // ==================== BLOG CATEGORIES & AUTHORS ====================

  async listBlogCategories(activeOnly = false) {
    await this.ensureBlogDefaultsSeeded();
    const filter: FilterQuery<BlogCategoryDocDocument> = activeOnly
      ? { isActive: true }
      : {};
    return this.blogCategoryModel.find(filter).sort({ sortOrder: 1, name: 1 }).lean();
  }

  async createBlogCategory(
    dto: {
      name: string;
      slug?: string;
      enumKey?: BlogCategory;
      description?: string;
      sortOrder?: number;
      isActive?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    if (!this.isSuperAdminActor(actor)) {
      throw new ForbiddenException('Only Super Admin can manage blog categories');
    }
    const slug = normalizeSlug(dto.slug || dto.name);
    if (!slug) throw new BadRequestException('Valid category slug is required');
    const exists = await this.blogCategoryModel.exists({ slug });
    if (exists) {
      throw new ConflictException(`Blog category '${slug}' already exists`);
    }

    const created = await this.blogCategoryModel.create({
      slug,
      name: dto.name.trim(),
      enumKey: dto.enumKey || BlogCategory.INDUSTRY_UPDATES,
      description: (dto.description || '').trim(),
      sortOrder: dto.sortOrder ?? 50,
      isActive: dto.isActive ?? true,
      isSystem: false,
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'BLOG_CATEGORY_CREATED',
      entityType: 'BlogCategoryConfig',
      entityId: created._id.toString(),
      afterState: { slug, name: created.name },
    });

    return created;
  }

  async updateBlogCategory(
    id: string,
    dto: {
      name?: string;
      description?: string;
      sortOrder?: number;
      isActive?: boolean;
      enumKey?: BlogCategory;
    },
    actor: AuthenticatedUser,
  ) {
    if (!this.isSuperAdminActor(actor)) {
      throw new ForbiddenException('Only Super Admin can update blog categories');
    }
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Blog category not found');
    }
    const cat = await this.blogCategoryModel.findById(id);
    if (!cat) throw new NotFoundException('Blog category not found');

    if (dto.name !== undefined) cat.name = dto.name.trim();
    if (dto.description !== undefined) cat.description = dto.description.trim();
    if (dto.sortOrder !== undefined) cat.sortOrder = dto.sortOrder;
    if (dto.isActive !== undefined) cat.isActive = dto.isActive;
    if (dto.enumKey !== undefined) cat.enumKey = dto.enumKey;
    await cat.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'BLOG_CATEGORY_UPDATED',
      entityType: 'BlogCategoryConfig',
      entityId: id,
      afterState: { slug: cat.slug, name: cat.name, isActive: cat.isActive },
    });

    return cat;
  }

  async listBlogAuthors(activeOnly = false) {
    await this.ensureBlogDefaultsSeeded();
    const filter: FilterQuery<BlogAuthorDocument> = activeOnly
      ? { isActive: true }
      : {};
    return this.blogAuthorModel.find(filter).sort({ name: 1 }).lean();
  }

  async createBlogAuthor(
    dto: {
      name: string;
      slug?: string;
      roleTitle: string;
      bio?: string;
      avatarMediaId?: string;
      avatarUrl?: string;
    },
    actor: AuthenticatedUser,
  ) {
    const slug = normalizeSlug(dto.slug || dto.name);
    if (!slug) throw new BadRequestException('Valid author slug is required');
    const exists = await this.blogAuthorModel.exists({ slug });
    if (exists) {
      throw new ConflictException(`Author slug '${slug}' already exists`);
    }
    const created = await this.blogAuthorModel.create({
      slug,
      name: dto.name.trim(),
      roleTitle: dto.roleTitle.trim(),
      bio: (dto.bio || '').trim(),
      avatarMediaId:
        dto.avatarMediaId && Types.ObjectId.isValid(dto.avatarMediaId)
          ? new Types.ObjectId(dto.avatarMediaId)
          : undefined,
      avatarUrl: dto.avatarUrl?.trim(),
      isActive: true,
    });
    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'BLOG_AUTHOR_CREATED',
      entityType: 'BlogAuthor',
      entityId: created._id.toString(),
      afterState: { name: created.name, roleTitle: created.roleTitle },
    });
    return created;
  }

  async updateBlogAuthor(
    id: string,
    dto: {
      name?: string;
      roleTitle?: string;
      bio?: string;
      avatarMediaId?: string;
      avatarUrl?: string;
      isActive?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Author profile not found');
    }
    const author = await this.blogAuthorModel.findById(id);
    if (!author) throw new NotFoundException('Author profile not found');

    if (dto.name !== undefined) author.name = dto.name.trim();
    if (dto.roleTitle !== undefined) author.roleTitle = dto.roleTitle.trim();
    if (dto.bio !== undefined) author.bio = dto.bio.trim();
    if (dto.avatarMediaId !== undefined) {
      author.avatarMediaId =
        dto.avatarMediaId && Types.ObjectId.isValid(dto.avatarMediaId)
          ? new Types.ObjectId(dto.avatarMediaId)
          : undefined;
    }
    if (dto.avatarUrl !== undefined) author.avatarUrl = dto.avatarUrl?.trim();
    if (dto.isActive !== undefined) author.isActive = dto.isActive;
    await author.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'BLOG_AUTHOR_UPDATED',
      entityType: 'BlogAuthor',
      entityId: id,
      afterState: { name: author.name, isActive: author.isActive },
    });
    return author;
  }

  // ==================== BLOG ====================

  async listBlogs(query: {
    category?: BlogCategory;
    categorySlug?: string;
    status?: WebsiteContentStatus;
    search?: string;
  }) {
    await this.promoteDueScheduledContent();
    const filter: FilterQuery<BlogPostDocument> = {};
    if (query.category) filter.category = query.category;
    if (query.categorySlug) filter.categorySlug = normalizeSlug(query.categorySlug);
    if (query.status) filter.status = query.status;
    if (query.search?.trim()) {
      const rx = new RegExp(
        query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
      filter.$or = [{ title: rx }, { excerpt: rx }, { tags: rx }, { focusKeyword: rx }];
    }
    return this.blogModel.find(filter).sort({ updatedAt: -1 }).lean();
  }

  async checkBlogSlug(slugInput: string, excludeId?: string) {
    const normalizedSlug = normalizeSlug(slugInput);
    if (!normalizedSlug) {
      return { available: false, normalizedSlug: '' };
    }
    const filter: FilterQuery<BlogPostDocument> = { slug: normalizedSlug };
    if (excludeId && Types.ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }
    const exists = await this.blogModel.exists(filter);
    return { available: !exists, normalizedSlug };
  }

  async getBlogById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Blog post not found');
    }
    const post = await this.blogModel.findById(id).lean();
    if (!post) throw new NotFoundException('Blog post not found');
    return post;
  }

  async createBlog(
    dto: {
      title: string;
      slug?: string;
      category: BlogCategory;
      categorySlug?: string;
      categoryId?: string;
      excerpt: string;
      contentHtml: string;
      contentJson?: Record<string, unknown>;
      coverMediaId?: string;
      coverImageUrl?: string;
      coverAlt?: string;
      coverCaption?: string;
      coverCredit?: string;
      coverFocalPoint?: { x: number; y: number };
      coverCropAspect?: string;
      authorId?: string;
      authorName?: string;
      authorRoleTitle?: string;
      authorAvatarUrl?: string;
      tags?: string[];
      relatedServiceSlugs?: string[];
      downloadableResources?: Array<{ label: string; url: string; mediaId?: string }>;
      featured?: boolean;
      seoTitle?: string;
      metaDescription?: string;
      focusKeyword?: string;
      secondaryKeywords?: string[];
      canonicalUrl?: string;
      ogTitle?: string;
      ogDescription?: string;
      ogImageUrl?: string;
      noIndex?: boolean;
      includeInSitemap?: boolean;
      status?: WebsiteContentStatus;
      scheduledPublishAt?: string;
    },
    actor: AuthenticatedUser,
  ) {
    const slug = normalizeSlug(dto.slug || dto.title);
    if (!slug) throw new BadRequestException('Valid blog slug is required');
    const exists = await this.blogModel.exists({ slug });
    if (exists) throw new ConflictException(`Blog slug '${slug}' already exists`);

    const requestedStatus = dto.status || WebsiteContentStatus.DRAFT;
    const isPublishAction = [
      WebsiteContentStatus.APPROVED,
      WebsiteContentStatus.SCHEDULED,
      WebsiteContentStatus.PUBLISHED,
      WebsiteContentStatus.UNPUBLISHED,
      WebsiteContentStatus.ARCHIVED,
    ].includes(requestedStatus);
    if (isPublishAction && !this.hasBlogPublishPermission(actor)) {
      throw new ForbiddenException(
        'Publishing permission (blog.publish) is required for this status',
      );
    }

    const analyzed = analyzeAndSanitizeBlogHtml(dto.contentHtml);
    if (!analyzed.sanitizedHtml) {
      throw new BadRequestException('Article content is required');
    }

    const inlineIds = extractReferencedMediaIdsFromHtml(analyzed.sanitizedHtml)
      .filter((mid) => Types.ObjectId.isValid(mid))
      .map((mid) => new Types.ObjectId(mid));

    let resolvedAuthorName =
      dto.authorName?.trim() || 'LIFTCRAFT WORKS Engineering Team';
    let resolvedAuthorRole = dto.authorRoleTitle?.trim();
    let resolvedAuthorAvatar = dto.authorAvatarUrl?.trim();
    if (dto.authorId && Types.ObjectId.isValid(dto.authorId)) {
      const authorDoc = await this.blogAuthorModel.findById(dto.authorId).lean();
      if (authorDoc) {
        resolvedAuthorName = authorDoc.name;
        resolvedAuthorRole = authorDoc.roleTitle;
        resolvedAuthorAvatar = authorDoc.avatarUrl || resolvedAuthorAvatar;
      }
    }

    let resolvedCategorySlug = dto.categorySlug
      ? normalizeSlug(dto.categorySlug)
      : undefined;
    let resolvedCategoryId =
      dto.categoryId && Types.ObjectId.isValid(dto.categoryId)
        ? new Types.ObjectId(dto.categoryId)
        : undefined;
    if (!resolvedCategorySlug) {
      const catDoc = await this.blogCategoryModel
        .findOne({ enumKey: dto.category })
        .lean();
      if (catDoc) {
        resolvedCategorySlug = catDoc.slug;
        resolvedCategoryId = resolvedCategoryId || catDoc._id;
      }
    }

    const postCode = await this.counterService.nextCode(
      'BLG',
      LCW_ID_PREFIXES.BLOG,
    );

    const now = new Date();
    const created = await this.blogModel.create({
      postCode,
      title: dto.title.trim(),
      slug,
      category: dto.category,
      categorySlug: resolvedCategorySlug,
      categoryId: resolvedCategoryId,
      excerpt: dto.excerpt.trim(),
      contentHtml: analyzed.sanitizedHtml,
      contentJson: dto.contentJson,
      coverMediaId:
        dto.coverMediaId && Types.ObjectId.isValid(dto.coverMediaId)
          ? new Types.ObjectId(dto.coverMediaId)
          : undefined,
      coverImageUrl: dto.coverImageUrl?.trim(),
      coverAlt: dto.coverAlt?.trim(),
      coverCaption: dto.coverCaption?.trim(),
      coverCredit: dto.coverCredit?.trim(),
      coverFocalPoint: dto.coverFocalPoint,
      coverCropAspect: dto.coverCropAspect?.trim(),
      inlineMediaIds: inlineIds,
      authorId:
        dto.authorId && Types.ObjectId.isValid(dto.authorId)
          ? new Types.ObjectId(dto.authorId)
          : undefined,
      authorName: resolvedAuthorName,
      authorRoleTitle: resolvedAuthorRole,
      authorAvatarUrl: resolvedAuthorAvatar,
      tags: (dto.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean),
      relatedServiceSlugs: (dto.relatedServiceSlugs || [])
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
      downloadableResources: (dto.downloadableResources || []).filter(
        (r) => r.label?.trim() && r.url?.trim(),
      ),
      tocItems: analyzed.tocItems,
      wordCount: analyzed.wordCount,
      charCount: analyzed.charCount,
      readingTimeMinutes: analyzed.readingTimeMinutes,
      featured: Boolean(dto.featured),
      seoTitle: dto.seoTitle?.trim(),
      metaDescription: dto.metaDescription?.trim(),
      focusKeyword: dto.focusKeyword?.trim(),
      secondaryKeywords: (dto.secondaryKeywords || [])
        .map((k) => k.trim())
        .filter(Boolean),
      canonicalUrl: dto.canonicalUrl?.trim(),
      ogTitle: dto.ogTitle?.trim(),
      ogDescription: dto.ogDescription?.trim(),
      ogImageUrl: dto.ogImageUrl?.trim(),
      noIndex: Boolean(dto.noIndex),
      includeInSitemap: dto.includeInSitemap ?? true,
      status: requestedStatus,
      approvedAt:
        requestedStatus === WebsiteContentStatus.APPROVED ||
        requestedStatus === WebsiteContentStatus.PUBLISHED
          ? now
          : undefined,
      approvedBy:
        requestedStatus === WebsiteContentStatus.APPROVED ||
        requestedStatus === WebsiteContentStatus.PUBLISHED
          ? new Types.ObjectId(actor.userId)
          : undefined,
      scheduledPublishAt: dto.scheduledPublishAt
        ? new Date(dto.scheduledPublishAt)
        : undefined,
      publishedAt:
        requestedStatus === WebsiteContentStatus.PUBLISHED ? now : undefined,
      revisionNumber: 1,
      updatedBy: new Types.ObjectId(actor.userId),
    });

    await this.saveRevision({
      entityType: 'BLOG_POST',
      entityId: created._id,
      revisionNumber: 1,
      snapshot: created.toObject() as unknown as Record<string, unknown>,
      actorId: actor.userId,
      note: 'Initial article draft',
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action:
        requestedStatus === WebsiteContentStatus.PUBLISHED
          ? 'BLOG_POST_PUBLISHED'
          : 'BLOG_POST_CREATED',
      entityType: 'BlogPost',
      entityId: created._id.toString(),
      afterState: { postCode, slug, status: requestedStatus },
    });

    return created;
  }

  async updateBlog(
    id: string,
    dto: Partial<Parameters<WebsiteCmsService['createBlog']>[0]> & {
      note?: string;
    },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Blog post not found');
    }
    const post = await this.blogModel.findById(id);
    if (!post) throw new NotFoundException('Blog post not found');

    if (dto.status !== undefined) {
      const needsPublish = [
        WebsiteContentStatus.APPROVED,
        WebsiteContentStatus.SCHEDULED,
        WebsiteContentStatus.PUBLISHED,
        WebsiteContentStatus.UNPUBLISHED,
        WebsiteContentStatus.ARCHIVED,
      ].includes(dto.status);
      if (needsPublish && !this.hasBlogPublishPermission(actor)) {
        throw new ForbiddenException(
          'Publishing permission (blog.publish) is required to transition status',
        );
      }
      if (dto.status === WebsiteContentStatus.SCHEDULED && !dto.scheduledPublishAt && !post.scheduledPublishAt) {
        throw new BadRequestException(
          'Scheduled publish date & time is required',
        );
      }
    }

    if (dto.slug !== undefined) {
      const nextSlug = normalizeSlug(dto.slug);
      if (!nextSlug) throw new BadRequestException('Valid blog slug is required');
      if (nextSlug !== post.slug) {
        const collision = await this.blogModel.exists({
          slug: nextSlug,
          _id: { $ne: post._id },
        });
        if (collision) {
          throw new ConflictException(`Blog slug '${nextSlug}' already exists`);
        }
        post.slug = nextSlug;
      }
    }

    if (dto.title !== undefined) post.title = dto.title.trim();
    if (dto.category !== undefined) post.category = dto.category;
    if (dto.categorySlug !== undefined) {
      post.categorySlug = dto.categorySlug
        ? normalizeSlug(dto.categorySlug)
        : undefined;
    }
    if (dto.categoryId !== undefined) {
      post.categoryId =
        dto.categoryId && Types.ObjectId.isValid(dto.categoryId)
          ? new Types.ObjectId(dto.categoryId)
          : undefined;
    }
    if (dto.excerpt !== undefined) post.excerpt = dto.excerpt.trim();
    if (dto.contentHtml !== undefined) {
      const analyzed = analyzeAndSanitizeBlogHtml(dto.contentHtml);
      post.contentHtml = analyzed.sanitizedHtml;
      post.tocItems = analyzed.tocItems as never;
      post.wordCount = analyzed.wordCount;
      post.charCount = analyzed.charCount;
      post.readingTimeMinutes = analyzed.readingTimeMinutes;
      post.inlineMediaIds = extractReferencedMediaIdsFromHtml(
        analyzed.sanitizedHtml,
      )
        .filter((mid) => Types.ObjectId.isValid(mid))
        .map((mid) => new Types.ObjectId(mid));
    }
    if (dto.contentJson !== undefined) post.contentJson = dto.contentJson;
    if (dto.coverMediaId !== undefined) {
      post.coverMediaId =
        dto.coverMediaId && Types.ObjectId.isValid(dto.coverMediaId)
          ? new Types.ObjectId(dto.coverMediaId)
          : undefined;
    }
    if (dto.coverImageUrl !== undefined) {
      post.coverImageUrl = dto.coverImageUrl?.trim() || undefined;
    }
    if (dto.coverAlt !== undefined) post.coverAlt = dto.coverAlt?.trim();
    if (dto.coverCaption !== undefined) {
      post.coverCaption = dto.coverCaption?.trim();
    }
    if (dto.coverCredit !== undefined) {
      post.coverCredit = dto.coverCredit?.trim();
    }
    if (dto.coverFocalPoint !== undefined) {
      post.coverFocalPoint = dto.coverFocalPoint;
    }
    if (dto.coverCropAspect !== undefined) {
      post.coverCropAspect = dto.coverCropAspect?.trim();
    }

    if (dto.authorId !== undefined) {
      if (dto.authorId && Types.ObjectId.isValid(dto.authorId)) {
        post.authorId = new Types.ObjectId(dto.authorId);
        const authorDoc = await this.blogAuthorModel.findById(dto.authorId).lean();
        if (authorDoc) {
          post.authorName = authorDoc.name;
          post.authorRoleTitle = authorDoc.roleTitle;
          post.authorAvatarUrl = authorDoc.avatarUrl;
        }
      } else {
        post.authorId = undefined;
      }
    }
    if (dto.authorName !== undefined) post.authorName = dto.authorName.trim();
    if (dto.authorRoleTitle !== undefined) {
      post.authorRoleTitle = dto.authorRoleTitle?.trim();
    }
    if (dto.authorAvatarUrl !== undefined) {
      post.authorAvatarUrl = dto.authorAvatarUrl?.trim();
    }
    if (dto.tags !== undefined) {
      post.tags = dto.tags.map((t) => t.trim().toLowerCase()).filter(Boolean);
    }
    if (dto.relatedServiceSlugs !== undefined) {
      post.relatedServiceSlugs = dto.relatedServiceSlugs
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    }
    if (dto.downloadableResources !== undefined) {
      post.downloadableResources = dto.downloadableResources.filter(
        (r) => r.label?.trim() && r.url?.trim(),
      ) as never;
    }
    if (dto.featured !== undefined) post.featured = Boolean(dto.featured);
    if (dto.seoTitle !== undefined) post.seoTitle = dto.seoTitle?.trim();
    if (dto.metaDescription !== undefined) {
      post.metaDescription = dto.metaDescription?.trim();
    }
    if (dto.focusKeyword !== undefined) {
      post.focusKeyword = dto.focusKeyword?.trim();
    }
    if (dto.secondaryKeywords !== undefined) {
      post.secondaryKeywords = dto.secondaryKeywords
        .map((k) => k.trim())
        .filter(Boolean);
    }
    if (dto.canonicalUrl !== undefined) {
      post.canonicalUrl = dto.canonicalUrl?.trim();
    }
    if (dto.ogTitle !== undefined) post.ogTitle = dto.ogTitle?.trim();
    if (dto.ogDescription !== undefined) {
      post.ogDescription = dto.ogDescription?.trim();
    }
    if (dto.ogImageUrl !== undefined) post.ogImageUrl = dto.ogImageUrl?.trim();
    if (dto.noIndex !== undefined) post.noIndex = Boolean(dto.noIndex);
    if (dto.includeInSitemap !== undefined) {
      post.includeInSitemap = Boolean(dto.includeInSitemap);
    }
    if (dto.scheduledPublishAt !== undefined) {
      post.scheduledPublishAt = dto.scheduledPublishAt
        ? new Date(dto.scheduledPublishAt)
        : undefined;
    }

    const now = new Date();
    if (dto.status !== undefined) {
      post.status = dto.status;
      if (
        dto.status === WebsiteContentStatus.APPROVED ||
        dto.status === WebsiteContentStatus.PUBLISHED
      ) {
        post.approvedAt = post.approvedAt || now;
        post.approvedBy = post.approvedBy || new Types.ObjectId(actor.userId);
      }
      if (dto.status === WebsiteContentStatus.PUBLISHED) {
        post.publishedAt = post.publishedAt || now;
      }
      if (dto.status === WebsiteContentStatus.ARCHIVED) {
        post.archivedAt = now;
      }
    }

    post.revisionNumber += 1;
    post.updatedBy = new Types.ObjectId(actor.userId);
    await post.save();

    await this.saveRevision({
      entityType: 'BLOG_POST',
      entityId: post._id,
      revisionNumber: post.revisionNumber,
      snapshot: post.toObject() as unknown as Record<string, unknown>,
      actorId: actor.userId,
      note: dto.note || 'Updated article',
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action:
        dto.status === WebsiteContentStatus.PUBLISHED
          ? 'BLOG_POST_PUBLISHED'
          : dto.status === WebsiteContentStatus.UNPUBLISHED
            ? 'BLOG_POST_UNPUBLISHED'
            : dto.status === WebsiteContentStatus.ARCHIVED
              ? 'BLOG_POST_ARCHIVED'
              : 'BLOG_POST_UPDATED',
      entityType: 'BlogPost',
      entityId: id,
      afterState: {
        slug: post.slug,
        status: post.status,
        revisionNumber: post.revisionNumber,
      },
    });

    return post;
  }

  async restoreBlogRevision(
    blogId: string,
    revisionId: string,
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(blogId) || !Types.ObjectId.isValid(revisionId)) {
      throw new NotFoundException('Article or revision not found');
    }
    const post = await this.blogModel.findById(blogId);
    const rev = await this.revisionModel.findOne({
      _id: new Types.ObjectId(revisionId),
      entityType: 'BLOG_POST',
      entityId: new Types.ObjectId(blogId),
    });
    if (!post || !rev) {
      throw new NotFoundException('Article or revision not found');
    }

    const snap = rev.snapshot as Record<string, unknown>;
    if (typeof snap.title === 'string') post.title = snap.title;
    if (typeof snap.excerpt === 'string') post.excerpt = snap.excerpt;
    if (typeof snap.contentHtml === 'string') {
      const analyzed = analyzeAndSanitizeBlogHtml(snap.contentHtml);
      post.contentHtml = analyzed.sanitizedHtml;
      post.tocItems = analyzed.tocItems as never;
      post.wordCount = analyzed.wordCount;
      post.charCount = analyzed.charCount;
      post.readingTimeMinutes = analyzed.readingTimeMinutes;
    }
    if (snap.contentJson && typeof snap.contentJson === 'object') {
      post.contentJson = snap.contentJson as Record<string, unknown>;
    }
    if (typeof snap.coverImageUrl === 'string' || snap.coverImageUrl === undefined) {
      post.coverImageUrl = snap.coverImageUrl as string | undefined;
    }
    if (typeof snap.coverAlt === 'string' || snap.coverAlt === undefined) {
      post.coverAlt = snap.coverAlt as string | undefined;
    }
    if (typeof snap.seoTitle === 'string' || snap.seoTitle === undefined) {
      post.seoTitle = snap.seoTitle as string | undefined;
    }
    if (typeof snap.metaDescription === 'string' || snap.metaDescription === undefined) {
      post.metaDescription = snap.metaDescription as string | undefined;
    }
    if (Array.isArray(snap.tags)) {
      post.tags = snap.tags.map(String);
    }

    post.revisionNumber += 1;
    post.updatedBy = new Types.ObjectId(actor.userId);
    await post.save();

    await this.saveRevision({
      entityType: 'BLOG_POST',
      entityId: post._id,
      revisionNumber: post.revisionNumber,
      snapshot: post.toObject() as unknown as Record<string, unknown>,
      actorId: actor.userId,
      note: `Restored from revision #${rev.revisionNumber}`,
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'BLOG_POST_REVISION_RESTORED',
      entityType: 'BlogPost',
      entityId: blogId,
      afterState: { restoredRevision: rev.revisionNumber },
    });

    return post;
  }

  generateBlogWritingAssist(input: {
    title: string;
    category: BlogCategory;
    focusKeyword?: string;
    contentHtml?: string;
  }) {
    const cleanTitle = (input.title || 'Technical Engineering Guide').trim();
    const keyword = (input.focusKeyword || cleanTitle).trim();
    const catLabel = input.category.replace(/_/g, ' ').toLowerCase();
    const suggestedSeoTitle = `${cleanTitle.slice(0, 46)} | LIFTCRAFT WORKS`;
    const suggestedMetaDescription =
      `Practical ${catLabel} engineering guide covering ${keyword}: planning specs, safety checks, maintenance intervals, and site readiness by LIFTCRAFT WORKS.`
        .slice(0, 155);
    const suggestedAltText = `LIFTCRAFT WORKS ${keyword} engineering installation overview`;
    const outlineHtml = [
      `<h2>Overview &amp; Technical Requirements for ${keyword}</h2>`,
      `<p>Summarize site scope, compliance checks, and operational goals before scheduling installation or maintenance.</p>`,
      `<h2>Key Engineering &amp; Safety Specifications</h2>`,
      `<ul><li>Inspect structural clearance, power load capacity, and earthing readiness.</li><li>Verify equipment certification and OEM spare availability.</li></ul>`,
      `<h3>Inspection &amp; Preventive Maintenance Checklist</h3>`,
      `<p>Document scheduled monthly and quarterly engineering checks to sustain uptime.</p>`,
      `<h2>When to Schedule a Professional Site Assessment</h2>`,
      `<p>Engage qualified engineers early during civil planning, modernization, or AMC renewals.</p>`,
    ].join('');

    return {
      requiresHumanApproval: true,
      suggestedSeoTitle,
      suggestedMetaDescription,
      suggestedAltText,
      outlineHtml,
    };
  }

  // ==================== SEO MANAGER ====================

  async listSeoSettings(
    query: {
      page?: number | string;
      limit?: number | string;
      search?: string;
      sortBy?: string;
      sortOrder?: string;
    } = {},
  ) {
    const pagination = resolveNestPagination(query as Record<string, unknown>, {
      defaultLimit: 10,
      defaultSortBy: 'routePath',
      defaultSortOrder: 'asc',
      allowedSortFields: ['routePath', 'seoTitle', 'updatedAt'],
    });
    const filter: Record<string, unknown> = {};
    const rx = buildSearchRegex(pagination.search);
    if (rx) {
      filter.$or = [
        { routePath: rx },
        { seoTitle: rx },
        { metaDescription: rx },
      ];
    }
    const [items, total] = await Promise.all([
      this.seoModel
        .find(filter)
        .sort(pagination.sort)
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      this.seoModel.countDocuments(filter),
    ]);
    return formatNestPaginated(items, total, pagination.page, pagination.limit);
  }

  async upsertSeoSetting(
    dto: {
      routePath: string;
      seoTitle: string;
      metaDescription: string;
      canonicalUrl?: string;
      ogImageUrl?: string;
      socialDescription?: string;
      defaultImageAlt?: string;
      noIndex?: boolean;
      includeInSitemap?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    const cleanPath = `/${dto.routePath.trim().replace(/^\/+/, '').toLowerCase()}`
      .replace(/\/+$/, '') || '/';

    const updated = await this.seoModel.findOneAndUpdate(
      { routePath: cleanPath },
      {
        $set: {
          routePath: cleanPath,
          seoTitle: dto.seoTitle.trim(),
          metaDescription: dto.metaDescription.trim(),
          canonicalUrl: dto.canonicalUrl?.trim(),
          ogImageUrl: dto.ogImageUrl?.trim(),
          socialDescription: dto.socialDescription?.trim(),
          defaultImageAlt: dto.defaultImageAlt?.trim(),
          noIndex: Boolean(dto.noIndex),
          includeInSitemap: dto.includeInSitemap ?? true,
          updatedBy: new Types.ObjectId(actor.userId),
        },
      },
      { upsert: true, new: true },
    );

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SEO_SETTING_UPDATED',
      entityType: 'SeoSetting',
      entityId: updated._id.toString(),
      afterState: { routePath: cleanPath, noIndex: updated.noIndex },
    });

    return updated;
  }

  // ==================== PUBLIC WEBSITE READ APIs ====================

  async getPublicPageBySlug(slug: string) {
    await this.promoteDueScheduledContent();
    return this.pageModel
      .findOne({ slug: normalizeSlug(slug), status: WebsiteContentStatus.PUBLISHED })
      .select('slug title pageType sections publishedAt updatedAt')
      .lean();
  }

  async getPublicPortfolio(category?: BusinessDivision) {
    const filter: FilterQuery<PortfolioProjectDocument> = {
      status: WebsiteContentStatus.PUBLISHED,
    };
    if (category) filter.category = category;
    return this.portfolioModel
      .find(filter)
      .sort({ featured: -1, publishedAt: -1 })
      .select(
        'projectCode title slug category description location completionDate coverImageUrl galleryItems videoItems beforeAfterPairs seoTitle metaDescription featured publishedAt',
      )
      .lean();
  }

  async getPublicTestimonials(category?: TestimonialCategory) {
    const filter: FilterQuery<TestimonialDocument> = {
      status: WebsiteContentStatus.PUBLISHED,
      consentApproved: true,
    };
    if (category) filter.category = category;
    return this.testimonialModel
      .find(filter)
      .sort({ featured: -1, publishedAt: -1 })
      .select(
        'testimonialCode category customerDisplayName serviceCategory projectReference projectLocation quote videoUrl thumbnailUrl photoUrl captionsVtt featured publishedAt',
      )
      .lean();
  }

  async getPublicBlogCategories() {
    return this.listBlogCategories(true);
  }

  async getPublicBlogAuthors() {
    return this.listBlogAuthors(true);
  }

  async getPublicBlogs(categoryOrSlug?: BlogCategory | string) {
    await this.promoteDueScheduledContent();
    const filter: FilterQuery<BlogPostDocument> = {
      status: WebsiteContentStatus.PUBLISHED,
    };
    if (categoryOrSlug) {
      if (Object.values(BlogCategory).includes(categoryOrSlug as BlogCategory)) {
        filter.category = categoryOrSlug as BlogCategory;
      } else {
        filter.$or = [
          { categorySlug: normalizeSlug(categoryOrSlug) },
          { category: categoryOrSlug.toUpperCase().replace(/-/g, '_') },
        ];
      }
    }
    return this.blogModel
      .find(filter)
      .sort({ featured: -1, publishedAt: -1 })
      .select(
        'postCode title slug category categorySlug excerpt coverImageUrl coverAlt coverFocalPoint authorName authorRoleTitle authorAvatarUrl tags featured readingTimeMinutes seoTitle metaDescription publishedAt updatedAt',
      )
      .lean();
  }

  async getPublicBlogBySlug(slug: string): Promise<{
    post: Record<string, unknown>;
    related: Array<Record<string, unknown>>;
  } | null> {
    await this.promoteDueScheduledContent();
    const post = await this.blogModel
      .findOne({
        slug: normalizeSlug(slug),
        status: WebsiteContentStatus.PUBLISHED,
      })
      .lean();
    if (!post) return null;

    const analyzed = analyzeAndSanitizeBlogHtml(post.contentHtml || '');

    const related = await this.blogModel
      .find({
        _id: { $ne: post._id },
        category: post.category,
        status: WebsiteContentStatus.PUBLISHED,
      })
      .sort({ featured: -1, publishedAt: -1 })
      .limit(3)
      .select(
        'postCode title slug category categorySlug excerpt coverImageUrl coverAlt authorName readingTimeMinutes publishedAt',
      )
      .lean();

    return {
      post: {
        ...(post as unknown as Record<string, unknown>),
        contentHtml: analyzed.sanitizedHtml,
        tocItems:
          post.tocItems && post.tocItems.length > 0
            ? post.tocItems
            : analyzed.tocItems,
        wordCount: post.wordCount || analyzed.wordCount,
        readingTimeMinutes: post.readingTimeMinutes || analyzed.readingTimeMinutes,
      },
      related: related as unknown as Array<Record<string, unknown>>,
    };
  }

  async recordPublicBlogView(slug: string) {
    const clean = normalizeSlug(slug);
    if (!clean) return { counted: false };
    await this.blogModel.updateOne(
      { slug: clean, status: WebsiteContentStatus.PUBLISHED },
      { $inc: { viewCount: 1 }, $set: { lastViewedAt: new Date() } },
    );
    return { counted: true };
  }

  async getPublicSeoList() {
    return this.seoModel
      .find()
      .select('routePath seoTitle metaDescription canonicalUrl ogImageUrl socialDescription noIndex includeInSitemap updatedAt')
      .lean();
  }
}

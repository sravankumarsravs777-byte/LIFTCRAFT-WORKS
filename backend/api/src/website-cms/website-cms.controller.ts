import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  BlogCategory,
  BusinessDivision,
  TestimonialCategory,
  WebsiteContentStatus,
} from '@lcw/shared';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { WebsiteCmsService } from './website-cms.service';

class CreatePageDto {
  @IsString()
  slug: string;

  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  pageType?: string;

  @IsOptional()
  @IsArray()
  sections?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsBoolean()
  isSystemPage?: boolean;

  @IsOptional()
  @IsEnum(WebsiteContentStatus)
  status?: WebsiteContentStatus;

  @IsOptional()
  @IsDateString()
  scheduledPublishAt?: string;
}

class PublishStatusDto {
  @IsEnum(WebsiteContentStatus)
  status: WebsiteContentStatus;

  @IsOptional()
  @IsDateString()
  scheduledPublishAt?: string;
}

class CreatePortfolioDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsEnum(BusinessDivision)
  category: BusinessDivision;

  @IsString()
  description: string;

  @IsString()
  location: string;

  @IsOptional()
  @IsDateString()
  completionDate?: string;

  @IsOptional()
  @IsString()
  customerReference?: string;

  @IsOptional()
  @IsString()
  coverImageId?: string;

  @IsOptional()
  @IsString()
  coverImageUrl?: string;

  @IsOptional()
  @IsArray()
  galleryItems?: Array<{
    mediaId?: string;
    url: string;
    caption?: string;
    sortOrder?: number;
  }>;

  @IsOptional()
  @IsArray()
  videoItems?: Array<{
    mediaId?: string;
    url: string;
    thumbnailUrl?: string;
    caption?: string;
  }>;

  @IsOptional()
  @IsArray()
  beforeAfterPairs?: Array<{
    label: string;
    beforeUrl: string;
    afterUrl: string;
  }>;

  @IsOptional()
  @IsString()
  seoTitle?: string;

  @IsOptional()
  @IsString()
  metaDescription?: string;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @IsEnum(WebsiteContentStatus)
  status?: WebsiteContentStatus;
}

class CreateTestimonialDto {
  @IsEnum(TestimonialCategory)
  category: TestimonialCategory;

  @IsString()
  customerDisplayName: string;

  @IsString()
  serviceCategory: string;

  @IsOptional()
  @IsString()
  projectReference?: string;

  @IsOptional()
  @IsString()
  projectLocation?: string;

  @IsString()
  quote: string;

  @IsOptional()
  @IsString()
  videoMediaId?: string;

  @IsOptional()
  @IsString()
  videoUrl?: string;

  @IsOptional()
  @IsString()
  thumbnailMediaId?: string;

  @IsOptional()
  @IsString()
  thumbnailUrl?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  captionsVtt?: string;

  @IsOptional()
  @IsBoolean()
  consentApproved?: boolean;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;
}

class ApproveTestimonialDto {
  @IsBoolean()
  consentApproved: boolean;

  @IsBoolean()
  publish: boolean;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;
}

class CreateBlogDto {
  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsEnum(BlogCategory)
  category: BlogCategory;

  @IsOptional()
  @IsString()
  categorySlug?: string;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsString()
  excerpt: string;

  @IsString()
  contentHtml: string;

  @IsOptional()
  @IsObject()
  contentJson?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  coverMediaId?: string;

  @IsOptional()
  @IsString()
  coverImageUrl?: string;

  @IsOptional()
  @IsString()
  coverAlt?: string;

  @IsOptional()
  @IsString()
  coverCaption?: string;

  @IsOptional()
  @IsString()
  coverCredit?: string;

  @IsOptional()
  @IsObject()
  coverFocalPoint?: { x: number; y: number };

  @IsOptional()
  @IsString()
  coverCropAspect?: string;

  @IsOptional()
  @IsString()
  authorId?: string;

  @IsOptional()
  @IsString()
  authorName?: string;

  @IsOptional()
  @IsString()
  authorRoleTitle?: string;

  @IsOptional()
  @IsString()
  authorAvatarUrl?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  relatedServiceSlugs?: string[];

  @IsOptional()
  @IsArray()
  downloadableResources?: Array<{ label: string; url: string; mediaId?: string }>;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @IsString()
  seoTitle?: string;

  @IsOptional()
  @IsString()
  metaDescription?: string;

  @IsOptional()
  @IsString()
  focusKeyword?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  secondaryKeywords?: string[];

  @IsOptional()
  @IsString()
  canonicalUrl?: string;

  @IsOptional()
  @IsString()
  ogTitle?: string;

  @IsOptional()
  @IsString()
  ogDescription?: string;

  @IsOptional()
  @IsString()
  ogImageUrl?: string;

  @IsOptional()
  @IsBoolean()
  noIndex?: boolean;

  @IsOptional()
  @IsBoolean()
  includeInSitemap?: boolean;

  @IsOptional()
  @IsEnum(WebsiteContentStatus)
  status?: WebsiteContentStatus;

  @IsOptional()
  @IsDateString()
  scheduledPublishAt?: string;
}

class CreateBlogCategoryDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsEnum(BlogCategory)
  enumKey?: BlogCategory;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class CreateBlogAuthorDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsString()
  roleTitle: string;

  @IsOptional()
  @IsString()
  bio?: string;

  @IsOptional()
  @IsString()
  avatarMediaId?: string;

  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class BlogAssistDto {
  @IsString()
  title: string;

  @IsEnum(BlogCategory)
  category: BlogCategory;

  @IsOptional()
  @IsString()
  focusKeyword?: string;

  @IsOptional()
  @IsString()
  contentHtml?: string;
}

class UpsertSeoDto {
  @IsString()
  routePath: string;

  @IsString()
  seoTitle: string;

  @IsString()
  metaDescription: string;

  @IsOptional()
  @IsString()
  canonicalUrl?: string;

  @IsOptional()
  @IsString()
  ogImageUrl?: string;

  @IsOptional()
  @IsString()
  socialDescription?: string;

  @IsOptional()
  @IsString()
  defaultImageAlt?: string;

  @IsOptional()
  @IsBoolean()
  noIndex?: boolean;

  @IsOptional()
  @IsBoolean()
  includeInSitemap?: boolean;
}

@ApiTags('Website CMS, Portfolio, Testimonials, Blog & SEO')
@Controller()
export class WebsiteCmsController {
  constructor(private readonly cmsService: WebsiteCmsService) {}

  // ---------- CRM ADMIN ROUTES ----------

  @ApiBearerAuth()
  @RequirePermissions('cms.read')
  @Get('cms/stats')
  getCmsStats() {
    return this.cmsService.getCmsDashboardStats();
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.read')
  @Get('cms/pages')
  listPages(@Query('status') status?: WebsiteContentStatus) {
    return this.cmsService.listPages(status);
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.read')
  @Get('cms/pages/:id')
  getPageById(@Param('id') id: string) {
    return this.cmsService.getPageById(id);
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.write')
  @Post('cms/pages')
  createPage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePageDto,
  ) {
    return this.cmsService.createPage(dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.write')
  @Patch('cms/pages/:id')
  updatePage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: Partial<CreatePageDto> & { note?: string },
  ) {
    return this.cmsService.updatePage(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.publish')
  @Post('cms/pages/:id/publish-status')
  publishPage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: PublishStatusDto,
  ) {
    return this.cmsService.setPagePublishStatus(
      id,
      dto.status,
      user,
      dto.scheduledPublishAt,
    );
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.read')
  @Get('cms/pages/:id/revisions')
  getPageRevisions(@Param('id') id: string) {
    return this.cmsService.getRevisions('WEBSITE_PAGE', id);
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.write')
  @Post('cms/pages/:id/revisions/:revId/restore')
  restorePageRevision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('revId') revId: string,
  ) {
    return this.cmsService.restorePageRevision(id, revId, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('cms.publish')
  @Delete('cms/pages/:id')
  deletePage(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.cmsService.deletePage(id, user);
  }

  // Portfolio
  @ApiBearerAuth()
  @RequirePermissions('portfolio.read')
  @Get('cms/portfolio')
  listPortfolio(
    @Query('category') category?: BusinessDivision,
    @Query('status') status?: WebsiteContentStatus,
    @Query('search') search?: string,
  ) {
    return this.cmsService.listPortfolio({ category, status, search });
  }

  @ApiBearerAuth()
  @RequirePermissions('portfolio.write')
  @Post('cms/portfolio')
  createPortfolio(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePortfolioDto,
  ) {
    return this.cmsService.createPortfolio(dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('portfolio.write')
  @Patch('cms/portfolio/:id')
  updatePortfolio(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: Partial<CreatePortfolioDto>,
  ) {
    return this.cmsService.updatePortfolio(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('portfolio.write')
  @Delete('cms/portfolio/:id')
  deletePortfolio(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.cmsService.deletePortfolio(id, user);
  }

  // Testimonials
  @ApiBearerAuth()
  @RequirePermissions('testimonials.read')
  @Get('cms/testimonials')
  listTestimonials(
    @Query('category') category?: TestimonialCategory,
    @Query('status') status?: WebsiteContentStatus,
  ) {
    return this.cmsService.listTestimonials({ category, status });
  }

  @ApiBearerAuth()
  @RequirePermissions('testimonials.write')
  @Post('cms/testimonials')
  createTestimonial(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTestimonialDto,
  ) {
    return this.cmsService.createTestimonial(dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('testimonials.approve')
  @Post('cms/testimonials/:id/approve')
  approveTestimonial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ApproveTestimonialDto,
  ) {
    return this.cmsService.approveAndPublishTestimonial(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('testimonials.write')
  @Patch('cms/testimonials/:id')
  updateTestimonial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: Partial<CreateTestimonialDto> & { status?: WebsiteContentStatus },
  ) {
    return this.cmsService.updateTestimonial(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('testimonials.write')
  @Delete('cms/testimonials/:id')
  deleteTestimonial(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.cmsService.deleteTestimonial(id, user);
  }

  // Blog Categories & Authors (defined before /cms/blog/:id)
  @ApiBearerAuth()
  @RequirePermissions('blog.read')
  @Get('cms/blog/categories')
  listBlogCategories() {
    return this.cmsService.listBlogCategories(false);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.publish')
  @Post('cms/blog/categories')
  createBlogCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBlogCategoryDto,
  ) {
    return this.cmsService.createBlogCategory(dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.publish')
  @Patch('cms/blog/categories/:id')
  updateBlogCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: Partial<CreateBlogCategoryDto>,
  ) {
    return this.cmsService.updateBlogCategory(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.read')
  @Get('cms/blog/authors')
  listBlogAuthors() {
    return this.cmsService.listBlogAuthors(false);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.write')
  @Post('cms/blog/authors')
  createBlogAuthor(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBlogAuthorDto,
  ) {
    return this.cmsService.createBlogAuthor(dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.write')
  @Patch('cms/blog/authors/:id')
  updateBlogAuthor(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: Partial<CreateBlogAuthorDto>,
  ) {
    return this.cmsService.updateBlogAuthor(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.read')
  @Get('cms/blog/check-slug')
  checkBlogSlug(
    @Query('slug') slug: string,
    @Query('excludeId') excludeId?: string,
  ) {
    return this.cmsService.checkBlogSlug(slug || '', excludeId);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.write')
  @Post('cms/blog/ai-assist')
  blogAiAssist(@Body() dto: BlogAssistDto) {
    return this.cmsService.generateBlogWritingAssist(dto);
  }

  // Blog
  @ApiBearerAuth()
  @RequirePermissions('blog.read')
  @Get('cms/blog')
  listBlogs(
    @Query('category') category?: BlogCategory,
    @Query('categorySlug') categorySlug?: string,
    @Query('status') status?: WebsiteContentStatus,
    @Query('search') search?: string,
  ) {
    return this.cmsService.listBlogs({ category, categorySlug, status, search });
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.read')
  @Get('cms/blog/:id')
  getBlogById(@Param('id') id: string) {
    return this.cmsService.getBlogById(id);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.write')
  @Post('cms/blog')
  createBlog(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBlogDto,
  ) {
    return this.cmsService.createBlog(dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.write')
  @Patch('cms/blog/:id')
  updateBlog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: Partial<CreateBlogDto> & { note?: string },
  ) {
    return this.cmsService.updateBlog(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.publish')
  @Post('cms/blog/:id/publish-status')
  publishBlog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: PublishStatusDto,
  ) {
    return this.cmsService.updateBlog(
      id,
      {
        status: dto.status,
        scheduledPublishAt: dto.scheduledPublishAt,
        note: `Status changed to ${dto.status}`,
      },
      user,
    );
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.read')
  @Get('cms/blog/:id/revisions')
  getBlogRevisions(@Param('id') id: string) {
    return this.cmsService.getRevisions('BLOG_POST', id);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.write')
  @Post('cms/blog/:id/revisions/:revId/restore')
  restoreBlogRevision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('revId') revId: string,
  ) {
    return this.cmsService.restoreBlogRevision(id, revId, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('blog.publish')
  @Delete('cms/blog/:id')
  deleteBlog(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.cmsService.deleteBlog(id, user);
  }

  // SEO Manager
  @ApiBearerAuth()
  @RequirePermissions('seo.read')
  @Get('cms/seo')
  listSeoSettings() {
    return this.cmsService.listSeoSettings();
  }

  @ApiBearerAuth()
  @RequirePermissions('seo.write')
  @Post('cms/seo')
  upsertSeoSetting(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertSeoDto,
  ) {
    return this.cmsService.upsertSeoSetting(dto, user);
  }

  // ---------- PUBLIC WEBSITE ENDPOINTS (PUBLISHED ONLY) ----------

  @Public()
  @Get('public/cms/pages/:slug')
  async getPublicPage(@Param('slug') slug: string) {
    const page = await this.cmsService.getPublicPageBySlug(slug);
    if (!page) throw new NotFoundException('Published page not found');
    return page;
  }

  @Public()
  @Get('public/cms/portfolio')
  getPublicPortfolio(@Query('category') category?: BusinessDivision) {
    return this.cmsService.getPublicPortfolio(category);
  }

  @Public()
  @Get('public/cms/testimonials')
  getPublicTestimonials(@Query('category') category?: TestimonialCategory) {
    return this.cmsService.getPublicTestimonials(category);
  }

  @Public()
  @Get('public/cms/blog-categories')
  getPublicBlogCategories() {
    return this.cmsService.getPublicBlogCategories();
  }

  @Public()
  @Get('public/cms/blog-authors')
  getPublicBlogAuthors() {
    return this.cmsService.getPublicBlogAuthors();
  }

  @Public()
  @Get('public/cms/blog')
  getPublicBlogs(@Query('category') category?: string) {
    return this.cmsService.getPublicBlogs(category);
  }

  @Public()
  @Get('public/cms/blog/:slug')
  async getPublicBlogBySlug(@Param('slug') slug: string): Promise<{
    post: Record<string, unknown>;
    related: Array<Record<string, unknown>>;
  }> {
    const found = await this.cmsService.getPublicBlogBySlug(slug);
    if (!found) throw new NotFoundException('Blog article not found');
    return found;
  }

  @Public()
  @Post('public/cms/blog/:slug/view')
  recordPublicBlogView(@Param('slug') slug: string) {
    return this.cmsService.recordPublicBlogView(slug);
  }

  @Public()
  @Get('public/cms/seo')
  getPublicSeoList() {
    return this.cmsService.getPublicSeoList();
  }
}

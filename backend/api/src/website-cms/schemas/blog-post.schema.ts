import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BlogCategory, WebsiteContentStatus } from '@lcw/shared';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type BlogPostDocument = HydratedDocument<BlogPost>;

@Schema({ _id: false })
export class BlogTocEntry {
  @Prop({ type: String, required: true })
  id: string;

  @Prop({ type: String, required: true })
  text: string;

  @Prop({ type: Number, enum: [2, 3], required: true })
  level: 2 | 3;
}

@Schema({ _id: false })
export class BlogDownloadResource {
  @Prop({ type: String, required: true, trim: true })
  label: string;

  @Prop({ type: String, required: true, trim: true })
  url: string;

  @Prop({ type: String })
  mediaId?: string;
}

@Schema({ collection: 'blog_posts', timestamps: true })
export class BlogPost {
  @Prop({ type: String, required: true, unique: true })
  postCode: string;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, required: true, unique: true, trim: true, lowercase: true })
  slug: string;

  @Prop({
    type: String,
    enum: Object.values(BlogCategory),
    required: true,
  })
  category: BlogCategory;

  @Prop({ type: String, trim: true, lowercase: true })
  categorySlug?: string;

  @Prop({ type: Types.ObjectId, ref: 'BlogCategoryConfig' })
  categoryId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  excerpt: string;

  @Prop({ type: String, required: true })
  contentHtml: string;

  @Prop({ type: MongooseSchema.Types.Mixed })
  contentJson?: Record<string, unknown>;

  @Prop({ type: Types.ObjectId, ref: 'MediaAsset' })
  coverMediaId?: Types.ObjectId;

  @Prop({ type: String })
  coverImageUrl?: string;

  @Prop({ type: String, trim: true })
  coverAlt?: string;

  @Prop({ type: String, trim: true })
  coverCaption?: string;

  @Prop({ type: String, trim: true })
  coverCredit?: string;

  @Prop({ type: { x: Number, y: Number }, _id: false })
  coverFocalPoint?: { x: number; y: number };

  @Prop({ type: String, trim: true })
  coverCropAspect?: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'MediaAsset' }], default: [] })
  inlineMediaIds: Types.ObjectId[];

  @Prop({ type: Types.ObjectId, ref: 'BlogAuthor' })
  authorId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  authorName: string;

  @Prop({ type: String, trim: true })
  authorRoleTitle?: string;

  @Prop({ type: String, trim: true })
  authorAvatarUrl?: string;

  @Prop({ type: [String], default: [] })
  tags: string[];

  @Prop({ type: [String], default: [] })
  relatedServiceSlugs: string[];

  @Prop({ type: [BlogDownloadResource], default: [] })
  downloadableResources: BlogDownloadResource[];

  @Prop({ type: [BlogTocEntry], default: [] })
  tocItems: BlogTocEntry[];

  @Prop({ type: Number, default: 0 })
  wordCount: number;

  @Prop({ type: Number, default: 0 })
  charCount: number;

  @Prop({ type: Number, default: 1 })
  readingTimeMinutes: number;

  @Prop({ type: Boolean, default: false })
  featured: boolean;

  @Prop({ type: String, trim: true })
  seoTitle?: string;

  @Prop({ type: String, trim: true })
  metaDescription?: string;

  @Prop({ type: String, trim: true })
  focusKeyword?: string;

  @Prop({ type: [String], default: [] })
  secondaryKeywords: string[];

  @Prop({ type: String, trim: true })
  canonicalUrl?: string;

  @Prop({ type: String, trim: true })
  ogTitle?: string;

  @Prop({ type: String, trim: true })
  ogDescription?: string;

  @Prop({ type: String, trim: true })
  ogImageUrl?: string;

  @Prop({ type: Boolean, default: false })
  noIndex: boolean;

  @Prop({ type: Boolean, default: true })
  includeInSitemap: boolean;

  @Prop({
    type: String,
    enum: Object.values(WebsiteContentStatus),
    default: WebsiteContentStatus.DRAFT,
  })
  status: WebsiteContentStatus;

  @Prop({ type: Date })
  approvedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  approvedBy?: Types.ObjectId;

  @Prop({ type: Date })
  scheduledPublishAt?: Date;

  @Prop({ type: Date })
  publishedAt?: Date;

  @Prop({ type: Date })
  archivedAt?: Date;

  @Prop({ type: Number, default: 1 })
  revisionNumber: number;

  @Prop({ type: Number, default: 0 })
  viewCount: number;

  @Prop({ type: Date })
  lastViewedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const BlogPostSchema = SchemaFactory.createForClass(BlogPost);
BlogPostSchema.index({ category: 1, status: 1, publishedAt: -1 });
BlogPostSchema.index({ categorySlug: 1, status: 1, publishedAt: -1 });
BlogPostSchema.index({ featured: -1, status: 1, publishedAt: -1 });
BlogPostSchema.index({ tags: 1 });

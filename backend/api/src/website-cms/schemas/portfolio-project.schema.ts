import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, WebsiteContentStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type PortfolioProjectDocument = HydratedDocument<PortfolioProject>;

@Schema({ _id: false })
export class PortfolioGalleryItem {
  @Prop({ type: Types.ObjectId, ref: 'MediaAsset' })
  mediaId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String, default: '' })
  caption: string;

  @Prop({ type: Number, default: 0 })
  sortOrder: number;
}

@Schema({ _id: false })
export class PortfolioVideoItem {
  @Prop({ type: Types.ObjectId, ref: 'MediaAsset' })
  mediaId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String })
  thumbnailUrl?: string;

  @Prop({ type: String, default: '' })
  caption: string;
}

@Schema({ _id: false })
export class BeforeAfterPair {
  @Prop({ type: String, required: true })
  label: string;

  @Prop({ type: String, required: true })
  beforeUrl: string;

  @Prop({ type: String, required: true })
  afterUrl: string;
}

@Schema({ collection: 'portfolio_projects', timestamps: true })
export class PortfolioProject {
  @Prop({ type: String, required: true, unique: true })
  projectCode: string;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, required: true, unique: true, trim: true, lowercase: true })
  slug: string;

  @Prop({
    type: String,
    enum: Object.values(BusinessDivision),
    required: true,
  })
  category: BusinessDivision;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: String, required: true, trim: true })
  location: string;

  @Prop({ type: Date })
  completionDate?: Date;

  @Prop({ type: String, trim: true })
  customerReference?: string;

  @Prop({ type: Types.ObjectId, ref: 'MediaAsset' })
  coverImageId?: Types.ObjectId;

  @Prop({ type: String })
  coverImageUrl?: string;

  @Prop({ type: [PortfolioGalleryItem], default: [] })
  galleryItems: PortfolioGalleryItem[];

  @Prop({ type: [PortfolioVideoItem], default: [] })
  videoItems: PortfolioVideoItem[];

  @Prop({ type: [BeforeAfterPair], default: [] })
  beforeAfterPairs: BeforeAfterPair[];

  @Prop({ type: String, trim: true })
  seoTitle?: string;

  @Prop({ type: String, trim: true })
  metaDescription?: string;

  @Prop({ type: Boolean, default: false })
  featured: boolean;

  @Prop({
    type: String,
    enum: Object.values(WebsiteContentStatus),
    default: WebsiteContentStatus.DRAFT,
  })
  status: WebsiteContentStatus;

  @Prop({ type: Date })
  publishedAt?: Date;

  @Prop({ type: Number, default: 1 })
  revisionNumber: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const PortfolioProjectSchema =
  SchemaFactory.createForClass(PortfolioProject);
PortfolioProjectSchema.index({ category: 1, status: 1, featured: -1 });

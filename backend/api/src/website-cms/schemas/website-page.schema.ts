import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { WebsiteContentStatus } from '@lcw/shared';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type WebsitePageDocument = HydratedDocument<WebsitePage>;

@Schema({ _id: false })
export class WebsiteSectionBlock {
  @Prop({ type: String, required: true, trim: true })
  key: string;

  @Prop({ type: String, required: true, trim: true })
  type: string;

  @Prop({ type: String, trim: true })
  heading?: string;

  @Prop({ type: String, trim: true })
  subheading?: string;

  @Prop({ type: String })
  body?: string;

  @Prop({ type: String, trim: true })
  ctaLabel?: string;

  @Prop({ type: String, trim: true })
  ctaHref?: string;

  @Prop({ type: String, trim: true })
  mediaUrl?: string;

  @Prop({ type: MongooseSchema.Types.Mixed })
  extra?: Record<string, unknown>;
}

@Schema({ collection: 'website_pages', timestamps: true })
export class WebsitePage {
  @Prop({ type: String, required: true, unique: true, trim: true, lowercase: true })
  slug: string;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, default: 'CUSTOM', trim: true })
  pageType: string;

  @Prop({ type: [WebsiteSectionBlock], default: [] })
  sections: WebsiteSectionBlock[];

  @Prop({ type: Boolean, default: false })
  isSystemPage: boolean;

  @Prop({
    type: String,
    enum: Object.values(WebsiteContentStatus),
    default: WebsiteContentStatus.DRAFT,
  })
  status: WebsiteContentStatus;

  @Prop({ type: Date })
  scheduledPublishAt?: Date;

  @Prop({ type: Date })
  publishedAt?: Date;

  @Prop({ type: Number, default: 1 })
  revisionNumber: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const WebsitePageSchema = SchemaFactory.createForClass(WebsitePage);
WebsitePageSchema.index({ status: 1, scheduledPublishAt: 1 });

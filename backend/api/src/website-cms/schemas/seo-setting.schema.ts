import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SeoSettingDocument = HydratedDocument<SeoSetting>;

@Schema({ collection: 'seo_settings', timestamps: true })
export class SeoSetting {
  @Prop({ type: String, required: true, unique: true, trim: true, lowercase: true })
  routePath: string;

  @Prop({ type: String, required: true, trim: true })
  seoTitle: string;

  @Prop({ type: String, required: true, trim: true })
  metaDescription: string;

  @Prop({ type: String, trim: true })
  canonicalUrl?: string;

  @Prop({ type: String, trim: true })
  ogImageUrl?: string;

  @Prop({ type: String, trim: true })
  socialDescription?: string;

  @Prop({ type: String, trim: true })
  defaultImageAlt?: string;

  @Prop({ type: Boolean, default: false })
  noIndex: boolean;

  @Prop({ type: Boolean, default: true })
  includeInSitemap: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const SeoSettingSchema = SchemaFactory.createForClass(SeoSetting);
SeoSettingSchema.index({ includeInSitemap: 1, noIndex: 1 });

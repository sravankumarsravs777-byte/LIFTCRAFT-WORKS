import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BlogCategoryDocDocument = HydratedDocument<BlogCategoryConfig>;

@Schema({ collection: 'blog_categories', timestamps: true })
export class BlogCategoryConfig {
  @Prop({ type: String, required: true, unique: true, trim: true, lowercase: true })
  slug: string;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, trim: true })
  enumKey?: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: Number, default: 0 })
  sortOrder: number;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;

  @Prop({ type: Boolean, default: false })
  isSystem: boolean;
}

export const BlogCategoryConfigSchema =
  SchemaFactory.createForClass(BlogCategoryConfig);
BlogCategoryConfigSchema.index({ sortOrder: 1, name: 1 });

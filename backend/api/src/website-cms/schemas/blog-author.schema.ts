import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type BlogAuthorDocument = HydratedDocument<BlogAuthor>;

@Schema({ collection: 'blog_authors', timestamps: true })
export class BlogAuthor {
  @Prop({ type: String, required: true, unique: true, trim: true, lowercase: true })
  slug: string;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true, trim: true })
  roleTitle: string;

  @Prop({ type: String, default: '' })
  bio: string;

  @Prop({ type: Types.ObjectId, ref: 'MediaAsset' })
  avatarMediaId?: Types.ObjectId;

  @Prop({ type: String, trim: true })
  avatarUrl?: string;

  @Prop({ type: Boolean, default: true })
  isActive: boolean;
}

export const BlogAuthorSchema = SchemaFactory.createForClass(BlogAuthor);
BlogAuthorSchema.index({ isActive: 1, name: 1 });

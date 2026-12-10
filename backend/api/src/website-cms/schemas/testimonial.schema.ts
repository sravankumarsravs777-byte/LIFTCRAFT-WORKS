import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { TestimonialCategory, WebsiteContentStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type TestimonialDocument = HydratedDocument<Testimonial>;

@Schema({ collection: 'testimonials', timestamps: true })
export class Testimonial {
  @Prop({ type: String, required: true, unique: true })
  testimonialCode: string;

  @Prop({
    type: String,
    enum: Object.values(TestimonialCategory),
    required: true,
  })
  category: TestimonialCategory;

  @Prop({ type: String, required: true, trim: true })
  customerDisplayName: string;

  @Prop({ type: String, required: true, trim: true })
  serviceCategory: string;

  @Prop({ type: String, trim: true })
  projectReference?: string;

  @Prop({ type: String, trim: true })
  projectLocation?: string;

  @Prop({ type: String, required: true })
  quote: string;

  @Prop({ type: Types.ObjectId, ref: 'MediaAsset' })
  videoMediaId?: Types.ObjectId;

  @Prop({ type: String })
  videoUrl?: string;

  @Prop({ type: Types.ObjectId, ref: 'MediaAsset' })
  thumbnailMediaId?: Types.ObjectId;

  @Prop({ type: String })
  thumbnailUrl?: string;

  @Prop({ type: String })
  photoUrl?: string;

  @Prop({ type: String })
  captionsVtt?: string;

  @Prop({ type: Boolean, default: false })
  consentApproved: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  approvedBy?: Types.ObjectId;

  @Prop({ type: Date })
  approvedAt?: Date;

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

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const TestimonialSchema = SchemaFactory.createForClass(Testimonial);
TestimonialSchema.index({ category: 1, status: 1, consentApproved: 1, featured: -1 });

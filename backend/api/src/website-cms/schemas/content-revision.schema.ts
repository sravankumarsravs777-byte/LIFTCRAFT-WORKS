import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ContentRevisionDocument = HydratedDocument<ContentRevision>;

@Schema({ collection: 'content_revisions', timestamps: true })
export class ContentRevision {
  @Prop({ type: String, required: true })
  entityType: 'WEBSITE_PAGE' | 'PORTFOLIO_PROJECT' | 'BLOG_POST' | 'TESTIMONIAL';

  @Prop({ type: Types.ObjectId, required: true })
  entityId: Types.ObjectId;

  @Prop({ type: Number, required: true })
  revisionNumber: number;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  snapshot: Record<string, unknown>;

  @Prop({ type: String })
  note?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  changedBy?: Types.ObjectId;
}

export const ContentRevisionSchema =
  SchemaFactory.createForClass(ContentRevision);
ContentRevisionSchema.index({ entityType: 1, entityId: 1, revisionNumber: -1 });

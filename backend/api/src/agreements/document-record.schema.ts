import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { DocumentCategory } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type DocumentRecordDocument = HydratedDocument<DocumentRecord>;

@Schema({ _id: false })
export class DocumentVersionItem {
  @Prop({ type: Number, required: true })
  version: number;

  @Prop({ type: String, required: true })
  fileName: string;

  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, default: 0 })
  sizeBytes: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  uploadedBy?: Types.ObjectId;

  @Prop({ type: Date, default: () => new Date() })
  uploadedAt: Date;

  @Prop({ type: String })
  note?: string;
}

@Schema({ collection: 'documentRecords', timestamps: true })
export class DocumentRecord {
  @Prop({
    type: String,
    enum: Object.values(DocumentCategory),
    default: DocumentCategory.OTHER,
    index: true,
  })
  category: DocumentCategory;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, trim: true })
  referenceCode?: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', index: true })
  customerId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop({ type: String, trim: true })
  entityType?: string;

  @Prop({ type: String, trim: true })
  entityId?: string;

  @Prop({ type: Number, default: 1 })
  currentVersion: number;

  @Prop({ type: [DocumentVersionItem], default: [] })
  versions: DocumentVersionItem[];

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const DocumentRecordSchema =
  SchemaFactory.createForClass(DocumentRecord);
DocumentRecordSchema.index({ customerId: 1, projectId: 1, category: 1 });

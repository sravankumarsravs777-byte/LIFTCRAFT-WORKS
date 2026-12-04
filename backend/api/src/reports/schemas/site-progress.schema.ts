import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ProgressStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type SiteProgressDocument = HydratedDocument<SiteProgress>;

@Schema({ _id: false })
export class ProgressPhotoRef {
  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: String, enum: ['SITE', 'BEFORE', 'AFTER'], default: 'SITE' })
  tag: 'SITE' | 'BEFORE' | 'AFTER';
}

@Schema({ _id: false })
export class GpsSnapshot {
  @Prop({ type: Number, required: true })
  lat: number;

  @Prop({ type: Number, required: true })
  lng: number;

  @Prop({ type: Number })
  accuracyMeters?: number;

  @Prop({ type: Date })
  capturedAt?: Date;
}

@Schema({ collection: 'siteProgress', timestamps: true })
export class SiteProgress {
  @Prop({ type: String, unique: true, sparse: true })
  operationId?: string;

  @Prop({ type: Types.ObjectId, ref: 'Job', required: true, index: true })
  jobId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site', required: true, index: true })
  siteId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Technician', required: true })
  technicianId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(ProgressStatus),
    required: true,
  })
  progressStatus: ProgressStatus;

  @Prop({ type: String })
  notes?: string;

  @Prop({ type: [ProgressPhotoRef], default: [] })
  photoKeys: ProgressPhotoRef[];

  @Prop({ type: GpsSnapshot })
  gpsSnapshot?: GpsSnapshot;

  @Prop({ type: Date, required: true })
  recordedAt: Date;

  @Prop({ type: Date, default: () => new Date() })
  syncedAt: Date;
}

export const SiteProgressSchema = SchemaFactory.createForClass(SiteProgress);
SiteProgressSchema.index({ siteId: 1, recordedAt: -1 });
SiteProgressSchema.index({ jobId: 1, recordedAt: -1 });

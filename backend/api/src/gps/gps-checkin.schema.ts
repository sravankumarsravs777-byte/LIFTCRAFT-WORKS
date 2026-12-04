import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type GpsCheckinDocument = HydratedDocument<GpsCheckin>;

@Schema({ collection: 'gpsCheckins', timestamps: true })
export class GpsCheckin {
  @Prop({ type: String, unique: true, sparse: true })
  operationId?: string;

  @Prop({ type: Types.ObjectId, ref: 'Technician', required: true, index: true })
  technicianId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Job', required: true, index: true })
  jobId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site', required: true, index: true })
  siteId: Types.ObjectId;

  @Prop({
    type: String,
    enum: ['CHECK_IN', 'CHECK_OUT', 'GPS_FAILURE_REPORT'],
    required: true,
  })
  eventType: 'CHECK_IN' | 'CHECK_OUT' | 'GPS_FAILURE_REPORT';

  @Prop({ type: Number })
  latitude?: number;

  @Prop({ type: Number })
  longitude?: number;

  @Prop({ type: Number })
  accuracyMeters?: number;

  @Prop({ type: String })
  failureReason?: string;

  @Prop({ type: Date, required: true })
  capturedAt: Date;
}

export const GpsCheckinSchema = SchemaFactory.createForClass(GpsCheckin);
GpsCheckinSchema.index({ siteId: 1, capturedAt: -1 });
GpsCheckinSchema.index({ technicianId: 1, capturedAt: -1 });

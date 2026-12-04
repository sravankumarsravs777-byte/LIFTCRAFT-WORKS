import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SiteStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type SiteDocument = HydratedDocument<Site>;

@Schema({ _id: false })
export class RegisteredCoordinates {
  @Prop({ type: Number, required: true })
  lat: number;

  @Prop({ type: Number, required: true })
  lng: number;
}

@Schema({ collection: 'sites', timestamps: true })
export class Site {
  @Prop({ type: String, required: true, unique: true })
  siteCode: string;

  @Prop({ type: Types.ObjectId, ref: 'Project', required: true, index: true })
  projectId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  siteName: string;

  @Prop({ type: String, required: true, trim: true })
  registeredAddress: string;

  @Prop({ type: RegisteredCoordinates })
  registeredCoordinates?: RegisteredCoordinates;

  @Prop({ type: String, trim: true })
  contactPersonName?: string;

  @Prop({ type: String, trim: true })
  contactPersonMobile?: string;

  @Prop({ type: Number, min: 0, max: 100, default: 0 })
  progressPercent: number;

  @Prop({
    type: String,
    enum: Object.values(SiteStatus),
    default: SiteStatus.NOT_STARTED,
  })
  status: SiteStatus;
}

export const SiteSchema = SchemaFactory.createForClass(Site);
SiteSchema.index({ projectId: 1, status: 1 });

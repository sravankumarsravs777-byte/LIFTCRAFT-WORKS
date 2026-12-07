import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { AmcFrequency, AmcStatus, BusinessDivision } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type AmcContractDocument = HydratedDocument<AmcContract>;

@Schema({ collection: 'amcContracts', timestamps: true })
export class AmcContract {
  @Prop({ type: String, required: true, unique: true })
  contractCode: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project' })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site', required: true })
  siteId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({
    type: String,
    enum: Object.values(BusinessDivision),
    required: true,
  })
  division: BusinessDivision;

  @Prop({
    type: String,
    enum: Object.values(AmcFrequency),
    default: AmcFrequency.QUARTERLY,
  })
  frequency: AmcFrequency;

  @Prop({ type: Number, default: 4, min: 1 })
  visitsPerYear: number;

  @Prop({ type: Number, default: 0, min: 0 })
  contractValue: number;

  @Prop({ type: Date, required: true })
  startDate: Date;

  @Prop({ type: Date, required: true, index: true })
  endDate: Date;

  @Prop({ type: Date, required: true })
  nextServiceDate: Date;

  @Prop({
    type: String,
    enum: Object.values(AmcStatus),
    default: AmcStatus.ACTIVE,
  })
  status: AmcStatus;

  @Prop({ type: String, trim: true })
  notes?: string;

  @Prop({ type: Object })
  paymentSettingsSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  pdfSnapshotStorageKey?: string;

  @Prop({ type: String, trim: true })
  renewalCode?: string;

  @Prop({ type: Date })
  renewedAt?: Date;

  @Prop({ type: Number })
  renewalValue?: number;

  @Prop({ type: String, trim: true })
  renewalPeriodLabel?: string;

  @Prop({ type: Object })
  renewalSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  renewalPdfKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const AmcContractSchema = SchemaFactory.createForClass(AmcContract);
AmcContractSchema.index({ status: 1, endDate: 1 });

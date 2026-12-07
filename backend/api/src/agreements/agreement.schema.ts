import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { AgreementStatus, AgreementType } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type AgreementDocument = HydratedDocument<Agreement>;

@Schema({ _id: false })
export class AgreementVersionEntry {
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

@Schema({ collection: 'agreements', timestamps: true })
export class Agreement {
  @Prop({ type: String, required: true, unique: true })
  agreementCode: string;

  @Prop({ type: Boolean, default: true })
  isDraft: boolean;

  @Prop({
    type: String,
    enum: Object.values(AgreementType),
    default: AgreementType.PROJECT,
  })
  agreementType: AgreementType;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quotation' })
  quotationId?: Types.ObjectId;

  @Prop({ type: String, trim: true })
  templateKey?: string;

  @Prop({ type: Date })
  startDate?: Date;

  @Prop({ type: Date })
  endDate?: Date;

  @Prop({ type: Number, default: 0, min: 0 })
  contractValue: number;

  @Prop({ type: String, trim: true })
  paymentTerms?: string;

  @Prop({ type: String, trim: true })
  advanceTerms?: string;

  @Prop({ type: String, trim: true })
  milestoneTerms?: string;

  @Prop({ type: String, trim: true })
  warrantyConditions?: string;

  @Prop({ type: String, trim: true })
  amcConditions?: string;

  @Prop({ type: String, trim: true })
  termsAndConditions?: string;

  @Prop({ type: String, trim: true })
  customerSignatureName?: string;

  @Prop({ type: Date })
  customerSignedAt?: Date;

  @Prop({ type: String, trim: true })
  companySignatoryName?: string;

  @Prop({ type: Date })
  companySignedAt?: Date;

  @Prop({
    type: String,
    enum: Object.values(AgreementStatus),
    default: AgreementStatus.DRAFT,
  })
  status: AgreementStatus;

  @Prop({ type: Date })
  issuedAt?: Date;

  @Prop({ type: Number, default: 1 })
  currentVersion: number;

  @Prop({ type: [AgreementVersionEntry], default: [] })
  versions: AgreementVersionEntry[];

  @Prop({ type: Object })
  paymentSettingsSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  pdfSnapshotStorageKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const AgreementSchema = SchemaFactory.createForClass(Agreement);
AgreementSchema.index({ status: 1, createdAt: -1 });

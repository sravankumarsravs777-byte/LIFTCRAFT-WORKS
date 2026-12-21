import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { TechnicianRegistrationStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type TechnicianRegistrationRequestDocument =
  HydratedDocument<TechnicianRegistrationRequest>;

@Schema({ _id: false })
export class RegistrationDocumentRef {
  @Prop({ type: String, default: 'IDENTITY_PROOF' })
  category: 'IDENTITY_PROOF';

  @Prop({ type: String, required: true })
  documentType: string;

  @Prop({ type: String, required: true })
  bucket: string;

  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, required: true })
  sizeBytes: number;

  @Prop({ type: String, required: true })
  sha256Checksum: string;

  @Prop({ type: Date, default: () => new Date() })
  uploadedAt: Date;
}

@Schema({ collection: 'technicianRegistrationRequests', timestamps: true })
export class TechnicianRegistrationRequest {
  @Prop({ type: String, required: true, unique: true })
  requestCode: string;

  @Prop({ type: String, trim: true })
  firstName?: string;

  @Prop({ type: String, trim: true })
  lastName?: string;

  @Prop({ type: String, required: true, trim: true })
  fullName: string;

  @Prop({ type: String, required: true, trim: true })
  mobile: string;

  @Prop({ type: String, trim: true, lowercase: true })
  email?: string;

  @Prop({ type: String, required: true, trim: true })
  address: string;

  @Prop({ type: String, trim: true })
  emergencyContact?: string;

  @Prop({ type: Number, default: 0 })
  experienceYears: number;

  @Prop({ type: [String], default: [] })
  skills: string[];

  @Prop({ type: String, required: true, trim: true })
  preferredDepartment: string;

  @Prop({
    type: String,
    enum: Object.values(TechnicianRegistrationStatus),
    default: TechnicianRegistrationStatus.PENDING_APPROVAL,
  })
  status: TechnicianRegistrationStatus;

  @Prop({ type: String })
  activeRegistrationKey?: string;

  @Prop({ type: String })
  rejectionReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  rejectedBy?: Types.ObjectId;

  @Prop({ type: Date })
  rejectedAt?: Date;

  @Prop({ type: String })
  informationRequest?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  informationRequestedBy?: Types.ObjectId;

  @Prop({ type: Date })
  informationRequestedAt?: Date;

  @Prop({ type: [RegistrationDocumentRef], default: [] })
  documents: RegistrationDocumentRef[];

  @Prop({ type: Boolean, required: true })
  consentAccepted: boolean;

  @Prop({ type: String, select: false })
  pinHash?: string;

  @Prop({ type: String, select: false })
  pinEncrypted?: string;

  @Prop({ type: Date, required: true })
  consentAcceptedAt: Date;

  @Prop({ type: String, default: '1.0' })
  consentVersion: string;

  @Prop({ type: Date, required: true })
  submittedAt: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  approvedBy?: Types.ObjectId;

  @Prop({ type: Date })
  approvedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'Technician' })
  technicianId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId?: Types.ObjectId;

  @Prop({ type: Date })
  approvalAttemptStartedAt?: Date;
}

export const TechnicianRegistrationRequestSchema = SchemaFactory.createForClass(
  TechnicianRegistrationRequest,
);
TechnicianRegistrationRequestSchema.index(
  { activeRegistrationKey: 1 },
  {
    unique: true,
    partialFilterExpression: { activeRegistrationKey: { $type: 'string' } },
  },
);
TechnicianRegistrationRequestSchema.index({ status: 1, submittedAt: -1 });
TechnicianRegistrationRequestSchema.index({ mobile: 1 });
TechnicianRegistrationRequestSchema.index({ email: 1 });

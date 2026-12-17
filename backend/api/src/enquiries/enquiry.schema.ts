import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  EnquirySource,
  LeadPriority,
  LeadStatus,
  ServiceCategory,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type EnquiryDocument = HydratedDocument<Enquiry>;

@Schema({ _id: false })
export class EnquiryFollowUp {
  @Prop({ type: String, required: true })
  note: string;

  @Prop({ type: Date })
  loggedAt?: Date;

  @Prop({ type: Date })
  nextFollowUpDate?: Date;

  @Prop({ type: Date })
  nextFollowUpAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdBy: Types.ObjectId;

  @Prop({ type: Date, default: () => new Date() })
  createdAt: Date;
}

@Schema({ collection: 'enquiries', timestamps: true })
export class Enquiry {
  @Prop({ type: String, required: true, unique: true })
  enquiryCode: string;

  @Prop({
    type: String,
    enum: Object.values(EnquirySource),
    required: true,
  })
  source: EnquirySource;

  @Prop({ type: String, trim: true })
  sourcePlatform?: string;

  @Prop({ type: String, required: true, trim: true })
  customerName: string;

  @Prop({ type: String, trim: true })
  mobile?: string;

  @Prop({ type: String, trim: true, lowercase: true })
  email?: string;

  @Prop({
    type: String,
    enum: Object.values(ServiceCategory),
    default: ServiceCategory.PASSENGER_ELEVATOR,
  })
  serviceCategory: ServiceCategory;

  @Prop({ type: String, default: 'Not specified', trim: true })
  location: string;

  @Prop({ type: String, default: '', trim: true })
  projectDescription: string;

  @Prop({ type: [String], default: [] })
  attachmentKeys: string[];

  @Prop({
    type: String,
    enum: Object.values(LeadPriority),
    default: LeadPriority.MEDIUM,
  })
  priority: LeadPriority;

  @Prop({
    type: String,
    enum: Object.values(LeadStatus),
    default: LeadStatus.NEW,
  })
  leadStatus: LeadStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  assignedTo?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Customer' })
  convertedCustomerId?: Types.ObjectId;

  @Prop({ type: [EnquiryFollowUp], default: [] })
  followUps: EnquiryFollowUp[];

  @Prop({ type: Date })
  nextFollowUpDate?: Date;

  @Prop({ type: String, trim: true })
  notes?: string;

  // Attribution & Campaign Metadata (optional, never invented)
  @Prop({ type: String, trim: true })
  campaignId?: string;

  @Prop({ type: String, trim: true })
  campaignName?: string;

  @Prop({ type: String, trim: true })
  adId?: string;

  @Prop({ type: String, trim: true })
  adName?: string;

  @Prop({ type: String, trim: true })
  formId?: string;

  @Prop({ type: String, trim: true })
  formName?: string;

  @Prop({ type: String, trim: true })
  externalLeadId?: string;

  @Prop({ type: String, trim: true })
  externalMessageId?: string;

  @Prop({ type: String, trim: true })
  conversationId?: string;

  @Prop({ type: String, trim: true })
  sourcePage?: string;

  @Prop({ type: String, trim: true })
  websitePage?: string;

  @Prop({ type: String, trim: true })
  landingPage?: string;

  @Prop({ type: String, trim: true })
  enquiryForm?: string;

  @Prop({ type: String, trim: true })
  referrer?: string;

  @Prop({ type: String, trim: true })
  utmSource?: string;

  @Prop({ type: String, trim: true })
  utmMedium?: string;

  @Prop({ type: String, trim: true })
  utmCampaign?: string;

  @Prop({ type: String, trim: true })
  utmContent?: string;

  @Prop({ type: String, trim: true })
  utmTerm?: string;

  @Prop({ type: Date, default: () => new Date() })
  receivedAt?: Date;

  // Idempotency, Duplicate Review & Privacy Consent
  @Prop({ type: String, trim: true })
  idempotencyKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'Enquiry' })
  duplicateOfEnquiryId?: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  needsDuplicateReview?: boolean;

  @Prop({ type: [String], default: [] })
  duplicateMatchReasons?: string[];

  @Prop({ type: Boolean, default: true })
  consentOptIn?: boolean;

  @Prop({ type: Boolean, default: false })
  optedOut?: boolean;

  @Prop({ type: String })
  ipHash?: string;
}

export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
EnquirySchema.index({ leadStatus: 1, createdAt: -1 });
EnquirySchema.index({ source: 1, createdAt: -1 });
EnquirySchema.index({ mobile: 1 });
EnquirySchema.index({ email: 1 });
EnquirySchema.index({ conversationId: 1 });
EnquirySchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
EnquirySchema.index(
  { sourcePlatform: 1, externalLeadId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalLeadId: { $type: 'string' } },
  },
);

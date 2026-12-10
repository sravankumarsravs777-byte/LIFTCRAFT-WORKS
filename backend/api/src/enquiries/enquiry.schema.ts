import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  EnquirySource,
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

  @Prop({ type: String, required: true, trim: true })
  customerName: string;

  @Prop({ type: String, required: true, trim: true })
  mobile: string;

  @Prop({ type: String, trim: true, lowercase: true })
  email?: string;

  @Prop({
    type: String,
    enum: Object.values(ServiceCategory),
    required: true,
  })
  serviceCategory: ServiceCategory;

  @Prop({ type: String, required: true, trim: true })
  location: string;

  @Prop({ type: String, required: true, trim: true })
  projectDescription: string;

  @Prop({ type: [String], default: [] })
  attachmentKeys: string[];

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

  @Prop({ type: String, trim: true })
  sourcePage?: string;

  @Prop({ type: Types.ObjectId, ref: 'Enquiry' })
  duplicateOfEnquiryId?: Types.ObjectId;

  @Prop({ type: String })
  ipHash?: string;
}

export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
EnquirySchema.index({ leadStatus: 1, createdAt: -1 });
EnquirySchema.index({ mobile: 1 });

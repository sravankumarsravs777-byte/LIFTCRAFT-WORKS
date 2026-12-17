import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CustomerDocument = HydratedDocument<Customer>;

@Schema({ _id: false })
export class CustomerLocation {
  @Prop({ type: String, required: true, trim: true })
  label: string;

  @Prop({ type: String, required: true, trim: true })
  address: string;

  @Prop({ type: String, trim: true })
  contactName?: string;

  @Prop({ type: String, trim: true })
  contactMobile?: string;

  @Prop({ type: Boolean, default: false })
  isPrimary?: boolean;
}

@Schema({ _id: false })
export class CustomerAttachment {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true })
  storageBucket: string;

  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, required: true })
  sizeBytes: number;

  @Prop({ type: Date, default: () => new Date() })
  uploadedAt: Date;
}

@Schema({ collection: 'customers', timestamps: true })
export class Customer {
  @Prop({ type: String, required: true, unique: true })
  customerCode: string;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, trim: true })
  companyName?: string;

  @Prop({ type: String, required: true, trim: true })
  primaryMobile: string;

  @Prop({ type: String, trim: true })
  alternateMobile?: string;

  @Prop({ type: String, trim: true, lowercase: true })
  email?: string;

  @Prop({ type: String, trim: true })
  billingAddress?: string;

  @Prop({ type: [CustomerLocation], default: [] })
  locations: CustomerLocation[];

  @Prop({ type: String, trim: true })
  gstNumber?: string;

  @Prop({ type: Types.ObjectId, ref: 'Enquiry' })
  sourceEnquiryId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: [CustomerAttachment], default: [] })
  attachments: CustomerAttachment[];
}

export const CustomerSchema = SchemaFactory.createForClass(Customer);
CustomerSchema.index({ primaryMobile: 1 });
CustomerSchema.index({ name: 'text', companyName: 'text' });

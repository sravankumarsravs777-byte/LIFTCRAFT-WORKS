import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CustomerDocument = HydratedDocument<Customer>;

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

  @Prop({ type: String, trim: true })
  gstNumber?: string;

  @Prop({ type: Types.ObjectId, ref: 'Enquiry' })
  sourceEnquiryId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const CustomerSchema = SchemaFactory.createForClass(Customer);
CustomerSchema.index({ primaryMobile: 1 });
CustomerSchema.index({ name: 'text', companyName: 'text' });

import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { PaymentMethod } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type PaymentDocument = HydratedDocument<Payment>;

@Schema({ collection: 'payments', timestamps: true })
export class Payment {
  @Prop({ type: String, required: true, unique: true })
  paymentCode: string; // LCW-RCP-{MMM}-{YYYY}-{NNNN}

  @Prop({ type: String, required: true, unique: true })
  receiptCode: string; // Mirrors paymentCode for explicit receipt references

  @Prop({ type: Types.ObjectId, ref: 'Invoice', index: true })
  invoiceId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Advance', index: true })
  advanceId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0.01 })
  amount: number;

  @Prop({
    type: String,
    enum: Object.values(PaymentMethod),
    required: true,
  })
  method: PaymentMethod;

  @Prop({ type: String, trim: true })
  customMethodLabel?: string;

  @Prop({ type: String, trim: true })
  referenceNumber?: string;

  @Prop({ type: Date, default: () => new Date() })
  paidAt: Date;

  @Prop({ type: String, trim: true })
  notes?: string;

  @Prop({ type: Boolean, default: false, index: true })
  isRefund: boolean;

  @Prop({ type: Types.ObjectId, ref: 'Payment' })
  refundOfPaymentId?: Types.ObjectId;

  @Prop({ type: String, trim: true })
  refundReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  authorizedBy?: Types.ObjectId;

  @Prop({ type: Object })
  paymentSettingsSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  pdfSnapshotStorageKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy: Types.ObjectId;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ paidAt: -1 });
PaymentSchema.index({ customerId: 1, paidAt: -1 });

import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  GstSupplyType,
  InvoiceStatus,
  InvoiceType,
  QuotationItemType,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type InvoiceDocument = HydratedDocument<Invoice>;

@Schema({ _id: false })
export class InvoiceLineItem {
  @Prop({
    type: String,
    enum: Object.values(QuotationItemType),
    default: QuotationItemType.SERVICE,
  })
  itemType: QuotationItemType;

  @Prop({ type: String, required: true, trim: true })
  description: string;

  @Prop({ type: String, trim: true })
  hsnSac?: string;

  @Prop({ type: Number, required: true, min: 0.01 })
  quantity: number;

  @Prop({ type: String, default: 'unit', trim: true })
  unit: string;

  @Prop({ type: Number, required: true, min: 0 })
  unitPrice: number;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  discountPercent?: number;

  @Prop({ type: Number, required: true, min: 0 })
  lineTotal: number;
}

@Schema({ collection: 'invoices', timestamps: true })
export class Invoice {
  @Prop({ type: String, required: true, unique: true })
  invoiceCode: string; // DRAFT-INV-* while draft, LCW-INV-{MMM}-{YYYY}-{NNNN} (or CRN/DBN) when issued

  @Prop({ type: Boolean, default: false, index: true })
  isDraft: boolean;

  @Prop({
    type: String,
    enum: Object.values(InvoiceType),
    default: InvoiceType.MANUAL_TAX,
    index: true,
  })
  invoiceType: InvoiceType;

  @Prop({
    type: String,
    enum: ['STANDARD', 'BALANCE_ONLY', 'CUMULATIVE_SUMMARY'],
    default: 'STANDARD',
  })
  billingMode: 'STANDARD' | 'BALANCE_ONLY' | 'CUMULATIVE_SUMMARY';

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quotation' })
  quotationId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Agreement' })
  agreementId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Invoice', index: true })
  referenceInvoiceId?: Types.ObjectId; // For CREDIT_NOTE / DEBIT_NOTE

  @Prop({ type: String, trim: true })
  milestoneLabel?: string;

  @Prop({ type: Number, min: 0, max: 100 })
  milestonePercent?: number;

  @Prop({ type: [InvoiceLineItem], default: [] })
  items: InvoiceLineItem[];

  @Prop({ type: Number, default: 0, min: 0 })
  subtotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  additionalChargesTotal: number;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  discountPercent: number;

  @Prop({ type: Number, default: 0, min: 0 })
  discountAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  taxableAmount: number;

  @Prop({ type: Number, default: 18, min: 0, max: 50 })
  gstRatePercent: number;

  @Prop({
    type: String,
    enum: Object.values(GstSupplyType),
    default: GstSupplyType.INTRA_STATE,
  })
  supplyType: GstSupplyType;

  @Prop({ type: String, trim: true })
  placeOfSupply?: string;

  @Prop({ type: Number, default: 0, min: 0 })
  cgstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  sgstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  igstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  otherCharges: number;

  @Prop({ type: Number, default: 0 })
  roundOff: number;

  @Prop({ type: Number, default: 0, min: 0 })
  gstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  approvedAdditionalWork: number;

  @Prop({ type: Number, default: 0, min: 0 })
  advanceCreditedAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  priorBilledAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  priorPaidAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  grandTotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  paidAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  balanceDue: number;

  @Prop({
    type: String,
    enum: Object.values(InvoiceStatus),
    default: InvoiceStatus.ISSUED,
  })
  status: InvoiceStatus;

  @Prop({ type: Date, default: () => new Date() })
  issueDate: Date;

  @Prop({ type: Date })
  issuedAt?: Date;

  @Prop({ type: Date })
  dueDate?: Date;

  @Prop({ type: String, trim: true })
  paymentTerms?: string;

  @Prop({ type: String, trim: true })
  notes?: string;

  @Prop({ type: String, trim: true })
  cancelledReason?: string;

  @Prop({ type: Date })
  cancelledAt?: Date;

  @Prop({ type: Object })
  paymentSettingsSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  pdfSnapshotStorageKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const InvoiceSchema = SchemaFactory.createForClass(Invoice);
InvoiceSchema.index({ status: 1, issueDate: -1 });
InvoiceSchema.index({ customerId: 1, issueDate: -1 });
InvoiceSchema.index({ projectId: 1, invoiceType: 1 });

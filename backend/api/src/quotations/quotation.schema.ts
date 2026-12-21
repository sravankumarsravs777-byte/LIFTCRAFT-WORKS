import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  BusinessDivision,
  GstSupplyType,
  QuotationItemType,
  QuotationStatus,
  ServiceCategory,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type QuotationDocument = HydratedDocument<Quotation>;

@Schema({ _id: false })
export class QuotationLineItem {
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

@Schema({ _id: false })
export class QuotationHistoryEntry {
  @Prop({ type: String, required: true })
  action: string;

  @Prop({ type: Number, required: true })
  version: number;

  @Prop({ type: Number, required: true })
  grandTotal: number;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  actorUserId: Types.ObjectId;

  @Prop({ type: String })
  note?: string;

  @Prop({ type: Date, default: () => new Date() })
  recordedAt: Date;
}

@Schema({ collection: 'quotations', timestamps: true })
export class Quotation {
  @Prop({ type: String, required: true, unique: true })
  quotationCode: string;

  @Prop({ type: Boolean, default: true })
  isDraft: boolean;

  @Prop({ type: Number, default: 1, min: 1 })
  version: number;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Enquiry' })
  enquiryId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project' })
  projectId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, trim: true })
  projectDescription?: string;

  @Prop({ type: String, trim: true })
  projectLocation?: string;

  @Prop({ type: String, trim: true })
  siteAddress?: string;

  @Prop({ type: Object })
  elevatorSpecs?: Record<string, unknown>;

  @Prop({ type: [Object], default: undefined })
  elevatorUnits?: Array<Record<string, unknown>>;

  @Prop({ type: Object })
  cctvSpecs?: Record<string, unknown>;

  @Prop({ type: Object })
  electricalSpecs?: Record<string, unknown>;

  @Prop({ type: Object })
  cabinDesign?: Record<string, unknown>;

  @Prop({ type: [String], default: undefined })
  safetyFeatures?: string[];

  @Prop({ type: [Object], default: undefined })
  scopeOfSupply?: Array<Record<string, unknown> | string>;

  @Prop({ type: [Object], default: undefined })
  paymentMilestones?: Array<Record<string, unknown>>;

  @Prop({ type: Object })
  warranty?: Record<string, unknown>;

  @Prop({ type: Object })
  amc?: Record<string, unknown>;

  @Prop({ type: Object })
  deliverySchedule?: Record<string, unknown>;

  @Prop({ type: Object })
  signatory?: Record<string, unknown>;

  @Prop({
    type: String,
    enum: Object.values(BusinessDivision),
    required: true,
  })
  division: BusinessDivision;

  @Prop({ type: String, enum: Object.values(ServiceCategory) })
  serviceCategory?: ServiceCategory;

  @Prop({ type: [QuotationLineItem], default: [] })
  items: QuotationLineItem[];

  @Prop({ type: Number, default: 0, min: 0 })
  serviceSubtotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  materialSubtotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  labourSubtotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  additionalSubtotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  subtotal: number;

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
  grandTotal: number;

  @Prop({
    type: String,
    enum: Object.values(QuotationStatus),
    default: QuotationStatus.DRAFT,
  })
  status: QuotationStatus;

  @Prop({ type: Date })
  issuedAt?: Date;

  @Prop({ type: Date })
  viewedAt?: Date;

  @Prop({ type: Date })
  acceptedAt?: Date;

  @Prop({ type: Date })
  validUntil?: Date;

  @Prop({ type: String, trim: true })
  termsAndConditions?: string;

  @Prop({ type: String, trim: true })
  notes?: string;

  @Prop({ type: String, trim: true })
  rejectionReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  approvedBy?: Types.ObjectId;

  @Prop({ type: Date })
  approvedAt?: Date;

  @Prop({ type: [QuotationHistoryEntry], default: [] })
  history: QuotationHistoryEntry[];

  @Prop({ type: Object })
  paymentSettingsSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  pdfSnapshotStorageKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const QuotationSchema = SchemaFactory.createForClass(Quotation);
QuotationSchema.index({ status: 1, createdAt: -1 });
QuotationSchema.index({ customerId: 1, createdAt: -1 });

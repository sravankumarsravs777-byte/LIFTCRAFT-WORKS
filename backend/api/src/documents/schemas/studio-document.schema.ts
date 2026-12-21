import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  BusinessDivision,
  DocumentCategory,
  DocumentGroup,
  DocumentTypeCode,
  GstSupplyType,
  PdfTemplateType,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type StudioDocumentEntity = HydratedDocument<StudioDocument>;

@Schema({ timestamps: true, collection: 'studio_documents' })
export class StudioDocument {
  @Prop({ required: true, unique: true, index: true })
  documentNumber!: string;

  @Prop({ required: true, enum: Object.values(PdfTemplateType), index: true })
  templateType!: PdfTemplateType;

  @Prop({ enum: Object.values(DocumentCategory) })
  category?: DocumentCategory;

  @Prop({ enum: Object.values(DocumentTypeCode) })
  typeCode?: DocumentTypeCode;

  @Prop({ required: true, enum: Object.values(DocumentGroup), index: true })
  group!: DocumentGroup;

  @Prop({ required: true, enum: Object.values(BusinessDivision), index: true })
  division!: BusinessDivision;

  @Prop({ required: true })
  title!: string;

  @Prop()
  referenceCode?: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', index: true })
  customerId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Technician' })
  technicianId?: Types.ObjectId;

  @Prop({ type: Object, default: {} })
  partySnapshot!: Record<string, unknown>;

  @Prop({ type: Object })
  projectSnapshot?: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  fieldValues!: Record<string, string>;

  @Prop({ type: Object })
  contractData?: Record<string, unknown>;

  @Prop({ type: [Object], default: [] })
  items!: Array<Record<string, unknown>>;

  @Prop({ default: 0 })
  discountPercent!: number;

  @Prop({ default: 18 })
  gstRatePercent!: number;

  @Prop({ enum: Object.values(GstSupplyType), default: GstSupplyType.INTRA_STATE })
  supplyType!: GstSupplyType;

  @Prop()
  placeOfSupply?: string;

  @Prop({ default: 0 })
  otherCharges!: number;

  @Prop({ default: true })
  applyRoundOff!: boolean;

  @Prop({ type: Object })
  pricing?: Record<string, unknown>;

  @Prop({ type: Date })
  issueDate?: Date;

  @Prop({ type: Date })
  dueDate?: Date;

  @Prop({ type: Date })
  validUntil?: Date;

  @Prop()
  paymentTerms?: string;

  @Prop({ type: [String], default: [] })
  terms!: string[];

  @Prop()
  internalNotes?: string;

  @Prop({ default: 'DRAFT', index: true })
  status!: string;

  @Prop({ default: 1 })
  revisionNumber!: number;

  @Prop({ type: Types.ObjectId, ref: 'StudioDocument' })
  parentDocumentId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'StudioDocument' })
  duplicatedFromId?: Types.ObjectId;

  @Prop({ type: [Object], default: [] })
  history!: Array<Record<string, unknown>>;

  @Prop({ type: [Object], default: [] })
  shareHistory!: Array<Record<string, unknown>>;

  @Prop()
  cancellationReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  approvedBy?: Types.ObjectId;

  @Prop()
  approvedByName?: string;

  @Prop({ type: Date })
  approvedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  cancelledBy?: Types.ObjectId;

  @Prop({ type: Date })
  cancelledAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const StudioDocumentSchema =
  SchemaFactory.createForClass(StudioDocument);

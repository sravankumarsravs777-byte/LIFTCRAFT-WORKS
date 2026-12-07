import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AdvanceStatus, AdvanceTaxTreatment } from '@lcw/shared';

export type AdvanceDocument = HydratedDocument<Advance>;

@Schema({ timestamps: true, collection: 'advances' })
export class Advance {
  @Prop({ required: true, unique: true, trim: true })
  advanceCode!: string; // DRAFT-ADV-* while draft, LCW-ADV-{MMM}-{YYYY}-{NNNN} once issued

  @Prop({ default: false, index: true })
  isDraft!: boolean;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Agreement', index: true })
  agreementId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quotation', index: true })
  quotationId?: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ type: Number, min: 0 })
  agreedContractValue?: number;

  @Prop({ type: Number, min: 0, max: 100 })
  advancePercent?: number;

  @Prop({ required: true, min: 0 })
  requestedAmount!: number;

  @Prop({
    type: String,
    enum: Object.values(AdvanceTaxTreatment),
    default: AdvanceTaxTreatment.ADVANCE_RECEIPT_VOUCHER,
  })
  taxTreatment!: AdvanceTaxTreatment;

  @Prop({ default: 0, min: 0 })
  gstRatePercent!: number;

  @Prop({ default: 0, min: 0 })
  gstAmount!: number;

  @Prop({ required: true, min: 0 })
  totalPayableAmount!: number;

  @Prop({ default: 0, min: 0 })
  receivedAmount!: number;

  @Prop({ required: true, min: 0 })
  balanceDue!: number;

  @Prop({
    type: String,
    enum: Object.values(AdvanceStatus),
    default: AdvanceStatus.ISSUED,
    index: true,
  })
  status!: AdvanceStatus;

  @Prop()
  requestDate!: Date;

  @Prop()
  issuedAt?: Date;

  @Prop()
  dueDate?: Date;

  @Prop({ trim: true })
  notes?: string;

  @Prop({ trim: true })
  cancelledReason?: string;

  @Prop()
  cancelledAt?: Date;

  @Prop({ type: Object })
  paymentSettingsSnapshot?: Record<string, unknown>;

  @Prop()
  pdfSnapshotStorageKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const AdvanceSchema = SchemaFactory.createForClass(Advance);
AdvanceSchema.index({ customerId: 1, createdAt: -1 });
AdvanceSchema.index({ projectId: 1, createdAt: -1 });

import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  BusinessDivision,
  PaymentMethod,
  TechnicianPaymentStatus,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type TechnicianPaymentDocument = HydratedDocument<TechnicianPayment>;

@Schema({ timestamps: true, collection: 'technician_payments' })
export class TechnicianPayment {
  @Prop({ required: true, unique: true, index: true })
  paymentCode!: string;

  @Prop({ index: true })
  slipCode?: string;

  @Prop({ index: true })
  voucherCode?: string;

  @Prop({ type: Types.ObjectId, ref: 'Technician', required: true, index: true })
  technicianId!: Types.ObjectId;

  @Prop()
  technicianCode?: string;

  @Prop()
  technicianName?: string;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop()
  projectCode?: string;

  @Prop()
  projectTitle?: string;

  @Prop({ required: true, enum: Object.values(BusinessDivision), index: true })
  division!: BusinessDivision;

  @Prop({ required: true })
  assignedWork!: string;

  @Prop()
  completedWorkSummary?: string;

  @Prop({ default: 0 })
  agreedAmount!: number;

  @Prop({ default: 0 })
  advancePaid!: number;

  @Prop({ default: 0 })
  travelExpenses!: number;

  @Prop({ default: 0 })
  adjustments!: number;

  @Prop({ default: 0 })
  grossPayable!: number;

  @Prop({ default: 0 })
  paidAmount!: number;

  @Prop({ default: 0 })
  pendingBalance!: number;

  @Prop({ enum: Object.values(PaymentMethod) })
  paymentMethod?: PaymentMethod;

  @Prop({ type: Date })
  paidAt?: Date;

  @Prop()
  transactionRef?: string;

  @Prop({
    enum: Object.values(TechnicianPaymentStatus),
    default: TechnicianPaymentStatus.PENDING_SUPERVISOR,
    index: true,
  })
  approvalStatus!: TechnicianPaymentStatus;

  @Prop()
  notes?: string;

  @Prop()
  supervisorApprovedBy?: string;

  @Prop({ type: Date })
  supervisorApprovedAt?: Date;

  @Prop()
  financeApprovedBy?: string;

  @Prop({ type: Date })
  financeApprovedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const TechnicianPaymentSchema =
  SchemaFactory.createForClass(TechnicianPayment);

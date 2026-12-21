import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, WorkOrderStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type WorkOrderDocument = HydratedDocument<WorkOrder>;

@Schema({ timestamps: true, collection: 'work_orders' })
export class WorkOrder {
  @Prop({ required: true, unique: true, index: true })
  workOrderCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId!: Types.ObjectId;

  @Prop()
  customerName?: string;

  @Prop({ type: Types.ObjectId, ref: 'Quotation' })
  quotationId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Agreement' })
  agreementId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'SiteSurvey' })
  siteSurveyId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project' })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  supervisorId?: Types.ObjectId;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true, enum: Object.values(BusinessDivision), index: true })
  division!: BusinessDivision;

  @Prop()
  siteAddress?: string;

  @Prop()
  googleMapsLink?: string;

  @Prop()
  scopeOfWork?: string;

  @Prop({ default: 0 })
  contractValue!: number;

  @Prop({ type: Date })
  startDate?: Date;

  @Prop({ type: Date })
  targetCompletionDate?: Date;

  @Prop({
    enum: Object.values(WorkOrderStatus),
    default: WorkOrderStatus.DRAFT,
    index: true,
  })
  status!: WorkOrderStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const WorkOrderSchema = SchemaFactory.createForClass(WorkOrder);

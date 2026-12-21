import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, PurchaseOrderStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type PurchaseOrderDocument = HydratedDocument<PurchaseOrder>;

@Schema({ timestamps: true, collection: 'purchase_orders' })
export class PurchaseOrder {
  @Prop({ required: true, unique: true, index: true })
  poCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Supplier', required: true, index: true })
  supplierId!: Types.ObjectId;

  @Prop()
  supplierName?: string;

  @Prop({ type: Types.ObjectId, ref: 'Project' })
  projectId?: Types.ObjectId;

  @Prop({ required: true, enum: Object.values(BusinessDivision), index: true })
  division!: BusinessDivision;

  @Prop({ type: [Object], default: [] })
  items!: Array<Record<string, unknown>>;

  @Prop({ type: Object })
  pricing?: Record<string, unknown>;

  @Prop({ default: 0 })
  grandTotal!: number;

  @Prop({
    enum: Object.values(PurchaseOrderStatus),
    default: PurchaseOrderStatus.ISSUED,
    index: true,
  })
  status!: PurchaseOrderStatus;

  @Prop()
  notes?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const PurchaseOrderSchema = SchemaFactory.createForClass(PurchaseOrder);

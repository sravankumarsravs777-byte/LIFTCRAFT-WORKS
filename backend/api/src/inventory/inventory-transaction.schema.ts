import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { InventoryTransactionType } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type InventoryTransactionDocument =
  HydratedDocument<InventoryTransaction>;

@Schema({
  collection: 'inventoryTransactions',
  timestamps: { createdAt: true, updatedAt: false },
})
export class InventoryTransaction {
  @Prop({ type: Types.ObjectId, ref: 'Material' })
  materialId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'MaterialRequest' })
  materialRequestId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Project' })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site' })
  siteId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(InventoryTransactionType),
    required: true,
  })
  transactionType: InventoryTransactionType;

  @Prop({ type: Number, required: true })
  quantityDelta: number;

  @Prop({ type: Number, required: true })
  balanceAfter: number;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  performedBy: Types.ObjectId;

  @Prop({ type: String })
  remarks?: string;
}

export const InventoryTransactionSchema =
  SchemaFactory.createForClass(InventoryTransaction);
InventoryTransactionSchema.index({ materialId: 1, createdAt: -1 });
InventoryTransactionSchema.index({ projectId: 1, siteId: 1, createdAt: -1 });

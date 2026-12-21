import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, StockTransferStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type StockTransferDocument = HydratedDocument<StockTransfer>;

@Schema({ timestamps: true, collection: 'stock_transfers' })
export class StockTransfer {
  @Prop({ required: true, unique: true, index: true })
  transferCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Material', required: true })
  materialId!: Types.ObjectId;

  @Prop()
  materialName?: string;

  @Prop({ required: true })
  quantity!: number;

  @Prop({ required: true })
  fromLocation!: string;

  @Prop({ required: true })
  toLocation!: string;

  @Prop({ enum: Object.values(BusinessDivision) })
  division?: BusinessDivision;

  @Prop({ type: Types.ObjectId, ref: 'Project' })
  projectId?: Types.ObjectId;

  @Prop({
    enum: Object.values(StockTransferStatus),
    default: StockTransferStatus.DISPATCHED,
  })
  status!: StockTransferStatus;

  @Prop()
  remarks?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  transferredBy?: Types.ObjectId;
}

export const StockTransferSchema = SchemaFactory.createForClass(StockTransfer);

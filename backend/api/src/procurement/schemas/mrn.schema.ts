import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type MaterialReceiptNoteDocument = HydratedDocument<MaterialReceiptNote>;

@Schema({ timestamps: true, collection: 'material_receipt_notes' })
export class MaterialReceiptNote {
  @Prop({ required: true, unique: true, index: true })
  mrnCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Supplier', required: true })
  supplierId!: Types.ObjectId;

  @Prop()
  supplierName?: string;

  @Prop({ type: Types.ObjectId, ref: 'PurchaseOrder' })
  purchaseOrderId?: Types.ObjectId;

  @Prop({ enum: Object.values(BusinessDivision) })
  division?: BusinessDivision;

  @Prop({ required: true })
  supplierInvoiceNo!: string;

  @Prop({ type: [Object], default: [] })
  items!: Array<Record<string, unknown>>;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  receivedBy?: Types.ObjectId;
}

export const MaterialReceiptNoteSchema =
  SchemaFactory.createForClass(MaterialReceiptNote);

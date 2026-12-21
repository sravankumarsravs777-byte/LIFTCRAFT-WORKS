import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type SupplierDocument = HydratedDocument<Supplier>;

@Schema({ timestamps: true, collection: 'suppliers' })
export class Supplier {
  @Prop({ required: true, unique: true, index: true })
  supplierCode!: string;

  @Prop({ required: true })
  name!: string;

  @Prop()
  contactPerson?: string;

  @Prop({ required: true })
  phone!: string;

  @Prop()
  email?: string;

  @Prop()
  gstNumber?: string;

  @Prop()
  address?: string;

  @Prop({ enum: Object.values(BusinessDivision) })
  division?: BusinessDivision;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const SupplierSchema = SchemaFactory.createForClass(Supplier);

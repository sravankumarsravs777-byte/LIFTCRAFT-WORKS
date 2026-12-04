import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MaterialDocument = HydratedDocument<Material>;

@Schema({ collection: 'materials', timestamps: true })
export class Material {
  @Prop({ type: String, required: true, unique: true, trim: true })
  sku: string;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, default: 'General' })
  category: string;

  @Prop({ type: String, required: true, trim: true })
  unit: string;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  currentStock: number;

  @Prop({ type: Number, min: 0, default: 5 })
  reorderLevel: number;
}

export const MaterialSchema = SchemaFactory.createForClass(Material);
MaterialSchema.index({ name: 'text' });

import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ExpenseCategory } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type ExpenseDocument = HydratedDocument<Expense>;

@Schema({ collection: 'expenses', timestamps: true })
export class Expense {
  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({
    type: String,
    enum: Object.values(ExpenseCategory),
    default: ExpenseCategory.OTHER,
  })
  category: ExpenseCategory;

  @Prop({ type: Number, required: true, min: 0.01 })
  amount: number;

  @Prop({ type: Types.ObjectId, ref: 'Project' })
  projectId?: Types.ObjectId;

  @Prop({ type: String, trim: true })
  vendorName?: string;

  @Prop({ type: Date, default: () => new Date() })
  incurredAt: Date;

  @Prop({ type: String, trim: true })
  notes?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  recordedBy: Types.ObjectId;
}

export const ExpenseSchema = SchemaFactory.createForClass(Expense);
ExpenseSchema.index({ incurredAt: -1 });

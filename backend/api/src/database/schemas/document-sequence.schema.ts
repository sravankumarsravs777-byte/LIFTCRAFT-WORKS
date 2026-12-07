import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DocumentSequenceDocument = HydratedDocument<DocumentSequence>;

@Schema({ collection: 'documentSequences', timestamps: true })
export class DocumentSequence {
  @Prop({ type: String, required: true, uppercase: true, trim: true })
  documentType: string;

  @Prop({ type: Number, required: true, min: 1, max: 12 })
  month: number;

  @Prop({ type: Number, required: true, min: 2020, max: 2100 })
  year: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  lastSequenceNumber: number;
}

export const DocumentSequenceSchema =
  SchemaFactory.createForClass(DocumentSequence);
DocumentSequenceSchema.index(
  { documentType: 1, month: 1, year: 1 },
  { unique: true },
);

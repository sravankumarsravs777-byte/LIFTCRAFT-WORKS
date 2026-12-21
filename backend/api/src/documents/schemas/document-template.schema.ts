import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, PdfTemplateType } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type DocumentTemplateDocument = HydratedDocument<DocumentTemplate>;

@Schema({ timestamps: true, collection: 'document_templates' })
export class DocumentTemplate {
  @Prop({ required: true, unique: true, index: true })
  templateKey!: string;

  @Prop({ required: true, enum: Object.values(PdfTemplateType), index: true })
  templateType!: PdfTemplateType;

  @Prop({ enum: Object.values(BusinessDivision) })
  division?: BusinessDivision;

  @Prop({ required: true })
  heading!: string;

  @Prop({ default: '' })
  subheading!: string;

  @Prop({ type: [String], default: [] })
  defaultTerms!: string[];

  @Prop({ type: [Object], default: [] })
  optionalFields!: Array<Record<string, unknown>>;

  @Prop({ default: false })
  showBankDetails!: boolean;

  @Prop({ default: false })
  showUpiQr!: boolean;

  @Prop({ default: true })
  showSignature!: boolean;

  @Prop({ default: false })
  showCustomerSignature!: boolean;

  @Prop()
  companyNameOverride?: string;

  @Prop()
  companyAddressOverride?: string;

  @Prop()
  footerText?: string;

  @Prop({ default: 1 })
  version!: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const DocumentTemplateSchema =
  SchemaFactory.createForClass(DocumentTemplate);

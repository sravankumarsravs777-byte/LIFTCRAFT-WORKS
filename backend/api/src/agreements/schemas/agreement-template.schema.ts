import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { AgreementType } from '@lcw/shared';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type AgreementTemplateDocument = HydratedDocument<AgreementTemplate>;
export type AgreementTemplateVersionDocument =
  HydratedDocument<AgreementTemplateVersion>;

@Schema({ _id: false })
export class AgreementTemplateSection {
  @Prop({ type: String, required: true, trim: true })
  key: string;

  @Prop({ type: Number, required: true })
  order: number;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: Boolean, default: true })
  enabled: boolean;

  @Prop({ type: [String], default: [] })
  clauses: string[];
}

@Schema({ collection: 'agreement_templates', timestamps: true })
export class AgreementTemplate {
  @Prop({ type: String, required: true, unique: true, trim: true })
  templateKey: string;

  @Prop({
    type: String,
    enum: Object.values(AgreementType),
    required: true,
  })
  agreementType: AgreementType;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, default: '' })
  subtitle: string;

  @Prop({ type: String, default: '' })
  defaultPaymentTerms: string;

  @Prop({ type: String, default: '' })
  defaultWarrantyConditions: string;

  @Prop({ type: String, default: '' })
  defaultAmcConditions: string;

  @Prop({ type: String })
  companyLogoStorageKey?: string;

  @Prop({ type: MongooseSchema.Types.Mixed })
  companyDetailsOverride?: {
    companyName?: string;
    tagline?: string;
    phone?: string;
    email?: string;
    website?: string;
    address?: string;
    gstin?: string;
  };

  @Prop({ type: String, default: '' })
  footerText: string;

  @Prop({ type: [AgreementTemplateSection], default: [] })
  sections: AgreementTemplateSection[];

  @Prop({ type: Number, default: 1 })
  currentVersion: number;

  @Prop({ type: Boolean, default: true })
  isSystem: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const AgreementTemplateSchema =
  SchemaFactory.createForClass(AgreementTemplate);

@Schema({ collection: 'agreement_template_versions', timestamps: true })
export class AgreementTemplateVersion {
  @Prop({ type: Types.ObjectId, ref: 'AgreementTemplate', required: true, index: true })
  templateId: Types.ObjectId;

  @Prop({ type: String, required: true })
  templateKey: string;

  @Prop({ type: Number, required: true })
  versionNumber: number;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  snapshot: Record<string, unknown>;

  @Prop({ type: String, default: '' })
  note: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  changedBy?: Types.ObjectId;
}

export const AgreementTemplateVersionSchema = SchemaFactory.createForClass(
  AgreementTemplateVersion,
);
AgreementTemplateVersionSchema.index({ templateId: 1, versionNumber: -1 });

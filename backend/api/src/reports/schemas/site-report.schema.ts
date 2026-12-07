import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SiteReportDocument = HydratedDocument<SiteReport>;

@Schema({ _id: false })
export class ChecklistResponseItem {
  @Prop({ type: String, required: true })
  itemId: string;

  @Prop({ type: String, required: true })
  label: string;

  @Prop({ type: Boolean, required: true })
  passed: boolean;

  @Prop({ type: String })
  remarks?: string;
}

@Schema({ collection: 'siteReports', timestamps: true })
export class SiteReport {
  @Prop({ type: String, unique: true, sparse: true })
  operationId?: string;

  @Prop({ type: Types.ObjectId, ref: 'Job', required: true })
  jobId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site', required: true, index: true })
  siteId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Technician', required: true })
  technicianId: Types.ObjectId;

  @Prop({
    type: String,
    enum: [
      'PROGRESS_REPORT',
      'MAINTENANCE_CHECKLIST',
      'COMPLETION_REPORT',
      'ADDITIONAL_WORK_REQUEST',
    ],
    required: true,
  })
  reportType:
    | 'PROGRESS_REPORT'
    | 'MAINTENANCE_CHECKLIST'
    | 'COMPLETION_REPORT'
    | 'ADDITIONAL_WORK_REQUEST';

  @Prop({ type: String, required: true })
  summary: string;

  @Prop({ type: [ChecklistResponseItem], default: [] })
  checklistResponses: ChecklistResponseItem[];

  @Prop({ type: [String], default: [] })
  photoKeys: string[];

  @Prop({ type: String, trim: true })
  customerSignOffName?: string;

  @Prop({ type: String, trim: true })
  customerSignOffMobile?: string;

  @Prop({ type: String, trim: true })
  customerSignatureNote?: string;

  @Prop({ type: Date })
  customerSignedAt?: Date;

  @Prop({ type: Date, required: true })
  submittedAt: Date;
}

export const SiteReportSchema = SchemaFactory.createForClass(SiteReport);
SiteReportSchema.index({ siteId: 1, submittedAt: -1 });

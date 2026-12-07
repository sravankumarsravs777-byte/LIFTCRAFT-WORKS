import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, JobPriority, JobStatus, JobType } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type JobDocument = HydratedDocument<Job>;

@Schema({ _id: false })
export class ChecklistTemplateItem {
  @Prop({ type: String, required: true })
  itemId: string;

  @Prop({ type: String, required: true })
  label: string;

  @Prop({ type: Boolean, default: true })
  required: boolean;
}

@Schema({ collection: 'jobs', timestamps: true })
export class Job {
  @Prop({ type: String, required: true, unique: true })
  jobCode: string;

  @Prop({ type: Types.ObjectId, ref: 'Project', required: true })
  projectId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site', required: true, index: true })
  siteId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, trim: true })
  description?: string;

  @Prop({
    type: String,
    enum: Object.values(BusinessDivision),
    required: true,
  })
  division: BusinessDivision;

  @Prop({
    type: String,
    enum: Object.values(JobPriority),
    default: JobPriority.MEDIUM,
  })
  priority: JobPriority;

  @Prop({
    type: String,
    enum: Object.values(JobType),
    default: JobType.INSTALLATION,
  })
  jobType: JobType;

  @Prop({ type: Types.ObjectId, ref: 'AmcContract' })
  amcContractId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(JobStatus),
    default: JobStatus.OPEN,
  })
  status: JobStatus;

  @Prop({ type: Date })
  scheduledDate?: Date;

  @Prop({ type: [ChecklistTemplateItem], default: [] })
  checklistTemplate: ChecklistTemplateItem[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Technician' }], default: [] })
  activeTechnicianIds: Types.ObjectId[];

  @Prop({ type: String, trim: true })
  serviceReportCode?: string;

  @Prop({ type: Date })
  serviceReportIssuedAt?: Date;

  @Prop({ type: String, trim: true })
  serviceReportFindings?: string;

  @Prop({ type: Object })
  serviceReportSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  serviceReportPdfKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const JobSchema = SchemaFactory.createForClass(Job);
JobSchema.index({ siteId: 1, status: 1 });
JobSchema.index({ activeTechnicianIds: 1, status: 1 });

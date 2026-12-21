import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, ProjectStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type ProjectDocument = HydratedDocument<Project>;

@Schema({ _id: false })
export class ProjectFileRef {
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  uploadedBy?: Types.ObjectId;

  @Prop({ type: Date, default: () => new Date() })
  uploadedAt: Date;
}

@Schema({ _id: false })
export class ProjectMilestone {
  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: Date })
  dueDate?: Date;

  @Prop({ type: Boolean, default: false })
  completed: boolean;

  @Prop({ type: Date })
  completedAt?: Date;
}

@Schema({ collection: 'projects', timestamps: true })
export class Project {
  @Prop({ type: String, required: true, unique: true })
  projectCode: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({
    type: String,
    enum: Object.values(BusinessDivision),
    required: true,
  })
  division: BusinessDivision;

  @Prop({
    type: String,
    enum: Object.values(ProjectStatus),
    default: ProjectStatus.PLANNED,
  })
  status: ProjectStatus;

  @Prop({ type: Number, min: 0 })
  budget?: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  projectManagerId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  supervisorId?: Types.ObjectId;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Technician' }], default: [] })
  assignedTechnicianIds?: Types.ObjectId[];

  @Prop({ type: String, trim: true })
  siteAddress?: string;

  @Prop({ type: String, trim: true })
  googleMapsLink?: string;

  @Prop({ type: Types.ObjectId, ref: 'Quotation' })
  quotationId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Agreement' })
  agreementId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'WorkOrder' })
  workOrderId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'SiteSurvey' })
  siteSurveyId?: Types.ObjectId;

  @Prop({ type: Number, default: 12 })
  warrantyMonths?: number;

  @Prop({ type: Date })
  warrantyStartDate?: Date;

  @Prop({ type: Date })
  warrantyEndDate?: Date;

  @Prop({ type: Date })
  handoverDate?: Date;

  @Prop({ type: String, trim: true })
  handoverCertificateCode?: string;

  @Prop({ type: String, trim: true })
  warrantyCertificateCode?: string;

  @Prop({ type: [Object], default: [] })
  stages?: Array<{
    name: string;
    status: string;
    completedAt?: Date;
    approvedBy?: string;
    remarks?: string;
  }>;

  @Prop({ type: [ProjectMilestone], default: [] })
  milestones: ProjectMilestone[];

  @Prop({ type: Date })
  startDate?: Date;

  @Prop({ type: Date })
  targetEndDate?: Date;

  @Prop({ type: Date })
  completedAt?: Date;

  @Prop({ type: String, trim: true })
  completionSummary?: string;

  @Prop({ type: [ProjectFileRef], default: [] })
  documents: ProjectFileRef[];

  @Prop({ type: String, trim: true })
  completionCertCode?: string;

  @Prop({ type: Date })
  completionCertIssuedAt?: Date;

  @Prop({ type: String, trim: true })
  completionCertNotes?: string;

  @Prop({ type: String, trim: true })
  completionSignoffCustomer?: string;

  @Prop({ type: Object })
  completionCertSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  completionCertPdfKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const ProjectSchema = SchemaFactory.createForClass(Project);
ProjectSchema.index({ customerId: 1, status: 1 });

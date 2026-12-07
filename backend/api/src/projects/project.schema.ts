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

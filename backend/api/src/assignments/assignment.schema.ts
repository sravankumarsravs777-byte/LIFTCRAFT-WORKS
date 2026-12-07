import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { AssignmentStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type AssignmentDocument = HydratedDocument<Assignment>;

@Schema({ collection: 'assignments', timestamps: true })
export class Assignment {
  @Prop({ type: Types.ObjectId, ref: 'Job', required: true, index: true })
  jobId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site', required: true, index: true })
  siteId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Technician', required: true, index: true })
  technicianId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(AssignmentStatus),
    default: AssignmentStatus.ACTIVE,
  })
  status: AssignmentStatus;

  @Prop({
    type: String,
    enum: ['PENDING', 'ACCEPTED', 'REJECTED'],
    default: 'PENDING',
  })
  responseStatus: 'PENDING' | 'ACCEPTED' | 'REJECTED';

  @Prop({ type: Date })
  respondedAt?: Date;

  @Prop({ type: String, trim: true })
  rejectionReason?: string;

  @Prop({ type: Date, required: true, default: () => new Date() })
  assignedAt: Date;

  @Prop({ type: Date })
  endedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  assignedBy: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  reassignedBy?: Types.ObjectId;

  @Prop({ type: String })
  reassignmentReason?: string;

  @Prop({ type: Types.ObjectId, ref: 'Assignment' })
  replacedAssignmentId?: Types.ObjectId;

  @Prop({ type: String })
  workSummary?: string;
}

export const AssignmentSchema = SchemaFactory.createForClass(Assignment);
AssignmentSchema.index({ technicianId: 1, status: 1 });
AssignmentSchema.index({ jobId: 1, status: 1 });
AssignmentSchema.index({ siteId: 1, assignedAt: -1 });

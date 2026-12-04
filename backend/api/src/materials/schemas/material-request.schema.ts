import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  MaterialRequestStatus,
  MaterialStockReportStatus,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type MaterialRequestDocument = HydratedDocument<MaterialRequest>;

@Schema({ collection: 'materialRequests', timestamps: true })
export class MaterialRequest {
  @Prop({ type: String, required: true, unique: true })
  requestCode: string;

  @Prop({ type: String, unique: true, sparse: true })
  operationId?: string;

  @Prop({ type: Types.ObjectId, ref: 'Project', required: true })
  projectId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Site', required: true, index: true })
  siteId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Job', required: true })
  jobId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Technician' })
  requestedByTechnicianId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(MaterialStockReportStatus),
    default: MaterialStockReportStatus.REQUIRED,
  })
  stockStatusReported: MaterialStockReportStatus;

  @Prop({ type: Types.ObjectId, ref: 'Material' })
  materialId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  materialName: string;

  @Prop({ type: String, required: true, trim: true })
  unit: string;

  @Prop({ type: Number, required: true, min: 0 })
  requestedQty: number;

  @Prop({ type: Number, default: 0, min: 0 })
  approvedQty: number;

  @Prop({ type: Number, default: 0, min: 0 })
  dispatchedQty: number;

  @Prop({ type: Number, default: 0, min: 0 })
  receivedQty: number;

  @Prop({ type: Number, default: 0, min: 0 })
  usedQty: number;

  @Prop({ type: Number, default: 0, min: 0 })
  remainingQty: number;

  @Prop({ type: String })
  description?: string;

  @Prop({ type: String })
  photoKey?: string;

  @Prop({
    type: String,
    enum: Object.values(MaterialRequestStatus),
    default: MaterialRequestStatus.REQUESTED,
  })
  workflowStatus: MaterialRequestStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  reviewedBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  dispatchedBy?: Types.ObjectId;

  @Prop({ type: Date })
  dispatchedAt?: Date;

  @Prop({ type: Date })
  receivedAt?: Date;
}

export const MaterialRequestSchema =
  SchemaFactory.createForClass(MaterialRequest);
MaterialRequestSchema.index({ siteId: 1, workflowStatus: 1 });

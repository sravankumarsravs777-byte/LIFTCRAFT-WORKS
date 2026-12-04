import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, VerificationStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type TechnicianDocument = HydratedDocument<Technician>;

@Schema({ collection: 'technicians', timestamps: true })
export class Technician {
  @Prop({ type: String, required: true, unique: true })
  technicianCode: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  firstName: string;

  @Prop({ type: String, required: true, trim: true })
  lastName: string;

  @Prop({ type: String, required: true, trim: true })
  mobile: string;

  @Prop({ type: String, trim: true, lowercase: true })
  email?: string;

  @Prop({
    type: [String],
    enum: Object.values(BusinessDivision),
    default: [BusinessDivision.LIFTS_ELEVATORS],
  })
  specializations: BusinessDivision[];

  @Prop({ type: String })
  profilePhotoStorageKey?: string;

  @Prop({
    type: String,
    enum: Object.values(VerificationStatus),
    default: VerificationStatus.PENDING,
  })
  verificationStatus: VerificationStatus;

  @Prop({ type: String })
  verificationRemarks?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  verifiedBy?: Types.ObjectId;

  @Prop({ type: Date })
  verifiedAt?: Date;

  @Prop({ type: Boolean, required: true })
  consentAccepted: boolean;

  @Prop({ type: Date, required: true })
  consentAcceptedAt: Date;

  @Prop({ type: String, default: '1.0' })
  consentVersion: string;

  @Prop({ type: Boolean, default: false })
  isActive: boolean;
}

export const TechnicianSchema = SchemaFactory.createForClass(Technician);
TechnicianSchema.index({ verificationStatus: 1, isActive: 1 });

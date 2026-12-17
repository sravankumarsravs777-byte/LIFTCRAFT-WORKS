import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { AttendanceStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type AttendanceDocument = HydratedDocument<AttendanceRecord>;

@Schema({ collection: 'attendanceRecords', timestamps: true })
export class AttendanceRecord {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  date: string;

  @Prop({
    type: String,
    enum: Object.values(AttendanceStatus),
    default: AttendanceStatus.PRESENT,
  })
  status: AttendanceStatus;

  @Prop({ type: String, trim: true })
  checkInNote?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  markedBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Technician' })
  technicianId?: Types.ObjectId;

  @Prop({ type: String, trim: true })
  source?: string;
}

export const AttendanceSchema = SchemaFactory.createForClass(AttendanceRecord);
AttendanceSchema.index({ userId: 1, date: 1 }, { unique: true });

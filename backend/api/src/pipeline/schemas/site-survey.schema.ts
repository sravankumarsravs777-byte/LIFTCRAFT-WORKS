import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BusinessDivision, SiteSurveyStatus } from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type SiteSurveyDocument = HydratedDocument<SiteSurvey>;

@Schema({ timestamps: true, collection: 'site_surveys' })
export class SiteSurvey {
  @Prop({ required: true, unique: true, index: true })
  surveyCode!: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true })
  customerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Enquiry' })
  enquiryId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quotation' })
  quotationId?: Types.ObjectId;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true, enum: Object.values(BusinessDivision), index: true })
  division!: BusinessDivision;

  @Prop({ required: true })
  siteAddress!: string;

  @Prop()
  googleMapsLink?: string;

  @Prop({ type: Date })
  surveyDate?: Date;

  @Prop({ default: 4 })
  floors!: number;

  @Prop({ default: 4 })
  stops!: number;

  @Prop({ default: 6 })
  capacityPersons!: number;

  @Prop()
  shaftWidthMm?: number;

  @Prop()
  shaftDepthMm?: number;

  @Prop()
  pitDepthMm?: number;

  @Prop()
  headroomMm?: number;

  @Prop()
  powerSupply?: string;

  @Prop()
  machineRoomType?: string;

  @Prop()
  doorType?: string;

  @Prop()
  recommendations?: string;

  @Prop()
  technicalNotes?: string;

  @Prop({
    enum: Object.values(SiteSurveyStatus),
    default: SiteSurveyStatus.COMPLETED,
    index: true,
  })
  status!: SiteSurveyStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  surveyedBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  approvedBy?: Types.ObjectId;
}

export const SiteSurveySchema = SchemaFactory.createForClass(SiteSurvey);

import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  AddressDocumentType,
  IdentityDocumentType,
} from '@lcw/shared';
import { HydratedDocument, Types } from 'mongoose';

export type VerificationDocumentDoc = HydratedDocument<VerificationDocument>;

@Schema({ collection: 'verificationDocuments', timestamps: true })
export class VerificationDocument {
  @Prop({ type: Types.ObjectId, ref: 'Technician', required: true, index: true })
  technicianId: Types.ObjectId;

  @Prop({
    type: String,
    enum: ['IDENTITY_PROOF', 'ADDRESS_PROOF'],
    required: true,
  })
  documentCategory: 'IDENTITY_PROOF' | 'ADDRESS_PROOF';

  @Prop({
    type: String,
    enum: [
      ...new Set([
        ...Object.values(IdentityDocumentType),
        ...Object.values(AddressDocumentType),
      ]),
    ],
    required: true,
  })
  documentType: string;

  @Prop({ type: Boolean, default: false })
  documentContainsAddress: boolean;

  @Prop({ type: String })
  maskedDocumentNumber?: string;

  @Prop({ type: String, select: false })
  encryptedMetadata?: string;

  @Prop({ type: String, required: true })
  storageBucket: string;

  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, required: true })
  sizeBytes: number;

  @Prop({ type: String, required: true })
  sha256Checksum: string;

  @Prop({
    type: String,
    enum: ['PENDING', 'APPROVED', 'REJECTED', 'RESUBMIT_REQUIRED'],
    default: 'PENDING',
  })
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RESUBMIT_REQUIRED';

  @Prop({ type: Types.ObjectId, ref: 'User' })
  reviewedBy?: Types.ObjectId;

  @Prop({ type: Date })
  reviewedAt?: Date;

  @Prop({ type: String })
  rejectionReason?: string;

  @Prop({ type: Date })
  retentionExpiresAt?: Date;

  @Prop({ type: Boolean, default: false })
  legalHold?: boolean;
}

export const VerificationDocumentSchema =
  SchemaFactory.createForClass(VerificationDocument);
VerificationDocumentSchema.index({ technicianId: 1, documentCategory: 1 });
VerificationDocumentSchema.index({ reviewStatus: 1, retentionExpiresAt: 1 });

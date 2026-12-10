import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { AgreementStatus, AgreementType, GstSupplyType } from '@lcw/shared';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type AgreementDocument = HydratedDocument<Agreement>;

@Schema({ _id: false })
export class AgreementVersionEntry {
  @Prop({ type: Number, required: true })
  version: number;

  @Prop({ type: String, required: true })
  fileName: string;

  @Prop({ type: String, required: true })
  storageKey: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, default: 0 })
  sizeBytes: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  uploadedBy?: Types.ObjectId;

  @Prop({ type: Date, default: () => new Date() })
  uploadedAt: Date;

  @Prop({ type: String })
  note?: string;
}

@Schema({ _id: false })
export class AgreementItemEntry {
  @Prop({ type: String, required: true, trim: true })
  description: string;

  @Prop({ type: String, trim: true, default: '' })
  specification: string;

  @Prop({ type: String, trim: true, default: '' })
  hsnSac: string;

  @Prop({ type: Number, required: true, min: 0 })
  quantity: number;

  @Prop({ type: String, trim: true, default: 'Unit' })
  unit: string;

  @Prop({ type: Number, required: true, min: 0 })
  unitPrice: number;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  discountPercent: number;

  @Prop({ type: Number, default: 0, min: 0 })
  discountAmount: number;

  @Prop({ type: Number, default: 18, min: 0, max: 50 })
  gstPercent: number;

  @Prop({ type: Number, default: 0, min: 0 })
  taxableAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  gstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  lineTotal: number;
}

@Schema({ _id: false })
export class AgreementPaymentMilestoneEntry {
  @Prop({ type: String, required: true, trim: true })
  label: string;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  percentage: number;

  @Prop({ type: Number, default: 0, min: 0 })
  amount: number;

  @Prop({ type: Date })
  dueDate?: Date;

  @Prop({ type: String, enum: ['PENDING', 'PAID'], default: 'PENDING' })
  status: 'PENDING' | 'PAID';

  @Prop({ type: String, trim: true })
  notes?: string;
}

@Schema({ _id: false })
export class AgreementApprovalEntry {
  @Prop({ type: String, required: true })
  action: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  actorUserId?: Types.ObjectId;

  @Prop({ type: String, default: '' })
  actorName: string;

  @Prop({ type: String, default: '' })
  actorRole: string;

  @Prop({ type: String, default: '' })
  note: string;

  @Prop({ type: Date, default: () => new Date() })
  at: Date;
}

@Schema({ _id: false })
export class AgreementActivityEntry {
  @Prop({ type: String, required: true })
  event: string;

  @Prop({ type: String, required: true })
  summary: string;

  @Prop({ type: String, default: 'Staff' })
  actorName: string;

  @Prop({ type: String, default: '' })
  actorRole: string;

  @Prop({ type: Date, default: () => new Date() })
  at: Date;
}

@Schema({ _id: false })
export class ManualCustomerDetails {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, trim: true })
  companyName?: string;

  @Prop({ type: String, trim: true })
  mobile?: string;

  @Prop({ type: String, trim: true })
  email?: string;

  @Prop({ type: String, trim: true })
  gstNumber?: string;

  @Prop({ type: String, trim: true })
  billingAddress?: string;

  @Prop({ type: String, trim: true })
  installationAddress?: string;
}

@Schema({ collection: 'agreements', timestamps: true })
export class Agreement {
  @Prop({ type: String, required: true, unique: true })
  agreementCode: string;

  @Prop({ type: Boolean, default: true })
  isDraft: boolean;

  @Prop({ type: Boolean, default: false })
  isManual: boolean;

  @Prop({
    type: String,
    enum: Object.values(AgreementType),
    default: AgreementType.PROJECT,
  })
  agreementType: AgreementType;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: Types.ObjectId, ref: 'Customer', required: false, index: true })
  customerId?: Types.ObjectId;

  @Prop({ type: ManualCustomerDetails })
  manualCustomer?: ManualCustomerDetails;

  @Prop({ type: Types.ObjectId, ref: 'Project', index: true })
  projectId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Quotation' })
  quotationId?: Types.ObjectId;

  @Prop({ type: String, trim: true })
  templateKey?: string;

  @Prop({ type: Date })
  agreementDate?: Date;

  @Prop({ type: Date })
  startDate?: Date;

  @Prop({ type: Date })
  endDate?: Date;

  @Prop({ type: String, trim: true })
  installationAddress?: string;

  @Prop({ type: String, trim: true })
  projectDescription?: string;

  @Prop({ type: String, trim: true })
  scopeOfWork?: string;

  @Prop({ type: String, trim: true })
  warrantyPeriod?: string;

  @Prop({ type: String, trim: true })
  specialNotes?: string;

  @Prop({ type: [AgreementItemEntry], default: [] })
  items: AgreementItemEntry[];

  @Prop({
    type: String,
    enum: Object.values(GstSupplyType),
    default: GstSupplyType.INTRA_STATE,
  })
  supplyType: GstSupplyType;

  @Prop({ type: Boolean, default: false })
  taxInclusive: boolean;

  @Prop({ type: Number, default: 0, min: 0 })
  subtotal: number;

  @Prop({ type: Number, default: 0, min: 0 })
  totalDiscount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  taxableAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  cgstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  sgstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  igstAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  totalTax: number;

  @Prop({ type: Number, default: 0, min: 0 })
  contractValue: number;

  @Prop({ type: Number, default: 0, min: 0 })
  advanceAmount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  balanceAmount: number;

  @Prop({ type: [AgreementPaymentMilestoneEntry], default: [] })
  paymentSchedule: AgreementPaymentMilestoneEntry[];

  @Prop({ type: MongooseSchema.Types.Mixed })
  cctvSpecs?: {
    hardwareSummary?: string;
    dvrNvrModel?: string;
    channels?: string;
    storageCapacity?: string;
    recordingRetentionDays?: string;
    cablingAndAccessories?: string;
    remoteViewingSetup?: string;
    cameras?: Array<{
      cameraNumber: string;
      cameraType: string;
      resolution: string;
      quantity: number;
      location: string;
      unitPrice: number;
      totalPrice: number;
    }>;
  };

  @Prop({ type: MongooseSchema.Types.Mixed })
  liftSpecs?: {
    scopeOfSupply?: string;
    civilWorkResponsibilities?: string;
    electricalRequirements?: string;
    deliverySchedule?: string;
    installationTimeline?: string;
    testingAndCommissioning?: string;
    safetyComplianceDocs?: string;
    lifts?: Array<{
      liftLabel: string;
      liftCategory: string;
      liftType: string;
      capacity: string;
      floors: string;
      stops: string;
      speed: string;
      doorType: string;
      machineAndController: string;
      technicalSpecs: string;
      materialsAndAccessories: string;
    }>;
  };

  @Prop({ type: MongooseSchema.Types.Mixed })
  electricalSpecs?: {
    scopeOfElectricalWork?: string;
    wiringSpecifications?: string;
    cableSpecifications?: string;
    switchesAndAccessories?: string;
    distributionBoards?: string;
    electricalPanels?: string;
    lightingAndFixtures?: string;
    earthingAndProtection?: string;
    labourSummary?: string;
    materialSummary?: string;
    testingAndInspection?: string;
    safetyResponsibilities?: string;
  };

  @Prop({ type: MongooseSchema.Types.Mixed })
  templateSnapshot?: Record<string, unknown>;

  @Prop({ type: String, trim: true })
  paymentTerms?: string;

  @Prop({ type: String, trim: true })
  advanceTerms?: string;

  @Prop({ type: String, trim: true })
  milestoneTerms?: string;

  @Prop({ type: String, trim: true })
  warrantyConditions?: string;

  @Prop({ type: String, trim: true })
  amcConditions?: string;

  @Prop({ type: String, trim: true })
  termsAndConditions?: string;

  @Prop({ type: String, trim: true })
  customerSignatureName?: string;

  @Prop({ type: String, trim: true })
  customerDesignation?: string;

  @Prop({ type: Date })
  customerSignedAt?: Date;

  @Prop({ type: String })
  customerSignatureStorageKey?: string;

  @Prop({
    type: String,
    enum: ['MANUAL_PRINT', 'IMAGE_UPLOAD', 'VERIFIED_DIGITAL'],
    default: 'MANUAL_PRINT',
  })
  customerSignatureMode: 'MANUAL_PRINT' | 'IMAGE_UPLOAD' | 'VERIFIED_DIGITAL';

  @Prop({ type: String, trim: true })
  customerVerificationMethod?: string;

  @Prop({ type: String, trim: true })
  companySignatoryName?: string;

  @Prop({ type: String, trim: true })
  companyDesignation?: string;

  @Prop({ type: Date })
  companySignedAt?: Date;

  @Prop({
    type: String,
    enum: Object.values(AgreementStatus),
    default: AgreementStatus.DRAFT,
  })
  status: AgreementStatus;

  @Prop({ type: Boolean, default: false })
  isArchived: boolean;

  @Prop({ type: Date })
  archivedAt?: Date;

  @Prop({ type: Date })
  issuedAt?: Date;

  @Prop({ type: Number, default: 1 })
  currentVersion: number;

  @Prop({ type: [AgreementVersionEntry], default: [] })
  versions: AgreementVersionEntry[];

  @Prop({ type: [AgreementApprovalEntry], default: [] })
  approvals: AgreementApprovalEntry[];

  @Prop({ type: [AgreementActivityEntry], default: [] })
  activityLogs: AgreementActivityEntry[];

  @Prop({ type: Object })
  paymentSettingsSnapshot?: Record<string, unknown>;

  @Prop({ type: String })
  pdfSnapshotStorageKey?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  lastModifiedBy?: Types.ObjectId;
}

export const AgreementSchema = SchemaFactory.createForClass(Agreement);
AgreementSchema.index({ customerId: 1, status: 1 });
AgreementSchema.index({ agreementType: 1, status: 1, createdAt: -1 });
AgreementSchema.index({ endDate: 1, status: 1 });

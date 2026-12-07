import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PaymentSettingsDocument = HydratedDocument<PaymentSettings>;

@Schema({ collection: 'paymentSettings', timestamps: true })
export class PaymentSettings {
  @Prop({ type: String, required: true, unique: true, default: 'default' })
  key: string;

  // UPI Settings
  @Prop({ type: String, trim: true })
  upiId?: string;

  @Prop({ type: Boolean, default: false })
  showUpiIdOnPdf: boolean;

  @Prop({ type: String })
  upiQrStorageKey?: string;

  @Prop({ type: String })
  upiQrFileName?: string;

  @Prop({ type: String })
  upiQrMimeType?: string;

  @Prop({ type: Boolean, default: false })
  showUpiQrOnPdf: boolean;

  // Bank Details (no sample bank details prefilled)
  @Prop({ type: String, trim: true })
  bankName?: string;

  @Prop({ type: String, trim: true })
  accountHolderName?: string;

  @Prop({ type: String, trim: true })
  accountNumber?: string;

  @Prop({ type: String, trim: true })
  ifscCode?: string;

  @Prop({ type: String, trim: true })
  branchName?: string;

  @Prop({ type: Boolean, default: false })
  showBankDetailsOnPdf: boolean;

  // Payment Instructions & Document Overrides
  @Prop({ type: String, trim: true })
  paymentInstructions?: string;

  @Prop({ type: Boolean, default: true })
  showPaymentInstructionsOnPdf: boolean;

  @Prop({ type: Object, default: {} })
  documentVisibility: Record<
    string,
    {
      showBankDetails?: boolean;
      showUpiQr?: boolean;
      showUpiId?: boolean;
      showPaymentInstructions?: boolean;
    }
  >;

  // Company GST / Address & Authorization Images
  @Prop({ type: String, trim: true })
  companyGstin?: string;

  @Prop({ type: String, trim: true })
  companyAddress?: string;

  @Prop({ type: String, trim: true })
  companyState?: string;

  @Prop({ type: String, trim: true })
  companyStateCode?: string;

  @Prop({ type: String, trim: true })
  authorizedSignatoryName?: string;

  @Prop({ type: String, trim: true })
  preparedByDefault?: string;

  @Prop({ type: String, trim: true })
  checkedByDefault?: string;

  @Prop({ type: String })
  signatureStorageKey?: string;

  @Prop({ type: String })
  signatureMimeType?: string;

  @Prop({ type: String })
  sealStorageKey?: string;

  @Prop({ type: String })
  sealMimeType?: string;

  // Editable Reusable Terms Templates
  @Prop({
    type: [String],
    default: [
      'Validity: This quotation is valid for 30 days from the issue date.',
      'Scope: Supply, installation, testing and commissioning strictly per technical specifications.',
      'Exclusions: Civil shaft preparation, 3-phase main power supply, and statutory government fees unless specified.',
      'Payment Schedule: As specified in commercial payment milestones.',
      'Warranty: 12 months manufacturing and workmanship warranty from handover.',
    ],
  })
  quotationTerms: string[];

  @Prop({
    type: [String],
    default: [
      'Responsibilities & Scope of Work: Executed per approved GAD and technical specifications.',
      'Payment Terms: Strictly linked to milestone readiness and contract billing schedule.',
      'Warranty & Maintenance: 12 months defect liability; preventive AMC per contracted visits.',
      'Cancellation & Dispute Resolution: Subject to Hyderabad / Telangana jurisdiction.',
    ],
  })
  agreementTerms: string[];

  @Prop({
    type: [String],
    default: [
      'Payment is due on or before the stated due date.',
      'GST is charged as per applicable Indian statutory rates and place of supply.',
      'Please quote the LCW document number in all bank / UPI transfer references.',
      'All disputes are subject to local company jurisdiction.',
    ],
  })
  invoiceTerms: string[];

  @Prop({
    type: [String],
    default: [
      'Preventive maintenance visits will be performed per agreed AMC frequency.',
      '24x7 emergency breakdown support included as per service level.',
      'Genuine OEM spares billed separately unless covered under Comprehensive AMC.',
    ],
  })
  amcTerms: string[];

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;
}

export const PaymentSettingsSchema =
  SchemaFactory.createForClass(PaymentSettings);

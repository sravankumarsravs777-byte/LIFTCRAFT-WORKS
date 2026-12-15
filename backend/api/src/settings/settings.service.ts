import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  isValidIfsc,
  isValidUpiId,
  maskDocumentNumber,
  PdfTemplateType,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { UploadsService } from '../uploads/uploads.service';
import {
  PaymentSettings,
  PaymentSettingsDocument,
} from './payment-settings.schema';

export interface DocumentPaymentVisibility {
  showBankDetails?: boolean;
  showUpiQr?: boolean;
  showUpiId?: boolean;
  showPaymentInstructions?: boolean;
}

export interface ResolvedPdfPaymentSnapshot {
  capturedAt: string;
  showBankDetails: boolean;
  showUpiQr: boolean;
  showUpiId: boolean;
  showPaymentInstructions: boolean;
  bankName?: string;
  accountHolderName?: string;
  accountNumber?: string;
  ifscCode?: string;
  branchName?: string;
  upiId?: string;
  upiQrStorageKey?: string;
  paymentInstructions?: string;
  companyGstin?: string;
  companyAddress?: string;
  companyState?: string;
  companyStateCode?: string;
  authorizedSignatoryName?: string;
  preparedByDefault?: string;
  checkedByDefault?: string;
  signatureStorageKey?: string;
  sealStorageKey?: string;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectModel(PaymentSettings.name)
    private readonly settingsModel: Model<PaymentSettingsDocument>,
    private readonly uploadsService: UploadsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async getOrCreateRaw(): Promise<PaymentSettingsDocument> {
    return this.settingsModel.findOneAndUpdate(
      { key: 'default' },
      {
        $setOnInsert: {
          key: 'default',
          showUpiIdOnPdf: false,
          showUpiQrOnPdf: false,
          showBankDetailsOnPdf: false,
          showPaymentInstructionsOnPdf: true,
        },
      },
      { upsert: true, new: true },
    );
  }

  private toView(doc: PaymentSettingsDocument) {
    const plain = doc.toObject();
    return {
      ...plain,
      documentVisibility: plain.documentVisibility || {},
      hasUpiQr: Boolean(doc.upiQrStorageKey),
      hasSignature: Boolean(doc.signatureStorageKey),
      hasSeal: Boolean(doc.sealStorageKey),
    };
  }

  async getPaymentSettings() {
    const doc = await this.getOrCreateRaw();
    return this.toView(doc);
  }

  async getTermsTemplates() {
    const doc = await this.getOrCreateRaw();
    return {
      quotationTerms: doc.quotationTerms || [],
      agreementTerms: doc.agreementTerms || [],
      invoiceTerms: doc.invoiceTerms || [],
      amcTerms: doc.amcTerms || [],
      companyState: doc.companyState || 'Telangana',
      companyStateCode: doc.companyStateCode || '36',
    };
  }

  async updatePaymentSettings(
    dto: {
      upiId?: string;
      showUpiIdOnPdf?: boolean;
      showUpiQrOnPdf?: boolean;
      bankName?: string;
      accountHolderName?: string;
      accountNumber?: string;
      ifscCode?: string;
      branchName?: string;
      showBankDetailsOnPdf?: boolean;
      paymentInstructions?: string;
      showPaymentInstructionsOnPdf?: boolean;
      documentVisibility?: Record<string, DocumentPaymentVisibility>;
      companyGstin?: string;
      companyAddress?: string;
      companyState?: string;
      companyStateCode?: string;
      authorizedSignatoryName?: string;
      preparedByDefault?: string;
      checkedByDefault?: string;
      quotationTerms?: string[];
      agreementTerms?: string[];
      invoiceTerms?: string[];
      amcTerms?: string[];
    },
    actorId: string,
    actorRole: string,
  ) {
    // Validate inputs strictly BEFORE mutating database so previous configuration stays preserved
    if (dto.upiId !== undefined && dto.upiId.trim() !== '') {
      if (!isValidUpiId(dto.upiId)) {
        throw new BadRequestException(
          'Invalid UPI ID format. Expected format like handle@bank',
        );
      }
    }
    if (dto.ifscCode !== undefined && dto.ifscCode.trim() !== '') {
      if (!isValidIfsc(dto.ifscCode)) {
        throw new BadRequestException(
          'Invalid IFSC format. Expected 11 characters (e.g., HDFC0001234)',
        );
      }
    }
    if (dto.accountNumber !== undefined && dto.accountNumber.trim() !== '') {
      const cleaned = dto.accountNumber.replace(/\s+/g, '');
      if (!/^\d{6,20}$/.test(cleaned)) {
        throw new BadRequestException(
          'Account number must contain 6 to 20 digits',
        );
      }
    }

    const doc = await this.getOrCreateRaw();
    const previousStateSummary = {
      showBankDetailsOnPdf: doc.showBankDetailsOnPdf,
      showUpiQrOnPdf: doc.showUpiQrOnPdf,
      showUpiIdOnPdf: doc.showUpiIdOnPdf,
      showPaymentInstructionsOnPdf: doc.showPaymentInstructionsOnPdf,
      hasUpiId: Boolean(doc.upiId),
      hasBankAccount: Boolean(doc.accountNumber),
    };

    if (dto.upiId !== undefined) doc.upiId = dto.upiId.trim() || undefined;
    if (dto.showUpiIdOnPdf !== undefined) doc.showUpiIdOnPdf = dto.showUpiIdOnPdf;
    if (dto.showUpiQrOnPdf !== undefined) doc.showUpiQrOnPdf = dto.showUpiQrOnPdf;
    if (dto.bankName !== undefined) doc.bankName = dto.bankName.trim() || undefined;
    if (dto.accountHolderName !== undefined) {
      doc.accountHolderName = dto.accountHolderName.trim() || undefined;
    }
    if (dto.accountNumber !== undefined) {
      doc.accountNumber = dto.accountNumber.replace(/\s+/g, '') || undefined;
    }
    if (dto.ifscCode !== undefined) {
      doc.ifscCode = dto.ifscCode.trim().toUpperCase() || undefined;
    }
    if (dto.branchName !== undefined) {
      doc.branchName = dto.branchName.trim() || undefined;
    }
    if (dto.showBankDetailsOnPdf !== undefined) {
      doc.showBankDetailsOnPdf = dto.showBankDetailsOnPdf;
    }
    if (dto.paymentInstructions !== undefined) {
      doc.paymentInstructions = dto.paymentInstructions.trim() || undefined;
    }
    if (dto.showPaymentInstructionsOnPdf !== undefined) {
      doc.showPaymentInstructionsOnPdf = dto.showPaymentInstructionsOnPdf;
    }
    if (dto.documentVisibility !== undefined) {
      doc.documentVisibility = { ...dto.documentVisibility };
      doc.markModified('documentVisibility');
    }
    if (dto.companyGstin !== undefined) {
      doc.companyGstin = dto.companyGstin.trim().toUpperCase() || undefined;
    }
    if (dto.companyAddress !== undefined) {
      doc.companyAddress = dto.companyAddress.trim() || undefined;
    }
    if (dto.companyState !== undefined) {
      doc.companyState = dto.companyState.trim() || undefined;
    }
    if (dto.companyStateCode !== undefined) {
      doc.companyStateCode = dto.companyStateCode.trim() || undefined;
    }
    if (dto.authorizedSignatoryName !== undefined) {
      doc.authorizedSignatoryName =
        dto.authorizedSignatoryName.trim() || undefined;
    }
    if (dto.preparedByDefault !== undefined) {
      doc.preparedByDefault = dto.preparedByDefault.trim() || undefined;
    }
    if (dto.checkedByDefault !== undefined) {
      doc.checkedByDefault = dto.checkedByDefault.trim() || undefined;
    }
    if (dto.quotationTerms !== undefined) {
      doc.quotationTerms = dto.quotationTerms
        .map((t) => t.trim())
        .filter(Boolean);
    }
    if (dto.agreementTerms !== undefined) {
      doc.agreementTerms = dto.agreementTerms
        .map((t) => t.trim())
        .filter(Boolean);
    }
    if (dto.invoiceTerms !== undefined) {
      doc.invoiceTerms = dto.invoiceTerms.map((t) => t.trim()).filter(Boolean);
    }
    if (dto.amcTerms !== undefined) {
      doc.amcTerms = dto.amcTerms.map((t) => t.trim()).filter(Boolean);
    }

    doc.updatedBy = new Types.ObjectId(actorId);
    await doc.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'PAYMENT_SETTINGS_UPDATED',
      entityType: 'PaymentSettings',
      entityId: doc._id.toString(),
      beforeState: previousStateSummary,
      afterState: {
        showBankDetailsOnPdf: doc.showBankDetailsOnPdf,
        showUpiQrOnPdf: doc.showUpiQrOnPdf,
        showUpiIdOnPdf: doc.showUpiIdOnPdf,
        showPaymentInstructionsOnPdf: doc.showPaymentInstructionsOnPdf,
        upiIdConfigured: Boolean(doc.upiId),
        maskedAccountNumber: doc.accountNumber
          ? maskDocumentNumber(doc.accountNumber)
          : undefined,
      },
    });

    return this.toView(doc);
  }

  async uploadImageAsset(
    kind: 'upi-qr' | 'signature' | 'seal',
    file: Express.Multer.File,
    actorId: string,
    actorRole: string,
  ) {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('Image file is required');
    }
    if (file.size > UPLOAD_LIMITS.MAX_IMAGE_BYTES) {
      throw new BadRequestException(
        `Image exceeds maximum size (${UPLOAD_LIMITS.MAX_IMAGE_BYTES} bytes)`,
      );
    }

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-private-documents',
      folder: `settings/${kind}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
      encrypt: false,
    });

    const doc = await this.getOrCreateRaw();
    let previousKey: string | undefined;

    if (kind === 'upi-qr') {
      previousKey = doc.upiQrStorageKey;
      doc.upiQrStorageKey = stored.storageKey;
      doc.upiQrFileName = file.originalname || 'upi-qr.png';
      doc.upiQrMimeType = stored.mimeType;
    } else if (kind === 'signature') {
      previousKey = doc.signatureStorageKey;
      doc.signatureStorageKey = stored.storageKey;
      doc.signatureMimeType = stored.mimeType;
    } else {
      previousKey = doc.sealStorageKey;
      doc.sealStorageKey = stored.storageKey;
      doc.sealMimeType = stored.mimeType;
    }

    doc.updatedBy = new Types.ObjectId(actorId);
    await doc.save();

    // Delete old asset only AFTER DB replacement succeeds
    if (previousKey && previousKey !== stored.storageKey) {
      await this.uploadsService.deleteFile('lcw-private-documents', previousKey);
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: `SETTINGS_${kind.toUpperCase().replace(/-/g, '_')}_UPLOADED`,
      entityType: 'PaymentSettings',
      entityId: doc._id.toString(),
      afterState: { fileName: file.originalname, sizeBytes: stored.sizeBytes },
    });

    return this.toView(doc);
  }

  async removeImageAsset(
    kind: 'upi-qr' | 'signature' | 'seal',
    actorId: string,
    actorRole: string,
  ) {
    const doc = await this.getOrCreateRaw();
    let oldKey: string | undefined;

    if (kind === 'upi-qr') {
      oldKey = doc.upiQrStorageKey;
      doc.upiQrStorageKey = undefined;
      doc.upiQrFileName = undefined;
      doc.upiQrMimeType = undefined;
    } else if (kind === 'signature') {
      oldKey = doc.signatureStorageKey;
      doc.signatureStorageKey = undefined;
      doc.signatureMimeType = undefined;
    } else {
      oldKey = doc.sealStorageKey;
      doc.sealStorageKey = undefined;
      doc.sealMimeType = undefined;
    }

    doc.updatedBy = new Types.ObjectId(actorId);
    await doc.save();

    if (oldKey) {
      await this.uploadsService.deleteFile('lcw-private-documents', oldKey);
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: `SETTINGS_${kind.toUpperCase().replace(/-/g, '_')}_REMOVED`,
      entityType: 'PaymentSettings',
      entityId: doc._id.toString(),
    });

    return this.toView(doc);
  }

  async getAssetBuffer(
    kind: 'upi-qr' | 'signature' | 'seal',
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const doc = await this.getOrCreateRaw();
    const key =
      kind === 'upi-qr'
        ? doc.upiQrStorageKey
        : kind === 'signature'
          ? doc.signatureStorageKey
          : doc.sealStorageKey;
    const mimeType =
      kind === 'upi-qr'
        ? doc.upiQrMimeType || 'image/png'
        : kind === 'signature'
          ? doc.signatureMimeType || 'image/png'
          : doc.sealMimeType || 'image/png';

    if (!key) {
      throw new NotFoundException(`No ${kind} image configured`);
    }
    const buffer = await this.uploadsService.readFileBuffer(
      'lcw-private-documents',
      key,
      false,
    );
    return { buffer, mimeType };
  }

  /**
   * Captures an immutable snapshot of active payment/brand authorization settings
   * for a specific document template at the moment of issuance.
   */
  async capturePaymentSnapshot(
    templateType: PdfTemplateType,
  ): Promise<ResolvedPdfPaymentSnapshot> {
    const doc = await this.getOrCreateRaw();
    const docOverride = doc.documentVisibility?.[templateType];

    const hasBank = Boolean(
      doc.bankName || doc.accountNumber || doc.ifscCode || doc.accountHolderName,
    );
    const showBankDetails =
      (docOverride?.showBankDetails ?? doc.showBankDetailsOnPdf) && hasBank;

    const showUpiQr =
      (docOverride?.showUpiQr ?? doc.showUpiQrOnPdf) &&
      Boolean(doc.upiQrStorageKey);

    const showUpiId =
      (docOverride?.showUpiId ?? doc.showUpiIdOnPdf) && Boolean(doc.upiId);

    const showPaymentInstructions =
      (docOverride?.showPaymentInstructions ?? doc.showPaymentInstructionsOnPdf) &&
      Boolean(doc.paymentInstructions);

    return {
      capturedAt: new Date().toISOString(),
      showBankDetails,
      showUpiQr,
      showUpiId,
      showPaymentInstructions,
      bankName: showBankDetails ? doc.bankName : undefined,
      accountHolderName: showBankDetails ? doc.accountHolderName : undefined,
      accountNumber: showBankDetails ? doc.accountNumber : undefined,
      ifscCode: showBankDetails ? doc.ifscCode : undefined,
      branchName: showBankDetails ? doc.branchName : undefined,
      upiId: showUpiId ? doc.upiId : undefined,
      upiQrStorageKey: showUpiQr ? doc.upiQrStorageKey : undefined,
      paymentInstructions: showPaymentInstructions
        ? doc.paymentInstructions
        : undefined,
      companyGstin: doc.companyGstin,
      companyAddress: doc.companyAddress,
      companyState: doc.companyState,
      companyStateCode: doc.companyStateCode,
      authorizedSignatoryName: doc.authorizedSignatoryName,
      preparedByDefault: doc.preparedByDefault,
      checkedByDefault: doc.checkedByDefault,
      signatureStorageKey: doc.signatureStorageKey,
      sealStorageKey: doc.sealStorageKey,
    };
  }
}

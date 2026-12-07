import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  AgreementStatus,
  AgreementType,
  DocumentCategory,
  DocumentTypeCode,
  PdfTemplateType,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import {
  Quotation,
  QuotationDocument,
} from '../quotations/quotation.schema';
import {
  ResolvedPdfPaymentSnapshot,
  SettingsService,
} from '../settings/settings.service';
import { UploadsService } from '../uploads/uploads.service';
import { Agreement, AgreementDocument } from './agreement.schema';
import {
  DocumentRecord,
  DocumentRecordDocument,
} from './document-record.schema';

const AGREEMENT_TEMPLATES: Record<
  string,
  {
    paymentTerms: string;
    advanceTerms: string;
    milestoneTerms: string;
    warrantyConditions: string;
    amcConditions: string;
    termsAndConditions: string;
  }
> = {
  ELEVATOR_INSTALLATION: {
    paymentTerms: 'Stage-linked project milestones per agreed payment schedule',
    advanceTerms: 'Advance payable upon contract signing prior to material dispatch',
    milestoneTerms: 'Intermediate progress invoices upon guide rail erection and testing',
    warrantyConditions: '12 months comprehensive equipment warranty from commissioning',
    amcConditions: 'Optional Annual Maintenance Contract commences post-warranty period',
    termsAndConditions:
      'Shaft civil work, 3-phase power supply, and pit waterproofing provided by client.',
  },
  AMC: {
    paymentTerms: 'Annual / half-yearly advance per signed AMC schedule',
    advanceTerms: 'Full contract term fee payable in advance unless agreed otherwise',
    milestoneTerms: 'Scheduled preventive visits executed monthly/quarterly',
    warrantyConditions: 'Genuine OEM spare replacements per comprehensive/standard scope',
    amcConditions: 'Includes emergency breakdown call-out and safety interlock audit',
    termsAndConditions:
      'Safe hoistway/panel access must be maintained; misuse or third-party tampering excluded.',
  },
  CCTV_INSTALLATION: {
    paymentTerms: 'Milestone billing: cable laying, hardware delivery, and handover',
    advanceTerms: 'Booking advance prior to NVR/camera procurement',
    milestoneTerms: 'Commissioning balance due upon live remote viewing verification',
    warrantyConditions: 'Manufacturer warranty on cameras/NVR + 12 months workmanship',
    amcConditions: 'Post-warranty CCTV & NVR health audit AMC available',
    termsAndConditions: 'Stable PoE/UPS power points and rack space provided at site.',
  },
  ELECTRICAL_WORK: {
    paymentTerms: 'Progress billing aligned with panel fabrication and commissioning',
    advanceTerms: 'Mobilization and switchgear procurement advance',
    milestoneTerms: 'Final billing upon insulation & earthing resistance testing',
    warrantyConditions: '12 months workmanship warranty against installation defects',
    amcConditions: 'Annual LT panel preventive thermography and tightening AMC optional',
    termsAndConditions: 'Work executed in accordance with CEA / IS safety regulations.',
  },
};

@Injectable()
export class AgreementsService {
  constructor(
    @InjectModel(Agreement.name)
    private readonly agreementModel: Model<AgreementDocument>,
    @InjectModel(DocumentRecord.name)
    private readonly documentModel: Model<DocumentRecordDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    @InjectModel(Quotation.name)
    private readonly quotationModel: Model<QuotationDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
    private readonly uploadsService: UploadsService,
    private readonly settingsService: SettingsService,
    private readonly lcwPdfService: LcwPdfService,
  ) {}

  private async captureAndStoreAgreementSnapshot(ag: AgreementDocument) {
    if (!ag.paymentSettingsSnapshot) {
      const snap = await this.settingsService.capturePaymentSnapshot(
        PdfTemplateType.AGREEMENT,
      );
      ag.paymentSettingsSnapshot = snap as unknown as Record<string, unknown>;
    }
    const { buffer } = await this.renderLiveAgreementPdf(ag);
    const stored = await this.uploadsService.storeBuffer({
      buffer,
      bucket: 'lcw-operations-media',
      folder: `agreements/${ag.agreementCode}`,
      fileName: `${ag.agreementCode}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    ag.pdfSnapshotStorageKey = stored.storageKey;
  }

  async createAgreement(
    dto: {
      customerId: string;
      projectId?: string;
      quotationId?: string;
      agreementType: AgreementType;
      title?: string;
      templateKey?: string;
      startDate?: string;
      endDate?: string;
      contractValue?: number;
      paymentTerms?: string;
      advanceTerms?: string;
      milestoneTerms?: string;
      warrantyConditions?: string;
      amcConditions?: string;
      termsAndConditions?: string;
      customerSignatureName?: string;
      companySignatoryName?: string;
      issueImmediately?: boolean;
      issueDate?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(dto.customerId)) {
      throw new NotFoundException('Customer not found');
    }
    const customer = await this.customerModel.findById(dto.customerId).lean();
    if (!customer) throw new NotFoundException('Customer not found');

    let quotation: QuotationDocument | null = null;
    if (dto.quotationId) {
      if (!Types.ObjectId.isValid(dto.quotationId)) {
        throw new NotFoundException('Quotation not found');
      }
      quotation = await this.quotationModel.findById(dto.quotationId);
      if (!quotation) throw new NotFoundException('Quotation not found');
    }

    if (dto.projectId) {
      if (!Types.ObjectId.isValid(dto.projectId)) {
        throw new NotFoundException('Project not found');
      }
      const exists = await this.projectModel.exists({ _id: dto.projectId });
      if (!exists) throw new NotFoundException('Project not found');
    }

    const template =
      (dto.templateKey && AGREEMENT_TEMPLATES[dto.templateKey]) ||
      AGREEMENT_TEMPLATES[dto.agreementType] ||
      AGREEMENT_TEMPLATES.ELEVATOR_INSTALLATION;

    const issueNow = Boolean(dto.issueImmediately);
    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();
    const agreementCode = issueNow
      ? (
          await this.counterService.nextMonthlyDocumentNumber(
            DocumentTypeCode.AGR,
            issueDate,
          )
        ).documentNumber
      : this.counterService.createDraftReference(DocumentTypeCode.AGR);

    const isSigned = Boolean(
      dto.customerSignatureName?.trim() && dto.companySignatoryName?.trim(),
    );

    const created = await this.agreementModel.create({
      agreementCode,
      isDraft: !issueNow,
      agreementType: dto.agreementType,
      title:
        dto.title?.trim() ||
        quotation?.title ||
        `${dto.agreementType.replace(/_/g, ' ')} Agreement`,
      customerId: customer._id,
      projectId: dto.projectId ? new Types.ObjectId(dto.projectId) : quotation?.projectId,
      quotationId: quotation?._id,
      templateKey: dto.templateKey || dto.agreementType,
      startDate: dto.startDate ? new Date(dto.startDate) : new Date(),
      endDate: dto.endDate ? new Date(dto.endDate) : undefined,
      contractValue: dto.contractValue ?? quotation?.grandTotal ?? 0,
      paymentTerms: dto.paymentTerms?.trim() || template.paymentTerms,
      advanceTerms: dto.advanceTerms?.trim() || template.advanceTerms,
      milestoneTerms: dto.milestoneTerms?.trim() || template.milestoneTerms,
      warrantyConditions:
        dto.warrantyConditions?.trim() || template.warrantyConditions,
      amcConditions: dto.amcConditions?.trim() || template.amcConditions,
      termsAndConditions:
        dto.termsAndConditions?.trim() || template.termsAndConditions,
      customerSignatureName: dto.customerSignatureName?.trim(),
      customerSignedAt: dto.customerSignatureName?.trim() ? new Date() : undefined,
      companySignatoryName: dto.companySignatoryName?.trim(),
      companySignedAt: dto.companySignatoryName?.trim() ? new Date() : undefined,
      status: issueNow
        ? isSigned
          ? AgreementStatus.SIGNED
          : AgreementStatus.ACTIVE
        : AgreementStatus.DRAFT,
      issuedAt: issueNow ? issueDate : undefined,
      currentVersion: 1,
      versions: [],
      createdBy: new Types.ObjectId(actorId),
    });

    if (issueNow) {
      await this.captureAndStoreAgreementSnapshot(created);
      await created.save();
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: issueNow ? 'AGREEMENT_ISSUED' : 'AGREEMENT_DRAFT_CREATED',
      entityType: 'Agreement',
      entityId: created._id.toString(),
      afterState: { agreementCode, isDraft: !issueNow },
    });

    return this.findAgreementById(created._id.toString());
  }

  async listAgreements(query: {
    customerId?: string;
    projectId?: string;
    status?: AgreementStatus;
    search?: string;
  }) {
    const filter: FilterQuery<AgreementDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    if (query.search) {
      filter.$or = [
        { agreementCode: { $regex: query.search, $options: 'i' } },
        { title: { $regex: query.search, $options: 'i' } },
      ];
    }
    return this.agreementModel
      .find(filter)
      .populate('customerId', 'customerCode name companyName primaryMobile')
      .populate('projectId', 'projectCode title')
      .populate('quotationId', 'quotationCode grandTotal')
      .sort({ createdAt: -1 })
      .lean();
  }

  async findAgreementById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel
      .findById(id)
      .populate(
        'customerId',
        'customerCode name companyName primaryMobile email billingAddress gstNumber',
      )
      .populate('projectId', 'projectCode title status budget')
      .populate('quotationId', 'quotationCode grandTotal')
      .lean();
    if (!agreement) throw new NotFoundException('Agreement not found');
    return agreement;
  }

  async updateAgreement(
    id: string,
    dto: Partial<{
      title: string;
      startDate: string;
      endDate: string;
      contractValue: number;
      paymentTerms: string;
      advanceTerms: string;
      milestoneTerms: string;
      warrantyConditions: string;
      amcConditions: string;
      termsAndConditions: string;
      customerSignatureName: string;
      companySignatoryName: string;
      status: AgreementStatus;
    }>,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const ag = await this.agreementModel.findById(id);
    if (!ag) throw new NotFoundException('Agreement not found');
    if (ag.status === AgreementStatus.CANCELLED) {
      throw new BadRequestException('Cancelled agreements cannot be modified');
    }

    if (dto.title !== undefined) ag.title = dto.title.trim();
    if (dto.startDate !== undefined) ag.startDate = new Date(dto.startDate);
    if (dto.endDate !== undefined) ag.endDate = new Date(dto.endDate);
    if (dto.contractValue !== undefined && ag.isDraft) {
      ag.contractValue = dto.contractValue;
    }
    if (dto.paymentTerms !== undefined) ag.paymentTerms = dto.paymentTerms.trim();
    if (dto.advanceTerms !== undefined) ag.advanceTerms = dto.advanceTerms.trim();
    if (dto.milestoneTerms !== undefined) {
      ag.milestoneTerms = dto.milestoneTerms.trim();
    }
    if (dto.warrantyConditions !== undefined) {
      ag.warrantyConditions = dto.warrantyConditions.trim();
    }
    if (dto.amcConditions !== undefined) ag.amcConditions = dto.amcConditions.trim();
    if (dto.termsAndConditions !== undefined) {
      ag.termsAndConditions = dto.termsAndConditions.trim();
    }
    if (dto.customerSignatureName !== undefined) {
      ag.customerSignatureName = dto.customerSignatureName.trim();
      ag.customerSignedAt = new Date();
    }
    if (dto.companySignatoryName !== undefined) {
      ag.companySignatoryName = dto.companySignatoryName.trim();
      ag.companySignedAt = new Date();
    }
    if (dto.status !== undefined) ag.status = dto.status;

    await ag.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_UPDATED',
      entityType: 'Agreement',
      entityId: ag._id.toString(),
      afterState: { status: ag.status },
    });

    return this.findAgreementById(id);
  }

  async issueAgreement(
    id: string,
    issueDateInput: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const ag = await this.agreementModel.findById(id);
    if (!ag) throw new NotFoundException('Agreement not found');
    if (ag.status === AgreementStatus.CANCELLED) {
      throw new BadRequestException('Cannot issue a cancelled agreement');
    }

    const issueDate = issueDateInput ? new Date(issueDateInput) : new Date();
    if (ag.isDraft || !ag.agreementCode.startsWith('LCW-AGR-')) {
      const allocated = await this.counterService.nextMonthlyDocumentNumber(
        DocumentTypeCode.AGR,
        issueDate,
      );
      ag.agreementCode = allocated.documentNumber;
      ag.isDraft = false;
      ag.issuedAt = issueDate;
    }

    ag.status =
      ag.customerSignatureName && ag.companySignatoryName
        ? AgreementStatus.SIGNED
        : AgreementStatus.ACTIVE;
    await this.captureAndStoreAgreementSnapshot(ag);
    await ag.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_ISSUED',
      entityType: 'Agreement',
      entityId: ag._id.toString(),
      afterState: { agreementCode: ag.agreementCode, status: ag.status },
    });

    return this.findAgreementById(id);
  }

  async uploadAgreementPdf(
    id: string,
    file: Express.Multer.File,
    note: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const ag = await this.agreementModel.findById(id);
    if (!ag) throw new NotFoundException('Agreement not found');

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-operations-media',
      folder: `agreements/${ag._id.toString()}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
      encrypt: false,
    });

    const nextVersion = (ag.versions?.length || 0) + 1;
    ag.versions.push({
      version: nextVersion,
      fileName: file.originalname || `${ag.agreementCode}-v${nextVersion}.pdf`,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      uploadedBy: new Types.ObjectId(actorId),
      uploadedAt: new Date(),
      note: note?.trim(),
    });
    ag.currentVersion = nextVersion;
    await ag.save();

    await this.documentModel.create({
      category: DocumentCategory.AGREEMENT,
      title: `${ag.title} (v${nextVersion})`,
      referenceCode: ag.agreementCode,
      customerId: ag.customerId,
      projectId: ag.projectId,
      entityType: 'Agreement',
      entityId: ag._id.toString(),
      currentVersion: 1,
      versions: [
        {
          version: 1,
          fileName: file.originalname || `${ag.agreementCode}.pdf`,
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          uploadedBy: new Types.ObjectId(actorId),
          uploadedAt: new Date(),
          note: note?.trim() || `Uploaded under ${ag.agreementCode}`,
        },
      ],
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_PDF_UPLOADED',
      entityType: 'Agreement',
      entityId: ag._id.toString(),
      afterState: { version: nextVersion },
    });

    return this.findAgreementById(id);
  }

  private async renderLiveAgreementPdf(
    ag: AgreementDocument | Record<string, any>,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const customer = await this.customerModel
      .findById(ag.customerId?._id || ag.customerId)
      .lean();
    const project = ag.projectId
      ? await this.projectModel.findById(ag.projectId?._id || ag.projectId).lean()
      : null;
    const termsDefaults = await this.settingsService.getTermsTemplates();
    const customTerms = ag.termsAndConditions
      ? ag.termsAndConditions
          .split(/\r?\n/)
          .map((s: string) => s.trim())
          .filter(Boolean)
      : termsDefaults.agreementTerms;

    const buffer = await this.lcwPdfService.generateDocumentPdf({
      templateType: PdfTemplateType.AGREEMENT,
      documentTitle: 'SERVICE & PROJECT AGREEMENT',
      documentBadge: ag.agreementType.replace(/_/g, ' '),
      documentNumber: ag.agreementCode,
      issueDate: ag.issuedAt || ag.startDate || (ag as any).createdAt || new Date(),
      dueDate: ag.endDate,
      periodLabel: ag.startDate
        ? `${new Date(ag.startDate).toISOString().slice(0, 10)}${
            ag.endDate ? ` to ${new Date(ag.endDate).toISOString().slice(0, 10)}` : ''
          }`
        : undefined,
      customer: {
        name: customer?.name || 'Customer',
        companyName: customer?.companyName,
        customerCode: customer?.customerCode,
        billingAddress: customer?.billingAddress,
        phone: customer?.primaryMobile,
        email: customer?.email,
        gstin: customer?.gstNumber,
      },
      project: {
        projectCode: project?.projectCode,
        projectName: project?.title || ag.title,
        division: project?.division,
        agreementRef: ag.agreementCode,
      },
      sections: [
        {
          title: 'Contractual Terms, Scope & Responsibilities',
          rows: [
            { label: 'Agreement Scope', value: ag.title },
            {
              label: 'Payment Terms',
              value: ag.paymentTerms || 'As per milestone schedule',
            },
            ...(ag.advanceTerms
              ? [{ label: 'Advance Payment', value: ag.advanceTerms }]
              : []),
            ...(ag.milestoneTerms
              ? [{ label: 'Milestone Schedule', value: ag.milestoneTerms }]
              : []),
            ...(ag.warrantyConditions
              ? [{ label: 'Warranty Terms', value: ag.warrantyConditions }]
              : []),
            ...(ag.amcConditions
              ? [{ label: 'Maintenance / AMC', value: ag.amcConditions }]
              : []),
          ],
        },
      ],
      financialSummary:
        (ag.contractValue || 0) > 0
          ? {
              subtotal: ag.contractValue,
              taxableValue: ag.contractValue,
              grandTotal: ag.contractValue,
              grandTotalLabel: 'Agreed Contract Value',
            }
          : undefined,
      terms: customTerms,
      showCustomerSignature: true,
      customerSignatureName: ag.customerSignatureName,
      paymentSnapshot: ag.paymentSettingsSnapshot as
        | ResolvedPdfPaymentSnapshot
        | undefined,
    });

    return { filename: `${ag.agreementCode}.pdf`, buffer };
  }

  async generateAgreementPdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const ag = await this.agreementModel.findById(id).lean();
    if (!ag) throw new NotFoundException('Agreement not found');

    if (!ag.isDraft && ag.pdfSnapshotStorageKey) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-operations-media',
        ag.pdfSnapshotStorageKey,
        false,
      );
      return { filename: `${ag.agreementCode}.pdf`, buffer };
    }

    return this.renderLiveAgreementPdf(ag);
  }

  async listDocuments(query: {
    customerId?: string;
    projectId?: string;
    category?: DocumentCategory;
    search?: string;
  }) {
    const filter: FilterQuery<DocumentRecordDocument> = {};
    if (query.category) filter.category = query.category;
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    if (query.search) {
      filter.$or = [
        { title: { $regex: query.search, $options: 'i' } },
        { referenceCode: { $regex: query.search, $options: 'i' } },
      ];
    }

    return this.documentModel
      .find(filter)
      .populate('customerId', 'customerCode name')
      .populate('projectId', 'projectCode title')
      .sort({ updatedAt: -1 })
      .lean();
  }

  async uploadDocument(
    dto: {
      category: DocumentCategory;
      title: string;
      referenceCode?: string;
      customerId?: string;
      projectId?: string;
      note?: string;
    },
    file: Express.Multer.File,
    actorId: string,
    actorRole: string,
  ) {
    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-operations-media',
      folder: `documents/${dto.projectId || dto.customerId || 'general'}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
      encrypt: false,
    });

    const doc = await this.documentModel.create({
      category: dto.category,
      title: dto.title.trim(),
      referenceCode: dto.referenceCode?.trim(),
      customerId:
        dto.customerId && Types.ObjectId.isValid(dto.customerId)
          ? new Types.ObjectId(dto.customerId)
          : undefined,
      projectId:
        dto.projectId && Types.ObjectId.isValid(dto.projectId)
          ? new Types.ObjectId(dto.projectId)
          : undefined,
      currentVersion: 1,
      versions: [
        {
          version: 1,
          fileName: file.originalname || `${dto.title}.pdf`,
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          uploadedBy: new Types.ObjectId(actorId),
          uploadedAt: new Date(),
          note: dto.note?.trim(),
        },
      ],
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'DocumentRecord',
      entityId: doc._id.toString(),
      afterState: { category: dto.category, title: doc.title },
    });

    return this.documentModel
      .findById(doc._id)
      .populate('customerId', 'customerCode name')
      .populate('projectId', 'projectCode title')
      .lean();
  }

  async addDocumentVersion(
    id: string,
    file: Express.Multer.File,
    note: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Document not found');
    }
    const doc = await this.documentModel.findById(id);
    if (!doc) throw new NotFoundException('Document not found');

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-operations-media',
      folder: `documents/${doc.projectId?.toString() || doc.customerId?.toString() || 'general'}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
      encrypt: false,
    });

    const nextVersion = doc.versions.length + 1;
    doc.versions.push({
      version: nextVersion,
      fileName: file.originalname || `${doc.title}-v${nextVersion}.pdf`,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      uploadedBy: new Types.ObjectId(actorId),
      uploadedAt: new Date(),
      note: note?.trim(),
    });
    doc.currentVersion = nextVersion;
    await doc.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'DOCUMENT_VERSION_ADDED',
      entityType: 'DocumentRecord',
      entityId: doc._id.toString(),
      afterState: { version: nextVersion },
    });

    return doc;
  }

  getSignedDownloadUrlForDocument(id: string, version?: number) {
    return this.documentModel.findById(id).lean().then((doc) => {
      if (!doc) throw new NotFoundException('Document not found');
      const v = version
        ? doc.versions.find((item) => item.version === version)
        : doc.versions[doc.versions.length - 1];
      if (!v) throw new NotFoundException('Document version not found');
      const token = this.uploadsService.createSignedDownloadToken({
        bucket: 'lcw-operations-media',
        storageKey: v.storageKey,
        mimeType: v.mimeType,
        encrypted: false,
      });
      return {
        fileName: v.fileName,
        mimeType: v.mimeType,
        signedPath: `/api/v1/uploads/signed/${token}`,
      };
    });
  }
}

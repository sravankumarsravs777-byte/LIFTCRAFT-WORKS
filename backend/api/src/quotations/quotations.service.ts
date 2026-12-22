import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  DocumentTypeCode,
  GstSupplyType,
  LCW_ID_PREFIXES,
  LeadStatus,
  normalizeIndianMobile,
  PdfTemplateType,
  ProjectStatus,
  QuotationItemType,
  QuotationStatus,
  ServiceCategory,
  type QuoteLayout,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { computeDocumentPricing } from '../common/finance/pricing.util';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { Enquiry, EnquiryDocument } from '../enquiries/enquiry.schema';
import { Project, ProjectDocument } from '../projects/project.schema';
import {
  ResolvedPdfPaymentSnapshot,
  SettingsService,
} from '../settings/settings.service';
import { UploadsService } from '../uploads/uploads.service';
import { Quotation, QuotationDocument } from './quotation.schema';

export interface QuotationItemInput {
  itemType?: QuotationItemType;
  description: string;
  hsnSac?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  discountPercent?: number;
}

export interface NewCustomerInlineInput {
  name: string;
  companyName?: string;
  primaryMobile: string;
  email?: string;
  billingAddress?: string;
  gstNumber?: string;
}

@Injectable()
export class QuotationsService {
  constructor(
    @InjectModel(Quotation.name)
    private readonly quotationModel: Model<QuotationDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Enquiry.name)
    private readonly enquiryModel: Model<EnquiryDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
    private readonly lcwPdfService: LcwPdfService,
    private readonly settingsService: SettingsService,
    private readonly uploadsService: UploadsService,
  ) {}

  private async captureAndStoreIssuedQuotationSnapshot(
    quotation: QuotationDocument,
  ): Promise<void> {
    if (!quotation.paymentSettingsSnapshot) {
      const snapshot = await this.settingsService.capturePaymentSnapshot(
        PdfTemplateType.QUOTATION,
      );
      quotation.paymentSettingsSnapshot =
        snapshot as unknown as Record<string, unknown>;
    }
    const { buffer } = await this.renderLiveQuotationPdf(quotation);
    const stored = await this.uploadsService.storeBuffer({
      buffer,
      bucket: 'lcw-operations-media',
      folder: `quotations/${quotation.quotationCode}`,
      fileName: `${quotation.quotationCode}-v${quotation.version}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    quotation.pdfSnapshotStorageKey = stored.storageKey;
  }

  private async ensureIssuedCode(
    quotation: QuotationDocument,
    issueDate: Date = new Date(),
  ): Promise<void> {
    if (!quotation.isDraft && quotation.quotationCode.startsWith('LCW-QUO-')) {
      return;
    }
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      DocumentTypeCode.QUO,
      issueDate,
    );
    quotation.quotationCode = allocated.documentNumber;
    quotation.isDraft = false;
    quotation.issuedAt = issueDate;
    await this.captureAndStoreIssuedQuotationSnapshot(quotation);
  }

  async create(
    dto: {
      customerId?: string;
      newCustomer?: NewCustomerInlineInput;
      enquiryId?: string;
      projectId?: string;
      title?: string;
      projectDescription?: string;
      division?: BusinessDivision;
      serviceCategory?: ServiceCategory;
      items: QuotationItemInput[];
      discountPercent?: number;
      gstRatePercent?: number;
      supplyType?: GstSupplyType;
      placeOfSupply?: string;
      otherCharges?: number;
      applyRoundOff?: boolean;
      validUntil?: string;
      termsAndConditions?: string;
      notes?: string;
      issueImmediately?: boolean;
      issueDate?: string;
      layout?: Record<string, unknown>;
    },
    actorId: string,
    actorRole: string,
  ) {
    let linkedProject: ProjectDocument | null = null;
    if (dto.projectId) {
      if (!Types.ObjectId.isValid(dto.projectId)) {
        throw new NotFoundException('Project not found');
      }
      linkedProject = await this.projectModel.findById(dto.projectId);
      if (!linkedProject) throw new NotFoundException('Project not found');
    }

    let customer: CustomerDocument | null = null;
    if (dto.customerId) {
      if (!Types.ObjectId.isValid(dto.customerId)) {
        throw new NotFoundException('Customer not found');
      }
      customer = await this.customerModel.findById(dto.customerId);
    } else if (linkedProject) {
      customer = await this.customerModel.findById(linkedProject.customerId);
    } else if (dto.newCustomer) {
      const mobile = normalizeIndianMobile(dto.newCustomer.primaryMobile);
      if (!mobile) {
        throw new BadRequestException('Valid customer mobile number required');
      }
      const customerCode = await this.counterService.nextCode(
        'CUS',
        LCW_ID_PREFIXES.CUSTOMER,
      );
      customer = await this.customerModel.create({
        customerCode,
        name: dto.newCustomer.name.trim(),
        companyName: dto.newCustomer.companyName?.trim(),
        primaryMobile: mobile,
        email: dto.newCustomer.email?.trim().toLowerCase(),
        billingAddress: dto.newCustomer.billingAddress?.trim(),
        gstNumber: dto.newCustomer.gstNumber?.trim(),
        createdBy: new Types.ObjectId(actorId),
      });
    }

    if (!customer) {
      throw new BadRequestException(
        'Provide customerId, projectId, or newCustomer details',
      );
    }

    let enquiry: EnquiryDocument | null = null;
    if (dto.enquiryId) {
      if (!Types.ObjectId.isValid(dto.enquiryId)) {
        throw new NotFoundException('Enquiry not found');
      }
      enquiry = await this.enquiryModel.findById(dto.enquiryId);
      if (!enquiry) throw new NotFoundException('Enquiry not found');
    }

    const title = dto.title?.trim() || linkedProject?.title;
    const division = dto.division || linkedProject?.division;
    if (!title || !division) {
      throw new BadRequestException('Quotation title and division are required');
    }

    const pricing = computeDocumentPricing({
      items: dto.items,
      discountPercent: dto.discountPercent,
      gstRatePercent: dto.gstRatePercent,
      supplyType: dto.supplyType,
      otherCharges: dto.otherCharges,
      applyRoundOff: dto.applyRoundOff,
    });

    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();
    const issueNow = Boolean(dto.issueImmediately);
    const allocated = issueNow
      ? await this.counterService.nextMonthlyDocumentNumber(
          DocumentTypeCode.QUO,
          issueDate,
        )
      : null;

    const quotationCode = allocated
      ? allocated.documentNumber
      : this.counterService.createDraftReference(DocumentTypeCode.QUO);

    const created = await this.quotationModel.create({
      quotationCode,
      isDraft: !issueNow,
      version: 1,
      customerId: customer._id,
      enquiryId: enquiry?._id,
      projectId: linkedProject?._id,
      title,
      projectDescription: dto.projectDescription?.trim(),
      division,
      serviceCategory: dto.serviceCategory,
      ...pricing,
      placeOfSupply: dto.placeOfSupply?.trim(),
      status: issueNow ? QuotationStatus.SENT : QuotationStatus.DRAFT,
      issuedAt: issueNow ? issueDate : undefined,
      validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
      termsAndConditions: dto.termsAndConditions?.trim(),
      notes: dto.notes?.trim(),
      ...(dto.layout ? { layout: dto.layout } : {}),
      history: [
        {
          action: issueNow ? 'CREATED_AND_ISSUED' : 'CREATED_DRAFT',
          version: 1,
          grandTotal: pricing.grandTotal,
          actorUserId: new Types.ObjectId(actorId),
          note: issueNow
            ? `Issued immediately as ${quotationCode}`
            : 'Saved as draft without consuming sequence number',
          recordedAt: new Date(),
        },
      ],
      createdBy: new Types.ObjectId(actorId),
    });

    if (issueNow) {
      await this.captureAndStoreIssuedQuotationSnapshot(created);
      await created.save();
    }

    if (
      enquiry &&
      [LeadStatus.NEW, LeadStatus.CONTACTED, LeadStatus.SITE_SURVEY].includes(
        enquiry.leadStatus,
      )
    ) {
      enquiry.leadStatus = LeadStatus.QUOTED;
      await enquiry.save();
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: issueNow ? 'QUOTATION_ISSUED' : 'QUOTATION_DRAFT_CREATED',
      entityType: 'Quotation',
      entityId: created._id.toString(),
      afterState: {
        quotationCode,
        isDraft: !issueNow,
        customerId: customer._id.toString(),
        grandTotal: pricing.grandTotal,
      },
    });

    return this.findById(created._id.toString());
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    status?: QuotationStatus;
    customerId?: string;
    projectId?: string;
    division?: BusinessDivision;
    search?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<QuotationDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.division) filter.division = query.division;
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    if (query.search) {
      filter.$or = [
        { quotationCode: { $regex: query.search, $options: 'i' } },
        { title: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.quotationModel
        .find(filter)
        .populate('customerId', 'customerCode name companyName primaryMobile')
        .populate('projectId', 'projectCode title')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.quotationModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel
      .findById(id)
      .populate(
        'customerId',
        'customerCode name companyName primaryMobile email billingAddress gstNumber',
      )
      .populate('enquiryId', 'enquiryCode source')
      .populate('projectId', 'projectCode title status')
      .populate('approvedBy', 'fullName')
      .populate('history.actorUserId', 'fullName')
      .lean();
    if (!quotation) throw new NotFoundException('Quotation not found');
    return quotation;
  }

  async update(
    id: string,
    dto: {
      title?: string;
      projectDescription?: string;
      division?: BusinessDivision;
      serviceCategory?: ServiceCategory;
      items?: QuotationItemInput[];
      discountPercent?: number;
      gstRatePercent?: number;
      validUntil?: string;
      termsAndConditions?: string;
      notes?: string;
      revisionNote?: string;
      layout?: Record<string, unknown>;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel.findById(id);
    if (!quotation) throw new NotFoundException('Quotation not found');

    if (
      ![
        QuotationStatus.DRAFT,
        QuotationStatus.SENT,
        QuotationStatus.VIEWED,
      ].includes(quotation.status)
    ) {
      throw new BadRequestException(
        `Cannot modify a quotation in ${quotation.status} status`,
      );
    }

    const pricing = computeDocumentPricing({
      items: dto.items || quotation.items,
      discountPercent: dto.discountPercent ?? quotation.discountPercent,
      gstRatePercent: dto.gstRatePercent ?? quotation.gstRatePercent,
    });

    if (dto.title !== undefined) quotation.title = dto.title.trim();
    if (dto.projectDescription !== undefined) {
      quotation.projectDescription = dto.projectDescription.trim();
    }
    if (dto.division !== undefined) quotation.division = dto.division;
    if (dto.serviceCategory !== undefined) {
      quotation.serviceCategory = dto.serviceCategory;
    }
    if (dto.validUntil !== undefined) {
      quotation.validUntil = dto.validUntil ? new Date(dto.validUntil) : undefined;
    }
    if (dto.termsAndConditions !== undefined) {
      quotation.termsAndConditions = dto.termsAndConditions.trim();
    }
    if (dto.notes !== undefined) quotation.notes = dto.notes.trim();
    if (dto.layout !== undefined) quotation.layout = dto.layout;

    quotation.items = pricing.items;
    quotation.serviceSubtotal = pricing.serviceSubtotal;
    quotation.materialSubtotal = pricing.materialSubtotal;
    quotation.labourSubtotal = pricing.labourSubtotal;
    quotation.additionalSubtotal = pricing.additionalSubtotal;
    quotation.subtotal = pricing.subtotal;
    quotation.discountPercent = pricing.discountPercent;
    quotation.discountAmount = pricing.discountAmount;
    quotation.taxableAmount = pricing.taxableAmount;
    quotation.gstRatePercent = pricing.gstRatePercent;
    quotation.gstAmount = pricing.gstAmount;
    quotation.grandTotal = pricing.grandTotal;
    quotation.version += 1;
    quotation.history.push({
      action: 'REVISED',
      version: quotation.version,
      grandTotal: pricing.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: dto.revisionNote?.trim() || `Revision v${quotation.version}`,
      recordedAt: new Date(),
    });

    await quotation.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_UPDATED',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
      afterState: { version: quotation.version, grandTotal: quotation.grandTotal },
    });

    return this.findById(id);
  }

  async send(
    id: string,
    issueDateInput: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel.findById(id);
    if (!quotation) throw new NotFoundException('Quotation not found');

    if (
      quotation.status !== QuotationStatus.DRAFT &&
      quotation.status !== QuotationStatus.SENT
    ) {
      throw new BadRequestException(
        `Cannot send quotation in ${quotation.status} status`,
      );
    }

    const issueDate = issueDateInput ? new Date(issueDateInput) : new Date();
    await this.ensureIssuedCode(quotation, issueDate);
    quotation.status = QuotationStatus.SENT;
    quotation.history.push({
      action: 'SENT',
      version: quotation.version,
      grandTotal: quotation.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: `Issued & sent as ${quotation.quotationCode}`,
      recordedAt: new Date(),
    });
    await quotation.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_SENT',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
      afterState: { quotationCode: quotation.quotationCode },
    });

    return this.findById(id);
  }

  async markViewed(id: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel.findById(id);
    if (!quotation) throw new NotFoundException('Quotation not found');
    if (quotation.status !== QuotationStatus.SENT) {
      throw new BadRequestException('Only SENT quotations can be marked VIEWED');
    }
    quotation.status = QuotationStatus.VIEWED;
    quotation.viewedAt = new Date();
    quotation.history.push({
      action: 'VIEWED',
      version: quotation.version,
      grandTotal: quotation.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: 'Marked as viewed by customer',
      recordedAt: new Date(),
    });
    await quotation.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_VIEWED',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
    });

    return this.findById(id);
  }

  async approve(
    id: string,
    note: string | undefined,
    actorId: string,
    actorRole: string,
    targetStatus: QuotationStatus.ACCEPTED | QuotationStatus.APPROVED = QuotationStatus.ACCEPTED,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel.findById(id);
    if (!quotation) throw new NotFoundException('Quotation not found');

    if (
      ![
        QuotationStatus.DRAFT,
        QuotationStatus.SENT,
        QuotationStatus.VIEWED,
      ].includes(quotation.status)
    ) {
      throw new BadRequestException(
        `Cannot accept/approve a quotation in ${quotation.status} status`,
      );
    }

    await this.ensureIssuedCode(quotation);
    quotation.status = targetStatus;
    quotation.approvedBy = new Types.ObjectId(actorId);
    quotation.approvedAt = new Date();
    quotation.acceptedAt = new Date();
    quotation.history.push({
      action: targetStatus,
      version: quotation.version,
      grandTotal: quotation.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: note?.trim() || `Quotation ${targetStatus.toLowerCase()}`,
      recordedAt: new Date(),
    });
    await quotation.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_ACCEPTED',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
      afterState: {
        quotationCode: quotation.quotationCode,
        status: quotation.status,
        grandTotal: quotation.grandTotal,
      },
    });

    return this.findById(id);
  }

  async reject(id: string, reason: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel.findById(id);
    if (!quotation) throw new NotFoundException('Quotation not found');

    if (
      ![
        QuotationStatus.DRAFT,
        QuotationStatus.SENT,
        QuotationStatus.VIEWED,
      ].includes(quotation.status)
    ) {
      throw new BadRequestException(
        `Cannot reject a quotation in ${quotation.status} status`,
      );
    }

    quotation.status = QuotationStatus.REJECTED;
    quotation.rejectionReason = reason.trim();
    quotation.history.push({
      action: 'REJECTED',
      version: quotation.version,
      grandTotal: quotation.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: reason.trim(),
      recordedAt: new Date(),
    });
    await quotation.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_REJECTED',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
      afterState: { reason: quotation.rejectionReason },
    });

    return this.findById(id);
  }

  async expire(id: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel.findById(id);
    if (!quotation) throw new NotFoundException('Quotation not found');

    if (
      ![
        QuotationStatus.DRAFT,
        QuotationStatus.SENT,
        QuotationStatus.VIEWED,
      ].includes(quotation.status)
    ) {
      throw new BadRequestException(
        `Cannot expire quotation in ${quotation.status} status`,
      );
    }
    quotation.status = QuotationStatus.EXPIRED;
    quotation.history.push({
      action: 'EXPIRED',
      version: quotation.version,
      grandTotal: quotation.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: 'Quotation marked expired',
      recordedAt: new Date(),
    });
    await quotation.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_EXPIRED',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
    });
    return this.findById(id);
  }

  async convertToProject(id: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const quotation = await this.quotationModel.findById(id);
    if (!quotation) throw new NotFoundException('Quotation not found');

    if (quotation.projectId) {
      const existingProject = await this.projectModel
        .findById(quotation.projectId)
        .lean();
      if (existingProject) {
        return {
          quotation: await this.findById(id),
          project: existingProject,
        };
      }
    }

    if (
      quotation.status !== QuotationStatus.ACCEPTED &&
      quotation.status !== QuotationStatus.APPROVED
    ) {
      throw new BadRequestException(
        'Quotation must be ACCEPTED or APPROVED before converting to a Project',
      );
    }

    await this.ensureIssuedCode(quotation);

    const projectCode = await this.counterService.nextCode(
      'PRJ',
      LCW_ID_PREFIXES.PROJECT,
    );

    const project = await this.projectModel.create({
      projectCode,
      customerId: quotation.customerId,
      title: quotation.title,
      division: quotation.division,
      status: ProjectStatus.PLANNED,
      budget: quotation.grandTotal,
      startDate: new Date(),
      createdBy: new Types.ObjectId(actorId),
    });

    quotation.projectId = project._id;
    quotation.status = QuotationStatus.CONVERTED;
    quotation.history.push({
      action: 'CONVERTED_TO_PROJECT',
      version: quotation.version,
      grandTotal: quotation.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: `Converted to project ${projectCode}`,
      recordedAt: new Date(),
    });
    await quotation.save();

    if (quotation.enquiryId) {
      await this.enquiryModel.updateOne(
        { _id: quotation.enquiryId },
        {
          $set: {
            leadStatus: LeadStatus.CONVERTED,
            convertedCustomerId: quotation.customerId,
          },
        },
      );
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_CONVERTED_TO_PROJECT',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
      afterState: { projectCode, projectId: project._id.toString() },
    });

    return {
      quotation: await this.findById(id),
      project,
    };
  }

  private async renderLiveQuotationPdf(
    q: QuotationDocument | Record<string, any>,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const customer = await this.customerModel
      .findById(q.customerId?._id || q.customerId)
      .lean();
    const proj = q.projectId
      ? await this.projectModel.findById(q.projectId?._id || q.projectId).lean()
      : null;
    const termsDefaults = await this.settingsService.getTermsTemplates();
    const customTerms = q.termsAndConditions
      ? q.termsAndConditions
          .split(/\r?\n/)
          .map((s: string) => s.trim())
          .filter(Boolean)
      : termsDefaults.quotationTerms;

    const payment=q.paymentSettingsSnapshot as ResolvedPdfPaymentSnapshot | undefined;
    const needsLegacyPayment=Boolean(payment&&(payment.showBankDetails||payment.showUpiQr||payment.showUpiId||payment.showPaymentInstructions||payment.signatureStorageKey||payment.sealStorageKey));
    if (q.division === BusinessDivision.LIFTS_ELEVATORS && q.layout && !needsLegacyPayment && !q.otherCharges && !q.roundOff && !(q.items||[]).some((item: QuotationItemInput)=>item.discountPercent||item.hsnSac)) {
      const buffer = await this.lcwPdfService.generateElevatorQuotationPdf({
        quotationCode: q.quotationCode,
        version: q.version || 1,
        draft: q.isDraft,
        title: q.title,
        customer: {
          name: customer?.name || 'Customer',
          companyName: customer?.companyName,
          billingAddress: customer?.billingAddress,
          primaryMobile: customer?.primaryMobile,
          email: customer?.email,
        },
        createdAt: q.issuedAt || (q as any).createdAt || new Date(),
        validUntil: q.validUntil,
        projectDescription: q.projectDescription,
        termsAndConditions:
          q.termsAndConditions || customTerms.join('\n'),
        layout: q.layout as QuoteLayout | undefined,
        items: (q.items || []).map((item: any) => ({
          itemType: item.itemType,
          description: item.description,
          quantity: item.quantity,
          unit: item.unit || 'lot',
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        })),
        subtotal: q.subtotal,
        discountPercent: q.discountPercent,
        discountAmount: q.discountAmount,
        gstAmount: q.gstAmount,
        gstRatePercent: q.gstRatePercent,
        grandTotal: q.grandTotal,
      });
      return {
        filename: `${q.quotationCode}-v${q.version}.pdf`,
        buffer,
      };
    }

    const buffer = await this.lcwPdfService.generateDocumentPdf({
      templateType: PdfTemplateType.QUOTATION,
      documentTitle: 'COMMERCIAL QUOTATION',
      documentBadge: q.isDraft ? `Draft v${q.version}` : `Revision v${q.version}`,
      documentNumber: q.quotationCode,
      issueDate: q.issuedAt || (q as any).createdAt || new Date(),
      validUntil: q.validUntil,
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
        projectCode: proj?.projectCode,
        projectName: proj?.title || q.title,
        division: q.division,
        placeOfSupply: q.placeOfSupply,
      },
      items: (q.items || []).map((item: any) => ({
        itemType: item.itemType,
        description: item.description,
        hsnSac: item.hsnSac,
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        lineTotal: item.lineTotal,
      })),
      sections: q.projectDescription
        ? [
            {
              title: 'Proposal Scope & Technical Description',
              rows: [{ label: 'Project Scope', value: q.projectDescription }],
            },
          ]
        : undefined,
      financialSummary: {
        subtotal: q.subtotal,
        discountPercent: q.discountPercent,
        discountAmount: q.discountAmount,
        taxableValue: q.taxableAmount,
        supplyType: q.supplyType,
        gstRatePercent: q.gstRatePercent,
        cgstAmount: q.cgstAmount,
        sgstAmount: q.sgstAmount,
        igstAmount: q.igstAmount,
        otherCharges: q.otherCharges,
        roundOff: q.roundOff,
        grandTotal: q.grandTotal,
        grandTotalLabel: 'Quotation Grand Total',
      },
      terms: customTerms,
      notes: q.notes,
      showCustomerSignature: true,
      paymentSnapshot: q.paymentSettingsSnapshot as
        | ResolvedPdfPaymentSnapshot
        | undefined,
    });

    return {
      filename: `${q.quotationCode}-v${q.version}.pdf`,
      buffer,
    };
  }

  async generatePreviewPdfBuffer(dto: {
    customerId?: string;
    newCustomer?: NewCustomerInlineInput;
    projectId?: string;
    title?: string;
    projectDescription?: string;
    division?: BusinessDivision;
    items: QuotationItemInput[];
    discountPercent?: number;
    gstRatePercent?: number;
    supplyType?: GstSupplyType;
    otherCharges?: number;
    applyRoundOff?: boolean;
    validUntil?: string;
    termsAndConditions?: string;
    layout?: Record<string, unknown>;
  }): Promise<Buffer> {
    const pricing = computeDocumentPricing({
      items: dto.items || [],
      discountPercent: dto.discountPercent,
      gstRatePercent: dto.gstRatePercent,
      supplyType: dto.supplyType,
      otherCharges: dto.otherCharges,
      applyRoundOff: dto.applyRoundOff,
    });
    const customer =
      dto.customerId && Types.ObjectId.isValid(dto.customerId)
        ? await this.customerModel.findById(dto.customerId).lean()
        : null;
    const customerSnapshot = customer || dto.newCustomer;
    const proj =
      dto.projectId && Types.ObjectId.isValid(dto.projectId)
        ? await this.projectModel.findById(dto.projectId).lean()
        : null;

    if ((dto.division || proj?.division) === BusinessDivision.LIFTS_ELEVATORS) {
      return this.lcwPdfService.generateElevatorQuotationPdf({
        quotationCode: 'PREVIEW',
        version: 1,
        draft: true,
        title: dto.title?.trim() || proj?.title || 'Elevator Quotation',
        customer: {
          name: customerSnapshot?.name || 'Customer',
          companyName: customerSnapshot?.companyName,
          billingAddress: customerSnapshot?.billingAddress,
          primaryMobile: customerSnapshot?.primaryMobile,
          email: customerSnapshot?.email,
        },
        createdAt: new Date(),
        validUntil: dto.validUntil,
        projectDescription: dto.projectDescription,
        termsAndConditions: dto.termsAndConditions,
        layout: dto.layout as QuoteLayout | undefined,
        items: pricing.items.map((item) => ({
          itemType: item.itemType,
          description: item.description,
          quantity: item.quantity,
          unit: item.unit || 'lot',
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        })),
        subtotal: pricing.subtotal,
        discountPercent: pricing.discountPercent,
        discountAmount: pricing.discountAmount,
        gstAmount: pricing.gstAmount,
        gstRatePercent: pricing.gstRatePercent,
        grandTotal: pricing.grandTotal,
      });
    }

    return this.lcwPdfService.generateDocumentPdf({
      templateType: PdfTemplateType.QUOTATION,
      documentTitle: 'COMMERCIAL QUOTATION',
      documentBadge: 'Draft Preview',
      documentNumber: 'PREVIEW',
      issueDate: new Date(),
      validUntil: dto.validUntil,
      customer: {
        name: customerSnapshot?.name || 'Customer',
        companyName: customerSnapshot?.companyName,
        billingAddress: customerSnapshot?.billingAddress,
        phone: customerSnapshot?.primaryMobile,
        email: customerSnapshot?.email,
      },
      project: {
        projectName: proj?.title || dto.title,
        division: dto.division || proj?.division,
      },
      items: pricing.items,
      financialSummary: {
        subtotal: pricing.subtotal,
        discountPercent: pricing.discountPercent,
        discountAmount: pricing.discountAmount,
        taxableValue: pricing.taxableAmount,
        supplyType: pricing.supplyType,
        gstRatePercent: pricing.gstRatePercent,
        cgstAmount: pricing.cgstAmount,
        sgstAmount: pricing.sgstAmount,
        igstAmount: pricing.igstAmount,
        otherCharges: pricing.otherCharges,
        roundOff: pricing.roundOff,
        grandTotal: pricing.grandTotal,
        grandTotalLabel: 'Quotation Grand Total',
      },
      terms: dto.termsAndConditions
        ? dto.termsAndConditions.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
        : undefined,
      showCustomerSignature: true,
    });
  }

  async generatePdfBuffer(id: string): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const q = await this.quotationModel.findById(id).lean();
    if (!q) throw new NotFoundException('Quotation not found');

    if (!q.isDraft && q.pdfSnapshotStorageKey) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-operations-media',
        q.pdfSnapshotStorageKey,
        false,
      );
      return {
        filename: `${q.quotationCode}-v${q.version}.pdf`,
        buffer,
      };
    }

    return this.renderLiveQuotationPdf(q);
  }
}

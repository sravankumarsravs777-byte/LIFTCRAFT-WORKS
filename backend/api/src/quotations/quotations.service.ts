import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  computeDocumentPricing,
  DocumentTypeCode,
  GstSupplyType,
  LCW_ID_PREFIXES,
  LeadStatus,
  normalizeIndianMobile,
  PdfTemplateType,
  ProjectStatus,
  type QuotationAmcDetails,
  type QuotationCabinDesign,
  type QuotationCctvSpecs,
  type QuotationDeliverySchedule,
  type QuotationElectricalSpecs,
  type QuotationElevatorSpecs,
  QuotationItemType,
  type QuotationPaymentMilestone,
  type QuotationSignatoryDetails,
  QuotationStatus,
  type QuotationWarrantyDetails,
  ServiceCategory,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../common/decorators/auth.decorators';
import {
  applyDivisionFilter,
  assertDivisionAccess,
} from '../common/guards/department.util';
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
import {
  generatePremiumQuotationPdf,
  type QuotationPdfCustomerInput,
} from './quotation-pdf';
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
  primaryMobile?: string;
  email?: string;
  billingAddress?: string;
  siteAddress?: string;
  gstNumber?: string;
}

export interface QuotationRichFieldsInput {
  projectLocation?: string;
  siteAddress?: string;
  elevatorSpecs?: Record<string, unknown>;
  elevatorUnits?: Array<Record<string, unknown>>;
  cctvSpecs?: Record<string, unknown>;
  electricalSpecs?: Record<string, unknown>;
  cabinDesign?: Record<string, unknown>;
  safetyFeatures?: string[];
  scopeOfSupply?: Array<Record<string, unknown> | string>;
  paymentMilestones?: Array<Record<string, unknown>>;
  warranty?: Record<string, unknown>;
  amc?: Record<string, unknown>;
  deliverySchedule?: Record<string, unknown>;
  signatory?: Record<string, unknown>;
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
    const { buffer } = await this.renderLiveQuotationPdf(
      quotation.toObject() as Record<string, any>,
    );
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
    } & QuotationRichFieldsInput,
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
      const mobile = normalizeIndianMobile(dto.newCustomer.primaryMobile || '');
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
      projectLocation: dto.projectLocation?.trim(),
      siteAddress: dto.siteAddress?.trim(),
      ...(dto.elevatorSpecs ? { elevatorSpecs: dto.elevatorSpecs } : {}),
      ...(dto.elevatorUnits ? { elevatorUnits: dto.elevatorUnits } : {}),
      ...(dto.cctvSpecs ? { cctvSpecs: dto.cctvSpecs } : {}),
      ...(dto.electricalSpecs ? { electricalSpecs: dto.electricalSpecs } : {}),
      ...(dto.cabinDesign ? { cabinDesign: dto.cabinDesign } : {}),
      ...(dto.safetyFeatures ? { safetyFeatures: dto.safetyFeatures } : {}),
      ...(dto.scopeOfSupply ? { scopeOfSupply: dto.scopeOfSupply } : {}),
      ...(dto.paymentMilestones ? { paymentMilestones: dto.paymentMilestones } : {}),
      ...(dto.warranty ? { warranty: dto.warranty } : {}),
      ...(dto.amc ? { amc: dto.amc } : {}),
      ...(dto.deliverySchedule ? { deliverySchedule: dto.deliverySchedule } : {}),
      ...(dto.signatory ? { signatory: dto.signatory } : {}),
      division,
      serviceCategory: dto.serviceCategory,
      ...pricing,
      placeOfSupply: dto.placeOfSupply?.trim(),
      status: issueNow ? QuotationStatus.SENT : QuotationStatus.DRAFT,
      issuedAt: issueNow ? issueDate : undefined,
      validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
      termsAndConditions: dto.termsAndConditions?.trim(),
      notes: dto.notes?.trim(),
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

  async findAll(
    query: {
      page?: number;
      limit?: number;
      status?: QuotationStatus;
      customerId?: string;
      projectId?: string;
      division?: BusinessDivision;
      search?: string;
    },
    user?: AuthenticatedUser,
  ) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<QuotationDocument> = {};
    if (query.status) filter.status = query.status;
    applyDivisionFilter(
      filter as Record<string, unknown>,
      user,
      query.division,
    );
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

  async findById(id: string, user?: AuthenticatedUser) {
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
    assertDivisionAccess(user, quotation.division);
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
      supplyType?: GstSupplyType;
      placeOfSupply?: string;
      otherCharges?: number;
      applyRoundOff?: boolean;
      validUntil?: string;
      termsAndConditions?: string;
      notes?: string;
      revisionNote?: string;
    } & QuotationRichFieldsInput,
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
      supplyType: dto.supplyType ?? quotation.supplyType,
      otherCharges: dto.otherCharges ?? quotation.otherCharges,
      applyRoundOff:
        dto.applyRoundOff !== undefined
          ? dto.applyRoundOff
          : Boolean(quotation.roundOff !== 0),
    });

    if (dto.title !== undefined) quotation.title = dto.title.trim();
    if (dto.projectDescription !== undefined) {
      quotation.projectDescription = dto.projectDescription.trim();
    }
    if (dto.projectLocation !== undefined) {
      quotation.projectLocation = dto.projectLocation.trim() || undefined;
    }
    if (dto.siteAddress !== undefined) {
      quotation.siteAddress = dto.siteAddress.trim() || undefined;
    }
    if (dto.division !== undefined) quotation.division = dto.division;
    if (dto.serviceCategory !== undefined) {
      quotation.serviceCategory = dto.serviceCategory;
    }
    if (dto.placeOfSupply !== undefined) {
      quotation.placeOfSupply = dto.placeOfSupply.trim() || undefined;
    }
    if (dto.validUntil !== undefined) {
      quotation.validUntil = dto.validUntil ? new Date(dto.validUntil) : undefined;
    }
    if (dto.termsAndConditions !== undefined) {
      quotation.termsAndConditions = dto.termsAndConditions.trim();
    }
    if (dto.notes !== undefined) quotation.notes = dto.notes.trim();

    if (dto.elevatorSpecs !== undefined) quotation.elevatorSpecs = dto.elevatorSpecs;
    if (dto.elevatorUnits !== undefined) quotation.elevatorUnits = dto.elevatorUnits;
    if (dto.cctvSpecs !== undefined) quotation.cctvSpecs = dto.cctvSpecs;
    if (dto.electricalSpecs !== undefined) quotation.electricalSpecs = dto.electricalSpecs;
    if (dto.cabinDesign !== undefined) quotation.cabinDesign = dto.cabinDesign;
    if (dto.safetyFeatures !== undefined) quotation.safetyFeatures = dto.safetyFeatures;
    if (dto.scopeOfSupply !== undefined) quotation.scopeOfSupply = dto.scopeOfSupply;
    if (dto.paymentMilestones !== undefined) {
      quotation.paymentMilestones = dto.paymentMilestones;
    }
    if (dto.warranty !== undefined) quotation.warranty = dto.warranty;
    if (dto.amc !== undefined) quotation.amc = dto.amc;
    if (dto.deliverySchedule !== undefined) {
      quotation.deliverySchedule = dto.deliverySchedule;
    }
    if (dto.signatory !== undefined) quotation.signatory = dto.signatory;

    quotation.items = pricing.items;
    quotation.serviceSubtotal = pricing.serviceSubtotal;
    quotation.materialSubtotal = pricing.materialSubtotal;
    quotation.labourSubtotal = pricing.labourSubtotal;
    quotation.additionalSubtotal = pricing.additionalSubtotal;
    quotation.subtotal = pricing.subtotal;
    quotation.discountPercent = pricing.discountPercent;
    quotation.discountAmount = pricing.discountAmount;
    quotation.otherCharges = pricing.otherCharges;
    quotation.taxableAmount = pricing.taxableAmount;
    quotation.supplyType = pricing.supplyType;
    quotation.gstRatePercent = pricing.gstRatePercent;
    quotation.cgstAmount = pricing.cgstAmount;
    quotation.sgstAmount = pricing.sgstAmount;
    quotation.igstAmount = pricing.igstAmount;
    quotation.roundOff = pricing.roundOff;
    quotation.gstAmount = pricing.gstAmount;
    quotation.grandTotal = pricing.grandTotal;
    quotation.version += 1;
    quotation.pdfSnapshotStorageKey = undefined;
    quotation.history.push({
      action: 'REVISED',
      version: quotation.version,
      grandTotal: pricing.grandTotal,
      actorUserId: new Types.ObjectId(actorId),
      note: dto.revisionNote?.trim() || `Revision v${quotation.version}`,
      recordedAt: new Date(),
    });

    if (!quotation.isDraft) {
      await this.captureAndStoreIssuedQuotationSnapshot(quotation);
    }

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

  async duplicate(id: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const source = await this.quotationModel.findById(id).lean();
    if (!source) throw new NotFoundException('Quotation not found');

    const quotationCode = this.counterService.createDraftReference(
      DocumentTypeCode.QUO,
    );
    const cloned = await this.quotationModel.create({
      quotationCode,
      isDraft: true,
      version: 1,
      customerId: source.customerId,
      enquiryId: source.enquiryId,
      projectId: source.projectId,
      title: `${source.title} (Copy)`,
      projectDescription: source.projectDescription,
      projectLocation: source.projectLocation,
      siteAddress: source.siteAddress,
      elevatorSpecs: source.elevatorSpecs,
      elevatorUnits: source.elevatorUnits,
      cctvSpecs: source.cctvSpecs,
      electricalSpecs: source.electricalSpecs,
      cabinDesign: source.cabinDesign,
      safetyFeatures: source.safetyFeatures,
      scopeOfSupply: source.scopeOfSupply,
      paymentMilestones: source.paymentMilestones,
      warranty: source.warranty,
      amc: source.amc,
      deliverySchedule: source.deliverySchedule,
      signatory: source.signatory,
      division: source.division,
      serviceCategory: source.serviceCategory,
      items: source.items,
      serviceSubtotal: source.serviceSubtotal,
      materialSubtotal: source.materialSubtotal,
      labourSubtotal: source.labourSubtotal,
      additionalSubtotal: source.additionalSubtotal,
      subtotal: source.subtotal,
      discountPercent: source.discountPercent,
      discountAmount: source.discountAmount,
      taxableAmount: source.taxableAmount,
      gstRatePercent: source.gstRatePercent,
      supplyType: source.supplyType,
      placeOfSupply: source.placeOfSupply,
      cgstAmount: source.cgstAmount,
      sgstAmount: source.sgstAmount,
      igstAmount: source.igstAmount,
      otherCharges: source.otherCharges,
      roundOff: source.roundOff,
      gstAmount: source.gstAmount,
      grandTotal: source.grandTotal,
      status: QuotationStatus.DRAFT,
      validUntil: source.validUntil,
      termsAndConditions: source.termsAndConditions,
      notes: source.notes,
      history: [
        {
          action: 'DUPLICATED_DRAFT',
          version: 1,
          grandTotal: source.grandTotal,
          actorUserId: new Types.ObjectId(actorId),
          note: `Duplicated from ${source.quotationCode}`,
          recordedAt: new Date(),
        },
      ],
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'QUOTATION_DUPLICATED',
      entityType: 'Quotation',
      entityId: cloned._id.toString(),
      afterState: { sourceId: id, quotationCode },
    });

    return this.findById(cloned._id.toString());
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

  private async resolvePaymentSignatureBuffers(
    snapshot?: ResolvedPdfPaymentSnapshot,
  ): Promise<{ signatureBuffer?: Buffer; sealBuffer?: Buffer }> {
    const readImg = async (key?: string): Promise<Buffer | undefined> => {
      if (!key) return undefined;
      try {
        return await this.uploadsService.readFileBuffer(
          'lcw-operations-media',
          key,
          false,
        );
      } catch {
        return undefined;
      }
    };
    const [signatureBuffer, sealBuffer] = await Promise.all([
      readImg(snapshot?.signatureStorageKey),
      readImg(snapshot?.sealStorageKey),
    ]);
    return { signatureBuffer, sealBuffer };
  }

  private async renderLiveQuotationPdf(
    q: Record<string, any>,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const customer = q.customerId
      ? await this.customerModel
          .findById(q.customerId?._id || q.customerId)
          .lean()
      : null;
    const proj = q.projectId
      ? await this.projectModel.findById(q.projectId?._id || q.projectId).lean()
      : null;
    const termsDefaults = await this.settingsService.getTermsTemplates();
    const paymentSnapshot =
      (q.paymentSettingsSnapshot as ResolvedPdfPaymentSnapshot | undefined) ||
      (await this.settingsService.capturePaymentSnapshot(PdfTemplateType.QUOTATION));
    const { signatureBuffer, sealBuffer } =
      await this.resolvePaymentSignatureBuffers(paymentSnapshot);

    const customTerms = q.termsAndConditions
      ? String(q.termsAndConditions)
          .split(/\r?\n/)
          .map((s: string) => s.trim())
          .filter(Boolean)
      : termsDefaults.quotationTerms;

    const primaryLoc = (customer?.locations || []).find((l) => l.isPrimary) || customer?.locations?.[0];
    const resolvedCustomer: QuotationPdfCustomerInput = {
      name: customer?.name || q.inlineCustomer?.name || 'Customer',
      companyName: customer?.companyName || q.inlineCustomer?.companyName,
      customerCode: customer?.customerCode,
      billingAddress: customer?.billingAddress || q.inlineCustomer?.billingAddress,
      siteAddress: q.siteAddress || q.inlineCustomer?.siteAddress || primaryLoc?.address,
      phone: customer?.primaryMobile || q.inlineCustomer?.primaryMobile,
      email: customer?.email || q.inlineCustomer?.email,
      gstin: customer?.gstNumber || q.inlineCustomer?.gstNumber,
    };

    const pricing = computeDocumentPricing({
      items: q.items || [],
      discountPercent: q.discountPercent,
      gstRatePercent: q.gstRatePercent,
      supplyType: q.supplyType,
      otherCharges: q.otherCharges,
      applyRoundOff: q.applyRoundOff ?? Boolean(q.roundOff && q.roundOff !== 0),
    });

    // Security: Never include internal `notes` in customer-facing Quotation PDFs.
    const buffer = await generatePremiumQuotationPdf({
      quotationNumber: q.quotationCode || 'DRAFT-PREVIEW',
      isDraft: Boolean(q.isDraft ?? true),
      status: q.status || QuotationStatus.DRAFT,
      version: Number(q.version || 1),
      issueDate: q.issuedAt || q.createdAt || new Date(),
      validUntil: q.validUntil,
      title: q.title || proj?.title || 'Commercial Elevator Proposal',
      projectDescription: q.projectDescription,
      projectCode: proj?.projectCode,
      projectLocation: q.projectLocation || primaryLoc?.address || q.placeOfSupply,
      division: q.division || BusinessDivision.LIFTS_ELEVATORS,
      placeOfSupply: q.placeOfSupply,
      customer: resolvedCustomer,
      pricing,
      elevatorSpecs: q.elevatorSpecs as QuotationElevatorSpecs | undefined,
      elevatorUnits: q.elevatorUnits as QuotationElevatorSpecs[] | undefined,
      cctvSpecs: q.cctvSpecs as QuotationCctvSpecs | undefined,
      electricalSpecs: q.electricalSpecs as QuotationElectricalSpecs | undefined,
      cabinDesign: q.cabinDesign as QuotationCabinDesign | undefined,
      safetyFeatures: Array.isArray(q.safetyFeatures) ? q.safetyFeatures : undefined,
      scopeOfSupply: Array.isArray(q.scopeOfSupply) ? q.scopeOfSupply : undefined,
      paymentMilestones: Array.isArray(q.paymentMilestones)
        ? (q.paymentMilestones as QuotationPaymentMilestone[])
        : undefined,
      warranty: q.warranty as QuotationWarrantyDetails | undefined,
      amc: q.amc as QuotationAmcDetails | undefined,
      deliverySchedule: q.deliverySchedule as QuotationDeliverySchedule | undefined,
      termsAndConditions: customTerms,
      signatory: q.signatory as QuotationSignatoryDetails | undefined,
      paymentSnapshot,
      signatureBuffer,
      sealBuffer,
    });

    return {
      filename: `${q.quotationCode || 'DRAFT-PREVIEW'}-v${q.version || 1}.pdf`,
      buffer,
    };
  }

  async previewDraftPdfBuffer(
    dto: {
      customerId?: string;
      newCustomer?: NewCustomerInlineInput;
      projectId?: string;
      quotationCode?: string;
      version?: number;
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
      issueDate?: string;
      validUntil?: string;
      termsAndConditions?: string;
      notes?: string;
    } & QuotationRichFieldsInput,
  ): Promise<{ filename: string; buffer: Buffer }> {
    let linkedProject: ProjectDocument | null = null;
    if (dto.projectId?.trim()) {
      if (!Types.ObjectId.isValid(dto.projectId.trim())) {
        throw new BadRequestException('Invalid projectId for preview');
      }
      linkedProject = await this.projectModel.findById(dto.projectId.trim());
      if (!linkedProject) throw new NotFoundException('Project not found');
    }

    let customer: CustomerDocument | null = null;
    let inlineCustomer: NewCustomerInlineInput | undefined;
    if (dto.customerId?.trim()) {
      if (!Types.ObjectId.isValid(dto.customerId.trim())) {
        throw new BadRequestException('Invalid customerId for preview');
      }
      customer = await this.customerModel.findById(dto.customerId.trim());
      if (!customer) throw new NotFoundException('Customer not found');
    } else if (linkedProject) {
      customer = await this.customerModel.findById(linkedProject.customerId);
    } else if (dto.newCustomer?.name?.trim()) {
      inlineCustomer = {
        ...dto.newCustomer,
        primaryMobile:
          normalizeIndianMobile(dto.newCustomer.primaryMobile || '') ||
          dto.newCustomer.primaryMobile,
      };
    } else {
      throw new BadRequestException(
        'Provide customerId, projectId, or newCustomer details to preview quotation PDF',
      );
    }

    return this.renderLiveQuotationPdf({
      quotationCode: dto.quotationCode?.trim() || 'DRAFT-PREVIEW',
      isDraft: true,
      status: QuotationStatus.DRAFT,
      version: dto.version || 1,
      customerId: customer?._id,
      inlineCustomer,
      projectId: linkedProject?._id,
      title:
        dto.title?.trim() ||
        linkedProject?.title ||
        'Commercial Elevator Proposal',
      projectDescription: dto.projectDescription?.trim(),
      projectLocation: dto.projectLocation?.trim(),
      siteAddress: dto.siteAddress?.trim(),
      division:
        dto.division ||
        linkedProject?.division ||
        BusinessDivision.LIFTS_ELEVATORS,
      items: dto.items,
      discountPercent: dto.discountPercent,
      gstRatePercent: dto.gstRatePercent,
      supplyType: dto.supplyType,
      placeOfSupply: dto.placeOfSupply?.trim(),
      otherCharges: dto.otherCharges,
      applyRoundOff: dto.applyRoundOff,
      issuedAt: dto.issueDate ? new Date(dto.issueDate) : new Date(),
      validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
      termsAndConditions: dto.termsAndConditions?.trim(),
      elevatorSpecs: dto.elevatorSpecs,
      elevatorUnits: dto.elevatorUnits,
      cabinDesign: dto.cabinDesign,
      safetyFeatures: dto.safetyFeatures,
      scopeOfSupply: dto.scopeOfSupply,
      paymentMilestones: dto.paymentMilestones,
      warranty: dto.warranty,
      amc: dto.amc,
      deliverySchedule: dto.deliverySchedule,
      signatory: dto.signatory,
    });
  }

  async generatePdfBuffer(id: string): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Quotation not found');
    }
    const q = await this.quotationModel.findById(id).lean();
    if (!q) throw new NotFoundException('Quotation not found');

    if (!q.isDraft && q.pdfSnapshotStorageKey) {
      try {
        const buffer = await this.uploadsService.readFileBuffer(
          'lcw-operations-media',
          q.pdfSnapshotStorageKey,
          false,
        );
        return {
          filename: `${q.quotationCode}-v${q.version}.pdf`,
          buffer,
        };
      } catch {
        // Fallback to re-rendering live from stored snapshot metadata if object missing
      }
    }

    return this.renderLiveQuotationPdf(q);
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  AgreementStatus,
  AgreementType,
  DocumentCategory,
  DocumentTypeCode,
  GstSupplyType,
  isValidOptionalEmail,
  LCW_ID_PREFIXES,
  normalizeIndianMobile,
  UPLOAD_LIMITS,
  UserRole,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  buildSearchRegex,
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import { Quotation, QuotationDocument } from '../quotations/quotation.schema';
import { UploadsService } from '../uploads/uploads.service';
import { Agreement, AgreementDocument } from './agreement.schema';
import {
  AgreementPdfRenderInput,
  AgreementPdfSectionInput,
  AgreementPdfService,
} from './agreement-pdf.service';
import {
  AgreementLineItemInput,
  computeAgreementFinancials,
  roundCurrency,
} from './agreement-pricing.util';
import { DEFAULT_AGREEMENT_TEMPLATES } from './agreement-templates.defaults';
import {
  DocumentRecord,
  DocumentRecordDocument,
} from './document-record.schema';
import {
  AgreementTemplate,
  AgreementTemplateDocument,
  AgreementTemplateSection,
  AgreementTemplateVersion,
  AgreementTemplateVersionDocument,
} from './schemas/agreement-template.schema';

const APPROVAL_ALLOWED_ROLES = new Set<string>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.MANAGER,
]);

const TEMPLATE_ADMIN_ROLES = new Set<string>([
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
]);

function mapAgreementTypeToTemplateKey(
  agreementType?: AgreementType | string,
  explicitKey?: string,
): string {
  if (explicitKey && explicitKey.trim()) return explicitKey.trim();
  switch (agreementType) {
    case AgreementType.CCTV_INSTALLATION:
      return 'CCTV_SECURITY_INSTALLATION';
    case AgreementType.ELECTRICAL_WORK:
      return 'ELECTRICAL_SERVICES_INSTALLATION';
    case AgreementType.ELEVATOR_INSTALLATION:
    case AgreementType.AMC:
    case AgreementType.SERVICE:
    case AgreementType.PROJECT:
    case AgreementType.MANUAL:
    default:
      return 'LIFT_ELEVATOR_INSTALLATION';
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class AgreementsService implements OnModuleInit {
  constructor(
    @InjectModel(Agreement.name)
    private readonly agreementModel: Model<AgreementDocument>,
    @InjectModel(AgreementTemplate.name)
    private readonly templateModel: Model<AgreementTemplateDocument>,
    @InjectModel(AgreementTemplateVersion.name)
    private readonly templateVersionModel: Model<AgreementTemplateVersionDocument>,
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
    private readonly agreementPdfService: AgreementPdfService,
  ) {}

  async onModuleInit() {
    for (const seed of DEFAULT_AGREEMENT_TEMPLATES) {
      const existing = await this.templateModel
        .findOne({ templateKey: seed.templateKey })
        .lean();
      if (!existing) {
        const created = await this.templateModel.create({
          ...seed,
          currentVersion: 1,
          isSystem: true,
        });
        await this.templateVersionModel.create({
          templateId: created._id,
          templateKey: created.templateKey,
          versionNumber: 1,
          snapshot: {
            title: created.title,
            subtitle: created.subtitle,
            defaultPaymentTerms: created.defaultPaymentTerms,
            defaultWarrantyConditions: created.defaultWarrantyConditions,
            defaultAmcConditions: created.defaultAmcConditions,
            footerText: created.footerText,
            sections: created.sections,
          },
          changeNote: 'Initial default engineering template seed',
        });
      }
    }
  }

  // ───────────────────────────────────────────────────────────────
  // TEMPLATE MANAGEMENT (SUPER ADMIN)
  // ───────────────────────────────────────────────────────────────

  async listTemplates() {
    return this.templateModel.find().sort({ templateKey: 1 }).lean();
  }

  async getTemplateByKeyOrId(keyOrId: string) {
    const template = Types.ObjectId.isValid(keyOrId)
      ? await this.templateModel.findById(keyOrId).lean()
      : await this.templateModel.findOne({ templateKey: keyOrId }).lean();
    if (!template) {
      throw new NotFoundException('Agreement template not found');
    }
    return template;
  }

  async updateTemplate(
    id: string,
    dto: {
      title?: string;
      subtitle?: string;
      defaultPaymentTerms?: string;
      defaultWarrantyConditions?: string;
      defaultAmcConditions?: string;
      footerText?: string;
      companyDetailsOverride?: {
        companyName?: string;
        tagline?: string;
        phone?: string;
        email?: string;
        website?: string;
        address?: string;
        gstin?: string;
      };
      sections?: AgreementTemplateSection[];
      changeNote?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!TEMPLATE_ADMIN_ROLES.has(actorRole)) {
      throw new ForbiddenException(
        'Only Super Admin or Admin can modify agreement templates',
      );
    }

    const template = Types.ObjectId.isValid(id)
      ? await this.templateModel.findById(id)
      : await this.templateModel.findOne({ templateKey: id });
    if (!template) {
      throw new NotFoundException('Agreement template not found');
    }

    if (dto.title !== undefined) template.title = dto.title.trim();
    if (dto.subtitle !== undefined) template.subtitle = dto.subtitle.trim();
    if (dto.defaultPaymentTerms !== undefined) {
      template.defaultPaymentTerms = dto.defaultPaymentTerms.trim();
    }
    if (dto.defaultWarrantyConditions !== undefined) {
      template.defaultWarrantyConditions = dto.defaultWarrantyConditions.trim();
    }
    if (dto.defaultAmcConditions !== undefined) {
      template.defaultAmcConditions = dto.defaultAmcConditions.trim();
    }
    if (dto.footerText !== undefined) template.footerText = dto.footerText.trim();
    if (dto.companyDetailsOverride !== undefined) {
      template.companyDetailsOverride = dto.companyDetailsOverride;
    }
    if (Array.isArray(dto.sections)) {
      template.sections = dto.sections
        .map((s, idx) => ({
          key: String(s.key || `section_${idx + 1}`).trim(),
          order: Number.isFinite(Number(s.order)) ? Number(s.order) : idx + 1,
          title: String(s.title || `Section ${idx + 1}`).trim(),
          enabled: s.enabled !== false,
          clauses: Array.isArray(s.clauses)
            ? s.clauses.map((c) => String(c).trim()).filter(Boolean)
            : [],
        }))
        .sort((a, b) => a.order - b.order);
    }

    template.currentVersion = (template.currentVersion || 1) + 1;
    template.updatedBy = new Types.ObjectId(actorId);
    await template.save();

    await this.templateVersionModel.create({
      templateId: template._id,
      templateKey: template.templateKey,
      versionNumber: template.currentVersion,
      snapshot: {
        title: template.title,
        subtitle: template.subtitle,
        defaultPaymentTerms: template.defaultPaymentTerms,
        defaultWarrantyConditions: template.defaultWarrantyConditions,
        defaultAmcConditions: template.defaultAmcConditions,
        companyLogoStorageKey: template.companyLogoStorageKey,
        companyDetailsOverride: template.companyDetailsOverride,
        footerText: template.footerText,
        sections: template.sections,
      },
      changeNote: dto.changeNote?.trim() || 'Template settings updated',
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_TEMPLATE_UPDATED',
      entityType: 'AgreementTemplate',
      entityId: template._id.toString(),
      afterState: {
        templateKey: template.templateKey,
        version: template.currentVersion,
      },
    });

    return template.toObject();
  }

  async listTemplateVersions(id: string) {
    const template = await this.getTemplateByKeyOrId(id);
    return this.templateVersionModel
      .find({ templateId: template._id })
      .sort({ versionNumber: -1 })
      .lean();
  }

  async uploadTemplateLogo(
    id: string,
    file: Express.Multer.File,
    actorId: string,
    actorRole: string,
  ) {
    if (!TEMPLATE_ADMIN_ROLES.has(actorRole)) {
      throw new ForbiddenException(
        'Only Super Admin or Admin can upload template logos',
      );
    }
    if (!file) throw new BadRequestException('Logo image file is required');
    if (!['image/png', 'image/jpeg'].includes(file.mimetype)) {
      throw new BadRequestException('Logo must be a PNG or JPEG image');
    }

    const template = Types.ObjectId.isValid(id)
      ? await this.templateModel.findById(id)
      : await this.templateModel.findOne({ templateKey: id });
    if (!template) {
      throw new NotFoundException('Agreement template not found');
    }

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-operations-media',
      folder: `agreements/templates/${template.templateKey}`,
      allowedMimes: ['image/png', 'image/jpeg'],
      encrypt: false,
    });

    template.companyLogoStorageKey = stored.storageKey;
    template.currentVersion = (template.currentVersion || 1) + 1;
    template.updatedBy = new Types.ObjectId(actorId);
    await template.save();

    await this.templateVersionModel.create({
      templateId: template._id,
      templateKey: template.templateKey,
      versionNumber: template.currentVersion,
      snapshot: {
        title: template.title,
        subtitle: template.subtitle,
        defaultPaymentTerms: template.defaultPaymentTerms,
        defaultWarrantyConditions: template.defaultWarrantyConditions,
        defaultAmcConditions: template.defaultAmcConditions,
        companyLogoStorageKey: template.companyLogoStorageKey,
        companyDetailsOverride: template.companyDetailsOverride,
        footerText: template.footerText,
        sections: template.sections,
      },
      changeNote: 'Template company logo updated',
      createdBy: new Types.ObjectId(actorId),
    });

    return template.toObject();
  }

  async getTemplateLogoBuffer(id: string) {
    const template = await this.getTemplateByKeyOrId(id);
    if (!template.companyLogoStorageKey) {
      throw new NotFoundException('No custom logo uploaded for this template');
    }
    const buffer = await this.uploadsService.readFileBuffer(
      'lcw-operations-media',
      template.companyLogoStorageKey,
      false,
    );
    const mimeType = template.companyLogoStorageKey.toLowerCase().endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';
    return { buffer, mimeType };
  }

  // ───────────────────────────────────────────────────────────────
  // AGREEMENTS CRUD, MANUAL FLOW & WORKFLOW
  // ───────────────────────────────────────────────────────────────

  private async resolveTemplateSnapshot(
    agreementType: AgreementType,
    templateKey?: string,
    overrideSnapshot?: Record<string, unknown>,
  ) {
    const resolvedKey = mapAgreementTypeToTemplateKey(agreementType, templateKey);
    const dbTemplate = await this.templateModel
      .findOne({ templateKey: resolvedKey })
      .lean();
    const seedFallback =
      DEFAULT_AGREEMENT_TEMPLATES.find((t) => t.templateKey === resolvedKey) ||
      DEFAULT_AGREEMENT_TEMPLATES[1];

    const baseTemplate = dbTemplate || seedFallback;
    const baseSnapshot = {
      templateKey: resolvedKey,
      versionNumber: (dbTemplate as { currentVersion?: number } | null)?.currentVersion || 1,
      title: baseTemplate.title,
      subtitle: baseTemplate.subtitle,
      defaultPaymentTerms: baseTemplate.defaultPaymentTerms,
      defaultWarrantyConditions: baseTemplate.defaultWarrantyConditions,
      defaultAmcConditions: baseTemplate.defaultAmcConditions,
      companyLogoStorageKey: (dbTemplate as { companyLogoStorageKey?: string } | null)
        ?.companyLogoStorageKey,
      companyDetailsOverride: (
        dbTemplate as { companyDetailsOverride?: Record<string, unknown> } | null
      )?.companyDetailsOverride,
      footerText: baseTemplate.footerText,
      sections: (baseTemplate.sections || []).map((s) => ({ ...s })),
    };

    if (overrideSnapshot && typeof overrideSnapshot === 'object') {
      return {
        ...baseSnapshot,
        ...overrideSnapshot,
      };
    }

    return baseSnapshot;
  }

  private normalizeCctvSpecs(raw: any) {
    if (!raw || typeof raw !== 'object') return undefined;
    const cameras = Array.isArray(raw.cameras)
      ? raw.cameras.map((cam: any, idx: number) => {
          const quantity = Math.max(1, Number(cam.quantity) || 1);
          const unitPrice = Math.max(0, Number(cam.unitPrice) || 0);
          return {
            cameraNumber: String(cam.cameraNumber || `CAM-${idx + 1}`).trim(),
            cameraType: String(cam.cameraType || '').trim(),
            resolution: String(cam.resolution || '').trim(),
            quantity,
            location: String(cam.location || '').trim(),
            unitPrice,
            totalPrice: roundCurrency(quantity * unitPrice),
          };
        })
      : [];
    return {
      ...raw,
      cameras,
    };
  }

  async createAgreement(
    dto: {
      customerId?: string;
      createCustomer?: {
        name: string;
        companyName?: string;
        primaryMobile: string;
        email?: string;
        billingAddress?: string;
        gstNumber?: string;
      };
      manualCustomer?: {
        name: string;
        companyName?: string;
        mobile?: string;
        email?: string;
        gstNumber?: string;
        billingAddress?: string;
        installationAddress?: string;
      };
      isManual?: boolean;
      projectId?: string;
      quotationId?: string;
      agreementType: AgreementType;
      title?: string;
      templateKey?: string;
      agreementDate?: string;
      startDate?: string;
      endDate?: string;
      installationAddress?: string;
      projectDescription?: string;
      scopeOfWork?: string;
      warrantyPeriod?: string;
      specialNotes?: string;
      items?: AgreementLineItemInput[];
      supplyType?: GstSupplyType;
      taxInclusive?: boolean;
      contractValue?: number;
      advanceAmount?: number;
      paymentSchedule?: Array<{
        label: string;
        percentage?: number;
        amount?: number;
        dueDate?: string;
        status?: 'PENDING' | 'PAID';
        notes?: string;
      }>;
      cctvSpecs?: Record<string, unknown>;
      liftSpecs?: Record<string, unknown>;
      electricalSpecs?: Record<string, unknown>;
      templateSnapshot?: Record<string, unknown>;
      paymentTerms?: string;
      advanceTerms?: string;
      milestoneTerms?: string;
      warrantyConditions?: string;
      amcConditions?: string;
      termsAndConditions?: string;
      customerSignatureName?: string;
      customerDesignation?: string;
      customerSignatureMode?: 'MANUAL_PRINT' | 'IMAGE_UPLOAD' | 'VERIFIED_DIGITAL';
      companySignatoryName?: string;
      companyDesignation?: string;
      status?: AgreementStatus;
      issueImmediately?: boolean;
      issueDate?: string;
    },
    actorId: string,
    actorRole: string,
    actorName = 'Staff',
  ) {
    let resolvedCustomerId: Types.ObjectId | undefined;
    let resolvedManualCustomer = dto.manualCustomer;
    let isManual = Boolean(dto.isManual);

    if (dto.customerId) {
      if (!Types.ObjectId.isValid(dto.customerId)) {
        throw new NotFoundException('Customer not found');
      }
      const customer = await this.customerModel.findById(dto.customerId).lean();
      if (!customer) throw new NotFoundException('Customer not found');
      resolvedCustomerId = customer._id;
    } else if (dto.createCustomer) {
      const mobile = normalizeIndianMobile(dto.createCustomer.primaryMobile);
      if (!mobile) {
        throw new BadRequestException('Valid customer mobile number required');
      }
      if (!isValidOptionalEmail(dto.createCustomer.email)) {
        throw new BadRequestException('Invalid customer email format');
      }
      const customerCode = await this.counterService.nextCode(
        'CUS',
        LCW_ID_PREFIXES.CUSTOMER,
      );
      const newCustomer = await this.customerModel.create({
        customerCode,
        name: dto.createCustomer.name.trim(),
        companyName: dto.createCustomer.companyName?.trim(),
        primaryMobile: mobile,
        email: dto.createCustomer.email?.trim()
          ? dto.createCustomer.email.trim().toLowerCase()
          : undefined,
        billingAddress: dto.createCustomer.billingAddress?.trim(),
        gstNumber: dto.createCustomer.gstNumber?.trim(),
        locations: [],
        createdBy: new Types.ObjectId(actorId),
      });
      resolvedCustomerId = newCustomer._id;
      await this.auditLogsService.log({
        actorUserId: actorId,
        actorRole,
        action: 'CUSTOMER_CREATED_INLINE_AGREEMENT',
        entityType: 'Customer',
        entityId: newCustomer._id.toString(),
        afterState: { customerCode, name: newCustomer.name },
      });
    } else if (dto.manualCustomer?.name?.trim()) {
      isManual = true;
      resolvedManualCustomer = {
        ...dto.manualCustomer,
        name: dto.manualCustomer.name.trim(),
      };
    } else {
      throw new BadRequestException(
        'Select an existing customer, create a customer, or enter manual customer details',
      );
    }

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

    const templateSnapshot = await this.resolveTemplateSnapshot(
      dto.agreementType,
      dto.templateKey,
      dto.templateSnapshot,
    );

    const financials = computeAgreementFinancials({
      items: dto.items,
      supplyType: dto.supplyType,
      taxInclusive: dto.taxInclusive,
      contractValue: dto.contractValue ?? quotation?.grandTotal ?? 0,
      advanceAmount: dto.advanceAmount,
    });

    const normalizedSchedule = Array.isArray(dto.paymentSchedule)
      ? dto.paymentSchedule
          .filter((m) => m.label && String(m.label).trim())
          .map((m) => ({
            label: String(m.label).trim(),
            percentage: Number(m.percentage) || 0,
            amount:
              Number(m.amount) > 0
                ? roundCurrency(Number(m.amount))
                : roundCurrency(
                    (financials.contractValue * (Number(m.percentage) || 0)) /
                      100,
                  ),
            dueDate: m.dueDate ? new Date(m.dueDate) : undefined,
            status: m.status || ('PENDING' as const),
            notes: m.notes?.trim(),
          }))
      : [];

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

    let initialStatus = dto.status || AgreementStatus.DRAFT;
    if (
      initialStatus === AgreementStatus.APPROVED &&
      !APPROVAL_ALLOWED_ROLES.has(actorRole)
    ) {
      throw new ForbiddenException(
        'Only Admin, Super Admin, or Manager can directly approve an agreement',
      );
    }
    if (issueNow) {
      initialStatus = isSigned ? AgreementStatus.SIGNED : AgreementStatus.ACTIVE;
    }

    const safeSigMode =
      dto.customerSignatureMode === 'IMAGE_UPLOAD'
        ? 'IMAGE_UPLOAD'
        : 'MANUAL_PRINT';

    const created = await this.agreementModel.create({
      agreementCode,
      isDraft: !issueNow,
      isManual,
      agreementType: dto.agreementType,
      title:
        dto.title?.trim() ||
        quotation?.title ||
        templateSnapshot.title ||
        `${dto.agreementType.replace(/_/g, ' ')} Agreement`,
      customerId: resolvedCustomerId,
      manualCustomer: resolvedManualCustomer,
      projectId: dto.projectId
        ? new Types.ObjectId(dto.projectId)
        : quotation?.projectId,
      quotationId: quotation?._id,
      templateKey: templateSnapshot.templateKey,
      agreementDate: dto.agreementDate ? new Date(dto.agreementDate) : new Date(),
      startDate: dto.startDate ? new Date(dto.startDate) : new Date(),
      endDate: dto.endDate ? new Date(dto.endDate) : undefined,
      installationAddress:
        dto.installationAddress?.trim() ||
        resolvedManualCustomer?.installationAddress?.trim(),
      projectDescription: dto.projectDescription?.trim(),
      scopeOfWork: dto.scopeOfWork?.trim(),
      warrantyPeriod: dto.warrantyPeriod?.trim(),
      specialNotes: dto.specialNotes?.trim(),
      items: financials.items,
      supplyType: financials.supplyType,
      taxInclusive: financials.taxInclusive,
      subtotal: financials.subtotal,
      totalDiscount: financials.totalDiscount,
      taxableAmount: financials.taxableAmount,
      cgstAmount: financials.cgstAmount,
      sgstAmount: financials.sgstAmount,
      igstAmount: financials.igstAmount,
      totalTax: financials.totalTax,
      contractValue: financials.contractValue,
      advanceAmount: financials.advanceAmount,
      balanceAmount: financials.balanceAmount,
      paymentSchedule: normalizedSchedule,
      cctvSpecs: this.normalizeCctvSpecs(dto.cctvSpecs),
      liftSpecs: dto.liftSpecs,
      electricalSpecs: dto.electricalSpecs,
      templateSnapshot,
      paymentTerms:
        dto.paymentTerms?.trim() || templateSnapshot.defaultPaymentTerms,
      advanceTerms: dto.advanceTerms?.trim(),
      milestoneTerms: dto.milestoneTerms?.trim(),
      warrantyConditions:
        dto.warrantyConditions?.trim() ||
        templateSnapshot.defaultWarrantyConditions,
      amcConditions:
        dto.amcConditions?.trim() || templateSnapshot.defaultAmcConditions,
      termsAndConditions: dto.termsAndConditions?.trim(),
      customerSignatureName: dto.customerSignatureName?.trim(),
      customerDesignation: dto.customerDesignation?.trim(),
      customerSignedAt: dto.customerSignatureName?.trim() ? new Date() : undefined,
      customerSignatureMode: safeSigMode,
      companySignatoryName: dto.companySignatoryName?.trim(),
      companyDesignation: dto.companyDesignation?.trim(),
      companySignedAt: dto.companySignatoryName?.trim() ? new Date() : undefined,
      status: initialStatus,
      issuedAt: issueNow ? issueDate : undefined,
      currentVersion: 1,
      versions: [],
      approvals: [],
      activityLogs: [
        {
          event: issueNow ? 'AGREEMENT_ISSUED' : 'AGREEMENT_CREATED',
          summary: `Created ${dto.agreementType} agreement (${agreementCode})`,
          actorName,
          actorRole,
          at: new Date(),
        },
      ],
      createdBy: new Types.ObjectId(actorId),
      lastModifiedBy: new Types.ObjectId(actorId),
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
      afterState: { agreementCode, isDraft: !issueNow, isManual },
    });

    return this.findAgreementById(created._id.toString());
  }

  async listAgreements(query: {
    customerId?: string;
    projectId?: string;
    agreementType?: AgreementType;
    status?: AgreementStatus;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    includeArchived?: string;
    page?: number | string;
    limit?: number | string;
    sortBy?: string;
    sortOrder?: string;
  }) {
    const filter: FilterQuery<AgreementDocument> = {};
    if (query.status === AgreementStatus.ARCHIVED) {
      filter.status = AgreementStatus.ARCHIVED;
    } else if (query.includeArchived !== 'true') {
      filter.isArchived = { $ne: true };
      if (query.status) {
        filter.status = query.status;
      }
    } else if (query.status) {
      filter.status = query.status;
    }

    if (query.agreementType) filter.agreementType = query.agreementType;
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }

    if (query.dateFrom || query.dateTo) {
      const range: Record<string, Date> = {};
      if (query.dateFrom) range.$gte = new Date(query.dateFrom);
      if (query.dateTo) range.$lte = new Date(query.dateTo);
      filter.createdAt = range;
    }

    if (query.search && query.search.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
      const matchingCustomers = await this.customerModel
        .find({
          $or: [
            { name: rx },
            { companyName: rx },
            { customerCode: rx },
            { primaryMobile: rx },
          ],
        })
        .select('_id')
        .lean();
      const matchedCustomerIds = matchingCustomers.map((c) => c._id);

      filter.$or = [
        { agreementCode: rx },
        { title: rx },
        { installationAddress: rx },
        { 'manualCustomer.name': rx },
        { 'manualCustomer.companyName': rx },
        { 'manualCustomer.mobile': rx },
        ...(matchedCustomerIds.length > 0
          ? [{ customerId: { $in: matchedCustomerIds } }]
          : []),
      ];
    }

    const pagination = resolveNestPagination(query as Record<string, unknown>, {
      defaultLimit: 10,
      defaultSortBy: 'updatedAt',
      defaultSortOrder: 'desc',
      allowedSortFields: [
        'updatedAt',
        'createdAt',
        'agreementCode',
        'title',
        'status',
        'contractValue',
        'endDate',
      ],
    });

    const now = new Date();
    const next30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [
      items,
      total,
      totalActiveCount,
      draftCount,
      sentApprovalCount,
      activeCount,
      expiringCount,
      completedCount,
    ] = await Promise.all([
      this.agreementModel
        .find(filter)
        .populate(
          'customerId',
          'customerCode name companyName primaryMobile email gstNumber billingAddress',
        )
        .populate('projectId', 'projectCode title location')
        .populate('quotationId', 'quotationCode title grandTotal')
        .sort(pagination.sort)
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      this.agreementModel.countDocuments(filter),
      this.agreementModel.countDocuments({ isArchived: { $ne: true } }),
      this.agreementModel.countDocuments({
        isArchived: { $ne: true },
        status: AgreementStatus.DRAFT,
      }),
      this.agreementModel.countDocuments({
        isArchived: { $ne: true },
        status: {
          $in: [
            AgreementStatus.UNDER_REVIEW,
            AgreementStatus.SENT_TO_CUSTOMER,
            AgreementStatus.AWAITING_SIGNATURE,
          ],
        },
      }),
      this.agreementModel.countDocuments({
        isArchived: { $ne: true },
        status: { $in: [AgreementStatus.ACTIVE, AgreementStatus.SIGNED] },
      }),
      this.agreementModel.countDocuments({
        isArchived: { $ne: true },
        status: { $in: [AgreementStatus.ACTIVE, AgreementStatus.SIGNED] },
        endDate: { $gte: now, $lte: next30Days },
      }),
      this.agreementModel.countDocuments({
        isArchived: { $ne: true },
        status: AgreementStatus.COMPLETED,
      }),
    ]);

    return {
      ...formatNestPaginated(items, total, pagination.page, pagination.limit),
      stats: {
        total: totalActiveCount,
        draft: draftCount,
        sentForApproval: sentApprovalCount,
        active: activeCount,
        expiring: expiringCount,
        completed: completedCount,
      },
    };
  }

  async findAgreementById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel
      .findById(id)
      .populate(
        'customerId',
        'customerCode name companyName primaryMobile email gstNumber billingAddress',
      )
      .populate('projectId', 'projectCode title location')
      .populate('quotationId', 'quotationCode title grandTotal')
      .lean();
    if (!agreement) throw new NotFoundException('Agreement not found');
    return agreement;
  }

  async updateAgreement(
    id: string,
    dto: Record<string, any>,
    actorId: string,
    actorRole: string,
    actorName = 'Staff',
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel.findById(id);
    if (!agreement) throw new NotFoundException('Agreement not found');

    if (
      dto.status === AgreementStatus.APPROVED &&
      !APPROVAL_ALLOWED_ROLES.has(actorRole)
    ) {
      throw new ForbiddenException(
        'Only Admin, Super Admin, or Manager can approve agreements',
      );
    }

    if (dto.customerId && Types.ObjectId.isValid(dto.customerId)) {
      const cust = await this.customerModel.findById(dto.customerId).lean();
      if (!cust) throw new NotFoundException('Customer not found');
      agreement.customerId = cust._id;
      agreement.isManual = false;
    } else if (dto.manualCustomer?.name) {
      agreement.manualCustomer = dto.manualCustomer;
      if (dto.clearLinkedCustomer) {
        agreement.customerId = undefined;
        agreement.isManual = true;
      }
    }

    if (dto.projectId !== undefined) {
      if (dto.projectId && Types.ObjectId.isValid(dto.projectId)) {
        agreement.projectId = new Types.ObjectId(dto.projectId);
      } else if (!dto.projectId) {
        agreement.projectId = undefined;
      }
    }

    if (dto.quotationId !== undefined) {
      if (dto.quotationId && Types.ObjectId.isValid(dto.quotationId)) {
        agreement.quotationId = new Types.ObjectId(dto.quotationId);
      } else if (!dto.quotationId) {
        agreement.quotationId = undefined;
      }
    }

    if (dto.agreementType !== undefined) agreement.agreementType = dto.agreementType;
    if (dto.templateKey !== undefined) agreement.templateKey = dto.templateKey;
    if (dto.isManual !== undefined) agreement.isManual = Boolean(dto.isManual);
    if (dto.title !== undefined) agreement.title = String(dto.title).trim();
    if (dto.agreementDate !== undefined) {
      agreement.agreementDate = dto.agreementDate
        ? new Date(dto.agreementDate)
        : undefined;
    }
    if (dto.startDate !== undefined) {
      agreement.startDate = dto.startDate ? new Date(dto.startDate) : undefined;
    }
    if (dto.endDate !== undefined) {
      agreement.endDate = dto.endDate ? new Date(dto.endDate) : undefined;
    }
    if (dto.installationAddress !== undefined) {
      agreement.installationAddress = dto.installationAddress?.trim();
    }
    if (dto.projectDescription !== undefined) {
      agreement.projectDescription = dto.projectDescription?.trim();
    }
    if (dto.scopeOfWork !== undefined) agreement.scopeOfWork = dto.scopeOfWork?.trim();
    if (dto.warrantyPeriod !== undefined) {
      agreement.warrantyPeriod = dto.warrantyPeriod?.trim();
    }
    if (dto.specialNotes !== undefined) agreement.specialNotes = dto.specialNotes?.trim();

    if (dto.cctvSpecs !== undefined) {
      agreement.cctvSpecs = this.normalizeCctvSpecs(dto.cctvSpecs);
    }
    if (dto.liftSpecs !== undefined) agreement.liftSpecs = dto.liftSpecs;
    if (dto.electricalSpecs !== undefined) {
      agreement.electricalSpecs = dto.electricalSpecs;
    }
    if (dto.templateSnapshot !== undefined) {
      agreement.templateSnapshot = dto.templateSnapshot;
    }

    if (
      dto.items !== undefined ||
      dto.supplyType !== undefined ||
      dto.taxInclusive !== undefined ||
      dto.contractValue !== undefined ||
      dto.advanceAmount !== undefined
    ) {
      const financials = computeAgreementFinancials({
        items: dto.items !== undefined ? dto.items : agreement.items,
        supplyType: dto.supplyType ?? agreement.supplyType,
        taxInclusive:
          dto.taxInclusive !== undefined ? dto.taxInclusive : agreement.taxInclusive,
        contractValue:
          dto.contractValue !== undefined
            ? dto.contractValue
            : agreement.contractValue,
        advanceAmount:
          dto.advanceAmount !== undefined
            ? dto.advanceAmount
            : agreement.advanceAmount,
      });

      agreement.items = financials.items;
      agreement.supplyType = financials.supplyType;
      agreement.taxInclusive = financials.taxInclusive;
      agreement.subtotal = financials.subtotal;
      agreement.totalDiscount = financials.totalDiscount;
      agreement.taxableAmount = financials.taxableAmount;
      agreement.cgstAmount = financials.cgstAmount;
      agreement.sgstAmount = financials.sgstAmount;
      agreement.igstAmount = financials.igstAmount;
      agreement.totalTax = financials.totalTax;
      agreement.contractValue = financials.contractValue;
      agreement.advanceAmount = financials.advanceAmount;
      agreement.balanceAmount = financials.balanceAmount;
    }

    if (Array.isArray(dto.paymentSchedule)) {
      agreement.paymentSchedule = dto.paymentSchedule
        .filter((m: any) => m.label && String(m.label).trim())
        .map((m: any) => ({
          label: String(m.label).trim(),
          percentage: Number(m.percentage) || 0,
          amount:
            Number(m.amount) > 0
              ? roundCurrency(Number(m.amount))
              : roundCurrency(
                  (agreement.contractValue * (Number(m.percentage) || 0)) / 100,
                ),
          dueDate: m.dueDate ? new Date(m.dueDate) : undefined,
          status: m.status === 'PAID' ? 'PAID' : 'PENDING',
          notes: m.notes?.trim(),
        }));
    }

    if (dto.paymentTerms !== undefined) agreement.paymentTerms = dto.paymentTerms?.trim();
    if (dto.advanceTerms !== undefined) agreement.advanceTerms = dto.advanceTerms?.trim();
    if (dto.milestoneTerms !== undefined) {
      agreement.milestoneTerms = dto.milestoneTerms?.trim();
    }
    if (dto.warrantyConditions !== undefined) {
      agreement.warrantyConditions = dto.warrantyConditions?.trim();
    }
    if (dto.amcConditions !== undefined) agreement.amcConditions = dto.amcConditions?.trim();
    if (dto.termsAndConditions !== undefined) {
      agreement.termsAndConditions = dto.termsAndConditions?.trim();
    }

    if (dto.customerSignatureName !== undefined) {
      agreement.customerSignatureName = dto.customerSignatureName?.trim();
      agreement.customerSignedAt = dto.customerSignatureName?.trim()
        ? agreement.customerSignedAt || new Date()
        : undefined;
    }
    if (dto.customerDesignation !== undefined) {
      agreement.customerDesignation = dto.customerDesignation?.trim();
    }
    if (
      dto.customerSignatureMode === 'MANUAL_PRINT' ||
      dto.customerSignatureMode === 'IMAGE_UPLOAD'
    ) {
      agreement.customerSignatureMode = dto.customerSignatureMode;
    }

    if (dto.companySignatoryName !== undefined) {
      agreement.companySignatoryName = dto.companySignatoryName?.trim();
      agreement.companySignedAt = dto.companySignatoryName?.trim()
        ? agreement.companySignedAt || new Date()
        : undefined;
    }
    if (dto.companyDesignation !== undefined) {
      agreement.companyDesignation = dto.companyDesignation?.trim();
    }

    if (dto.status !== undefined) {
      agreement.status = dto.status;
      if (dto.status === AgreementStatus.ARCHIVED) {
        agreement.isArchived = true;
        agreement.archivedAt = new Date();
      } else {
        agreement.isArchived = false;
      }
    }

    agreement.lastModifiedBy = new Types.ObjectId(actorId);
    agreement.activityLogs = [
      ...(agreement.activityLogs || []),
      {
        event: 'AGREEMENT_UPDATED',
        summary: 'Agreement details updated',
        actorName,
        actorRole,
        at: new Date(),
      },
    ];

    await agreement.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_UPDATED',
      entityType: 'Agreement',
      entityId: agreement._id.toString(),
      afterState: {
        status: agreement.status,
        contractValue: agreement.contractValue,
      },
    });

    return this.findAgreementById(id);
  }

  async issueAgreement(
    id: string,
    issueDateStr: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel.findById(id);
    if (!agreement) throw new NotFoundException('Agreement not found');

    const issueDate = issueDateStr ? new Date(issueDateStr) : new Date();
    if (agreement.isDraft) {
      const seq = await this.counterService.nextMonthlyDocumentNumber(
        DocumentTypeCode.AGR,
        issueDate,
      );
      agreement.agreementCode = seq.documentNumber;
      agreement.isDraft = false;
      agreement.issuedAt = issueDate;
    }

    if (agreement.customerSignatureName && agreement.companySignatoryName) {
      agreement.status = AgreementStatus.SIGNED;
    } else if (agreement.status === AgreementStatus.DRAFT) {
      agreement.status = AgreementStatus.ACTIVE;
    }

    await this.captureAndStoreAgreementSnapshot(agreement);
    agreement.activityLogs = [
      ...(agreement.activityLogs || []),
      {
        event: 'AGREEMENT_ISSUED',
        summary: `Agreement issued with official number ${agreement.agreementCode}`,
        actorName: 'Authorized Staff',
        actorRole,
        at: new Date(),
      },
    ];
    await agreement.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_ISSUED',
      entityType: 'Agreement',
      entityId: agreement._id.toString(),
      afterState: {
        agreementCode: agreement.agreementCode,
        status: agreement.status,
      },
    });

    return this.findAgreementById(id);
  }

  async transitionWorkflow(
    id: string,
    dto: {
      action: string;
      note?: string;
      customerSignatureName?: string;
      companySignatoryName?: string;
    },
    actorId: string,
    actorRole: string,
    actorName = 'Staff',
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel.findById(id);
    if (!agreement) throw new NotFoundException('Agreement not found');

    const actionMap: Record<string, AgreementStatus> = {
      SUBMIT_FOR_REVIEW: AgreementStatus.UNDER_REVIEW,
      APPROVE: AgreementStatus.APPROVED,
      SEND_TO_CUSTOMER: AgreementStatus.SENT_TO_CUSTOMER,
      REQUEST_SIGNATURE: AgreementStatus.AWAITING_SIGNATURE,
      MARK_SIGNED: AgreementStatus.SIGNED,
      ACTIVATE: AgreementStatus.ACTIVE,
      MARK_COMPLETED: AgreementStatus.COMPLETED,
      TERMINATE: AgreementStatus.TERMINATED,
      CANCEL: AgreementStatus.CANCELLED,
      ARCHIVE: AgreementStatus.ARCHIVED,
      REOPEN_DRAFT: AgreementStatus.DRAFT,
    };

    const nextStatus = actionMap[dto.action];
    if (!nextStatus) {
      throw new BadRequestException(`Unsupported workflow action: ${dto.action}`);
    }

    if (dto.action === 'APPROVE' && !APPROVAL_ALLOWED_ROLES.has(actorRole)) {
      throw new ForbiddenException(
        'Only Admin, Super Admin, or Manager can approve agreements',
      );
    }

    if (
      (dto.action === 'APPROVE' ||
        dto.action === 'SEND_TO_CUSTOMER' ||
        dto.action === 'ACTIVATE' ||
        dto.action === 'MARK_SIGNED') &&
      agreement.isDraft
    ) {
      const seq = await this.counterService.nextMonthlyDocumentNumber(
        DocumentTypeCode.AGR,
        new Date(),
      );
      agreement.agreementCode = seq.documentNumber;
      agreement.isDraft = false;
      agreement.issuedAt = new Date();
    }

    if (dto.customerSignatureName?.trim()) {
      agreement.customerSignatureName = dto.customerSignatureName.trim();
      agreement.customerSignedAt = new Date();
    }
    if (dto.companySignatoryName?.trim()) {
      agreement.companySignatoryName = dto.companySignatoryName.trim();
      agreement.companySignedAt = new Date();
    }

    agreement.status = nextStatus;
    agreement.isArchived = nextStatus === AgreementStatus.ARCHIVED;
    if (agreement.isArchived) agreement.archivedAt = new Date();

    agreement.approvals = [
      ...(agreement.approvals || []),
      {
        action: dto.action,
        actorUserId: new Types.ObjectId(actorId),
        actorName,
        actorRole,
        note: dto.note?.trim() || '',
        at: new Date(),
      },
    ];
    agreement.activityLogs = [
      ...(agreement.activityLogs || []),
      {
        event: dto.action,
        summary: `Workflow moved to ${nextStatus}${dto.note ? `: ${dto.note}` : ''}`,
        actorName,
        actorRole,
        at: new Date(),
      },
    ];
    agreement.lastModifiedBy = new Types.ObjectId(actorId);
    await agreement.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: `AGREEMENT_WORKFLOW_${dto.action}`,
      entityType: 'Agreement',
      entityId: agreement._id.toString(),
      afterState: { status: nextStatus, note: dto.note },
    });

    return this.findAgreementById(id);
  }

  async duplicateAgreement(
    id: string,
    actorId: string,
    actorRole: string,
    actorName = 'Staff',
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const source = await this.agreementModel.findById(id).lean();
    if (!source) throw new NotFoundException('Agreement not found');

    const draftCode = this.counterService.createDraftReference(DocumentTypeCode.AGR);
    const cloned = await this.agreementModel.create({
      agreementCode: draftCode,
      isDraft: true,
      isManual: source.isManual,
      agreementType: source.agreementType,
      title: `${source.title} (Copy)`,
      customerId: source.customerId,
      manualCustomer: source.manualCustomer,
      projectId: source.projectId,
      quotationId: source.quotationId,
      templateKey: source.templateKey,
      agreementDate: new Date(),
      startDate: new Date(),
      endDate: source.endDate,
      installationAddress: source.installationAddress,
      projectDescription: source.projectDescription,
      scopeOfWork: source.scopeOfWork,
      warrantyPeriod: source.warrantyPeriod,
      specialNotes: source.specialNotes,
      items: source.items || [],
      supplyType: source.supplyType,
      taxInclusive: source.taxInclusive,
      subtotal: source.subtotal,
      totalDiscount: source.totalDiscount,
      taxableAmount: source.taxableAmount,
      cgstAmount: source.cgstAmount,
      sgstAmount: source.sgstAmount,
      igstAmount: source.igstAmount,
      totalTax: source.totalTax,
      contractValue: source.contractValue,
      advanceAmount: source.advanceAmount,
      balanceAmount: source.balanceAmount,
      paymentSchedule: (source.paymentSchedule || []).map((m) => ({
        ...m,
        status: 'PENDING',
      })),
      cctvSpecs: source.cctvSpecs,
      liftSpecs: source.liftSpecs,
      electricalSpecs: source.electricalSpecs,
      templateSnapshot: source.templateSnapshot,
      paymentTerms: source.paymentTerms,
      advanceTerms: source.advanceTerms,
      milestoneTerms: source.milestoneTerms,
      warrantyConditions: source.warrantyConditions,
      amcConditions: source.amcConditions,
      termsAndConditions: source.termsAndConditions,
      customerSignatureMode: 'MANUAL_PRINT',
      companySignatoryName: source.companySignatoryName,
      companyDesignation: source.companyDesignation,
      status: AgreementStatus.DRAFT,
      isArchived: false,
      currentVersion: 1,
      versions: [],
      approvals: [],
      activityLogs: [
        {
          event: 'AGREEMENT_DUPLICATED',
          summary: `Duplicated from ${source.agreementCode}`,
          actorName,
          actorRole,
          at: new Date(),
        },
      ],
      createdBy: new Types.ObjectId(actorId),
      lastModifiedBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_DUPLICATED',
      entityType: 'Agreement',
      entityId: cloned._id.toString(),
      afterState: { sourceCode: source.agreementCode, newCode: draftCode },
    });

    return this.findAgreementById(cloned._id.toString());
  }

  async deleteAgreement(id: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel.findById(id);
    if (!agreement) throw new NotFoundException('Agreement not found');

    const protectedStatuses = new Set<AgreementStatus>([
      AgreementStatus.ACTIVE,
      AgreementStatus.SIGNED,
      AgreementStatus.COMPLETED,
    ]);
    if (
      protectedStatuses.has(agreement.status) &&
      actorRole !== UserRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException(
        'Active, signed, or completed agreements can only be archived or deleted by Super Admin',
      );
    }

    await this.agreementModel.deleteOne({ _id: agreement._id });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_DELETED',
      entityType: 'Agreement',
      entityId: id,
      afterState: { agreementCode: agreement.agreementCode },
    });

    return { deleted: true, id };
  }

  async uploadCustomerSignature(
    id: string,
    file: Express.Multer.File,
    meta: { customerSignatureName?: string; customerDesignation?: string },
    actorId: string,
    actorRole: string,
    actorName = 'Staff',
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel.findById(id);
    if (!agreement) throw new NotFoundException('Agreement not found');
    if (!file) throw new BadRequestException('Signature image file required');
    if (!['image/png', 'image/jpeg'].includes(file.mimetype)) {
      throw new BadRequestException('Customer signature must be a PNG or JPEG image');
    }

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-operations-media',
      folder: `agreements/${id}/signatures`,
      allowedMimes: ['image/png', 'image/jpeg'],
      encrypt: false,
    });

    agreement.customerSignatureStorageKey = stored.storageKey;
    agreement.customerSignatureMode = 'IMAGE_UPLOAD';
    if (meta.customerSignatureName?.trim()) {
      agreement.customerSignatureName = meta.customerSignatureName.trim();
    }
    if (meta.customerDesignation?.trim()) {
      agreement.customerDesignation = meta.customerDesignation.trim();
    }
    agreement.customerSignedAt = new Date();
    agreement.lastModifiedBy = new Types.ObjectId(actorId);
    agreement.activityLogs = [
      ...(agreement.activityLogs || []),
      {
        event: 'CUSTOMER_SIGNATURE_UPLOADED',
        summary: 'Uploaded customer signature image (non-cryptographic)',
        actorName,
        actorRole,
        at: new Date(),
      },
    ];
    await agreement.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_CUSTOMER_SIGNATURE_UPLOADED',
      entityType: 'Agreement',
      entityId: id,
      afterState: { mode: 'IMAGE_UPLOAD' },
    });

    return this.findAgreementById(id);
  }

  async getCustomerSignatureBuffer(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Agreement not found');
    }
    const agreement = await this.agreementModel.findById(id).lean();
    if (!agreement || !agreement.customerSignatureStorageKey) {
      throw new NotFoundException('No customer signature image uploaded');
    }
    const buffer = await this.uploadsService.readFileBuffer(
      'lcw-operations-media',
      agreement.customerSignatureStorageKey,
      false,
    );
    const mimeType = agreement.customerSignatureStorageKey
      .toLowerCase()
      .endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';
    return { buffer, mimeType };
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
    const agreement = await this.agreementModel.findById(id);
    if (!agreement) throw new NotFoundException('Agreement not found');
    if (!file) throw new BadRequestException('PDF file required');

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-operations-media',
      folder: `agreements/${id}/versions`,
      allowedMimes: ['application/pdf'],
      encrypt: false,
    });

    const nextVersion = agreement.versions.length + 1;
    agreement.versions.push({
      version: nextVersion,
      fileName: file.originalname || `${agreement.agreementCode}-v${nextVersion}.pdf`,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      uploadedBy: new Types.ObjectId(actorId),
      uploadedAt: new Date(),
      note: note?.trim(),
    });
    agreement.currentVersion = nextVersion;
    agreement.lastModifiedBy = new Types.ObjectId(actorId);
    await agreement.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AGREEMENT_PDF_UPLOADED',
      entityType: 'Agreement',
      entityId: agreement._id.toString(),
      afterState: { version: nextVersion },
    });

    return this.findAgreementById(id);
  }

  // ───────────────────────────────────────────────────────────────
  // PDF GENERATION & LIVE DRAFT PREVIEW
  // ───────────────────────────────────────────────────────────────

  private async captureAndStoreAgreementSnapshot(agreement: AgreementDocument) {
    const buffer = await this.renderPdfBufferFromRecord(agreement._id.toString());
    const stored = await this.uploadsService.storeFile(
      {
        buffer,
        originalname: `${agreement.agreementCode}.pdf`,
        mimetype: 'application/pdf',
        size: buffer.length,
      } as Express.Multer.File,
      {
        bucket: 'lcw-operations-media',
        folder: `agreements/${agreement._id.toString()}/snapshots`,
        allowedMimes: ['application/pdf'],
        encrypt: false,
      },
    );
    agreement.pdfSnapshotStorageKey = stored.storageKey;
  }

  private async renderPdfBufferFromRecord(id: string): Promise<Buffer> {
    const agreement: any = await this.findAgreementById(id);
    const linkedCust =
      agreement.customerId && typeof agreement.customerId === 'object'
        ? agreement.customerId
        : undefined;
    const manualCust = agreement.manualCustomer;

    const payload: AgreementPdfRenderInput = {
      agreementCode: agreement.agreementCode,
      isDraft: agreement.isDraft,
      isManual: agreement.isManual,
      agreementType: agreement.agreementType,
      title: agreement.title,
      status: agreement.status,
      agreementDate: agreement.agreementDate,
      startDate: agreement.startDate,
      endDate: agreement.endDate,
      installationAddress:
        agreement.installationAddress || manualCust?.installationAddress,
      projectDescription: agreement.projectDescription,
      scopeOfWork: agreement.scopeOfWork,
      warrantyPeriod: agreement.warrantyPeriod,
      specialNotes: agreement.specialNotes,
      customer: {
        name: linkedCust?.name || manualCust?.name || 'Customer',
        companyName: linkedCust?.companyName || manualCust?.companyName,
        customerCode: linkedCust?.customerCode,
        mobile: linkedCust?.primaryMobile || manualCust?.mobile,
        email: linkedCust?.email || manualCust?.email,
        gstNumber: linkedCust?.gstNumber || manualCust?.gstNumber,
        billingAddress: linkedCust?.billingAddress || manualCust?.billingAddress,
      },
      project:
        agreement.projectId && typeof agreement.projectId === 'object'
          ? {
              projectCode: agreement.projectId.projectCode,
              title: agreement.projectId.title,
              location: agreement.projectId.location,
            }
          : undefined,
      quotationCode:
        agreement.quotationId && typeof agreement.quotationId === 'object'
          ? agreement.quotationId.quotationCode
          : undefined,
      items: agreement.items,
      supplyType: agreement.supplyType,
      taxInclusive: agreement.taxInclusive,
      subtotal: agreement.subtotal,
      totalDiscount: agreement.totalDiscount,
      taxableAmount: agreement.taxableAmount,
      cgstAmount: agreement.cgstAmount,
      sgstAmount: agreement.sgstAmount,
      igstAmount: agreement.igstAmount,
      totalTax: agreement.totalTax,
      contractValue: agreement.contractValue || 0,
      advanceAmount: agreement.advanceAmount || 0,
      balanceAmount: agreement.balanceAmount || 0,
      paymentSchedule: agreement.paymentSchedule,
      cctvSpecs: agreement.cctvSpecs,
      liftSpecs: agreement.liftSpecs,
      electricalSpecs: agreement.electricalSpecs,
      templateSnapshot: agreement.templateSnapshot as {
        title?: string;
        subtitle?: string;
        footerText?: string;
        companyLogoStorageKey?: string;
        companyDetailsOverride?: Record<string, string>;
        sections?: AgreementPdfSectionInput[];
      },
      paymentTerms: agreement.paymentTerms,
      advanceTerms: agreement.advanceTerms,
      milestoneTerms: agreement.milestoneTerms,
      warrantyConditions: agreement.warrantyConditions,
      amcConditions: agreement.amcConditions,
      termsAndConditions: agreement.termsAndConditions,
      customerSignatureName: agreement.customerSignatureName,
      customerDesignation: agreement.customerDesignation,
      customerSignedAt: agreement.customerSignedAt,
      customerSignatureStorageKey: agreement.customerSignatureStorageKey,
      customerSignatureMode: agreement.customerSignatureMode,
      customerVerificationMethod: agreement.customerVerificationMethod,
      companySignatoryName: agreement.companySignatoryName,
      companyDesignation: agreement.companyDesignation,
      companySignedAt: agreement.companySignedAt,
    };

    return this.agreementPdfService.generateAgreementPdf(payload);
  }

  async generateAgreementPdfBuffer(id: string): Promise<{
    filename: string;
    buffer: Buffer;
  }> {
    const agreement = await this.findAgreementById(id);
    const buffer = await this.renderPdfBufferFromRecord(id);
    return {
      filename: `${agreement.agreementCode}.pdf`,
      buffer,
    };
  }

  async renderPreviewAgreementPdf(dto: Record<string, any>): Promise<Buffer> {
    let linkedCust: any;
    if (dto.customerId && Types.ObjectId.isValid(dto.customerId)) {
      linkedCust = await this.customerModel.findById(dto.customerId).lean();
    }

    const templateSnapshot = await this.resolveTemplateSnapshot(
      dto.agreementType || AgreementType.ELEVATOR_INSTALLATION,
      dto.templateKey,
      dto.templateSnapshot,
    );

    const financials = computeAgreementFinancials({
      items: dto.items,
      supplyType: dto.supplyType,
      taxInclusive: dto.taxInclusive,
      contractValue: dto.contractValue,
      advanceAmount: dto.advanceAmount,
    });

    const payload: AgreementPdfRenderInput = {
      agreementCode: dto.agreementCode || 'AGR-PREVIEW',
      isDraft: dto.isDraft ?? true,
      isManual: Boolean(dto.isManual || (!linkedCust && dto.manualCustomer)),
      agreementType: dto.agreementType || AgreementType.ELEVATOR_INSTALLATION,
      title: dto.title || templateSnapshot.title || 'Service Agreement Preview',
      status: dto.status || AgreementStatus.DRAFT,
      agreementDate: dto.agreementDate || new Date(),
      startDate: dto.startDate || new Date(),
      endDate: dto.endDate,
      installationAddress:
        dto.installationAddress || dto.manualCustomer?.installationAddress,
      projectDescription: dto.projectDescription,
      scopeOfWork: dto.scopeOfWork,
      warrantyPeriod: dto.warrantyPeriod,
      specialNotes: dto.specialNotes,
      customer: {
        name:
          linkedCust?.name ||
          dto.createCustomer?.name ||
          dto.manualCustomer?.name ||
          'Customer Name',
        companyName:
          linkedCust?.companyName ||
          dto.createCustomer?.companyName ||
          dto.manualCustomer?.companyName,
        customerCode: linkedCust?.customerCode,
        mobile:
          linkedCust?.primaryMobile ||
          dto.createCustomer?.primaryMobile ||
          dto.manualCustomer?.mobile,
        email:
          linkedCust?.email ||
          dto.createCustomer?.email ||
          dto.manualCustomer?.email,
        gstNumber:
          linkedCust?.gstNumber ||
          dto.createCustomer?.gstNumber ||
          dto.manualCustomer?.gstNumber,
        billingAddress:
          linkedCust?.billingAddress ||
          dto.createCustomer?.billingAddress ||
          dto.manualCustomer?.billingAddress,
      },
      items: financials.items,
      supplyType: financials.supplyType,
      taxInclusive: financials.taxInclusive,
      subtotal: financials.subtotal,
      totalDiscount: financials.totalDiscount,
      taxableAmount: financials.taxableAmount,
      cgstAmount: financials.cgstAmount,
      sgstAmount: financials.sgstAmount,
      igstAmount: financials.igstAmount,
      totalTax: financials.totalTax,
      contractValue: financials.contractValue,
      advanceAmount: financials.advanceAmount,
      balanceAmount: financials.balanceAmount,
      paymentSchedule: dto.paymentSchedule,
      cctvSpecs: this.normalizeCctvSpecs(dto.cctvSpecs),
      liftSpecs: dto.liftSpecs,
      electricalSpecs: dto.electricalSpecs,
      templateSnapshot: templateSnapshot as {
        title?: string;
        subtitle?: string;
        footerText?: string;
        companyLogoStorageKey?: string;
        companyDetailsOverride?: Record<string, string>;
        sections?: AgreementPdfSectionInput[];
      },
      paymentTerms: dto.paymentTerms || templateSnapshot.defaultPaymentTerms,
      advanceTerms: dto.advanceTerms,
      milestoneTerms: dto.milestoneTerms,
      warrantyConditions:
        dto.warrantyConditions || templateSnapshot.defaultWarrantyConditions,
      amcConditions: dto.amcConditions || templateSnapshot.defaultAmcConditions,
      termsAndConditions: dto.termsAndConditions,
      customerSignatureName: dto.customerSignatureName,
      customerDesignation: dto.customerDesignation,
      customerSignatureMode:
        dto.customerSignatureMode === 'IMAGE_UPLOAD'
          ? 'IMAGE_UPLOAD'
          : 'MANUAL_PRINT',
      companySignatoryName: dto.companySignatoryName,
      companyDesignation: dto.companyDesignation,
    };

    return this.agreementPdfService.generateAgreementPdf(payload);
  }

  // ───────────────────────────────────────────────────────────────
  // GENERAL DOCUMENT REPOSITORY (PRESERVED)
  // ───────────────────────────────────────────────────────────────

  async listDocuments(query: {
    customerId?: string;
    projectId?: string;
    category?: DocumentCategory;
    search?: string;
    page?: number | string;
    limit?: number | string;
    sortBy?: string;
    sortOrder?: string;
  }) {
    const filter: FilterQuery<DocumentRecordDocument> = {};
    if (query.category) filter.category = query.category;
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    const rx = buildSearchRegex(query.search);
    if (rx) {
      filter.$or = [{ title: rx }, { referenceCode: rx }];
    }

    const wantsPagination =
      query.page !== undefined ||
      query.limit !== undefined ||
      query.sortBy !== undefined ||
      query.sortOrder !== undefined;

    if (!wantsPagination) {
      return this.documentModel
        .find(filter)
        .populate('customerId', 'customerCode name')
        .populate('projectId', 'projectCode title')
        .sort({ updatedAt: -1 })
        .lean();
    }

    const pagination = resolveNestPagination(query as Record<string, unknown>, {
      defaultLimit: 10,
      defaultSortBy: 'updatedAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['updatedAt', 'createdAt', 'title', 'referenceCode', 'category'],
    });

    const [items, total] = await Promise.all([
      this.documentModel
        .find(filter)
        .populate('customerId', 'customerCode name')
        .populate('projectId', 'projectCode title')
        .sort(pagination.sort)
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      this.documentModel.countDocuments(filter),
    ]);

    return formatNestPaginated(items, total, pagination.page, pagination.limit);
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
    return this.documentModel
      .findById(id)
      .lean()
      .then((doc) => {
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

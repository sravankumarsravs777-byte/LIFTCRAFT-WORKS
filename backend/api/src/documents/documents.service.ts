import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  buildTemplateKey,
  BusinessDivision,
  computeDocumentPricing,
  DOCUMENT_STUDIO_CATALOG,
  DocumentGroup,
  formatCctvWorksContractNumber,
  formatElectricalWorksContractNumber,
  formatWorksContractNumber,
  getCatalogEntryByType,
  GstSupplyType,
  parsePaginationQuery,
  PdfTemplateType,
  QuotationItemType,
  resolveAllowedDivisionsForUser,
  resolveDefaultDocumentTemplate,
  UserRole,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import {
  applyDivisionFilter,
  assertDivisionAccess,
} from '../common/guards/department.util';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import { SettingsService } from '../settings/settings.service';
import {
  DocumentTemplate,
  DocumentTemplateDocument,
} from './schemas/document-template.schema';
import {
  StudioDocument,
  StudioDocumentEntity,
} from './schemas/studio-document.schema';

@Injectable()
export class DocumentsService {
  constructor(
    @InjectModel(DocumentTemplate.name)
    private readonly templateModel: Model<DocumentTemplateDocument>,
    @InjectModel(StudioDocument.name)
    private readonly studioDocModel: Model<StudioDocumentEntity>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    private readonly counters: CounterService,
    private readonly auditLogs: AuditLogsService,
    private readonly pdfService: LcwPdfService,
    private readonly settingsService: SettingsService,
  ) {}

  private hasPermission(user: AuthenticatedUser, perm: string): boolean {
    return (
      user.role === UserRole.SUPER_ADMIN ||
      user.permissions.includes('*') ||
      user.permissions.includes(perm)
    );
  }

  private hasAnyPermission(user: AuthenticatedUser, perms: string[]): boolean {
    return perms.some((p) => this.hasPermission(user, p));
  }

  getCatalog(user: AuthenticatedUser, group?: string) {
    const visible = DOCUMENT_STUDIO_CATALOG.filter((entry) => {
      if (group && entry.group !== group) return false;
      return this.hasPermission(user, entry.requiredReadPermission);
    });
    const countsByGroup: Record<string, number> = {};
    for (const grp of Object.values(DocumentGroup)) {
      countsByGroup[grp] = visible.filter((e) => e.group === grp).length;
    }
    return {
      totalCatalog: DOCUMENT_STUDIO_CATALOG.length,
      visibleCount: visible.length,
      countsByGroup,
      entries: visible,
    };
  }

  async resolveEffectiveTemplate(
    templateType: PdfTemplateType,
    division?: BusinessDivision,
  ) {
    const defaults = resolveDefaultDocumentTemplate(templateType, division);
    const keys = [
      buildTemplateKey(templateType, division),
      buildTemplateKey(templateType, undefined),
    ];
    for (const key of keys) {
      const custom = await this.templateModel.findOne({ templateKey: key }).lean();
      if (custom) {
        return {
          ...defaults,
          heading: custom.heading || defaults.heading,
          subheading: custom.subheading || defaults.subheading,
          defaultTerms: custom.defaultTerms?.length
            ? custom.defaultTerms
            : defaults.defaultTerms,
          optionalFields: (custom.optionalFields?.length
            ? custom.optionalFields
            : defaults.optionalFields) as typeof defaults.optionalFields,
          showBankDetails:
            typeof custom.showBankDetails === 'boolean'
              ? custom.showBankDetails
              : defaults.showBankDetails,
          showUpiQr:
            typeof custom.showUpiQr === 'boolean'
              ? custom.showUpiQr
              : defaults.showUpiQr,
          showSignature:
            typeof custom.showSignature === 'boolean'
              ? custom.showSignature
              : defaults.showSignature,
          showCustomerSignature:
            typeof custom.showCustomerSignature === 'boolean'
              ? custom.showCustomerSignature
              : defaults.showCustomerSignature,
          companyNameOverride: custom.companyNameOverride,
          companyAddressOverride: custom.companyAddressOverride,
          footerText: custom.footerText || defaults.footerText,
          version: Number(custom.version || defaults.version),
          isSystem: false,
        };
      }
    }
    return defaults;
  }

  async listTemplates(
    user: AuthenticatedUser,
    templateType?: PdfTemplateType,
    division?: BusinessDivision,
  ) {
    if (templateType) {
      const entry = getCatalogEntryByType(templateType);
      if (!entry) throw new NotFoundException('Unknown document template type');
      if (!this.hasPermission(user, entry.requiredReadPermission)) {
        throw new ForbiddenException('Insufficient permissions for this template');
      }
      return this.resolveEffectiveTemplate(templateType, division);
    }

    const customs = await this.templateModel.find({}).lean();
    const customMap = new Map<string, Record<string, unknown>>();
    for (const row of customs) {
      customMap.set(row.templateKey, row as unknown as Record<string, unknown>);
    }

    const templates = DOCUMENT_STUDIO_CATALOG.filter((entry) =>
      this.hasAnyPermission(user, [
        entry.requiredReadPermission,
        'templates.manage',
        'settings.payment.manage',
      ]),
    ).map((entry) => {
      const defaults = resolveDefaultDocumentTemplate(entry.templateType, division);
      const custom =
        customMap.get(buildTemplateKey(entry.templateType, division)) ||
        customMap.get(buildTemplateKey(entry.templateType, undefined));
      return custom ? { ...defaults, ...custom, isSystem: false } : defaults;
    });
    return { templates };
  }

  async upsertTemplate(
    user: AuthenticatedUser,
    body: Record<string, unknown>,
  ) {
    if (
      !this.hasAnyPermission(user, [
        'templates.manage',
        'settings.payment.manage',
      ])
    ) {
      throw new ForbiddenException(
        'Super Admin or template management permission required',
      );
    }
    const templateType = body.templateType as PdfTemplateType;
    const division = body.division as BusinessDivision | undefined;
    const entry = getCatalogEntryByType(templateType);
    if (!entry) throw new BadRequestException('Invalid templateType');
    if (typeof body.heading !== 'string' || body.heading.trim().length < 2) {
      throw new BadRequestException('Heading is required');
    }

    const templateKey = buildTemplateKey(templateType, division);
    const existing = await this.templateModel.findOne({ templateKey }).lean();
    const nextVersion = Number(existing?.version || 0) + 1;

    await this.templateModel.findOneAndUpdate(
      { templateKey },
      {
        $set: {
          templateKey,
          templateType,
          ...(division ? { division } : {}),
          heading: body.heading.trim(),
          subheading:
            typeof body.subheading === 'string' ? body.subheading.trim() : '',
          defaultTerms: Array.isArray(body.defaultTerms)
            ? body.defaultTerms.map((t) => String(t).trim()).filter(Boolean)
            : entry.defaultTerms,
          ...(Array.isArray(body.optionalFields)
            ? { optionalFields: body.optionalFields }
            : {}),
          ...(typeof body.showBankDetails === 'boolean'
            ? { showBankDetails: body.showBankDetails }
            : {}),
          ...(typeof body.showUpiQr === 'boolean'
            ? { showUpiQr: body.showUpiQr }
            : {}),
          ...(typeof body.showSignature === 'boolean'
            ? { showSignature: body.showSignature }
            : {}),
          ...(typeof body.showCustomerSignature === 'boolean'
            ? { showCustomerSignature: body.showCustomerSignature }
            : {}),
          ...(typeof body.companyNameOverride === 'string'
            ? { companyNameOverride: body.companyNameOverride.trim() }
            : {}),
          ...(typeof body.companyAddressOverride === 'string'
            ? { companyAddressOverride: body.companyAddressOverride.trim() }
            : {}),
          ...(typeof body.footerText === 'string'
            ? { footerText: body.footerText.trim() }
            : {}),
          version: nextVersion,
          updatedBy: new Types.ObjectId(user.userId),
        },
      },
      { upsert: true, new: true },
    );

    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'DOCUMENT_TEMPLATE_UPDATED',
      entityType: 'DocumentTemplate',
      entityId: templateKey,
      afterState: { version: nextVersion, templateType, division },
    });

    return this.resolveEffectiveTemplate(templateType, division);
  }

  async listDocuments(
    user: AuthenticatedUser,
    query: Record<string, string | undefined>,
  ) {
    const parsedPage = parsePaginationQuery(query, {
      limit: 15,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    if (!parsedPage.ok) throw new BadRequestException(parsedPage.error);
    const { page, limit, search, sortOrder } = parsedPage;
    const allowedSortFields = new Set(['createdAt', 'updatedAt', 'documentNumber', 'status']);
    const sortBy = allowedSortFields.has(parsedPage.sortBy)
      ? parsedPage.sortBy
      : 'createdAt';
    const skip = (page - 1) * limit;
    const filter: FilterQuery<StudioDocumentEntity> = {};
    if (query.group) filter.group = query.group;
    if (query.templateType) {
      const entry = getCatalogEntryByType(query.templateType);
      if (!entry) throw new BadRequestException('Unknown document template type');
      if (!this.hasPermission(user, entry.requiredReadPermission)) {
        throw new ForbiddenException('Insufficient permissions for this document type');
      }
      filter.templateType = query.templateType;
    } else {
      const allowedTypes = DOCUMENT_STUDIO_CATALOG.filter((e) =>
        this.hasPermission(user, e.requiredReadPermission),
      ).map((e) => e.templateType);
      if (allowedTypes.length === 0) {
        throw new ForbiddenException('No document permissions assigned');
      }
      if (allowedTypes.length < DOCUMENT_STUDIO_CATALOG.length) {
        filter.templateType = { $in: allowedTypes };
      }
    }
    if (query.status) filter.status = query.status;
    applyDivisionFilter(filter as Record<string, unknown>, user, query.division);
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { documentNumber: regex },
        { title: regex },
        { referenceCode: regex },
        { status: regex },
      ];
    }

    const sortDir = sortOrder === 'asc' ? 1 : -1;
    const [data, total] = await Promise.all([
      this.studioDocModel
        .find(filter)
        .sort({ [sortBy]: sortDir })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.studioDocModel.countDocuments(filter),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getDocument(user: AuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Document not found');
    const doc = await this.studioDocModel.findById(id).lean();
    if (!doc) throw new NotFoundException('Document not found');
    const entry = getCatalogEntryByType(doc.templateType);
    if (entry && !this.hasPermission(user, entry.requiredReadPermission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    assertDivisionAccess(user, doc.division);
    return doc;
  }

  async createDocument(user: AuthenticatedUser, body: Record<string, unknown>) {
    const templateType = body.templateType as PdfTemplateType;
    const entry = getCatalogEntryByType(templateType);
    if (!entry) throw new BadRequestException('Unknown document template type');
    if (!this.hasPermission(user, entry.requiredWritePermission)) {
      throw new ForbiddenException(
        `Missing write permission (${entry.requiredWritePermission})`,
      );
    }
    if (typeof body.title !== 'string' || body.title.trim().length < 2) {
      throw new BadRequestException('Document title is required');
    }

    const allowedDivs = resolveAllowedDivisionsForUser(user);
    const resolvedDivision =
      (body.division as BusinessDivision) ||
      allowedDivs?.[0] ||
      BusinessDivision.LIFTS_ELEVATORS;
    assertDivisionAccess(user, resolvedDivision);

    let partySnapshot =
      body.partySnapshot && typeof body.partySnapshot === 'object'
        ? { ...(body.partySnapshot as Record<string, unknown>) }
        : {};
    if (typeof body.customerId === 'string' && Types.ObjectId.isValid(body.customerId)) {
      const cust = await this.customerModel.findById(body.customerId).lean();
      if (cust) {
        partySnapshot = {
          name: cust.name,
          companyName: cust.companyName,
          code: cust.customerCode,
          phone: cust.primaryMobile,
          email: cust.email,
          billingAddress: cust.billingAddress,
          gstin: cust.gstNumber,
        };
      }
    }

    let projectSnapshot: Record<string, unknown> | undefined;
    if (typeof body.projectId === 'string' && Types.ObjectId.isValid(body.projectId)) {
      const proj = await this.projectModel.findById(body.projectId).lean();
      if (proj) {
        projectSnapshot = {
          projectCode: proj.projectCode,
          projectName: proj.title,
        };
      }
    }

    const rawItems = Array.isArray(body.items)
      ? (body.items as Array<Record<string, unknown>>)
      : [];
    const pricing = computeDocumentPricing({
      items: rawItems.map((it) => ({
        itemType:
          Object.values(QuotationItemType).includes(it.itemType as QuotationItemType)
            ? (it.itemType as QuotationItemType)
            : QuotationItemType.SERVICE,
        description: String(it.description || 'Item'),
        hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
        quantity: Number(it.quantity ?? 1) || 1,
        unit: typeof it.unit === 'string' ? it.unit : 'unit',
        unitPrice: Number(it.unitPrice ?? 0) || 0,
        discountPercent: Number(it.discountPercent ?? 0) || 0,
      })),
      discountPercent: Number(body.discountPercent ?? 0) || 0,
      gstRatePercent: entry.supportsTax ? Number(body.gstRatePercent ?? 18) || 0 : 0,
      supplyType:
        body.supplyType === GstSupplyType.INTER_STATE
          ? GstSupplyType.INTER_STATE
          : GstSupplyType.INTRA_STATE,
      otherCharges: Number(body.otherCharges ?? 0) || 0,
      applyRoundOff: body.applyRoundOff !== false,
    });

    const tpl = await this.resolveEffectiveTemplate(templateType, resolvedDivision);
    const now = new Date();
    let documentNumber: string;
    if (templateType === PdfTemplateType.AGREEMENT) {
      const year = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
      }).format(now);
      const deptKey =
        resolvedDivision === BusinessDivision.CCTV_SECURITY
          ? 'CCTV_WCA'
          : resolvedDivision === BusinessDivision.ELECTRICAL
            ? 'ELEC_WCA'
            : 'WCA';
      const rawCode = await this.counters.nextCode(`STUDIO_${deptKey}_${year}`, deptKey);
      const seq = Number(rawCode.split('-').pop() || '1') || 1;
      documentNumber =
        resolvedDivision === BusinessDivision.CCTV_SECURITY
          ? formatCctvWorksContractNumber(seq, now)
          : resolvedDivision === BusinessDivision.ELECTRICAL
            ? formatElectricalWorksContractNumber(seq, now)
            : formatWorksContractNumber(seq, now);
    } else {
      const seqRes = await this.counters.nextMonthlyDocumentNumber(String(entry.typeCode));
      documentNumber = seqRes.documentNumber;
    }
    const status = body.issueImmediately === true ? 'ISSUED' : 'DRAFT';

    const created = await this.studioDocModel.create({
      documentNumber,
      templateType,
      category: entry.category,
      typeCode: entry.typeCode,
      group: entry.group,
      division: resolvedDivision,
      title: body.title.trim(),
      referenceCode:
        typeof body.referenceCode === 'string' ? body.referenceCode.trim() : undefined,
      ...(typeof body.customerId === 'string' && Types.ObjectId.isValid(body.customerId)
        ? { customerId: new Types.ObjectId(body.customerId) }
        : {}),
      ...(typeof body.projectId === 'string' && Types.ObjectId.isValid(body.projectId)
        ? { projectId: new Types.ObjectId(body.projectId) }
        : {}),
      partySnapshot,
      ...(projectSnapshot ? { projectSnapshot } : {}),
      fieldValues:
        body.fieldValues && typeof body.fieldValues === 'object' ? body.fieldValues : {},
      ...(body.contractData && typeof body.contractData === 'object'
        ? { contractData: body.contractData }
        : {}),
      items: pricing.items,
      discountPercent: pricing.discountPercent,
      gstRatePercent: pricing.gstRatePercent,
      supplyType: pricing.supplyType,
      placeOfSupply:
        typeof body.placeOfSupply === 'string' ? body.placeOfSupply.trim() : undefined,
      otherCharges: pricing.otherCharges,
      applyRoundOff: body.applyRoundOff !== false,
      pricing,
      issueDate: body.issueDate ? new Date(String(body.issueDate)) : now,
      ...(body.dueDate ? { dueDate: new Date(String(body.dueDate)) } : {}),
      ...(body.validUntil ? { validUntil: new Date(String(body.validUntil)) } : {}),
      paymentTerms:
        typeof body.paymentTerms === 'string' ? body.paymentTerms.trim() : undefined,
      terms:
        Array.isArray(body.terms) && body.terms.length > 0
          ? body.terms.map((t) => String(t))
          : tpl.defaultTerms,
      internalNotes:
        typeof body.internalNotes === 'string'
          ? body.internalNotes.trim().slice(0, 2000)
          : undefined,
      status,
      revisionNumber: 1,
      history: [
        {
          action: status === 'ISSUED' ? 'CREATED_AND_ISSUED' : 'CREATED_DRAFT',
          actorId: user.userId,
          actorName: user.fullName,
          at: now,
        },
      ],
      createdBy: new Types.ObjectId(user.userId),
    });

    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'STUDIO_DOCUMENT_CREATED',
      entityType: 'StudioDocument',
      entityId: String(created._id),
      afterState: { documentNumber, templateType, division: resolvedDivision, status },
    });

    return created.toObject();
  }

  async updateDraft(
    user: AuthenticatedUser,
    id: string,
    body: Record<string, unknown>,
  ) {
    const existing = await this.getDocument(user, id);
    const entry = getCatalogEntryByType(existing.templateType);
    if (entry && !this.hasPermission(user, entry.requiredWritePermission)) {
      throw new ForbiddenException('Insufficient permissions to edit document');
    }
    if (existing.status !== 'DRAFT') {
      throw new BadRequestException(
        `Only DRAFT documents can be edited in place (status: ${existing.status}). Use Revise instead.`,
      );
    }

    const rawItems = Array.isArray(body.items)
      ? (body.items as Array<Record<string, unknown>>)
      : existing.items;
    const pricing = computeDocumentPricing({
      items: rawItems.map((it) => ({
        itemType:
          Object.values(QuotationItemType).includes(it.itemType as QuotationItemType)
            ? (it.itemType as QuotationItemType)
            : QuotationItemType.SERVICE,
        description: String(it.description || 'Item'),
        hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
        quantity: Number(it.quantity ?? 1) || 1,
        unit: typeof it.unit === 'string' ? it.unit : 'unit',
        unitPrice: Number(it.unitPrice ?? 0) || 0,
        discountPercent: Number(it.discountPercent ?? 0) || 0,
      })),
      discountPercent:
        body.discountPercent !== undefined
          ? Number(body.discountPercent) || 0
          : existing.discountPercent,
      gstRatePercent:
        entry && !entry.supportsTax
          ? 0
          : body.gstRatePercent !== undefined
            ? Number(body.gstRatePercent) || 0
            : existing.gstRatePercent,
      supplyType:
        (body.supplyType as GstSupplyType) || existing.supplyType || GstSupplyType.INTRA_STATE,
      otherCharges:
        body.otherCharges !== undefined
          ? Number(body.otherCharges) || 0
          : existing.otherCharges,
      applyRoundOff:
        body.applyRoundOff !== undefined
          ? body.applyRoundOff !== false
          : existing.applyRoundOff,
    });

    return this.studioDocModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            ...(typeof body.title === 'string' ? { title: body.title.trim() } : {}),
            ...(body.partySnapshot && typeof body.partySnapshot === 'object'
              ? { partySnapshot: body.partySnapshot }
              : {}),
            ...(body.fieldValues && typeof body.fieldValues === 'object'
              ? { fieldValues: body.fieldValues }
              : {}),
            ...(body.contractData && typeof body.contractData === 'object'
              ? { contractData: body.contractData }
              : {}),
            items: pricing.items,
            discountPercent: pricing.discountPercent,
            gstRatePercent: pricing.gstRatePercent,
            supplyType: pricing.supplyType,
            otherCharges: pricing.otherCharges,
            pricing,
            ...(Array.isArray(body.terms) ? { terms: body.terms.map((t) => String(t)) } : {}),
          },
          $push: {
            history: {
              action: 'EDITED_DRAFT',
              actorId: user.userId,
              actorName: user.fullName,
              at: new Date(),
            },
          },
        },
        { new: true },
      )
      .lean();
  }

  async duplicateDocument(user: AuthenticatedUser, id: string) {
    const src = await this.getDocument(user, id);
    const entry = getCatalogEntryByType(src.templateType);
    if (!entry || !this.hasPermission(user, entry.requiredWritePermission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const { documentNumber } = await this.counters.nextMonthlyDocumentNumber(
      String(entry.typeCode),
    );
    const { _id: _omit, history: _h, shareHistory: _s, ...rest } = src;
    return this.studioDocModel.create({
      ...rest,
      documentNumber,
      title: `${src.title} (Copy)`,
      status: 'DRAFT',
      revisionNumber: 1,
      duplicatedFromId: new Types.ObjectId(id),
      issueDate: new Date(),
      history: [
        {
          action: 'DUPLICATED_FROM',
          actorId: user.userId,
          actorName: user.fullName,
          sourceDocumentNumber: src.documentNumber,
          at: new Date(),
        },
      ],
      shareHistory: [],
      createdBy: new Types.ObjectId(user.userId),
    });
  }

  async reviseDocument(user: AuthenticatedUser, id: string) {
    const src = await this.getDocument(user, id);
    const entry = getCatalogEntryByType(src.templateType);
    if (!entry || !this.hasPermission(user, entry.requiredWritePermission)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const nextRev = Number(src.revisionNumber || 1) + 1;
    const baseNo = src.documentNumber.replace(/-REV\d+$/, '');
    const documentNumber = `${baseNo}-REV${nextRev}`;
    const { _id: _omit, history: _h, shareHistory: _s, ...rest } = src;
    return this.studioDocModel.create({
      ...rest,
      documentNumber,
      status: 'DRAFT',
      revisionNumber: nextRev,
      parentDocumentId: new Types.ObjectId(id),
      issueDate: new Date(),
      history: [
        {
          action: `CREATED_REVISION_${nextRev}`,
          actorId: user.userId,
          actorName: user.fullName,
          parentDocumentNumber: src.documentNumber,
          at: new Date(),
        },
      ],
      shareHistory: [],
      createdBy: new Types.ObjectId(user.userId),
    });
  }

  async approveDocument(user: AuthenticatedUser, id: string) {
    const src = await this.getDocument(user, id);
    const entry = getCatalogEntryByType(src.templateType);
    if (
      !entry ||
      !this.hasAnyPermission(user, [entry.requiredWritePermission, 'templates.manage'])
    ) {
      throw new ForbiddenException('Insufficient permissions to approve');
    }
    if (src.status === 'CANCELLED') {
      throw new BadRequestException('Cancelled document cannot be approved');
    }
    const now = new Date();
    const updated = await this.studioDocModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            status: 'APPROVED',
            approvedBy: new Types.ObjectId(user.userId),
            approvedByName: user.fullName,
            approvedAt: now,
          },
          $push: {
            history: {
              action: 'APPROVED',
              actorId: user.userId,
              actorName: user.fullName,
              at: now,
            },
          },
        },
        { new: true },
      )
      .lean();
    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'STUDIO_DOCUMENT_APPROVED',
      entityType: 'StudioDocument',
      entityId: id,
      afterState: { documentNumber: src.documentNumber },
    });
    return updated;
  }

  async cancelDocument(user: AuthenticatedUser, id: string, reason: string) {
    const src = await this.getDocument(user, id);
    const entry = getCatalogEntryByType(src.templateType);
    if (
      !entry ||
      !this.hasAnyPermission(user, [entry.requiredWritePermission, 'templates.manage'])
    ) {
      throw new ForbiddenException('Insufficient permissions to cancel');
    }
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException('Cancellation reason (min 3 chars) is required');
    }
    const now = new Date();
    const updated = await this.studioDocModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            status: 'CANCELLED',
            cancellationReason: reason.trim(),
            cancelledBy: new Types.ObjectId(user.userId),
            cancelledAt: now,
          },
          $push: {
            history: {
              action: 'CANCELLED',
              reason: reason.trim(),
              actorId: user.userId,
              actorName: user.fullName,
              at: now,
            },
          },
        },
        { new: true },
      )
      .lean();
    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'STUDIO_DOCUMENT_CANCELLED',
      entityType: 'StudioDocument',
      entityId: id,
      afterState: { documentNumber: src.documentNumber, reason: reason.trim() },
    });
    return updated;
  }

  async logShare(
    user: AuthenticatedUser,
    id: string,
    channel: string,
    recipient?: string,
  ) {
    const src = await this.getDocument(user, id);
    await this.studioDocModel.findByIdAndUpdate(id, {
      $push: {
        shareHistory: {
          channel,
          recipient,
          sharedBy: user.fullName,
          sharedAt: new Date(),
        },
      },
    });
    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'STUDIO_DOCUMENT_SHARED',
      entityType: 'StudioDocument',
      entityId: id,
      afterState: { documentNumber: src.documentNumber, channel, recipient },
    });
    const summaryText = `LIFTCRAFTWORKS ${src.title} (${src.documentNumber})`;
    return {
      logged: true,
      channel,
      whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(summaryText)}`,
      mailtoUrl: `mailto:${encodeURIComponent(recipient || '')}?subject=${encodeURIComponent(summaryText)}`,
    };
  }

  async previewPdfBuffer(
    user: AuthenticatedUser,
    body: Record<string, unknown>,
  ): Promise<Buffer> {
    const templateType =
      (body.templateType as PdfTemplateType) || PdfTemplateType.QUOTATION;
    const entry = getCatalogEntryByType(templateType);
    if (!entry) throw new BadRequestException('Unknown document template type');
    if (!this.hasPermission(user, entry.requiredReadPermission)) {
      throw new ForbiddenException('Insufficient permissions to preview this document type');
    }
    const resolvedDivision =
      typeof body.division === 'string'
        ? (body.division as BusinessDivision)
        : undefined;
    if (resolvedDivision) {
      assertDivisionAccess(user, resolvedDivision);
    }

    const tpl = await this.resolveEffectiveTemplate(templateType, resolvedDivision);
    const paymentSnapshot = await this.settingsService.capturePaymentSnapshot(
      templateType,
    );
    const rawItems = Array.isArray(body.items)
      ? (body.items as Array<Record<string, unknown>>)
      : [];
    const pricing = computeDocumentPricing({
      items: rawItems.map((it) => ({
        itemType: Object.values(QuotationItemType).includes(
          it.itemType as QuotationItemType,
        )
          ? (it.itemType as QuotationItemType)
          : QuotationItemType.SERVICE,
        description: String(it.description || 'Item'),
        hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
        quantity: Number(it.quantity ?? 1) || 1,
        unit: typeof it.unit === 'string' ? it.unit : 'unit',
        unitPrice: Number(it.unitPrice ?? 0) || 0,
        discountPercent: Number(it.discountPercent ?? 0) || 0,
      })),
      discountPercent: Number(body.discountPercent ?? 0) || 0,
      gstRatePercent: entry.supportsTax ? Number(body.gstRatePercent ?? 18) || 0 : 0,
      supplyType:
        body.supplyType === GstSupplyType.INTER_STATE
          ? GstSupplyType.INTER_STATE
          : GstSupplyType.INTRA_STATE,
      otherCharges: Number(body.otherCharges ?? 0) || 0,
      applyRoundOff: body.applyRoundOff !== false,
    });
    const rawFields =
      body.fieldValues && typeof body.fieldValues === 'object'
        ? (body.fieldValues as Record<string, unknown>)
        : {};

    return this.pdfService.generateDocumentPdf({
      templateType,
      documentTitle:
        typeof body.documentTitle === 'string' ? body.documentTitle : tpl.heading,
      documentBadge:
        typeof body.status === 'string' ? body.status : 'DRAFT',
      documentNumber: String(body.documentNumber || `${entry.idPrefix}-PREVIEW`),
      issueDate:
        typeof body.issueDate === 'string' ? body.issueDate : new Date(),
      dueDate: typeof body.dueDate === 'string' ? body.dueDate : undefined,
      validUntil: typeof body.validUntil === 'string' ? body.validUntil : undefined,
      customer: {
        name: String(body.customerName || body.partyName || 'Customer'),
        companyName:
          typeof body.companyName === 'string' ? body.companyName : undefined,
        customerCode:
          typeof body.customerCode === 'string' ? body.customerCode : undefined,
        billingAddress:
          typeof body.customerAddress === 'string' ? body.customerAddress : undefined,
        phone:
          typeof body.customerPhone === 'string' ? body.customerPhone : undefined,
        email:
          typeof body.customerEmail === 'string' ? body.customerEmail : undefined,
        gstin:
          typeof body.customerGstin === 'string' ? body.customerGstin : undefined,
      },
      project: {
        projectCode:
          typeof body.projectCode === 'string' ? body.projectCode : undefined,
        projectName:
          typeof body.projectName === 'string' ? body.projectName : undefined,
        projectLocation:
          typeof body.projectLocation === 'string' ? body.projectLocation : undefined,
        division: resolvedDivision,
        placeOfSupply:
          typeof body.placeOfSupply === 'string' ? body.placeOfSupply : undefined,
      },
      items: pricing.items.map((it) => ({
        itemType: it.itemType,
        description: it.description,
        hsnSac: it.hsnSac,
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitPrice,
        discountPercent: it.discountPercent,
        lineTotal: it.lineTotal,
      })),
      sections: [
        {
          title: 'Details & Configuration',
          rows: tpl.optionalFields
            .map((f) => ({
              label: f.label,
              value: String(rawFields[f.key] ?? ''),
            }))
            .filter((r) => r.value.trim() !== ''),
        },
      ],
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
      },
      terms: Array.isArray(body.terms)
        ? body.terms.map((t) => String(t)).filter(Boolean)
        : tpl.defaultTerms,
      showCustomerSignature: tpl.showCustomerSignature,
      contractData:
        body.contractData && typeof body.contractData === 'object'
          ? (body.contractData as Record<string, unknown>)
          : undefined,
      paymentSnapshot,
    });
  }

  async generatePdfBuffer(user: AuthenticatedUser, id: string): Promise<Buffer> {
    const doc = await this.getDocument(user, id);
    const tpl = await this.resolveEffectiveTemplate(doc.templateType, doc.division);
    const paymentSnapshot = await this.settingsService.capturePaymentSnapshot(
      doc.templateType,
    );
    const party = doc.partySnapshot || {};
    const proj = doc.projectSnapshot || {};
    const pricing = (doc.pricing || {}) as Record<string, unknown>;

    return this.pdfService.generateDocumentPdf({
      templateType: doc.templateType,
      documentTitle: tpl.heading,
      documentBadge: doc.status,
      documentNumber: doc.documentNumber,
      issueDate: doc.issueDate || new Date(),
      dueDate: doc.dueDate,
      validUntil: doc.validUntil,
      customer: {
        name: String(party.name || 'Customer'),
        companyName: typeof party.companyName === 'string' ? party.companyName : undefined,
        customerCode: typeof party.code === 'string' ? party.code : undefined,
        billingAddress:
          typeof party.billingAddress === 'string' ? party.billingAddress : undefined,
        phone: typeof party.phone === 'string' ? party.phone : undefined,
        email: typeof party.email === 'string' ? party.email : undefined,
        gstin: typeof party.gstin === 'string' ? party.gstin : undefined,
      },
      project: {
        projectCode: typeof proj.projectCode === 'string' ? proj.projectCode : undefined,
        projectName: typeof proj.projectName === 'string' ? proj.projectName : undefined,
        projectLocation:
          typeof proj.projectLocation === 'string' ? proj.projectLocation : undefined,
        division: doc.division,
        placeOfSupply: doc.placeOfSupply,
      },
      items: (doc.items || []).map((it) => ({
        itemType: String(it.itemType || 'SERVICE'),
        description: String(it.description || 'Item'),
        hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
        quantity: Number(it.quantity ?? 1),
        unit: typeof it.unit === 'string' ? it.unit : 'unit',
        unitPrice: Number(it.unitPrice ?? 0),
        discountPercent: Number(it.discountPercent ?? 0),
        lineTotal: Number(it.lineTotal ?? 0),
      })),
      sections: [
        {
          title: 'Details & Configuration',
          rows: tpl.optionalFields
            .map((f) => ({
              label: f.label,
              value: String(doc.fieldValues?.[f.key] ?? '-'),
            }))
            .filter((r) => r.value !== '-' && r.value.trim() !== ''),
        },
      ],
      financialSummary:
        typeof pricing.grandTotal === 'number'
          ? {
              subtotal: Number(pricing.subtotal || 0),
              discountPercent: Number(pricing.discountPercent || 0),
              discountAmount: Number(pricing.discountAmount || 0),
              taxableValue: Number(pricing.taxableValue || 0),
              supplyType: pricing.supplyType as GstSupplyType,
              gstRatePercent: Number(pricing.gstRatePercent || 0),
              cgstAmount: Number(pricing.cgstAmount || 0),
              sgstAmount: Number(pricing.sgstAmount || 0),
              igstAmount: Number(pricing.igstAmount || 0),
              otherCharges: Number(pricing.otherCharges || 0),
              roundOff: Number(pricing.roundOff || 0),
              grandTotal: Number(pricing.grandTotal || 0),
            }
          : undefined,
      terms: doc.terms?.length ? doc.terms : tpl.defaultTerms,
      showCustomerSignature: tpl.showCustomerSignature,
      contractData:
        doc.contractData && typeof doc.contractData === 'object'
          ? (doc.contractData as Record<string, unknown>)
          : undefined,
      paymentSnapshot,
    });
  }
}

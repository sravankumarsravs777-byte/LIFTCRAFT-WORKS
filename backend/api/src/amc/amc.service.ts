import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  AmcFrequency,
  AmcStatus,
  BusinessDivision,
  DocumentTypeCode,
  JobPriority,
  JobStatus,
  JobType,
  LCW_ID_PREFIXES,
  PdfTemplateType,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import {
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { Job, JobDocument } from '../jobs/job.schema';
import {
  ResolvedPdfPaymentSnapshot,
  SettingsService,
} from '../settings/settings.service';
import { Site, SiteDocument } from '../sites/site.schema';
import { UploadsService } from '../uploads/uploads.service';
import { AmcContract, AmcContractDocument } from './amc-contract.schema';

@Injectable()
export class AmcService {
  constructor(
    @InjectModel(AmcContract.name)
    private readonly amcModel: Model<AmcContractDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Site.name)
    private readonly siteModel: Model<SiteDocument>,
    @InjectModel(Job.name)
    private readonly jobModel: Model<JobDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
    private readonly settingsService: SettingsService,
    private readonly uploadsService: UploadsService,
    private readonly lcwPdfService: LcwPdfService,
  ) {}

  private addFrequencyMonths(base: Date, frequency: AmcFrequency): Date {
    const next = new Date(base);
    const months =
      frequency === AmcFrequency.MONTHLY
        ? 1
        : frequency === AmcFrequency.QUARTERLY
          ? 3
          : frequency === AmcFrequency.HALF_YEARLY
            ? 6
            : 12;
    next.setMonth(next.getMonth() + months);
    return next;
  }

  async create(
    dto: {
      customerId: string;
      siteId: string;
      projectId?: string;
      title: string;
      division: BusinessDivision;
      frequency?: AmcFrequency;
      visitsPerYear?: number;
      contractValue?: number;
      startDate: string;
      endDate: string;
      nextServiceDate?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(dto.customerId)) {
      throw new NotFoundException('Customer not found');
    }
    if (!Types.ObjectId.isValid(dto.siteId)) {
      throw new NotFoundException('Site not found');
    }
    const [customer, site] = await Promise.all([
      this.customerModel.findById(dto.customerId).lean(),
      this.siteModel.findById(dto.siteId).lean(),
    ]);
    if (!customer) throw new NotFoundException('Customer not found');
    if (!site) throw new NotFoundException('Site not found');

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end <= start) {
      throw new BadRequestException('AMC endDate must be after startDate');
    }

    const frequency = dto.frequency || AmcFrequency.QUARTERLY;
    const contractCode = await this.counterService.nextCode(
      'AMC',
      LCW_ID_PREFIXES.AMC,
    );

    const created = await this.amcModel.create({
      contractCode,
      customerId: customer._id,
      siteId: site._id,
      projectId:
        dto.projectId && Types.ObjectId.isValid(dto.projectId)
          ? new Types.ObjectId(dto.projectId)
          : site.projectId,
      title: dto.title.trim(),
      division: dto.division,
      frequency,
      visitsPerYear:
        dto.visitsPerYear ||
        (frequency === AmcFrequency.MONTHLY
          ? 12
          : frequency === AmcFrequency.QUARTERLY
            ? 4
            : frequency === AmcFrequency.HALF_YEARLY
              ? 2
              : 1),
      contractValue: dto.contractValue ?? 0,
      startDate: start,
      endDate: end,
      nextServiceDate: dto.nextServiceDate
        ? new Date(dto.nextServiceDate)
        : this.addFrequencyMonths(start, frequency),
      status: AmcStatus.ACTIVE,
      notes: dto.notes?.trim(),
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AMC_CONTRACT_CREATED',
      entityType: 'AmcContract',
      entityId: created._id.toString(),
      afterState: { contractCode, frequency },
    });

    return this.amcModel
      .findById(created._id)
      .populate('customerId', 'customerCode name companyName primaryMobile')
      .populate('siteId', 'siteCode siteName registeredAddress')
      .lean();
  }

  async findAll(query: {
    status?: AmcStatus;
    division?: BusinessDivision;
    search?: string;
    page?: number | string;
    limit?: number | string;
    sortBy?: string;
    sortOrder?: string;
  }) {
    const { page, limit, skip, search, sort } = resolveNestPagination(query, {
      defaultLimit: 10,
      defaultSortBy: 'nextServiceDate',
      defaultSortOrder: 'asc',
      allowedSortFields: ['nextServiceDate', 'createdAt', 'contractCode', 'title', 'endDate', 'contractValue', 'status'],
    });
    const filter: FilterQuery<AmcContractDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.division) filter.division = query.division;
    if (search) {
      filter.$or = [
        { contractCode: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
      ];
    }
    const [items, total] = await Promise.all([
      this.amcModel
        .find(filter)
        .populate('customerId', 'customerCode name companyName primaryMobile')
        .populate('siteId', 'siteCode siteName registeredAddress')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.amcModel.countDocuments(filter),
    ]);
    return formatNestPaginated(items, total, page, limit);
  }

  async findExpiring(withinDays = 30) {
    const cutoff = new Date(Date.now() + Math.max(1, withinDays) * 86400_000);
    return this.amcModel
      .find({
        status: AmcStatus.ACTIVE,
        endDate: { $lte: cutoff },
      })
      .populate('customerId', 'customerCode name companyName primaryMobile')
      .populate('siteId', 'siteCode siteName registeredAddress')
      .sort({ endDate: 1 })
      .lean();
  }

  async generatePreventiveJob(id: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('AMC contract not found');
    }
    const contract = await this.amcModel.findById(id);
    if (!contract) throw new NotFoundException('AMC contract not found');
    if (contract.status !== AmcStatus.ACTIVE) {
      throw new BadRequestException(
        `Cannot generate preventive visit for ${contract.status} AMC`,
      );
    }

    const site = await this.siteModel.findById(contract.siteId).lean();
    if (!site) throw new NotFoundException('Site not found for AMC');

    const jobCode = await this.counterService.nextCode(
      'JOB',
      LCW_ID_PREFIXES.JOB,
    );

    const scheduledDate = contract.nextServiceDate;
    const job = await this.jobModel.create({
      jobCode,
      projectId: contract.projectId || site.projectId,
      siteId: site._id,
      title: `AMC Preventive Service: ${contract.title}`,
      description: `Scheduled ${contract.frequency} preventive maintenance under ${contract.contractCode}`,
      division: contract.division,
      priority: JobPriority.MEDIUM,
      jobType: JobType.AMC_PREVENTIVE,
      amcContractId: contract._id,
      status: JobStatus.OPEN,
      scheduledDate,
      checklistTemplate: [
        { itemId: 'amc-1', label: 'Safety interlock & emergency check', required: true },
        { itemId: 'amc-2', label: 'Lubrication, alignment & fastener inspection', required: true },
        { itemId: 'amc-3', label: 'Control panel voltage & earthing check', required: true },
      ],
      createdBy: new Types.ObjectId(actorId),
    });

    contract.nextServiceDate = this.addFrequencyMonths(
      scheduledDate,
      contract.frequency,
    );
    await contract.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AMC_PREVENTIVE_JOB_GENERATED',
      entityType: 'AmcContract',
      entityId: contract._id.toString(),
      afterState: {
        jobCode,
        nextServiceDate: contract.nextServiceDate.toISOString(),
      },
    });

    return { contract, job };
  }

  private async renderAmcBuffer(
    contract: AmcContractDocument,
    mode: 'agreement' | 'renewal',
    snapshot?: ResolvedPdfPaymentSnapshot,
  ): Promise<Buffer> {
    const [customer, site, terms] = await Promise.all([
      this.customerModel.findById(contract.customerId).lean(),
      this.siteModel.findById(contract.siteId).lean(),
      this.settingsService.getTermsTemplates(),
    ]);

    const isRenewal = mode === 'renewal';
    const docNum = isRenewal
      ? contract.renewalCode || `DRAFT-AMCR-${contract.contractCode}`
      : contract.contractCode;

    return this.lcwPdfService.generateDocumentPdf({
      templateType: isRenewal
        ? PdfTemplateType.AMC_RENEWAL
        : PdfTemplateType.AMC_AGREEMENT,
      documentTitle: isRenewal
        ? 'AMC RENEWAL DOCUMENT'
        : 'AMC SERVICE AGREEMENT',
      documentBadge: isRenewal ? 'AMC Renewal' : `${contract.frequency} AMC`,
      documentNumber: docNum,
      issueDate: isRenewal
        ? contract.renewedAt || new Date()
        : contract.startDate,
      dueDate: contract.endDate,
      periodLabel: isRenewal
        ? contract.renewalPeriodLabel ||
          `${new Date(contract.startDate).toISOString().slice(0, 10)} to ${new Date(
            contract.endDate,
          )
            .toISOString()
            .slice(0, 10)}`
        : `${new Date(contract.startDate).toISOString().slice(0, 10)} to ${new Date(
            contract.endDate,
          )
            .toISOString()
            .slice(0, 10)}`,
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
        projectCode: contract.contractCode,
        projectName: contract.title,
        division: contract.division,
        projectLocation: site?.registeredAddress || site?.siteName,
        agreementRef: contract.contractCode,
      },
      sections: [
        {
          title: isRenewal
            ? 'AMC Renewal Summary & Schedule'
            : 'AMC Coverage & Preventive Schedule',
          rows: [
            { label: 'AMC Contract No.', value: contract.contractCode },
            { label: 'Site Covered', value: site ? `${site.siteCode} - ${site.siteName}` : 'N/A' },
            { label: 'Service Frequency', value: `${contract.frequency} (${contract.visitsPerYear} visits/year)` },
            {
              label: 'Contract Value',
              value: `Rs. ${(isRenewal
                ? contract.renewalValue ?? contract.contractValue
                : contract.contractValue || 0
              ).toFixed(2)}`,
            },
            {
              label: 'Validity Period',
              value: `${new Date(contract.startDate).toISOString().slice(0, 10)} to ${new Date(
                contract.endDate,
              )
                .toISOString()
                .slice(0, 10)}`,
            },
          ],
        },
      ],
      financialSummary:
        (contract.contractValue || 0) > 0
          ? {
              subtotal: isRenewal
                ? contract.renewalValue ?? contract.contractValue
                : contract.contractValue,
              taxableValue: isRenewal
                ? contract.renewalValue ?? contract.contractValue
                : contract.contractValue,
              grandTotal: isRenewal
                ? contract.renewalValue ?? contract.contractValue
                : contract.contractValue,
              grandTotalLabel: isRenewal
                ? 'AMC Renewal Value'
                : 'Annual Contract Value',
            }
          : undefined,
      terms: terms.amcTerms,
      notes: contract.notes,
      showCustomerSignature: true,
      paymentSnapshot: snapshot,
    });
  }

  async generateAmcPdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('AMC contract not found');
    }
    const contract = await this.amcModel.findById(id);
    if (!contract) throw new NotFoundException('AMC contract not found');

    if (contract.pdfSnapshotStorageKey) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-private-documents',
        contract.pdfSnapshotStorageKey,
        false,
      );
      return { filename: `${contract.contractCode}.pdf`, buffer };
    }

    const snapshot =
      (contract.paymentSettingsSnapshot as
        | ResolvedPdfPaymentSnapshot
        | undefined) ||
      (await this.settingsService.capturePaymentSnapshot(
        PdfTemplateType.AMC_AGREEMENT,
      ));
    if (!contract.paymentSettingsSnapshot) {
      contract.paymentSettingsSnapshot =
        snapshot as unknown as Record<string, unknown>;
    }
    const buffer = await this.renderAmcBuffer(contract, 'agreement', snapshot);
    const stored = await this.uploadsService.storeBuffer({
      buffer,
      bucket: 'lcw-private-documents',
      folder: `amc/${contract.contractCode}`,
      fileName: `${contract.contractCode}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    contract.pdfSnapshotStorageKey = stored.storageKey;
    await contract.save();
    return { filename: `${contract.contractCode}.pdf`, buffer };
  }

  async renewContract(
    id: string,
    dto: {
      newEndDate: string;
      renewalValue?: number;
      renewalPeriodLabel?: string;
      issueDate?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('AMC contract not found');
    }
    const contract = await this.amcModel.findById(id);
    if (!contract) throw new NotFoundException('AMC contract not found');

    const newEnd = new Date(dto.newEndDate);
    if (Number.isNaN(newEnd.getTime()) || newEnd <= contract.startDate) {
      throw new BadRequestException('Invalid renewal endDate');
    }

    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      DocumentTypeCode.AMCR,
      issueDate,
    );
    const snapshot = await this.settingsService.capturePaymentSnapshot(
      PdfTemplateType.AMC_RENEWAL,
    );

    contract.endDate = newEnd;
    if (dto.renewalValue !== undefined) {
      contract.contractValue = dto.renewalValue;
      contract.renewalValue = dto.renewalValue;
    } else {
      contract.renewalValue = contract.contractValue;
    }
    contract.status = AmcStatus.ACTIVE;
    contract.renewalCode = allocated.documentNumber;
    contract.renewedAt = issueDate;
    contract.renewalPeriodLabel =
      dto.renewalPeriodLabel?.trim() ||
      `${issueDate.toISOString().slice(0, 10)} to ${newEnd.toISOString().slice(0, 10)}`;
    if (dto.notes !== undefined) contract.notes = dto.notes.trim();
    contract.renewalSnapshot = snapshot as unknown as Record<string, unknown>;

    const pdfBuffer = await this.renderAmcBuffer(contract, 'renewal', snapshot);
    const stored = await this.uploadsService.storeBuffer({
      buffer: pdfBuffer,
      bucket: 'lcw-private-documents',
      folder: `amc/${contract.contractCode}`,
      fileName: `${allocated.documentNumber}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    contract.renewalPdfKey = stored.storageKey;
    await contract.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'AMC_CONTRACT_RENEWED',
      entityType: 'AmcContract',
      entityId: contract._id.toString(),
      afterState: {
        renewalCode: allocated.documentNumber,
        newEndDate: newEnd.toISOString(),
        renewalValue: contract.renewalValue,
      },
    });

    return contract;
  }

  async generateRenewalPdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('AMC contract not found');
    }
    const contract = await this.amcModel.findById(id);
    if (!contract) throw new NotFoundException('AMC contract not found');

    if (contract.renewalPdfKey && contract.renewalCode) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-private-documents',
        contract.renewalPdfKey,
        false,
      );
      return { filename: `${contract.renewalCode}.pdf`, buffer };
    }

    const buffer = await this.renderAmcBuffer(
      contract,
      'renewal',
      contract.renewalSnapshot as ResolvedPdfPaymentSnapshot | undefined,
    );
    return {
      filename: `${contract.renewalCode || contract.contractCode}-renewal.pdf`,
      buffer,
    };
  }
}

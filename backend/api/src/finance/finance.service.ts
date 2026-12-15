import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  AdvanceStatus,
  AdvanceTaxTreatment,
  AgreementStatus,
  DocumentTypeCode,
  ExpenseCategory,
  getBusinessMonthYear,
  GstSupplyType,
  InvoiceStatus,
  InvoiceType,
  LCW_ID_PREFIXES,
  normalizeIndianMobile,
  PaymentMethod,
  PdfTemplateType,
  QuotationItemType,
  QuotationStatus,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  Agreement,
  AgreementDocument,
} from '../agreements/agreement.schema';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  computeDocumentPricing,
  roundMoney,
} from '../common/finance/pricing.util';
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
import { Advance, AdvanceDocument } from './schemas/advance.schema';
import { Expense, ExpenseDocument } from './schemas/expense.schema';
import { Invoice, InvoiceDocument } from './schemas/invoice.schema';
import { Payment, PaymentDocument } from './schemas/payment.schema';

export interface NewFinanceCustomerInput {
  name: string;
  companyName?: string;
  primaryMobile: string;
  email?: string;
  billingAddress?: string;
  gstNumber?: string;
}

export interface InvoiceLineInput {
  itemType?: QuotationItemType;
  description: string;
  hsnSac?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  discountPercent?: number;
}

const OFFICIAL_INVOICED_TYPES = new Set<InvoiceType>([
  InvoiceType.ADVANCE_TAX,
  InvoiceType.PROGRESS_MILESTONE,
  InvoiceType.FINAL,
  InvoiceType.MANUAL_TAX,
]);

@Injectable()
export class FinanceService {
  constructor(
    @InjectModel(Invoice.name)
    private readonly invoiceModel: Model<InvoiceDocument>,
    @InjectModel(Advance.name)
    private readonly advanceModel: Model<AdvanceDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Expense.name)
    private readonly expenseModel: Model<ExpenseDocument>,
    @InjectModel(Agreement.name)
    private readonly agreementModel: Model<AgreementDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    @InjectModel(Quotation.name)
    private readonly quotationModel: Model<QuotationDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
    private readonly settingsService: SettingsService,
    private readonly uploadsService: UploadsService,
    private readonly lcwPdfService: LcwPdfService,
  ) {}

  private async resolveOrCreateCustomer(
    customerId: string | undefined,
    newCustomer: NewFinanceCustomerInput | undefined,
    actorId: string,
  ): Promise<CustomerDocument> {
    if (customerId) {
      if (!Types.ObjectId.isValid(customerId)) {
        throw new NotFoundException('Customer not found');
      }
      const existing = await this.customerModel.findById(customerId);
      if (!existing) throw new NotFoundException('Customer not found');
      return existing;
    }

    if (newCustomer) {
      const mobile = normalizeIndianMobile(newCustomer.primaryMobile);
      if (!mobile) {
        throw new BadRequestException('Valid customer mobile number required');
      }
      const customerCode = await this.counterService.nextCode(
        'CUS',
        LCW_ID_PREFIXES.CUSTOMER,
      );
      return this.customerModel.create({
        customerCode,
        name: newCustomer.name.trim(),
        companyName: newCustomer.companyName?.trim(),
        primaryMobile: mobile,
        email: newCustomer.email?.trim().toLowerCase(),
        billingAddress: newCustomer.billingAddress?.trim(),
        gstNumber: newCustomer.gstNumber?.trim(),
        createdBy: new Types.ObjectId(actorId),
      });
    }

    throw new BadRequestException(
      'Provide either customerId or newCustomer details',
    );
  }

  private getInvoiceDocTypeCode(invoiceType: InvoiceType): DocumentTypeCode {
    if (invoiceType === InvoiceType.CREDIT_NOTE) {
      return DocumentTypeCode.CN;
    }
    if (invoiceType === InvoiceType.DEBIT_NOTE) {
      return DocumentTypeCode.DN;
    }
    return DocumentTypeCode.INV;
  }

  private getInvoiceTemplateType(invoiceType: InvoiceType): PdfTemplateType {
    if (invoiceType === InvoiceType.PROGRESS_MILESTONE) {
      return PdfTemplateType.PROGRESS_INVOICE;
    }
    if (invoiceType === InvoiceType.CREDIT_NOTE) {
      return PdfTemplateType.CREDIT_NOTE;
    }
    if (invoiceType === InvoiceType.DEBIT_NOTE) {
      return PdfTemplateType.DEBIT_NOTE;
    }
    return PdfTemplateType.FINAL_INVOICE;
  }

  private async captureAndStoreInvoiceSnapshot(
    invoice: InvoiceDocument,
  ): Promise<void> {
    if (!invoice.paymentSettingsSnapshot) {
      const snap = await this.settingsService.capturePaymentSnapshot(
        this.getInvoiceTemplateType(invoice.invoiceType),
      );
      invoice.paymentSettingsSnapshot =
        snap as unknown as Record<string, unknown>;
    }
    const buffer = await this.renderLiveInvoicePdf(invoice);
    const stored = await this.uploadsService.storeBuffer({
      buffer,
      bucket: 'lcw-private-documents',
      folder: `invoices/${invoice.invoiceCode}`,
      fileName: `${invoice.invoiceCode}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    invoice.pdfSnapshotStorageKey = stored.storageKey;
  }

  private async captureAndStoreAdvanceSnapshot(
    advance: AdvanceDocument,
  ): Promise<void> {
    if (!advance.paymentSettingsSnapshot) {
      const snap = await this.settingsService.capturePaymentSnapshot(
        PdfTemplateType.ADVANCE_DOCUMENT,
      );
      advance.paymentSettingsSnapshot =
        snap as unknown as Record<string, unknown>;
    }
    const buffer = await this.renderLiveAdvancePdf(advance);
    const stored = await this.uploadsService.storeBuffer({
      buffer,
      bucket: 'lcw-private-documents',
      folder: `advances/${advance.advanceCode}`,
      fileName: `${advance.advanceCode}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    advance.pdfSnapshotStorageKey = stored.storageKey;
  }

  private async captureAndStoreReceiptSnapshot(
    payment: PaymentDocument,
  ): Promise<void> {
    if (!payment.paymentSettingsSnapshot) {
      const snap = await this.settingsService.capturePaymentSnapshot(
        PdfTemplateType.PAYMENT_RECEIPT,
      );
      payment.paymentSettingsSnapshot =
        snap as unknown as Record<string, unknown>;
    }
    const buffer = await this.renderLiveReceiptPdf(payment);
    const code = payment.receiptCode || payment.paymentCode;
    const stored = await this.uploadsService.storeBuffer({
      buffer,
      bucket: 'lcw-private-documents',
      folder: `receipts/${code}`,
      fileName: `${code}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    payment.pdfSnapshotStorageKey = stored.storageKey;
  }

  private async ensureIssuedInvoiceCode(
    invoice: InvoiceDocument,
    issueDate: Date,
  ): Promise<void> {
    if (!invoice.isDraft && invoice.invoiceCode.startsWith('LCW-')) {
      return;
    }
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      this.getInvoiceDocTypeCode(invoice.invoiceType),
      issueDate,
    );
    invoice.invoiceCode = allocated.documentNumber;
    invoice.isDraft = false;
    invoice.issueDate = issueDate;
    invoice.issuedAt = issueDate;
  }

  private async ensureIssuedAdvanceCode(
    advance: AdvanceDocument,
    issueDate: Date,
  ): Promise<void> {
    if (!advance.isDraft && advance.advanceCode.startsWith('LCW-ADV-')) {
      return;
    }
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      DocumentTypeCode.ADV,
      issueDate,
    );
    advance.advanceCode = allocated.documentNumber;
    advance.isDraft = false;
    advance.issuedAt = issueDate;
  }

  private async syncInvoiceTotalsFromPayments(invoiceId: Types.ObjectId) {
    const invoice = await this.invoiceModel.findById(invoiceId);
    if (!invoice) return null;

    const payments = await this.paymentModel
      .find({ invoiceId: invoice._id })
      .select('amount isRefund')
      .lean();

    const grossPaid = roundMoney(
      payments
        .filter((p) => !p.isRefund)
        .reduce((sum, p) => sum + (p.amount || 0), 0),
    );
    const totalRefunded = roundMoney(
      payments
        .filter((p) => p.isRefund)
        .reduce((sum, p) => sum + (p.amount || 0), 0),
    );
    const netPaid = roundMoney(Math.max(0, grossPaid - totalRefunded));

    invoice.paidAmount = netPaid;
    invoice.balanceDue =
      invoice.status === InvoiceStatus.CANCELLED
        ? 0
        : roundMoney(Math.max(0, invoice.grandTotal - netPaid));

    if (!invoice.isDraft && invoice.status !== InvoiceStatus.CANCELLED) {
      if (totalRefunded > 0 && netPaid === 0) {
        invoice.status = InvoiceStatus.REFUNDED;
      } else if (invoice.balanceDue === 0 && invoice.grandTotal > 0) {
        invoice.status = InvoiceStatus.PAID;
      } else if (netPaid > 0) {
        invoice.status = InvoiceStatus.PARTIALLY_PAID;
      } else {
        invoice.status = InvoiceStatus.ISSUED;
      }
    }

    if (!invoice.isDraft && invoice.paymentSettingsSnapshot) {
      await this.captureAndStoreInvoiceSnapshot(invoice);
    }
    await invoice.save();
    return invoice;
  }

  private async syncAdvanceTotalsFromPayments(advanceId: Types.ObjectId) {
    const advance = await this.advanceModel.findById(advanceId);
    if (!advance) return null;

    const payments = await this.paymentModel
      .find({ advanceId: advance._id })
      .select('amount isRefund')
      .lean();

    const grossPaid = roundMoney(
      payments
        .filter((p) => !p.isRefund)
        .reduce((sum, p) => sum + (p.amount || 0), 0),
    );
    const totalRefunded = roundMoney(
      payments
        .filter((p) => p.isRefund)
        .reduce((sum, p) => sum + (p.amount || 0), 0),
    );
    const netPaid = roundMoney(Math.max(0, grossPaid - totalRefunded));

    advance.receivedAmount = netPaid;
    advance.balanceDue =
      advance.status === AdvanceStatus.CANCELLED
        ? 0
        : roundMoney(Math.max(0, advance.totalPayableAmount - netPaid));

    if (!advance.isDraft && advance.status !== AdvanceStatus.CANCELLED) {
      if (advance.balanceDue === 0 && advance.totalPayableAmount > 0) {
        advance.status = AdvanceStatus.PAID;
      } else if (netPaid > 0) {
        advance.status = AdvanceStatus.PARTIALLY_PAID;
      } else {
        advance.status = AdvanceStatus.ISSUED;
      }
    }

    if (!advance.isDraft && advance.paymentSettingsSnapshot) {
      await this.captureAndStoreAdvanceSnapshot(advance);
    }
    await advance.save();
    return advance;
  }

  // =========================================================================
  // ADVANCES
  // =========================================================================

  async createAdvance(
    dto: {
      customerId?: string;
      newCustomer?: NewFinanceCustomerInput;
      projectId?: string;
      agreementId?: string;
      quotationId?: string;
      title: string;
      description?: string;
      agreedContractValue?: number;
      advancePercent?: number;
      requestedAmount?: number;
      taxTreatment?: AdvanceTaxTreatment;
      gstRatePercent?: number;
      requestDate?: string;
      dueDate?: string;
      notes?: string;
      issueImmediately?: boolean;
    },
    actorId: string,
    actorRole: string,
  ) {
    let project: ProjectDocument | null = null;
    if (dto.projectId) {
      if (!Types.ObjectId.isValid(dto.projectId)) {
        throw new NotFoundException('Project not found');
      }
      project = await this.projectModel.findById(dto.projectId);
      if (!project) throw new NotFoundException('Project not found');
    }

    let agreement: AgreementDocument | null = null;
    if (dto.agreementId) {
      if (!Types.ObjectId.isValid(dto.agreementId)) {
        throw new NotFoundException('Agreement not found');
      }
      agreement = await this.agreementModel.findById(dto.agreementId);
      if (!agreement) throw new NotFoundException('Agreement not found');
    }

    const customer = await this.resolveOrCreateCustomer(
      dto.customerId ||
        project?.customerId?.toString() ||
        agreement?.customerId?.toString(),
      dto.newCustomer,
      actorId,
    );

    const baseContract =
      dto.agreedContractValue ??
      agreement?.contractValue ??
      project?.budget ??
      0;

    let requestedAmount = dto.requestedAmount ?? 0;
    if (
      (!requestedAmount || requestedAmount <= 0) &&
      dto.advancePercent !== undefined &&
      baseContract > 0
    ) {
      requestedAmount = roundMoney((baseContract * dto.advancePercent) / 100);
    }
    requestedAmount = roundMoney(requestedAmount);
    if (requestedAmount <= 0) {
      throw new BadRequestException(
        'Advance requestedAmount must be greater than zero (or provide agreedContractValue + advancePercent)',
      );
    }

    const taxTreatment =
      dto.taxTreatment || AdvanceTaxTreatment.ADVANCE_RECEIPT_VOUCHER;
    const gstRate =
      taxTreatment === AdvanceTaxTreatment.NON_TAXABLE_DEPOSIT
        ? 0
        : Math.max(0, dto.gstRatePercent ?? 0);
    const gstAmount = roundMoney((requestedAmount * gstRate) / 100);
    const totalPayableAmount = roundMoney(requestedAmount + gstAmount);

    const requestDate = dto.requestDate
      ? new Date(dto.requestDate)
      : new Date();
    const issueNow = dto.issueImmediately !== false;
    const advanceCode = issueNow
      ? (
          await this.counterService.nextMonthlyDocumentNumber(
            DocumentTypeCode.ADV,
            requestDate,
          )
        ).documentNumber
      : this.counterService.createDraftReference(DocumentTypeCode.ADV);

    const created = await this.advanceModel.create({
      advanceCode,
      isDraft: !issueNow,
      customerId: customer._id,
      projectId: project?._id || agreement?.projectId,
      agreementId: agreement?._id,
      quotationId:
        dto.quotationId && Types.ObjectId.isValid(dto.quotationId)
          ? new Types.ObjectId(dto.quotationId)
          : agreement?.quotationId,
      title: dto.title.trim(),
      description: dto.description?.trim(),
      agreedContractValue: baseContract > 0 ? roundMoney(baseContract) : undefined,
      advancePercent: dto.advancePercent,
      requestedAmount,
      taxTreatment,
      gstRatePercent: gstRate,
      gstAmount,
      totalPayableAmount,
      receivedAmount: 0,
      balanceDue: totalPayableAmount,
      status: issueNow ? AdvanceStatus.ISSUED : AdvanceStatus.DRAFT,
      requestDate,
      issuedAt: issueNow ? requestDate : undefined,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      notes: dto.notes?.trim(),
      createdBy: new Types.ObjectId(actorId),
    });

    if (issueNow) {
      await this.captureAndStoreAdvanceSnapshot(created);
      await created.save();
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: issueNow ? 'ADVANCE_ISSUED' : 'ADVANCE_DRAFT_CREATED',
      entityType: 'Advance',
      entityId: created._id.toString(),
      afterState: {
        advanceCode,
        totalPayableAmount,
        taxTreatment,
      },
    });

    return this.findAdvanceById(created._id.toString());
  }

  async listAdvances(query: {
    page?: number;
    limit?: number;
    status?: AdvanceStatus;
    customerId?: string;
    projectId?: string;
    search?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<AdvanceDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    if (query.search) {
      filter.$or = [
        { advanceCode: { $regex: query.search, $options: 'i' } },
        { title: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.advanceModel
        .find(filter)
        .populate('customerId', 'customerCode name companyName primaryMobile')
        .populate('projectId', 'projectCode title')
        .populate('agreementId', 'agreementCode title')
        .sort({ requestDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.advanceModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findAdvanceById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Advance record not found');
    }
    const advance = await this.advanceModel
      .findById(id)
      .populate(
        'customerId',
        'customerCode name companyName primaryMobile email billingAddress gstNumber',
      )
      .populate('projectId', 'projectCode title')
      .populate('agreementId', 'agreementCode title contractValue')
      .lean();
    if (!advance) throw new NotFoundException('Advance record not found');
    return advance;
  }

  async updateAdvanceDraft(
    id: string,
    dto: {
      title?: string;
      description?: string;
      requestedAmount?: number;
      advancePercent?: number;
      taxTreatment?: AdvanceTaxTreatment;
      gstRatePercent?: number;
      dueDate?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Advance record not found');
    }
    const advance = await this.advanceModel.findById(id);
    if (!advance) throw new NotFoundException('Advance record not found');
    if (!advance.isDraft && advance.status !== AdvanceStatus.DRAFT) {
      throw new BadRequestException(
        'Issued advance document cannot be edited in place',
      );
    }

    if (dto.title) advance.title = dto.title.trim();
    if (dto.description !== undefined)
      advance.description = dto.description?.trim();
    if (dto.taxTreatment) advance.taxTreatment = dto.taxTreatment;
    if (dto.advancePercent !== undefined) {
      advance.advancePercent = dto.advancePercent;
    }

    let reqAmt = dto.requestedAmount ?? advance.requestedAmount;
    if (
      dto.requestedAmount === undefined &&
      dto.advancePercent !== undefined &&
      advance.agreedContractValue
    ) {
      reqAmt = roundMoney(
        (advance.agreedContractValue * dto.advancePercent) / 100,
      );
    }
    advance.requestedAmount = roundMoney(reqAmt);

    const gstRate =
      advance.taxTreatment === AdvanceTaxTreatment.NON_TAXABLE_DEPOSIT
        ? 0
        : Math.max(0, dto.gstRatePercent ?? advance.gstRatePercent ?? 0);
    advance.gstRatePercent = gstRate;
    advance.gstAmount = roundMoney((advance.requestedAmount * gstRate) / 100);
    advance.totalPayableAmount = roundMoney(
      advance.requestedAmount + advance.gstAmount,
    );
    advance.balanceDue = advance.totalPayableAmount;
    if (dto.dueDate) advance.dueDate = new Date(dto.dueDate);
    if (dto.notes !== undefined) advance.notes = dto.notes?.trim();
    advance.updatedBy = new Types.ObjectId(actorId);

    await advance.save();
    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ADVANCE_DRAFT_UPDATED',
      entityType: 'Advance',
      entityId: advance._id.toString(),
    });
    return this.findAdvanceById(id);
  }

  async issueAdvance(
    id: string,
    issueDateStr: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Advance record not found');
    }
    const advance = await this.advanceModel.findById(id);
    if (!advance) throw new NotFoundException('Advance record not found');
    if (advance.status === AdvanceStatus.CANCELLED) {
      throw new BadRequestException('Cancelled advance cannot be issued');
    }
    const issueDate = issueDateStr ? new Date(issueDateStr) : new Date();
    await this.ensureIssuedAdvanceCode(advance, issueDate);
    advance.requestDate = issueDate;
    if (advance.status === AdvanceStatus.DRAFT) {
      advance.status = AdvanceStatus.ISSUED;
    }
    advance.updatedBy = new Types.ObjectId(actorId);
    await this.captureAndStoreAdvanceSnapshot(advance);
    await advance.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ADVANCE_ISSUED',
      entityType: 'Advance',
      entityId: advance._id.toString(),
      afterState: { advanceCode: advance.advanceCode },
    });
    return this.findAdvanceById(id);
  }

  async cancelAdvance(
    id: string,
    reason: string,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Advance record not found');
    }
    const advance = await this.advanceModel.findById(id);
    if (!advance) throw new NotFoundException('Advance record not found');
    if (advance.receivedAmount > 0) {
      throw new BadRequestException(
        'Cannot cancel an advance with active received payments. Record a refund first.',
      );
    }
    if (advance.status === AdvanceStatus.CANCELLED) {
      throw new BadRequestException('Advance is already cancelled');
    }

    // Retain original issued advanceCode (never delete or reuse)
    advance.status = AdvanceStatus.CANCELLED;
    advance.balanceDue = 0;
    advance.cancelledReason = reason.trim();
    advance.cancelledAt = new Date();
    advance.updatedBy = new Types.ObjectId(actorId);
    await advance.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ADVANCE_CANCELLED',
      entityType: 'Advance',
      entityId: advance._id.toString(),
      afterState: {
        advanceCode: advance.advanceCode,
        reason: advance.cancelledReason,
      },
    });
    return this.findAdvanceById(id);
  }

  async recordAdvancePayment(
    advanceId: string,
    dto: {
      amount: number;
      method: PaymentMethod;
      customMethodLabel?: string;
      referenceNumber?: string;
      paidAt?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(advanceId)) {
      throw new NotFoundException('Advance record not found');
    }
    const advance = await this.advanceModel.findById(advanceId);
    if (!advance) throw new NotFoundException('Advance record not found');
    if (
      advance.status === AdvanceStatus.CANCELLED ||
      advance.status === AdvanceStatus.DRAFT ||
      advance.isDraft
    ) {
      throw new BadRequestException(
        `Cannot record payment against a ${advance.status} advance`,
      );
    }
    if (advance.balanceDue <= 0) {
      throw new BadRequestException('Advance request is already settled');
    }

    const amount = roundMoney(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }
    if (amount > roundMoney(advance.balanceDue + 0.01)) {
      throw new BadRequestException(
        `Payment exceeds remaining advance balance (${advance.balanceDue.toFixed(2)})`,
      );
    }

    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      DocumentTypeCode.RCP,
      paidAt,
    );

    const payment = await this.paymentModel.create({
      paymentCode: allocated.documentNumber,
      receiptCode: allocated.documentNumber,
      advanceId: advance._id,
      projectId: advance.projectId,
      customerId: advance.customerId,
      amount,
      method: dto.method,
      customMethodLabel: dto.customMethodLabel?.trim(),
      referenceNumber: dto.referenceNumber?.trim(),
      paidAt,
      notes: dto.notes?.trim(),
      isRefund: false,
      recordedBy: new Types.ObjectId(actorId),
    });

    await this.captureAndStoreReceiptSnapshot(payment);
    await payment.save();
    await this.syncAdvanceTotalsFromPayments(advance._id);

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ADVANCE_PAYMENT_RECEIVED',
      entityType: 'Payment',
      entityId: payment._id.toString(),
      afterState: {
        receiptCode: allocated.documentNumber,
        advanceCode: advance.advanceCode,
        amount,
      },
    });

    return {
      payment,
      advance: await this.findAdvanceById(advance._id.toString()),
    };
  }

  private async renderLiveAdvancePdf(
    adv: AdvanceDocument | Record<string, any>,
  ): Promise<Buffer> {
    const [customer, project, agreement, terms] = await Promise.all([
      this.customerModel.findById(adv.customerId?._id || adv.customerId).lean(),
      adv.projectId
        ? this.projectModel.findById(adv.projectId?._id || adv.projectId).lean()
        : null,
      adv.agreementId
        ? this.agreementModel
            .findById(adv.agreementId?._id || adv.agreementId)
            .lean()
        : null,
      this.settingsService.getTermsTemplates(),
    ]);

    const titleMap: Record<AdvanceTaxTreatment, string> = {
      [AdvanceTaxTreatment.ADVANCE_RECEIPT_VOUCHER]: 'ADVANCE RECEIPT VOUCHER',
      [AdvanceTaxTreatment.TAXABLE_ADVANCE]: 'TAXABLE ADVANCE INVOICE',
      [AdvanceTaxTreatment.NON_TAXABLE_DEPOSIT]: 'ADVANCE PAYMENT REQUEST',
    };

    return this.lcwPdfService.generateDocumentPdf({
      templateType: PdfTemplateType.ADVANCE_DOCUMENT,
      documentTitle:
        titleMap[adv.taxTreatment as AdvanceTaxTreatment] || 'ADVANCE DOCUMENT',
      documentBadge: String(adv.taxTreatment).replace(/_/g, ' '),
      documentNumber: adv.advanceCode,
      issueDate: adv.issuedAt || adv.requestDate || new Date(),
      dueDate: adv.dueDate,
      customer: {
        name: customer?.name || 'Customer',
        companyName: customer?.companyName,
        customerCode: customer?.customerCode,
        billingAddress: customer?.billingAddress,
        phone: customer?.primaryMobile,
        email: customer?.email,
        gstin: customer?.gstNumber,
      },
      project: project
        ? {
            projectCode: project.projectCode,
            projectName: project.title,
            division: project.division,
            agreementRef: agreement?.agreementCode,
          }
        : undefined,
      items: [
        {
          itemType: 'ADVANCE',
          description: `${adv.title}${adv.description ? ` — ${adv.description}` : ''}${
            adv.advancePercent ? ` (${adv.advancePercent}% of contract)` : ''
          }`,
          hsnSac: '9954',
          quantity: 1,
          unit: 'lot',
          unitPrice: adv.requestedAmount,
          lineTotal: adv.requestedAmount,
        },
      ],
      financialSummary: {
        subtotal: adv.requestedAmount,
        taxableValue: adv.requestedAmount,
        gstRatePercent: adv.gstRatePercent,
        cgstAmount: adv.gstAmount > 0 ? roundMoney(adv.gstAmount / 2) : 0,
        sgstAmount:
          adv.gstAmount > 0
            ? roundMoney(adv.gstAmount - roundMoney(adv.gstAmount / 2))
            : 0,
        grandTotal: adv.totalPayableAmount,
        paidAmount: adv.receivedAmount,
        balanceDue: adv.balanceDue,
        grandTotalLabel: 'Total Advance Payable',
      },
      terms: terms.invoiceTerms,
      notes: adv.notes,
      paymentSnapshot: adv.paymentSettingsSnapshot as
        | ResolvedPdfPaymentSnapshot
        | undefined,
    });
  }

  async generateAdvancePdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Advance record not found');
    }
    const adv = await this.advanceModel.findById(id).lean();
    if (!adv) throw new NotFoundException('Advance record not found');

    if (!adv.isDraft && adv.pdfSnapshotStorageKey) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-private-documents',
        adv.pdfSnapshotStorageKey,
        false,
      );
      return { filename: `${adv.advanceCode}.pdf`, buffer };
    }

    const buffer = await this.renderLiveAdvancePdf(adv);
    return { filename: `${adv.advanceCode}.pdf`, buffer };
  }

  // =========================================================================
  // INVOICES (MANUAL, PROFORMA, MILESTONE, FINAL, CREDIT/DEBIT NOTES)
  // =========================================================================

  async createInvoice(
    dto: {
      customerId?: string;
      newCustomer?: NewFinanceCustomerInput;
      projectId?: string;
      quotationId?: string;
      agreementId?: string;
      invoiceType?: InvoiceType;
      billingMode?: 'STANDARD' | 'BALANCE_ONLY' | 'CUMULATIVE_SUMMARY';
      milestoneLabel?: string;
      milestonePercent?: number;
      items?: InvoiceLineInput[];
      discountPercent?: number;
      gstRatePercent?: number;
      supplyType?: GstSupplyType;
      placeOfSupply?: string;
      otherCharges?: number;
      applyRoundOff?: boolean;
      issueDate?: string;
      dueDate?: string;
      status?: InvoiceStatus.DRAFT | InvoiceStatus.ISSUED;
      paymentTerms?: string;
      notes?: string;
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

    let linkedQuotation: QuotationDocument | null = null;
    if (dto.quotationId) {
      if (!Types.ObjectId.isValid(dto.quotationId)) {
        throw new NotFoundException('Quotation not found');
      }
      linkedQuotation = await this.quotationModel.findById(dto.quotationId);
      if (!linkedQuotation) throw new NotFoundException('Quotation not found');
      if (
        linkedQuotation.status !== QuotationStatus.APPROVED &&
        linkedQuotation.status !== QuotationStatus.ACCEPTED &&
        linkedQuotation.status !== QuotationStatus.CONVERTED
      ) {
        throw new BadRequestException(
          'Invoice can only reference an ACCEPTED, APPROVED, or CONVERTED quotation',
        );
      }
    }

    const customer = await this.resolveOrCreateCustomer(
      dto.customerId ||
        linkedProject?.customerId?.toString() ||
        linkedQuotation?.customerId?.toString(),
      dto.newCustomer,
      actorId,
    );

    const rawItems =
      dto.items && dto.items.length > 0
        ? dto.items
        : linkedQuotation?.items || [];
    if (rawItems.length === 0) {
      throw new BadRequestException(
        'Invoice requires at least one line item or a quotationId',
      );
    }

    const pricing = computeDocumentPricing({
      items: rawItems,
      discountPercent: dto.discountPercent ?? linkedQuotation?.discountPercent,
      gstRatePercent: dto.gstRatePercent ?? linkedQuotation?.gstRatePercent,
      supplyType: dto.supplyType ?? linkedQuotation?.supplyType,
      otherCharges: dto.otherCharges ?? linkedQuotation?.otherCharges,
      applyRoundOff: dto.applyRoundOff,
    });

    const invoiceType = dto.invoiceType || InvoiceType.MANUAL_TAX;
    const isDraft = dto.status === InvoiceStatus.DRAFT;
    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();
    const docTypeCode = this.getInvoiceDocTypeCode(invoiceType);

    // Draft documents never consume issued monthly numbers
    const invoiceCode = isDraft
      ? this.counterService.createDraftReference(docTypeCode)
      : (
          await this.counterService.nextMonthlyDocumentNumber(
            docTypeCode,
            issueDate,
          )
        ).documentNumber;

    const created = await this.invoiceModel.create({
      invoiceCode,
      isDraft,
      invoiceType,
      billingMode: dto.billingMode || 'STANDARD',
      customerId: customer._id,
      projectId: dto.projectId
        ? new Types.ObjectId(dto.projectId)
        : linkedQuotation?.projectId,
      quotationId: linkedQuotation?._id,
      agreementId:
        dto.agreementId && Types.ObjectId.isValid(dto.agreementId)
          ? new Types.ObjectId(dto.agreementId)
          : undefined,
      milestoneLabel: dto.milestoneLabel?.trim(),
      milestonePercent: dto.milestonePercent,
      items: pricing.items,
      subtotal: pricing.subtotal,
      additionalChargesTotal: pricing.additionalSubtotal,
      discountPercent: pricing.discountPercent,
      discountAmount: pricing.discountAmount,
      taxableAmount: pricing.taxableAmount,
      gstRatePercent: pricing.gstRatePercent,
      supplyType: pricing.supplyType,
      placeOfSupply:
        dto.placeOfSupply?.trim() || linkedQuotation?.placeOfSupply,
      cgstAmount: pricing.cgstAmount,
      sgstAmount: pricing.sgstAmount,
      igstAmount: pricing.igstAmount,
      otherCharges: pricing.otherCharges,
      roundOff: pricing.roundOff,
      gstAmount: pricing.gstAmount,
      grandTotal: pricing.grandTotal,
      paidAmount: 0,
      balanceDue: pricing.grandTotal,
      status: isDraft ? InvoiceStatus.DRAFT : InvoiceStatus.ISSUED,
      issueDate,
      issuedAt: isDraft ? undefined : issueDate,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      paymentTerms: dto.paymentTerms?.trim(),
      notes: dto.notes?.trim(),
      createdBy: new Types.ObjectId(actorId),
    });

    if (!isDraft) {
      await this.captureAndStoreInvoiceSnapshot(created);
      await created.save();
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: isDraft ? 'INVOICE_DRAFT_CREATED' : 'INVOICE_ISSUED',
      entityType: 'Invoice',
      entityId: created._id.toString(),
      afterState: {
        invoiceCode,
        invoiceType,
        customerId: customer._id.toString(),
        grandTotal: pricing.grandTotal,
      },
    });

    return this.findInvoiceById(created._id.toString());
  }

  async updateInvoiceDraft(
    id: string,
    dto: {
      invoiceType?: InvoiceType;
      items?: InvoiceLineInput[];
      discountPercent?: number;
      gstRatePercent?: number;
      dueDate?: string;
      paymentTerms?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Invoice not found');
    }
    const invoice = await this.invoiceModel.findById(id);
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (!invoice.isDraft && invoice.status !== InvoiceStatus.DRAFT) {
      throw new BadRequestException(
        'Issued financial documents cannot be silently overwritten. Cancel or issue a Credit/Debit Note instead.',
      );
    }

    if (dto.invoiceType) invoice.invoiceType = dto.invoiceType;
    if (dto.items && dto.items.length > 0) {
      const pricing = computeDocumentPricing({
        items: dto.items,
        discountPercent: dto.discountPercent ?? invoice.discountPercent,
        gstRatePercent: dto.gstRatePercent ?? invoice.gstRatePercent,
      });
      invoice.items = pricing.items;
      invoice.subtotal = pricing.subtotal;
      invoice.additionalChargesTotal = pricing.additionalSubtotal;
      invoice.discountPercent = pricing.discountPercent;
      invoice.discountAmount = pricing.discountAmount;
      invoice.taxableAmount = pricing.taxableAmount;
      invoice.gstRatePercent = pricing.gstRatePercent;
      invoice.gstAmount = pricing.gstAmount;
      invoice.grandTotal = pricing.grandTotal;
      invoice.balanceDue = pricing.grandTotal;
    } else if (
      dto.discountPercent !== undefined ||
      dto.gstRatePercent !== undefined
    ) {
      const pricing = computeDocumentPricing({
        items: invoice.items,
        discountPercent: dto.discountPercent ?? invoice.discountPercent,
        gstRatePercent: dto.gstRatePercent ?? invoice.gstRatePercent,
      });
      invoice.discountPercent = pricing.discountPercent;
      invoice.discountAmount = pricing.discountAmount;
      invoice.taxableAmount = pricing.taxableAmount;
      invoice.gstRatePercent = pricing.gstRatePercent;
      invoice.gstAmount = pricing.gstAmount;
      invoice.grandTotal = pricing.grandTotal;
      invoice.balanceDue = pricing.grandTotal;
    }

    if (dto.dueDate) invoice.dueDate = new Date(dto.dueDate);
    if (dto.paymentTerms !== undefined) {
      invoice.paymentTerms = dto.paymentTerms?.trim();
    }
    if (dto.notes !== undefined) invoice.notes = dto.notes?.trim();
    invoice.updatedBy = new Types.ObjectId(actorId);
    await invoice.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'INVOICE_DRAFT_UPDATED',
      entityType: 'Invoice',
      entityId: invoice._id.toString(),
      afterState: { grandTotal: invoice.grandTotal },
    });

    return this.findInvoiceById(id);
  }

  async issueInvoice(
    id: string,
    issueDateStr: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Invoice not found');
    }
    const invoice = await this.invoiceModel.findById(id);
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === InvoiceStatus.CANCELLED) {
      throw new BadRequestException('Cancelled invoice cannot be re-issued');
    }

    const issueDate = issueDateStr ? new Date(issueDateStr) : new Date();
    await this.ensureIssuedInvoiceCode(invoice, issueDate);
    if (invoice.status === InvoiceStatus.DRAFT) {
      invoice.status = InvoiceStatus.ISSUED;
    }
    invoice.updatedBy = new Types.ObjectId(actorId);
    await this.captureAndStoreInvoiceSnapshot(invoice);
    await invoice.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'INVOICE_ISSUED',
      entityType: 'Invoice',
      entityId: invoice._id.toString(),
      afterState: { invoiceCode: invoice.invoiceCode },
    });

    return this.findInvoiceById(id);
  }

  async cancelInvoice(
    id: string,
    reason: string,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Invoice not found');
    }
    const invoice = await this.invoiceModel.findById(id);
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === InvoiceStatus.CANCELLED) {
      throw new BadRequestException('Invoice is already cancelled');
    }
    if (invoice.paidAmount > 0) {
      throw new BadRequestException(
        'Cannot cancel an invoice with net received payments. Issue a Credit Note or Refund first.',
      );
    }

    // Cancelled invoices keep their original invoiceCode forever and never reuse it
    invoice.status = InvoiceStatus.CANCELLED;
    invoice.balanceDue = 0;
    invoice.cancelledReason = reason.trim();
    invoice.cancelledAt = new Date();
    invoice.updatedBy = new Types.ObjectId(actorId);
    await invoice.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'INVOICE_CANCELLED',
      entityType: 'Invoice',
      entityId: invoice._id.toString(),
      afterState: {
        invoiceCode: invoice.invoiceCode,
        reason: invoice.cancelledReason,
      },
    });

    return this.findInvoiceById(id);
  }

  async createAdjustmentNote(
    referenceInvoiceId: string,
    noteType: InvoiceType.CREDIT_NOTE | InvoiceType.DEBIT_NOTE,
    dto: {
      items: InvoiceLineInput[];
      gstRatePercent?: number;
      issueDate?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(referenceInvoiceId)) {
      throw new NotFoundException('Reference invoice not found');
    }
    const refInv = await this.invoiceModel.findById(referenceInvoiceId);
    if (!refInv) throw new NotFoundException('Reference invoice not found');
    if (refInv.isDraft || refInv.status === InvoiceStatus.DRAFT) {
      throw new BadRequestException(
        'Cannot create a Credit/Debit Note against a DRAFT invoice',
      );
    }

    const pricing = computeDocumentPricing({
      items: dto.items,
      discountPercent: 0,
      gstRatePercent: dto.gstRatePercent ?? refInv.gstRatePercent,
    });

    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      this.getInvoiceDocTypeCode(noteType),
      issueDate,
    );

    const created = await this.invoiceModel.create({
      invoiceCode: allocated.documentNumber,
      isDraft: false,
      invoiceType: noteType,
      billingMode: 'STANDARD',
      customerId: refInv.customerId,
      projectId: refInv.projectId,
      quotationId: refInv.quotationId,
      agreementId: refInv.agreementId,
      referenceInvoiceId: refInv._id,
      items: pricing.items,
      subtotal: pricing.subtotal,
      additionalChargesTotal: pricing.additionalSubtotal,
      discountPercent: 0,
      discountAmount: 0,
      taxableAmount: pricing.taxableAmount,
      gstRatePercent: pricing.gstRatePercent,
      gstAmount: pricing.gstAmount,
      grandTotal: pricing.grandTotal,
      paidAmount: 0,
      balanceDue: pricing.grandTotal,
      status: InvoiceStatus.ISSUED,
      issueDate,
      issuedAt: issueDate,
      notes: dto.notes?.trim() || `Adjustment against ${refInv.invoiceCode}`,
      createdBy: new Types.ObjectId(actorId),
    });

    await this.captureAndStoreInvoiceSnapshot(created);
    await created.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action:
        noteType === InvoiceType.CREDIT_NOTE
          ? 'CREDIT_NOTE_ISSUED'
          : 'DEBIT_NOTE_ISSUED',
      entityType: 'Invoice',
      entityId: created._id.toString(),
      afterState: {
        invoiceCode: allocated.documentNumber,
        referenceInvoiceCode: refInv.invoiceCode,
        grandTotal: pricing.grandTotal,
      },
    });

    return this.findInvoiceById(created._id.toString());
  }

  // =========================================================================
  // PROJECT MILESTONE & FINAL INVOICING + FINANCIAL SUMMARY
  // =========================================================================

  async createProjectMilestoneInvoice(
    projectId: string,
    dto: {
      milestoneLabel: string;
      milestonePercent?: number;
      amount?: number;
      agreedContractValue?: number;
      gstRatePercent?: number;
      issueImmediately?: boolean;
      issueDate?: string;
      dueDate?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(projectId);
    if (!project) throw new NotFoundException('Project not found');

    const activeAgreement = await this.agreementModel
      .findOne({
        projectId: project._id,
        status: { $in: [AgreementStatus.ACTIVE, AgreementStatus.SIGNED] },
      })
      .sort({ createdAt: -1 })
      .lean();

    const baseContract =
      dto.agreedContractValue ??
      activeAgreement?.contractValue ??
      project.budget ??
      0;

    let amount = dto.amount ?? 0;
    if (
      (!amount || amount <= 0) &&
      dto.milestonePercent !== undefined &&
      baseContract > 0
    ) {
      amount = roundMoney((baseContract * dto.milestonePercent) / 100);
    }
    amount = roundMoney(amount);
    if (amount <= 0) {
      throw new BadRequestException(
        'Milestone invoice amount must be greater than zero',
      );
    }

    const issueNow = dto.issueImmediately !== false;
    return this.createInvoice(
      {
        customerId: project.customerId.toString(),
        projectId: project._id.toString(),
        agreementId: activeAgreement?._id?.toString(),
        invoiceType: InvoiceType.PROGRESS_MILESTONE,
        milestoneLabel: dto.milestoneLabel.trim(),
        milestonePercent: dto.milestonePercent,
        items: [
          {
            itemType: QuotationItemType.SERVICE,
            description: `${project.title} - ${dto.milestoneLabel.trim()}${
              dto.milestonePercent !== undefined
                ? ` (${dto.milestonePercent}%)`
                : ''
            }`,
            quantity: 1,
            unit: 'milestone',
            unitPrice: amount,
          },
        ],
        discountPercent: 0,
        gstRatePercent: dto.gstRatePercent ?? 0,
        issueDate: dto.issueDate,
        dueDate: dto.dueDate,
        status: issueNow ? InvoiceStatus.ISSUED : InvoiceStatus.DRAFT,
        notes: dto.notes,
      },
      actorId,
      actorRole,
    );
  }

  async createProjectFinalInvoice(
    projectId: string,
    dto: {
      originalContractValue?: number;
      approvedAdditionalWork?: number;
      discountAmount?: number;
      discountPercent?: number;
      gstRatePercent?: number;
      billingMode?: 'BALANCE_ONLY' | 'CUMULATIVE_SUMMARY';
      issueImmediately?: boolean;
      issueDate?: string;
      dueDate?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(projectId);
    if (!project) throw new NotFoundException('Project not found');

    const [activeAgreement, existingInvoices, activeAdvances] =
      await Promise.all([
        this.agreementModel
          .findOne({
            projectId: project._id,
            status: { $in: [AgreementStatus.ACTIVE, AgreementStatus.SIGNED] },
          })
          .sort({ createdAt: -1 })
          .lean(),
        this.invoiceModel
          .find({
            projectId: project._id,
            isDraft: false,
            status: { $ne: InvoiceStatus.CANCELLED },
          })
          .lean(),
        this.advanceModel
          .find({
            projectId: project._id,
            isDraft: false,
            status: { $ne: AdvanceStatus.CANCELLED },
          })
          .lean(),
      ]);

    const existingFinal = existingInvoices.find(
      (inv) => inv.invoiceType === InvoiceType.FINAL,
    );
    if (existingFinal) {
      throw new BadRequestException(
        `Final invoice ${existingFinal.invoiceCode} is already issued for this project. Cancel it or issue a Credit/Debit Note instead.`,
      );
    }

    const originalContractValue = roundMoney(
      dto.originalContractValue ??
        activeAgreement?.contractValue ??
        project.budget ??
        0,
    );
    if (originalContractValue <= 0) {
      throw new BadRequestException(
        'Project contract value is required to calculate the Final Invoice',
      );
    }

    const approvedAdditionalWork = roundMoney(dto.approvedAdditionalWork ?? 0);
    const grossPreDiscount = roundMoney(
      originalContractValue + approvedAdditionalWork,
    );
    const discountAmount = roundMoney(
      dto.discountAmount ??
        (grossPreDiscount * (dto.discountPercent ?? 0)) / 100,
    );
    const netContractPreTax = roundMoney(
      Math.max(0, grossPreDiscount - discountAmount),
    );
    const gstRate = Math.max(0, dto.gstRatePercent ?? 0);
    const totalContractTax = roundMoney((netContractPreTax * gstRate) / 100);
    const revisedContractValue = roundMoney(
      netContractPreTax + totalContractTax,
    );

    const priorInvoicesNet = roundMoney(
      existingInvoices.reduce((sum, inv) => {
        if (OFFICIAL_INVOICED_TYPES.has(inv.invoiceType)) {
          return sum + (inv.grandTotal || 0);
        }
        if (inv.invoiceType === InvoiceType.DEBIT_NOTE) {
          return sum + (inv.grandTotal || 0);
        }
        if (inv.invoiceType === InvoiceType.CREDIT_NOTE) {
          return sum - (inv.grandTotal || 0);
        }
        return sum;
      }, 0),
    );

    const hasAdvanceTaxInvoice = existingInvoices.some(
      (inv) => inv.invoiceType === InvoiceType.ADVANCE_TAX,
    );
    const uninvoicedAdvanceReceived = hasAdvanceTaxInvoice
      ? 0
      : roundMoney(
          activeAdvances.reduce((sum, adv) => sum + (adv.receivedAmount || 0), 0),
        );

    const priorPaymentsTotal = roundMoney(
      existingInvoices.reduce((sum, inv) => sum + (inv.paidAmount || 0), 0) +
        uninvoicedAdvanceReceived,
    );

    const remainingPayableBalance = roundMoney(
      Math.max(
        0,
        revisedContractValue - priorInvoicesNet - uninvoicedAdvanceReceived,
      ),
    );

    if (remainingPayableBalance <= 0) {
      throw new BadRequestException(
        'No remaining unbilled balance exists for this project; prior invoices and advance receipts already cover the revised contract value.',
      );
    }

    const billingMode = dto.billingMode || 'BALANCE_ONLY';
    const issueNow = dto.issueImmediately !== false;
    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();

    const invoiceCode = issueNow
      ? (
          await this.counterService.nextMonthlyDocumentNumber(
            DocumentTypeCode.INV,
            issueDate,
          )
        ).documentNumber
      : this.counterService.createDraftReference(DocumentTypeCode.INV);

    const summaryItems =
      billingMode === 'CUMULATIVE_SUMMARY'
        ? [
            {
              itemType: QuotationItemType.SERVICE,
              description: `${project.title} - Cumulative Contract Final Settlement (Contract: Rs.${originalContractValue.toFixed(
                2,
              )}${
                approvedAdditionalWork > 0
                  ? ` + Addl Work Rs.${approvedAdditionalWork.toFixed(2)}`
                  : ''
              }${
                discountAmount > 0
                  ? ` - Discount Rs.${discountAmount.toFixed(2)}`
                  : ''
              }, Less Prior Invoices Rs.${priorInvoicesNet.toFixed(
                2,
              )} & Advance Receipts Rs.${uninvoicedAdvanceReceived.toFixed(2)})`,
              quantity: 1,
              unit: 'final',
              unitPrice: remainingPayableBalance,
              lineTotal: remainingPayableBalance,
            },
          ]
        : [
            {
              itemType: QuotationItemType.SERVICE,
              description: `${project.title} - Final Balance Invoice (Remaining Contract Balance)`,
              quantity: 1,
              unit: 'final',
              unitPrice: remainingPayableBalance,
              lineTotal: remainingPayableBalance,
            },
          ];

    const created = await this.invoiceModel.create({
      invoiceCode,
      isDraft: !issueNow,
      invoiceType: InvoiceType.FINAL,
      billingMode,
      customerId: project.customerId,
      projectId: project._id,
      agreementId: activeAgreement?._id,
      milestoneLabel: 'Final Completion Settlement',
      items: summaryItems,
      subtotal: remainingPayableBalance,
      additionalChargesTotal: approvedAdditionalWork,
      discountPercent: dto.discountPercent ?? 0,
      discountAmount,
      taxableAmount: remainingPayableBalance,
      gstRatePercent: gstRate,
      gstAmount: 0, // Remaining balance calculated against revisedContractValue already accounts for GST
      approvedAdditionalWork,
      advanceCreditedAmount: uninvoicedAdvanceReceived,
      priorBilledAmount: priorInvoicesNet,
      priorPaidAmount: priorPaymentsTotal,
      grandTotal: remainingPayableBalance,
      paidAmount: 0,
      balanceDue: remainingPayableBalance,
      status: issueNow ? InvoiceStatus.ISSUED : InvoiceStatus.DRAFT,
      issueDate,
      issuedAt: issueNow ? issueDate : undefined,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      notes:
        dto.notes?.trim() ||
        `Revised Contract: Rs.${revisedContractValue.toFixed(2)} | Prior Invoiced: Rs.${priorInvoicesNet.toFixed(2)} | Advance Adjusted: Rs.${uninvoicedAdvanceReceived.toFixed(2)}`,
      createdBy: new Types.ObjectId(actorId),
    });

    if (issueNow) {
      await this.captureAndStoreInvoiceSnapshot(created);
      await created.save();
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: issueNow ? 'FINAL_INVOICE_ISSUED' : 'FINAL_INVOICE_DRAFT_CREATED',
      entityType: 'Invoice',
      entityId: created._id.toString(),
      afterState: {
        invoiceCode,
        projectId,
        billingMode,
        remainingPayableBalance,
        priorInvoicesNet,
        uninvoicedAdvanceReceived,
      },
    });

    return this.findInvoiceById(created._id.toString());
  }

  async getProjectFinancialSummary(projectId: string) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel
      .findById(projectId)
      .populate('customerId', 'customerCode name companyName primaryMobile')
      .lean();
    if (!project) throw new NotFoundException('Project not found');

    const [agreements, quotations, invoices, advances] = await Promise.all([
      this.agreementModel
        .find({
          projectId: project._id,
          status: { $ne: AgreementStatus.CANCELLED },
        })
        .sort({ createdAt: -1 })
        .lean(),
      this.quotationModel
        .find({
          projectId: project._id,
          status: {
            $in: [
              QuotationStatus.ACCEPTED,
              QuotationStatus.APPROVED,
              QuotationStatus.CONVERTED,
            ],
          },
        })
        .sort({ createdAt: -1 })
        .lean(),
      this.invoiceModel
        .find({
          projectId: project._id,
          status: { $ne: InvoiceStatus.CANCELLED },
          isDraft: false,
        })
        .sort({ issueDate: 1 })
        .lean(),
      this.advanceModel
        .find({
          projectId: project._id,
          status: { $ne: AdvanceStatus.CANCELLED },
          isDraft: false,
        })
        .sort({ requestDate: 1 })
        .lean(),
    ]);

    const invoiceIds = invoices.map((i) => i._id);
    const advanceIds = advances.map((a) => a._id);
    const paymentQuery: FilterQuery<PaymentDocument> = {
      $or: [
        { projectId: project._id },
        ...(invoiceIds.length > 0 ? [{ invoiceId: { $in: invoiceIds } }] : []),
        ...(advanceIds.length > 0 ? [{ advanceId: { $in: advanceIds } }] : []),
      ],
    };
    const payments = await this.paymentModel
      .find(paymentQuery)
      .sort({ paidAt: -1 })
      .lean();

    const activeAgreement =
      agreements.find(
        (a) =>
          a.status === AgreementStatus.ACTIVE ||
          a.status === AgreementStatus.SIGNED,
      ) || agreements[0];
    const approvedQuotation = quotations[0];

    const originalContractValue = roundMoney(
      activeAgreement?.contractValue ??
        project.budget ??
        approvedQuotation?.grandTotal ??
        0,
    );

    const officialInvoices = invoices.filter(
      (i) => i.invoiceType !== InvoiceType.PROFORMA,
    );

    const progressInvoices = roundMoney(
      officialInvoices
        .filter((i) => i.invoiceType === InvoiceType.PROGRESS_MILESTONE)
        .reduce((s, i) => s + (i.grandTotal || 0), 0),
    );
    const finalInvoice = roundMoney(
      officialInvoices
        .filter((i) => i.invoiceType === InvoiceType.FINAL)
        .reduce((s, i) => s + (i.grandTotal || 0), 0),
    );
    const manualAndAdvanceInvoices = roundMoney(
      officialInvoices
        .filter(
          (i) =>
            i.invoiceType === InvoiceType.MANUAL_TAX ||
            i.invoiceType === InvoiceType.ADVANCE_TAX,
        )
        .reduce((s, i) => s + (i.grandTotal || 0), 0),
    );
    const debitNotes = roundMoney(
      officialInvoices
        .filter((i) => i.invoiceType === InvoiceType.DEBIT_NOTE)
        .reduce((s, i) => s + (i.grandTotal || 0), 0),
    );
    const creditNotes = roundMoney(
      officialInvoices
        .filter((i) => i.invoiceType === InvoiceType.CREDIT_NOTE)
        .reduce((s, i) => s + (i.grandTotal || 0), 0),
    );

    const totalInvoiced = roundMoney(
      progressInvoices +
        finalInvoice +
        manualAndAdvanceInvoices +
        debitNotes -
        creditNotes,
    );

    const advanceInvoiced = roundMoney(
      advances.reduce((s, a) => s + (a.totalPayableAmount || 0), 0),
    );

    const approvedAdditionalWork = roundMoney(
      officialInvoices.reduce((s, i) => s + (i.approvedAdditionalWork || 0), 0),
    );
    const discounts = roundMoney(
      officialInvoices.reduce((s, i) => s + (i.discountAmount || 0), 0),
    );
    const taxAmount = roundMoney(
      officialInvoices.reduce(
        (s, i) =>
          i.invoiceType === InvoiceType.CREDIT_NOTE
            ? s - (i.gstAmount || 0)
            : s + (i.gstAmount || 0),
        0,
      ) + advances.reduce((s, a) => s + (a.gstAmount || 0), 0),
    );

    const revisedContractValue = roundMoney(
      Math.max(
        0,
        (originalContractValue || totalInvoiced) +
          approvedAdditionalWork -
          discounts,
      ),
    );

    const totalReceived = roundMoney(
      payments.reduce(
        (s, p) => (p.isRefund ? s - (p.amount || 0) : s + (p.amount || 0)),
        0,
      ),
    );
    const advanceReceived = roundMoney(
      payments
        .filter((p) => Boolean(p.advanceId))
        .reduce(
          (s, p) => (p.isRefund ? s - (p.amount || 0) : s + (p.amount || 0)),
          0,
        ),
    );

    const unpaidInvoicesBalance = roundMoney(
      officialInvoices.reduce((s, i) => s + (i.balanceDue || 0), 0),
    );
    const unpaidAdvancesBalance = roundMoney(
      advances.reduce((s, a) => s + (a.balanceDue || 0), 0),
    );
    const outstandingReceivables = roundMoney(
      unpaidInvoicesBalance + unpaidAdvancesBalance,
    );
    const contractBalanceRemaining = roundMoney(
      Math.max(0, revisedContractValue - totalReceived),
    );

    const now = Date.now();
    const overdueAmount = roundMoney(
      officialInvoices
        .filter(
          (i) =>
            i.balanceDue > 0 &&
            i.dueDate &&
            new Date(i.dueDate).getTime() < now,
        )
        .reduce((s, i) => s + (i.balanceDue || 0), 0) +
        advances
          .filter(
            (a) =>
              a.balanceDue > 0 &&
              a.dueDate &&
              new Date(a.dueDate).getTime() < now,
          )
          .reduce((s, a) => s + (a.balanceDue || 0), 0),
    );

    return {
      project,
      originalContractValue,
      approvedAdditionalWork,
      discounts,
      taxAmount,
      revisedContractValue,
      advanceInvoiced,
      advanceReceived,
      progressInvoices,
      finalInvoice,
      manualAndAdvanceInvoices,
      debitNotes,
      creditNotes,
      totalInvoiced,
      totalReceived,
      unpaidInvoicesBalance,
      unpaidAdvancesBalance,
      outstandingReceivables,
      contractBalanceRemaining,
      overdueAmount,
      advances,
      invoices,
      payments,
    };
  }

  async getCustomerStatement(customerId: string) {
    if (!Types.ObjectId.isValid(customerId)) {
      throw new NotFoundException('Customer not found');
    }
    const customer = await this.customerModel.findById(customerId).lean();
    if (!customer) throw new NotFoundException('Customer not found');

    const [invoices, advances, payments] = await Promise.all([
      this.invoiceModel
        .find({
          customerId: customer._id,
          isDraft: false,
          status: { $ne: InvoiceStatus.CANCELLED },
        })
        .sort({ issueDate: 1 })
        .lean(),
      this.advanceModel
        .find({
          customerId: customer._id,
          isDraft: false,
          status: { $ne: AdvanceStatus.CANCELLED },
        })
        .sort({ requestDate: 1 })
        .lean(),
      this.paymentModel
        .find({ customerId: customer._id })
        .populate('invoiceId', 'invoiceCode invoiceType')
        .populate('advanceId', 'advanceCode title')
        .sort({ paidAt: 1 })
        .lean(),
    ]);

    const totalInvoiced = roundMoney(
      invoices
        .filter((i) => i.invoiceType !== InvoiceType.PROFORMA)
        .reduce((sum, i) => {
          if (i.invoiceType === InvoiceType.CREDIT_NOTE) {
            return sum - (i.grandTotal || 0);
          }
          return sum + (i.grandTotal || 0);
        }, 0),
    );
    const totalAdvanceRequested = roundMoney(
      advances.reduce((sum, a) => sum + (a.totalPayableAmount || 0), 0),
    );
    const totalPaidGross = roundMoney(
      payments
        .filter((p) => !p.isRefund)
        .reduce((sum, p) => sum + (p.amount || 0), 0),
    );
    const totalRefunded = roundMoney(
      payments
        .filter((p) => p.isRefund)
        .reduce((sum, p) => sum + (p.amount || 0), 0),
    );
    const totalNetReceived = roundMoney(totalPaidGross - totalRefunded);
    const outstandingBalance = roundMoney(
      invoices.reduce((sum, i) => sum + (i.balanceDue || 0), 0) +
        advances.reduce((sum, a) => sum + (a.balanceDue || 0), 0),
    );

    return {
      customer,
      totalInvoiced,
      totalAdvanceRequested,
      totalPaidGross,
      totalRefunded,
      totalNetReceived,
      outstandingBalance,
      advances,
      invoices,
      payments,
    };
  }

  // =========================================================================
  // INVOICE LISTING, PAYMENTS & REFUNDS
  // =========================================================================

  async listInvoices(query: {
    page?: number;
    limit?: number;
    status?: InvoiceStatus;
    invoiceType?: InvoiceType;
    customerId?: string;
    projectId?: string;
    search?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<InvoiceDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.invoiceType) filter.invoiceType = query.invoiceType;
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    if (query.search) {
      filter.$or = [
        { invoiceCode: { $regex: query.search, $options: 'i' } },
        { milestoneLabel: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.invoiceModel
        .find(filter)
        .populate('customerId', 'customerCode name companyName primaryMobile')
        .populate('projectId', 'projectCode title')
        .populate('quotationId', 'quotationCode')
        .populate('referenceInvoiceId', 'invoiceCode')
        .sort({ issueDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.invoiceModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findInvoiceById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Invoice not found');
    }
    const invoice = await this.invoiceModel
      .findById(id)
      .populate(
        'customerId',
        'customerCode name companyName primaryMobile email billingAddress gstNumber',
      )
      .populate('projectId', 'projectCode title')
      .populate('quotationId', 'quotationCode')
      .populate('agreementId', 'agreementCode title contractValue')
      .populate('referenceInvoiceId', 'invoiceCode grandTotal')
      .lean();
    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  async recordPayment(
    invoiceId: string,
    dto: {
      amount: number;
      method: PaymentMethod;
      customMethodLabel?: string;
      referenceNumber?: string;
      paidAt?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(invoiceId)) {
      throw new NotFoundException('Invoice not found');
    }
    const invoice = await this.invoiceModel.findById(invoiceId);
    if (!invoice) throw new NotFoundException('Invoice not found');

    if (
      invoice.status === InvoiceStatus.CANCELLED ||
      invoice.status === InvoiceStatus.DRAFT ||
      invoice.isDraft
    ) {
      throw new BadRequestException(
        `Cannot record payment on a ${invoice.status} invoice`,
      );
    }
    if (invoice.balanceDue <= 0) {
      throw new BadRequestException('Invoice is already settled in full');
    }

    const amount = roundMoney(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }
    if (amount > roundMoney(invoice.balanceDue + 0.01)) {
      throw new BadRequestException(
        `Payment exceeds remaining balance due (${invoice.balanceDue.toFixed(2)})`,
      );
    }

    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      DocumentTypeCode.RCP,
      paidAt,
    );

    const payment = await this.paymentModel.create({
      paymentCode: allocated.documentNumber,
      receiptCode: allocated.documentNumber,
      invoiceId: invoice._id,
      projectId: invoice.projectId,
      customerId: invoice.customerId,
      amount,
      method: dto.method,
      customMethodLabel: dto.customMethodLabel?.trim(),
      referenceNumber: dto.referenceNumber?.trim(),
      paidAt,
      notes: dto.notes?.trim(),
      isRefund: false,
      recordedBy: new Types.ObjectId(actorId),
    });

    await this.captureAndStoreReceiptSnapshot(payment);
    await payment.save();
    const updatedInvoice = await this.syncInvoiceTotalsFromPayments(invoice._id);

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: payment._id.toString(),
      afterState: {
        receiptCode: allocated.documentNumber,
        invoiceCode: invoice.invoiceCode,
        amount,
        balanceDue: updatedInvoice?.balanceDue ?? 0,
      },
    });

    return {
      payment,
      invoice: await this.findInvoiceById(invoice._id.toString()),
    };
  }

  async recordRefund(
    paymentId: string,
    dto: {
      amount?: number;
      method: PaymentMethod;
      referenceNumber?: string;
      refundReason: string;
      paidAt?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(paymentId)) {
      throw new NotFoundException('Payment not found');
    }
    const original = await this.paymentModel.findById(paymentId);
    if (!original) throw new NotFoundException('Payment not found');
    if (original.isRefund) {
      throw new BadRequestException('Cannot refund a refund record');
    }

    const priorRefunds = await this.paymentModel
      .find({ refundOfPaymentId: original._id, isRefund: true })
      .select('amount')
      .lean();
    const alreadyRefunded = roundMoney(
      priorRefunds.reduce((s, r) => s + (r.amount || 0), 0),
    );
    const maxRefundable = roundMoney(original.amount - alreadyRefunded);
    const refundAmount = roundMoney(dto.amount ?? maxRefundable);

    if (refundAmount <= 0 || refundAmount > roundMoney(maxRefundable + 0.01)) {
      throw new BadRequestException(
        `Invalid refund amount. Maximum refundable is ${maxRefundable.toFixed(2)}`,
      );
    }

    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      DocumentTypeCode.RCP,
      paidAt,
    );

    const refund = await this.paymentModel.create({
      paymentCode: allocated.documentNumber,
      receiptCode: allocated.documentNumber,
      invoiceId: original.invoiceId,
      advanceId: original.advanceId,
      projectId: original.projectId,
      customerId: original.customerId,
      amount: refundAmount,
      method: dto.method,
      referenceNumber: dto.referenceNumber?.trim(),
      paidAt,
      notes: dto.refundReason.trim(),
      isRefund: true,
      refundOfPaymentId: original._id,
      refundReason: dto.refundReason.trim(),
      authorizedBy: new Types.ObjectId(actorId),
      recordedBy: new Types.ObjectId(actorId),
    });

    await this.captureAndStoreReceiptSnapshot(refund);
    await refund.save();

    if (original.invoiceId) {
      await this.syncInvoiceTotalsFromPayments(original.invoiceId);
    }
    if (original.advanceId) {
      await this.syncAdvanceTotalsFromPayments(original.advanceId);
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'PAYMENT_REFUNDED',
      entityType: 'Payment',
      entityId: refund._id.toString(),
      afterState: {
        receiptCode: allocated.documentNumber,
        refundOf: original.paymentCode,
        refundAmount,
        refundReason: dto.refundReason.trim(),
      },
    });

    return refund;
  }

  async listPayments(query: {
    page?: number;
    limit?: number;
    invoiceId?: string;
    advanceId?: string;
    customerId?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<PaymentDocument> = {};
    if (query.invoiceId && Types.ObjectId.isValid(query.invoiceId)) {
      filter.invoiceId = new Types.ObjectId(query.invoiceId);
    }
    if (query.advanceId && Types.ObjectId.isValid(query.advanceId)) {
      filter.advanceId = new Types.ObjectId(query.advanceId);
    }
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }

    const [items, total] = await Promise.all([
      this.paymentModel
        .find(filter)
        .populate('invoiceId', 'invoiceCode invoiceType grandTotal status')
        .populate('advanceId', 'advanceCode title totalPayableAmount status')
        .populate('customerId', 'customerCode name companyName')
        .sort({ paidAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.paymentModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  private async renderLiveReceiptPdf(
    payment: PaymentDocument | Record<string, any>,
  ): Promise<Buffer> {
    const [customer, linkedInvoice, linkedAdvance, terms] = await Promise.all([
      this.customerModel
        .findById(payment.customerId?._id || payment.customerId)
        .lean(),
      payment.invoiceId
        ? this.invoiceModel
            .findById(payment.invoiceId?._id || payment.invoiceId)
            .lean()
        : null,
      payment.advanceId
        ? this.advanceModel
            .findById(payment.advanceId?._id || payment.advanceId)
            .lean()
        : null,
      this.settingsService.getTermsTemplates(),
    ]);

    const code = payment.receiptCode || payment.paymentCode;
    return this.lcwPdfService.generateDocumentPdf({
      templateType: PdfTemplateType.PAYMENT_RECEIPT,
      documentTitle: payment.isRefund
        ? 'PAYMENT REFUND VOUCHER'
        : 'OFFICIAL PAYMENT RECEIPT',
      documentBadge: payment.isRefund ? 'Refund Voucher' : 'Payment Receipt',
      documentNumber: code,
      issueDate: payment.paidAt || new Date(),
      customer: {
        name: customer?.name || 'Customer',
        companyName: customer?.companyName,
        customerCode: customer?.customerCode,
        billingAddress: customer?.billingAddress,
        phone: customer?.primaryMobile,
        email: customer?.email,
        gstin: customer?.gstNumber,
      },
      project: linkedInvoice
        ? {
            agreementRef: linkedInvoice.invoiceCode,
            projectName: `Settlement against ${linkedInvoice.invoiceCode}`,
          }
        : linkedAdvance
          ? {
              agreementRef: linkedAdvance.advanceCode,
              projectName: `Advance settlement: ${linkedAdvance.title}`,
            }
          : undefined,
      sections: [
        {
          title: 'Payment Transaction Details',
          rows: [
            {
              label: 'Payment Mode',
              value: `${payment.method}${
                payment.customMethodLabel ? ` (${payment.customMethodLabel})` : ''
              }`,
            },
            {
              label: 'Transaction Reference',
              value: payment.referenceNumber || 'N/A',
            },
            ...(linkedInvoice
              ? [
                  {
                    label: 'Allocated Invoice',
                    value: `${linkedInvoice.invoiceCode} (${linkedInvoice.invoiceType})`,
                  },
                ]
              : []),
            ...(linkedAdvance
              ? [
                  {
                    label: 'Allocated Advance',
                    value: `${linkedAdvance.advanceCode} (${linkedAdvance.title})`,
                  },
                ]
              : []),
            ...(payment.refundReason
              ? [{ label: 'Refund Reason', value: payment.refundReason }]
              : []),
          ],
        },
      ],
      financialSummary: {
        subtotal: payment.amount,
        taxableValue: payment.amount,
        grandTotal: payment.amount,
        grandTotalLabel: payment.isRefund
          ? 'Total Refund Issued'
          : 'Total Amount Received',
      },
      terms: terms.invoiceTerms,
      notes: payment.notes,
      paymentSnapshot: payment.paymentSettingsSnapshot as
        | ResolvedPdfPaymentSnapshot
        | undefined,
    });
  }

  async generatePaymentReceiptPdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Payment receipt not found');
    }
    const payment = await this.paymentModel.findById(id).lean();
    if (!payment) throw new NotFoundException('Payment receipt not found');

    const code = payment.receiptCode || payment.paymentCode;
    if (payment.pdfSnapshotStorageKey) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-private-documents',
        payment.pdfSnapshotStorageKey,
        false,
      );
      return { filename: `${code}.pdf`, buffer };
    }

    const buffer = await this.renderLiveReceiptPdf(payment);
    return { filename: `${code}.pdf`, buffer };
  }

  // =========================================================================
  // EXPENSES, DASHBOARD & GST REPORT
  // =========================================================================

  async createExpense(
    dto: {
      title: string;
      category: ExpenseCategory;
      amount: number;
      projectId?: string;
      vendorName?: string;
      incurredAt?: string;
      notes?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (dto.projectId) {
      if (!Types.ObjectId.isValid(dto.projectId)) {
        throw new NotFoundException('Project not found');
      }
      const exists = await this.projectModel.exists({ _id: dto.projectId });
      if (!exists) throw new NotFoundException('Project not found');
    }

    const amount = roundMoney(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException('Expense amount must be greater than zero');
    }

    const created = await this.expenseModel.create({
      title: dto.title.trim(),
      category: dto.category,
      amount,
      projectId: dto.projectId ? new Types.ObjectId(dto.projectId) : undefined,
      vendorName: dto.vendorName?.trim(),
      incurredAt: dto.incurredAt ? new Date(dto.incurredAt) : new Date(),
      notes: dto.notes?.trim(),
      recordedBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'EXPENSE_RECORDED',
      entityType: 'Expense',
      entityId: created._id.toString(),
      afterState: { title: created.title, category: created.category, amount },
    });

    return created;
  }

  async listExpenses(query: {
    page?: number;
    limit?: number;
    category?: ExpenseCategory;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<ExpenseDocument> = {};
    if (query.category) filter.category = query.category;

    const [items, total] = await Promise.all([
      this.expenseModel
        .find(filter)
        .populate('projectId', 'projectCode title')
        .sort({ incurredAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.expenseModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async getSummaryAndMonthlyAnalytics() {
    const [activeInvoices, activeAdvances, allPayments, expenses, pendingQuotations] =
      await Promise.all([
        this.invoiceModel
          .find({
            isDraft: false,
            status: { $ne: InvoiceStatus.CANCELLED },
            invoiceType: { $ne: InvoiceType.PROFORMA },
          })
          .select(
            'invoiceType grandTotal paidAmount balanceDue gstAmount status issueDate dueDate',
          )
          .lean(),
        this.advanceModel
          .find({ isDraft: false, status: { $ne: AdvanceStatus.CANCELLED } })
          .select('totalPayableAmount receivedAmount balanceDue gstAmount dueDate')
          .lean(),
        this.paymentModel.find().select('amount isRefund paidAt').lean(),
        this.expenseModel.find().select('amount incurredAt').lean(),
        this.quotationModel.countDocuments({
          status: {
            $in: [
              QuotationStatus.DRAFT,
              QuotationStatus.SENT,
              QuotationStatus.VIEWED,
            ],
          },
        }),
      ]);

    const now = new Date();
    const totalInvoiced = roundMoney(
      activeInvoices.reduce((acc, inv) => {
        if (inv.invoiceType === InvoiceType.CREDIT_NOTE) {
          return acc - (inv.grandTotal || 0);
        }
        return acc + (inv.grandTotal || 0);
      }, 0),
    );
    const totalCollected = roundMoney(
      allPayments.reduce(
        (acc, p) => (p.isRefund ? acc - (p.amount || 0) : acc + (p.amount || 0)),
        0,
      ),
    );
    const outstandingBalance = roundMoney(
      activeInvoices.reduce((acc, inv) => acc + (inv.balanceDue || 0), 0) +
        activeAdvances.reduce((acc, adv) => acc + (adv.balanceDue || 0), 0),
    );
    const totalGst = roundMoney(
      activeInvoices.reduce(
        (acc, inv) =>
          inv.invoiceType === InvoiceType.CREDIT_NOTE
            ? acc - (inv.gstAmount || 0)
            : acc + (inv.gstAmount || 0),
        0,
      ) + activeAdvances.reduce((acc, adv) => acc + (adv.gstAmount || 0), 0),
    );
    const totalExpenses = roundMoney(
      expenses.reduce((acc, exp) => acc + (exp.amount || 0), 0),
    );
    const overdueInvoicesCount = activeInvoices.filter(
      (inv) =>
        inv.balanceDue > 0 &&
        inv.dueDate &&
        new Date(inv.dueDate).getTime() < now.getTime(),
    ).length;

    const months: Array<{
      month: string;
      invoiced: number;
      collected: number;
      expenses: number;
    }> = [];
    for (let i = 5; i >= 0; i -= 1) {
      const ref = new Date(now.getFullYear(), now.getMonth() - i, 15);
      const { year, month } = getBusinessMonthYear(ref);
      const key = `${year}-${String(month).padStart(2, '0')}`;
      months.push({ month: key, invoiced: 0, collected: 0, expenses: 0 });
    }
    const monthMap = new Map(months.map((m) => [m.month, m]));

    for (const inv of activeInvoices) {
      const { year, month } = getBusinessMonthYear(new Date(inv.issueDate));
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const bucket = monthMap.get(key);
      if (bucket) {
        bucket.invoiced = roundMoney(
          bucket.invoiced +
            (inv.invoiceType === InvoiceType.CREDIT_NOTE
              ? -(inv.grandTotal || 0)
              : inv.grandTotal || 0),
        );
      }
    }
    for (const p of allPayments) {
      const { year, month } = getBusinessMonthYear(new Date(p.paidAt));
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const bucket = monthMap.get(key);
      if (bucket) {
        bucket.collected = roundMoney(
          bucket.collected + (p.isRefund ? -(p.amount || 0) : p.amount || 0),
        );
      }
    }
    for (const exp of expenses) {
      const { year, month } = getBusinessMonthYear(new Date(exp.incurredAt));
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const bucket = monthMap.get(key);
      if (bucket) {
        bucket.expenses = roundMoney(bucket.expenses + (exp.amount || 0));
      }
    }

    return {
      totalInvoiced,
      totalCollected,
      outstandingBalance,
      totalGst,
      totalExpenses,
      netCashPosition: roundMoney(totalCollected - totalExpenses),
      pendingQuotations,
      overdueInvoicesCount,
      monthlyAnalytics: months,
    };
  }

  async getGstReport() {
    const invoices = await this.invoiceModel
      .find({
        isDraft: false,
        status: { $ne: InvoiceStatus.CANCELLED },
        invoiceType: { $ne: InvoiceType.PROFORMA },
      })
      .populate('customerId', 'customerCode name companyName gstNumber')
      .sort({ issueDate: -1 })
      .lean();

    const byMonth = new Map<
      string,
      {
        month: string;
        invoiceCount: number;
        taxableAmount: number;
        gstAmount: number;
        grandTotal: number;
      }
    >();

    for (const inv of invoices) {
      const { year, month } = getBusinessMonthYear(new Date(inv.issueDate));
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const entry = byMonth.get(key) || {
        month: key,
        invoiceCount: 0,
        taxableAmount: 0,
        gstAmount: 0,
        grandTotal: 0,
      };
      const sign = inv.invoiceType === InvoiceType.CREDIT_NOTE ? -1 : 1;
      entry.invoiceCount += 1;
      entry.taxableAmount = roundMoney(
        entry.taxableAmount + sign * inv.taxableAmount,
      );
      entry.gstAmount = roundMoney(entry.gstAmount + sign * inv.gstAmount);
      entry.grandTotal = roundMoney(entry.grandTotal + sign * inv.grandTotal);
      byMonth.set(key, entry);
    }

    return {
      monthlySummary: Array.from(byMonth.values()),
      invoices,
    };
  }

  private async renderLiveInvoicePdf(
    inv: InvoiceDocument | Record<string, any>,
  ): Promise<Buffer> {
    const [customer, project, agreement, terms] = await Promise.all([
      this.customerModel.findById(inv.customerId?._id || inv.customerId).lean(),
      inv.projectId
        ? this.projectModel.findById(inv.projectId?._id || inv.projectId).lean()
        : null,
      inv.agreementId
        ? this.agreementModel
            .findById(inv.agreementId?._id || inv.agreementId)
            .lean()
        : null,
      this.settingsService.getTermsTemplates(),
    ]);

    const headingMap: Record<InvoiceType, string> = {
      [InvoiceType.MANUAL_TAX]: 'TAX INVOICE',
      [InvoiceType.ADVANCE_TAX]: 'TAX INVOICE (ADVANCE)',
      [InvoiceType.ADVANCE_REQUEST]: 'ADVANCE INVOICE',
      [InvoiceType.PROFORMA]: 'PROFORMA INVOICE',
      [InvoiceType.PROGRESS_MILESTONE]: 'TAX INVOICE',
      [InvoiceType.FINAL]: 'TAX INVOICE',
      [InvoiceType.CREDIT_NOTE]: 'CREDIT NOTE',
      [InvoiceType.DEBIT_NOTE]: 'DEBIT NOTE',
    };

    const badgeMap: Record<InvoiceType, string> = {
      [InvoiceType.MANUAL_TAX]: 'Tax Invoice',
      [InvoiceType.ADVANCE_TAX]: 'Advance Tax',
      [InvoiceType.ADVANCE_REQUEST]: 'Advance Request',
      [InvoiceType.PROFORMA]: 'Proforma',
      [InvoiceType.PROGRESS_MILESTONE]: inv.milestoneLabel || 'Progress Invoice',
      [InvoiceType.FINAL]: 'Final Invoice',
      [InvoiceType.CREDIT_NOTE]: 'Credit Note',
      [InvoiceType.DEBIT_NOTE]: 'Debit Note',
    };

    const supplyType = inv.supplyType || GstSupplyType.INTRA_STATE;
    const cgstAmount =
      inv.cgstAmount !== undefined && (inv.cgstAmount > 0 || inv.igstAmount > 0)
        ? inv.cgstAmount
        : supplyType === GstSupplyType.INTRA_STATE && inv.gstAmount > 0
          ? roundMoney(inv.gstAmount / 2)
          : 0;
    const sgstAmount =
      inv.sgstAmount !== undefined && (inv.sgstAmount > 0 || inv.igstAmount > 0)
        ? inv.sgstAmount
        : supplyType === GstSupplyType.INTRA_STATE && inv.gstAmount > 0
          ? roundMoney(inv.gstAmount - cgstAmount)
          : 0;
    const igstAmount =
      inv.igstAmount !== undefined && inv.igstAmount > 0
        ? inv.igstAmount
        : supplyType === GstSupplyType.INTER_STATE
          ? inv.gstAmount
          : 0;

    return this.lcwPdfService.generateDocumentPdf({
      templateType: this.getInvoiceTemplateType(inv.invoiceType),
      documentTitle: headingMap[inv.invoiceType as InvoiceType] || 'TAX INVOICE',
      documentBadge: badgeMap[inv.invoiceType as InvoiceType] || inv.invoiceType,
      documentNumber: inv.invoiceCode,
      issueDate: inv.issuedAt || inv.issueDate || new Date(),
      dueDate: inv.dueDate,
      customer: {
        name: customer?.name || 'Customer',
        companyName: customer?.companyName,
        customerCode: customer?.customerCode,
        billingAddress: customer?.billingAddress,
        phone: customer?.primaryMobile,
        email: customer?.email,
        gstin: customer?.gstNumber,
      },
      project:
        project || agreement || inv.placeOfSupply
          ? {
              projectCode: project?.projectCode,
              projectName: project?.title,
              division: project?.division,
              agreementRef: agreement?.agreementCode,
              placeOfSupply: inv.placeOfSupply,
            }
          : undefined,
      items: (inv.items || []).map((item: any) => ({
        itemType: item.itemType,
        description: item.description,
        hsnSac: item.hsnSac,
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        lineTotal: item.lineTotal,
      })),
      financialSummary: {
        subtotal: inv.subtotal,
        discountPercent: inv.discountPercent,
        discountAmount: inv.discountAmount,
        taxableValue: inv.taxableAmount,
        supplyType,
        gstRatePercent: inv.gstRatePercent,
        cgstAmount,
        sgstAmount,
        igstAmount,
        otherCharges: inv.otherCharges || 0,
        roundOff: inv.roundOff || 0,
        grandTotal: inv.grandTotal,
        paidAmount: inv.paidAmount,
        balanceDue: inv.balanceDue,
        priorBilledAmount: inv.priorBilledAmount,
        advanceCreditedAmount: inv.advanceCreditedAmount,
        grandTotalLabel: 'Total Invoice Amount',
      },
      terms: [
        ...(inv.paymentTerms ? [`Payment Terms: ${inv.paymentTerms}`] : []),
        ...terms.invoiceTerms,
      ],
      notes: inv.notes,
      paymentSnapshot: inv.paymentSettingsSnapshot as
        | ResolvedPdfPaymentSnapshot
        | undefined,
    });
  }

  async generateInvoicePdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Invoice not found');
    }
    const inv = await this.invoiceModel.findById(id).lean();
    if (!inv) throw new NotFoundException('Invoice not found');

    if (!inv.isDraft && inv.pdfSnapshotStorageKey) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-private-documents',
        inv.pdfSnapshotStorageKey,
        false,
      );
      return { filename: `${inv.invoiceCode}.pdf`, buffer };
    }

    const buffer = await this.renderLiveInvoicePdf(inv);
    return { filename: `${inv.invoiceCode}.pdf`, buffer };
  }
}

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  LCW_ID_PREFIXES,
  parsePaginationQuery,
  PaymentMethod,
  PdfTemplateType,
  TechnicianPaymentStatus,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import {
  applyDivisionFilter,
  assertDivisionAccess,
} from '../common/guards/department.util';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import { CounterService } from '../database/counter.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import { SettingsService } from '../settings/settings.service';
import { Technician, TechnicianDocument } from '../technicians/technician.schema';
import {
  TechnicianPayment,
  TechnicianPaymentDocument,
} from './technician-payment.schema';

function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

@Injectable()
export class TechnicianPaymentsService {
  constructor(
    @InjectModel(TechnicianPayment.name)
    private readonly model: Model<TechnicianPaymentDocument>,
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    private readonly counters: CounterService,
    private readonly auditLogs: AuditLogsService,
    private readonly pdfService: LcwPdfService,
    private readonly settingsService: SettingsService,
  ) {}

  async list(user: AuthenticatedUser, query: Record<string, string | undefined>) {
    const parsed = parsePaginationQuery(query, { limit: 10 });
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const filter: FilterQuery<TechnicianPaymentDocument> = {};
    if (query.approvalStatus) filter.approvalStatus = query.approvalStatus;
    if (query.technicianId && Types.ObjectId.isValid(query.technicianId)) {
      filter.technicianId = new Types.ObjectId(query.technicianId);
    }
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    applyDivisionFilter(filter as Record<string, unknown>, user, query.division);
    const skip = (parsed.page - 1) * parsed.limit;
    const [data, total] = await Promise.all([
      this.model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parsed.limit).lean(),
      this.model.countDocuments(filter),
    ]);
    return {
      data,
      meta: {
        total,
        page: parsed.page,
        limit: parsed.limit,
        totalPages: Math.max(1, Math.ceil(total / parsed.limit)),
      },
    };
  }

  async create(user: AuthenticatedUser, body: Record<string, unknown>) {
    const techId = String(body.technicianId || '');
    if (!Types.ObjectId.isValid(techId)) {
      throw new BadRequestException('Valid technicianId is required');
    }
    const tech = await this.technicianModel.findById(techId).lean();
    if (!tech) throw new NotFoundException('Technician not found');

    let division =
      (body.division as BusinessDivision) || BusinessDivision.LIFTS_ELEVATORS;
    let projectCode: string | undefined;
    let projectTitle: string | undefined;
    if (typeof body.projectId === 'string' && Types.ObjectId.isValid(body.projectId)) {
      const proj = await this.projectModel.findById(body.projectId).lean();
      if (proj) {
        division = proj.division || division;
        projectCode = proj.projectCode;
        projectTitle = proj.title;
      }
    }
    assertDivisionAccess(user, division);

    const agreedAmount = roundMoney(Number(body.agreedAmount || 0));
    const advancePaid = roundMoney(Number(body.advancePaid || 0));
    const travelExpenses = roundMoney(Number(body.travelExpenses || 0));
    const adjustments = roundMoney(Number(body.adjustments || 0));
    const grossPayable = roundMoney(agreedAmount + travelExpenses + adjustments);
    const pendingBalance = roundMoney(Math.max(0, grossPayable - advancePaid));

    const paymentCode = await this.counters.nextCode(
      'TPAY',
      LCW_ID_PREFIXES.TECHNICIAN_PAYMENT,
    );
    const created = await this.model.create({
      paymentCode,
      technicianId: new Types.ObjectId(techId),
      technicianCode: tech.technicianCode,
      technicianName: tech.fullName,
      ...(typeof body.projectId === 'string' && Types.ObjectId.isValid(body.projectId)
        ? { projectId: new Types.ObjectId(body.projectId) }
        : {}),
      projectCode,
      projectTitle,
      division,
      assignedWork: String(body.assignedWork || 'Project Execution').trim(),
      completedWorkSummary:
        typeof body.completedWorkSummary === 'string'
          ? body.completedWorkSummary.trim()
          : undefined,
      agreedAmount,
      advancePaid,
      travelExpenses,
      adjustments,
      grossPayable,
      paidAmount: 0,
      pendingBalance,
      approvalStatus: TechnicianPaymentStatus.PENDING_SUPERVISOR,
      createdBy: new Types.ObjectId(user.userId),
    });

    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'TECHNICIAN_PAYMENT_CREATED',
      entityType: 'TechnicianPayment',
      entityId: String(created._id),
      afterState: { paymentCode, grossPayable },
    });
    return created.toObject();
  }

  async supervisorApprove(user: AuthenticatedUser, id: string) {
    const updated = await this.model
      .findByIdAndUpdate(
        id,
        {
          $set: {
            approvalStatus: TechnicianPaymentStatus.PENDING_FINANCE,
            supervisorApprovedBy: user.fullName,
            supervisorApprovedAt: new Date(),
          },
        },
        { new: true },
      )
      .lean();
    if (!updated) throw new NotFoundException('Technician payment not found');
    return updated;
  }

  async financeApprove(user: AuthenticatedUser, id: string) {
    const existing = await this.model.findById(id).lean();
    if (!existing) throw new NotFoundException('Technician payment not found');
    const voucherCode =
      existing.voucherCode ||
      (await this.counters.nextCode('TVCH', LCW_ID_PREFIXES.TECHNICIAN_VOUCHER));
    return this.model
      .findByIdAndUpdate(
        id,
        {
          $set: {
            approvalStatus: TechnicianPaymentStatus.APPROVED,
            voucherCode,
            financeApprovedBy: user.fullName,
            financeApprovedAt: new Date(),
          },
        },
        { new: true },
      )
      .lean();
  }

  async markPaid(
    user: AuthenticatedUser,
    id: string,
    body: {
      paidAmount: number;
      paymentMethod?: PaymentMethod;
      transactionRef: string;
      paidAt?: string;
    },
  ) {
    const existing = await this.model.findById(id).lean();
    if (!existing) throw new NotFoundException('Technician payment not found');
    if (
      existing.approvalStatus !== TechnicianPaymentStatus.APPROVED &&
      existing.approvalStatus !== TechnicianPaymentStatus.PAID
    ) {
      throw new BadRequestException('Finance approval required before payout');
    }
    const dup = await this.model
      .findOne({ transactionRef: body.transactionRef.trim(), _id: { $ne: existing._id } })
      .lean();
    if (dup) {
      throw new ConflictException(`Duplicate payout transaction reference ${body.transactionRef}`);
    }
    const paidAmount = roundMoney(Number(existing.paidAmount || 0) + Number(body.paidAmount || 0));
    const pendingBalance = roundMoney(
      Math.max(0, Number(existing.grossPayable || 0) - Number(existing.advancePaid || 0) - paidAmount),
    );
    const slipCode =
      existing.slipCode ||
      (await this.counters.nextCode('TSLP', LCW_ID_PREFIXES.TECHNICIAN_PAYMENT_SLIP));
    const voucherCode =
      existing.voucherCode ||
      (await this.counters.nextCode('TVCH', LCW_ID_PREFIXES.TECHNICIAN_VOUCHER));

    const updated = await this.model
      .findByIdAndUpdate(
        id,
        {
          $set: {
            paidAmount,
            pendingBalance,
            paymentMethod: body.paymentMethod || PaymentMethod.BANK_TRANSFER,
            transactionRef: body.transactionRef.trim(),
            paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
            slipCode,
            voucherCode,
            approvalStatus: TechnicianPaymentStatus.PAID,
          },
        },
        { new: true },
      )
      .lean();

    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'TECHNICIAN_PAYMENT_PAID',
      entityType: 'TechnicianPayment',
      entityId: id,
      afterState: { slipCode, paidAmount, transactionRef: body.transactionRef },
    });
    return updated;
  }

  async listSelfSlips(user: AuthenticatedUser) {
    if (!user.technicianId) throw new ForbiddenException('Technician account required');
    return this.model
      .find({
        technicianId: new Types.ObjectId(user.technicianId),
        approvalStatus: { $in: [TechnicianPaymentStatus.APPROVED, TechnicianPaymentStatus.PAID] },
      })
      .select(
        'paymentCode slipCode projectCode projectTitle division assignedWork completedWorkSummary agreedAmount advancePaid travelExpenses adjustments paidAmount pendingBalance paymentMethod paidAt transactionRef approvalStatus',
      )
      .sort({ updatedAt: -1 })
      .lean();
  }

  async generateSlipPdf(id: string, isVoucher: boolean, restrictTechId?: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Payment slip not found');
    const rec = await this.model.findById(id).lean();
    if (!rec) throw new NotFoundException('Payment slip not found');
    if (restrictTechId && String(rec.technicianId) !== restrictTechId) {
      throw new ForbiddenException('Access denied');
    }
    const tpl = isVoucher
      ? PdfTemplateType.TECHNICIAN_PAYMENT_VOUCHER
      : PdfTemplateType.TECHNICIAN_PAYMENT_SLIP;
    const paymentSnapshot = await this.settingsService.capturePaymentSnapshot(tpl);
    return this.pdfService.generateDocumentPdf({
      templateType: tpl,
      documentTitle: isVoucher ? 'TECHNICIAN PAYMENT VOUCHER' : 'TECHNICIAN PAYMENT SLIP',
      documentBadge: rec.approvalStatus,
      documentNumber: (isVoucher ? rec.voucherCode : rec.slipCode) || rec.paymentCode,
      issueDate: rec.paidAt || new Date(),
      customer: {
        name: rec.technicianName || 'Technician',
        customerCode: rec.technicianCode,
      },
      project: {
        projectCode: rec.projectCode,
        projectName: rec.projectTitle,
        division: rec.division,
      },
      items: [
        {
          description: `Task: ${rec.assignedWork}`,
          quantity: 1,
          unitPrice: rec.agreedAmount,
          lineTotal: rec.agreedAmount,
        },
        ...(rec.travelExpenses > 0
          ? [{ description: 'Approved Travel & Site Expenses', quantity: 1, unitPrice: rec.travelExpenses, lineTotal: rec.travelExpenses }]
          : []),
      ],
      paymentSnapshot,
    });
  }
}

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  isValidOptionalEmail,
  LCW_ID_PREFIXES,
  normalizeIndianMobile,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { CounterService } from '../database/counter.service';
import { Invoice, InvoiceDocument } from '../finance/schemas/invoice.schema';
import { Payment, PaymentDocument } from '../finance/schemas/payment.schema';
import { Job, JobDocument } from '../jobs/job.schema';
import { Project, ProjectDocument } from '../projects/project.schema';
import { Quotation, QuotationDocument } from '../quotations/quotation.schema';
import { Customer, CustomerDocument, CustomerLocation } from './customer.schema';

@Injectable()
export class CustomersService {
  constructor(
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    @InjectModel(Quotation.name)
    private readonly quotationModel: Model<QuotationDocument>,
    @InjectModel(Invoice.name)
    private readonly invoiceModel: Model<InvoiceDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Job.name)
    private readonly jobModel: Model<JobDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async create(
    dto: {
      name: string;
      companyName?: string;
      primaryMobile: string;
      alternateMobile?: string;
      email?: string;
      billingAddress?: string;
      locations?: CustomerLocation[];
      gstNumber?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    const mobile = normalizeIndianMobile(dto.primaryMobile);
    if (!mobile) throw new BadRequestException('Valid mobile number required');
    if (!isValidOptionalEmail(dto.email)) {
      throw new BadRequestException('Invalid email format');
    }

    const customerCode = await this.counterService.nextCode(
      'CUS',
      LCW_ID_PREFIXES.CUSTOMER,
    );

    const customer = await this.customerModel.create({
      customerCode,
      name: dto.name.trim(),
      companyName: dto.companyName?.trim(),
      primaryMobile: mobile,
      alternateMobile: dto.alternateMobile?.trim(),
      email: dto.email?.trim() ? dto.email.trim().toLowerCase() : undefined,
      billingAddress: dto.billingAddress?.trim(),
      locations: dto.locations || [],
      gstNumber: dto.gstNumber?.trim(),
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'CUSTOMER_CREATED',
      entityType: 'Customer',
      entityId: customer._id.toString(),
      afterState: { customerCode, name: customer.name },
    });

    return customer;
  }

  async findAll(query: {
    page?: number | string;
    limit?: number | string;
    search?: string;
    sortBy?: string;
    sortOrder?: string;
  }) {
    const { page, limit, skip, search, sort } = resolveNestPagination(query, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      allowedSortFields: ['createdAt', 'updatedAt', 'customerCode', 'name', 'companyName'],
    });
    const filter: FilterQuery<CustomerDocument> = {};
    if (search) {
      filter.$or = [
        { customerCode: { $regex: search, $options: 'i' } },
        { name: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
        { primaryMobile: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.customerModel
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.customerModel.countDocuments(filter),
    ]);

    return formatNestPaginated(items, total, page, limit);
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Customer not found');
    }
    const customer = await this.customerModel.findById(id).lean();
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async getHistory(id: string) {
    const customer = await this.findById(id);
    const customerObjId = new Types.ObjectId(id);

    const [projects, quotations, invoices, payments] = await Promise.all([
      this.projectModel
        .find({ customerId: customerObjId })
        .sort({ createdAt: -1 })
        .lean(),
      this.quotationModel
        .find({ customerId: customerObjId })
        .sort({ createdAt: -1 })
        .lean(),
      this.invoiceModel
        .find({ customerId: customerObjId })
        .sort({ issueDate: -1 })
        .lean(),
      this.paymentModel
        .find({ customerId: customerObjId })
        .sort({ paidAt: -1 })
        .lean(),
    ]);

    const projectIds = projects.map((p) => p._id);
    const serviceJobs =
      projectIds.length > 0
        ? await this.jobModel
            .find({ projectId: { $in: projectIds } })
            .populate('siteId', 'siteCode siteName')
            .sort({ createdAt: -1 })
            .lean()
        : [];

    return {
      customer,
      projects,
      quotations,
      invoices,
      payments,
      serviceJobs,
    };
  }

  async update(
    id: string,
    dto: Partial<{
      name: string;
      companyName: string;
      alternateMobile: string;
      email: string;
      billingAddress: string;
      locations: CustomerLocation[];
      gstNumber: string;
    }>,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Customer not found');
    }
    const customer = await this.customerModel.findById(id);
    if (!customer) throw new NotFoundException('Customer not found');

    Object.assign(customer, dto);
    await customer.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: customer._id.toString(),
      afterState: dto as Record<string, unknown>,
    });

    return customer;
  }
}

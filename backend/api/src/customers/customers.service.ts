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
import { CounterService } from '../database/counter.service';
import { Customer, CustomerDocument } from './customer.schema';

@Injectable()
export class CustomersService {
  constructor(
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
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

  async findAll(query: { page?: number; limit?: number; search?: string }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<CustomerDocument> = {};
    if (query.search) {
      filter.$or = [
        { customerCode: { $regex: query.search, $options: 'i' } },
        { name: { $regex: query.search, $options: 'i' } },
        { companyName: { $regex: query.search, $options: 'i' } },
        { primaryMobile: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.customerModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.customerModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Customer not found');
    }
    const customer = await this.customerModel.findById(id).lean();
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async update(
    id: string,
    dto: Partial<{
      name: string;
      companyName: string;
      alternateMobile: string;
      email: string;
      billingAddress: string;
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

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  EnquirySource,
  isValidOptionalEmail,
  LCW_ID_PREFIXES,
  LeadStatus,
  normalizeIndianMobile,
  NotificationType,
  ServiceCategory,
  UserStatus,
  UserType,
} from '@lcw/shared';
import * as crypto from 'crypto';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { NotificationsService } from '../notifications/notifications.service';
import { User, UserDocument } from '../users/schemas/user.schema';
import { Enquiry, EnquiryDocument } from './enquiry.schema';

@Injectable()
export class EnquiriesService {
  constructor(
    @InjectModel(Enquiry.name)
    private readonly enquiryModel: Model<EnquiryDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly counterService: CounterService,
    private readonly notificationsService: NotificationsService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async submitPublicEnquiry(
    dto: {
      customerName: string;
      mobile: string;
      email?: string;
      serviceCategory: ServiceCategory;
      location: string;
      projectDescription: string;
      attachmentKeys?: string[];
      sourcePage?: string;
      websiteHoneypot?: string;
    },
    ipAddress?: string,
  ) {
    // Honeypot anti-spam trap: silently reject automated bots without error leak or accept cleanly
    if (dto.websiteHoneypot && dto.websiteHoneypot.trim().length > 0) {
      throw new BadRequestException('Spam verification failed');
    }
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      throw new BadRequestException('Valid Indian mobile number is required');
    }
    if (!isValidOptionalEmail(dto.email)) {
      throw new BadRequestException('Invalid email format');
    }

    const enquiryCode = await this.counterService.nextCode(
      'ENQ',
      LCW_ID_PREFIXES.ENQUIRY,
    );

    const ipHash = ipAddress
      ? crypto.createHash('sha256').update(ipAddress).digest('hex')
      : undefined;

    const existingDuplicate = await this.enquiryModel
      .findOne({
        mobile,
        leadStatus: { $nin: [LeadStatus.LOST, LeadStatus.CONVERTED, LeadStatus.WON] },
      })
      .sort({ createdAt: -1 })
      .select('_id enquiryCode')
      .lean();

    const enquiry = await this.enquiryModel.create({
      enquiryCode,
      source: EnquirySource.WEBSITE,
      customerName: dto.customerName.trim(),
      mobile,
      email: dto.email?.trim() ? dto.email.trim().toLowerCase() : undefined,
      serviceCategory: dto.serviceCategory,
      location: dto.location.trim(),
      projectDescription: dto.projectDescription.trim(),
      attachmentKeys: (dto.attachmentKeys || []).slice(0, 5),
      sourcePage: dto.sourcePage?.trim() || undefined,
      duplicateOfEnquiryId: existingDuplicate?._id,
      leadStatus: LeadStatus.NEW,
      ipHash,
    });

    await this.notificationsService.notifyCrmAdmins({
      type: NotificationType.NEW_ENQUIRY,
      title: `New Website Enquiry (${enquiryCode})`,
      message: `${enquiry.customerName} requested ${enquiry.serviceCategory} at ${enquiry.location}.`,
      entityType: 'Enquiry',
      entityId: enquiry._id.toString(),
    });

    return {
      id: enquiry._id,
      enquiryCode: enquiry.enquiryCode,
      leadStatus: enquiry.leadStatus,
      createdAt: (enquiry as unknown as { createdAt: Date }).createdAt,
    };
  }

  async createManualEnquiry(
    dto: {
      customerName: string;
      mobile: string;
      email?: string;
      serviceCategory: ServiceCategory;
      location: string;
      projectDescription: string;
      source?: EnquirySource;
    },
    actorId: string,
    actorRole: string,
  ) {
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) throw new BadRequestException('Valid mobile number required');
    if (!isValidOptionalEmail(dto.email)) {
      throw new BadRequestException('Invalid email');
    }

    const allowedManualSources = [
      EnquirySource.MANUAL_CRM,
      EnquirySource.PHONE,
      EnquirySource.WHATSAPP,
    ];
    const source =
      dto.source && allowedManualSources.includes(dto.source)
        ? dto.source
        : EnquirySource.MANUAL_CRM;

    const enquiryCode = await this.counterService.nextCode(
      'ENQ',
      LCW_ID_PREFIXES.ENQUIRY,
    );

    const created = await this.enquiryModel.create({
      enquiryCode,
      source,
      customerName: dto.customerName.trim(),
      mobile,
      email: dto.email?.trim() ? dto.email.trim().toLowerCase() : undefined,
      serviceCategory: dto.serviceCategory,
      location: dto.location.trim(),
      projectDescription: dto.projectDescription.trim(),
      leadStatus: LeadStatus.NEW,
      assignedTo: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'MANUAL_ENQUIRY_CREATED',
      entityType: 'Enquiry',
      entityId: created._id.toString(),
      afterState: { enquiryCode, source },
    });

    return created;
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    leadStatus?: LeadStatus;
    source?: EnquirySource;
    assignedTo?: string;
    followUpDue?: boolean;
    search?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<EnquiryDocument> = {};
    if (query.leadStatus) filter.leadStatus = query.leadStatus;
    if (query.source) filter.source = query.source;
    if (query.assignedTo && Types.ObjectId.isValid(query.assignedTo)) {
      filter.assignedTo = new Types.ObjectId(query.assignedTo);
    }
    if (query.followUpDue) {
      filter['followUps.nextFollowUpAt'] = { $lte: new Date() };
      if (!query.leadStatus) {
        filter.leadStatus = { $nin: [LeadStatus.CONVERTED, LeadStatus.LOST] };
      }
    }
    if (query.search) {
      filter.$or = [
        { enquiryCode: { $regex: query.search, $options: 'i' } },
        { customerName: { $regex: query.search, $options: 'i' } },
        { mobile: { $regex: query.search, $options: 'i' } },
        { location: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.enquiryModel
        .find(filter)
        .populate('assignedTo', 'fullName department')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.enquiryModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async assignEnquiry(
    id: string,
    assigneeUserId: string,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Enquiry not found');
    }
    if (!Types.ObjectId.isValid(assigneeUserId)) {
      throw new BadRequestException('Invalid assignee user ID');
    }

    const [enq, assignee] = await Promise.all([
      this.enquiryModel.findById(id),
      this.userModel.findById(assigneeUserId).select('fullName userType status').lean(),
    ]);
    if (!enq) throw new NotFoundException('Enquiry not found');
    if (
      !assignee ||
      assignee.userType !== UserType.CRM_STAFF ||
      assignee.status !== UserStatus.ACTIVE
    ) {
      throw new BadRequestException(
        'Enquiry assignee must be an active CRM staff member',
      );
    }

    const prevAssignee = enq.assignedTo?.toString();
    enq.assignedTo = new Types.ObjectId(assigneeUserId);
    await enq.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ENQUIRY_ASSIGNED',
      entityType: 'Enquiry',
      entityId: enq._id.toString(),
      beforeState: { assignedTo: prevAssignee },
      afterState: { assignedTo: assigneeUserId, assigneeName: assignee.fullName },
    });

    await this.notificationsService.notifyUser({
      recipientUserId: assigneeUserId,
      type: NotificationType.NEW_ENQUIRY,
      title: `Lead Assigned (${enq.enquiryCode})`,
      message: `${enq.customerName} (${enq.serviceCategory}) was assigned to you.`,
      entityType: 'Enquiry',
      entityId: enq._id.toString(),
    });

    return this.enquiryModel
      .findById(enq._id)
      .populate('assignedTo', 'fullName department')
      .lean();
  }

  async updateStatus(
    id: string,
    leadStatus: LeadStatus,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Enquiry not found');
    const enq = await this.enquiryModel.findById(id);
    if (!enq) throw new NotFoundException('Enquiry not found');

    const prev = enq.leadStatus;
    enq.leadStatus = leadStatus;
    await enq.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ENQUIRY_STATUS_UPDATED',
      entityType: 'Enquiry',
      entityId: enq._id.toString(),
      beforeState: { leadStatus: prev },
      afterState: { leadStatus },
    });

    return enq;
  }

  async addFollowUp(
    id: string,
    dto: { note: string; nextFollowUpAt?: string },
    actorId: string,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Enquiry not found');
    const enq = await this.enquiryModel.findById(id);
    if (!enq) throw new NotFoundException('Enquiry not found');

    enq.followUps.push({
      note: dto.note.trim(),
      nextFollowUpAt: dto.nextFollowUpAt
        ? new Date(dto.nextFollowUpAt)
        : undefined,
      createdBy: new Types.ObjectId(actorId),
      createdAt: new Date(),
    });
    await enq.save();
    return enq;
  }

  async convertToCustomer(id: string, actorId: string, actorRole: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Enquiry not found');
    const enq = await this.enquiryModel.findById(id);
    if (!enq) throw new NotFoundException('Enquiry not found');

    if (enq.convertedCustomerId) {
      const existingCustomer = await this.customerModel
        .findById(enq.convertedCustomerId)
        .lean();
      if (existingCustomer) return { enquiry: enq, customer: existingCustomer };
    }

    const customerCode = await this.counterService.nextCode(
      'CUS',
      LCW_ID_PREFIXES.CUSTOMER,
    );
    const customer = await this.customerModel.create({
      customerCode,
      name: enq.customerName,
      primaryMobile: enq.mobile,
      email: enq.email,
      billingAddress: enq.location,
      sourceEnquiryId: enq._id,
      createdBy: new Types.ObjectId(actorId),
    });

    enq.convertedCustomerId = customer._id;
    enq.leadStatus = LeadStatus.CONVERTED;
    await enq.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ENQUIRY_CONVERTED_TO_CUSTOMER',
      entityType: 'Enquiry',
      entityId: enq._id.toString(),
      afterState: { customerCode: customer.customerCode },
    });

    return { enquiry: enq, customer };
  }
}

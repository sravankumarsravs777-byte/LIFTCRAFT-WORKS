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
  LeadPriority,
  LeadStatus,
  normalizeIndianMobile,
  normalizeEnquiryMobile,
  NotificationType,
  ServiceCategory,
  UserStatus,
  UserType,
} from '@lcw/shared';
import * as crypto from 'crypto';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UploadsService } from '../uploads/uploads.service';
import { User, UserDocument } from '../users/schemas/user.schema';
import { Enquiry, EnquiryDocument } from './enquiry.schema';

function isValidUtcCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function parseFollowUpDateInput(raw?: unknown): Date | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      throw new BadRequestException('Invalid follow-up date.');
    }
    return raw;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid follow-up date format.');
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    if (!isValidUtcCalendarDate(year, month, day)) {
      throw new BadRequestException('Invalid calendar date for next follow-up.');
    }
    return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  }

  const isoDateTime =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})$/.exec(
      trimmed,
    );
  if (isoDateTime) {
    const year = Number(isoDateTime[1]);
    const month = Number(isoDateTime[2]);
    const day = Number(isoDateTime[3]);
    const hour = Number(isoDateTime[4]);
    const minute = Number(isoDateTime[5]);
    const second = isoDateTime[6] ? Number(isoDateTime[6]) : 0;
    if (
      !isValidUtcCalendarDate(year, month, day) ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      throw new BadRequestException('Invalid ISO 8601 date-time for next follow-up.');
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid ISO 8601 date-time for next follow-up.');
    }
    return parsed;
  }

  throw new BadRequestException(
    'Invalid next follow-up date. Provide an ISO 8601 UTC date or YYYY-MM-DD.',
  );
}

function toValidDateOrUndefined(raw: unknown): Date | undefined {
  if (!raw) return undefined;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function serializeFollowUpRecord(entry: Record<string, unknown>) {
  const loggedDate = toValidDateOrUndefined(
    entry.loggedAt ?? entry.createdAt ?? entry.addedAt,
  );
  const nextDate = toValidDateOrUndefined(
    entry.nextFollowUpDate ?? entry.nextFollowUpAt,
  );

  return {
    note: typeof entry.note === 'string' ? entry.note : '',
    createdBy: entry.createdBy,
    ...(loggedDate
      ? {
          loggedAt: loggedDate.toISOString(),
          createdAt: loggedDate.toISOString(),
        }
      : {}),
    ...(nextDate
      ? {
          nextFollowUpDate: nextDate.toISOString(),
          nextFollowUpAt: nextDate.toISOString(),
        }
      : {}),
  };
}

export function serializeEnquiryResponse<T extends Record<string, unknown>>(
  doc: T,
): Omit<T, 'followUps'> & {
  followUps: Array<ReturnType<typeof serializeFollowUpRecord>>;
} {
  const plain =
    typeof (doc as { toObject?: () => Record<string, unknown> }).toObject ===
    'function'
      ? (doc as unknown as { toObject: () => Record<string, unknown> }).toObject()
      : { ...doc };
  const rawFollowUps = Array.isArray(plain.followUps)
    ? (plain.followUps as Array<Record<string, unknown>>)
    : [];
  return {
    ...(plain as Omit<T, 'followUps'>),
    followUps: rawFollowUps.map((f) => serializeFollowUpRecord(f)),
  };
}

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
    private readonly uploadsService: UploadsService,
  ) {}

  private async detectDuplicateCandidates(input: {
    mobile?: string;
    email?: string;
  }): Promise<{
    duplicateOfEnquiryId?: Types.ObjectId;
    needsDuplicateReview: boolean;
    duplicateMatchReasons: string[];
  }> {
    const reasons: string[] = [];
    let duplicateOfEnquiryId: Types.ObjectId | undefined;

    const orClauses: Array<Record<string, unknown>> = [];
    if (input.mobile) orClauses.push({ mobile: input.mobile });
    if (input.email) orClauses.push({ email: input.email.toLowerCase() });

    if (orClauses.length > 0) {
      const existingEnquiry = await this.enquiryModel
        .findOne({
          $or: orClauses,
          leadStatus: {
            $nin: [LeadStatus.LOST, LeadStatus.CONVERTED, LeadStatus.WON],
          },
        })
        .sort({ createdAt: -1 })
        .select('_id mobile email')
        .lean();

      if (existingEnquiry) {
        duplicateOfEnquiryId = existingEnquiry._id as Types.ObjectId;
        if (input.mobile && existingEnquiry.mobile === input.mobile) {
          reasons.push('PHONE_MATCH');
        }
        if (
          input.email &&
          existingEnquiry.email?.toLowerCase() === input.email.toLowerCase()
        ) {
          reasons.push('EMAIL_MATCH');
        }
      }

      const custOrClauses: Array<Record<string, unknown>> = [];
      if (input.mobile) custOrClauses.push({ primaryMobile: input.mobile });
      if (input.email) custOrClauses.push({ email: input.email.toLowerCase() });

      if (custOrClauses.length > 0) {
        const existingCustomer = await this.customerModel
          .findOne({ $or: custOrClauses })
          .select('_id')
          .lean();
        if (existingCustomer) {
          reasons.push('EXISTING_CUSTOMER_MATCH');
        }
      }
    }

    return {
      duplicateOfEnquiryId,
      needsDuplicateReview: reasons.length > 0,
      duplicateMatchReasons: reasons,
    };
  }

  async ingestExternalLead(input: {
    source: EnquirySource;
    sourcePlatform?: string;
    customerName: string;
    mobile?: string;
    email?: string;
    serviceCategory?: ServiceCategory;
    location?: string;
    projectDescription?: string;
    priority?: LeadPriority;
    campaignId?: string;
    campaignName?: string;
    adId?: string;
    adName?: string;
    formId?: string;
    formName?: string;
    externalLeadId?: string;
    externalMessageId?: string;
    conversationId?: string;
    websitePage?: string;
    landingPage?: string;
    enquiryForm?: string;
    sourcePage?: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
    receivedAt?: Date;
    idempotencyKey?: string;
    notes?: string;
    consentOptIn?: boolean;
  }): Promise<{
    enquiry: Record<string, unknown>;
    created: boolean;
    duplicate: boolean;
  }> {
    if (input.idempotencyKey) {
      const existingByKey = await this.enquiryModel
        .findOne({ idempotencyKey: input.idempotencyKey })
        .lean();
      if (existingByKey) {
        return {
          enquiry: serializeEnquiryResponse(
            existingByKey as unknown as Record<string, unknown>,
          ),
          created: false,
          duplicate: true,
        };
      }
    }

    if (input.sourcePlatform && input.externalLeadId) {
      const existingExternal = await this.enquiryModel
        .findOne({
          sourcePlatform: input.sourcePlatform,
          externalLeadId: input.externalLeadId,
        })
        .lean();
      if (existingExternal) {
        return {
          enquiry: serializeEnquiryResponse(
            existingExternal as unknown as Record<string, unknown>,
          ),
          created: false,
          duplicate: true,
        };
      }
    }

    const normalizedMobile = input.mobile
      ? normalizeIndianMobile(input.mobile) || input.mobile.trim()
      : undefined;
    const normalizedEmail =
      input.email?.trim() && isValidOptionalEmail(input.email)
        ? input.email.trim().toLowerCase()
        : undefined;

    const dup = await this.detectDuplicateCandidates({
      mobile: normalizedMobile,
      email: normalizedEmail,
    });

    const enquiryCode = await this.counterService.nextCode(
      'ENQ',
      LCW_ID_PREFIXES.ENQUIRY,
    );

    const created = await this.enquiryModel.create({
      enquiryCode,
      source: input.source,
      sourcePlatform: input.sourcePlatform,
      customerName: input.customerName.trim() || 'Unknown Lead',
      mobile: normalizedMobile,
      email: normalizedEmail,
      serviceCategory:
        input.serviceCategory || ServiceCategory.PASSENGER_ELEVATOR,
      location: input.location?.trim() || 'Not specified',
      projectDescription: input.projectDescription?.trim() || '',
      priority: input.priority || LeadPriority.MEDIUM,
      leadStatus: LeadStatus.NEW,
      campaignId: input.campaignId,
      campaignName: input.campaignName,
      adId: input.adId,
      adName: input.adName,
      formId: input.formId,
      formName: input.formName,
      externalLeadId: input.externalLeadId,
      externalMessageId: input.externalMessageId,
      conversationId: input.conversationId,
      websitePage: input.websitePage,
      landingPage: input.landingPage,
      enquiryForm: input.enquiryForm,
      sourcePage: input.sourcePage || input.websitePage,
      referrer: input.referrer,
      utmSource: input.utmSource,
      utmMedium: input.utmMedium,
      utmCampaign: input.utmCampaign,
      utmContent: input.utmContent,
      utmTerm: input.utmTerm,
      receivedAt: input.receivedAt || new Date(),
      idempotencyKey: input.idempotencyKey,
      notes: input.notes,
      consentOptIn: input.consentOptIn ?? true,
      duplicateOfEnquiryId: dup.duplicateOfEnquiryId,
      needsDuplicateReview: dup.needsDuplicateReview,
      duplicateMatchReasons: dup.duplicateMatchReasons,
    });

    await this.notificationsService.notifyCrmAdmins({
      type: NotificationType.NEW_ENQUIRY,
      title: `New ${input.source.replace(/_/g, ' ')} Lead (${enquiryCode})`,
      message: `${created.customerName} (${created.serviceCategory}) received via ${input.source}.`,
      entityType: 'Enquiry',
      entityId: created._id.toString(),
    });

    return {
      enquiry: serializeEnquiryResponse(
        created as unknown as Record<string, unknown>,
      ),
      created: true,
      duplicate: false,
    };
  }

  async submitPublicEnquiry(
    dto: {
      customerName: string;
      mobile: string;
      email?: string;
      serviceCategory: ServiceCategory;
      location: string;
      projectDescription?: string;
      attachmentKeys?: string[];
      sourcePage?: string;
      websitePage?: string;
      landingPage?: string;
      enquiryForm?: string;
      referrer?: string;
      utmSource?: string;
      utmMedium?: string;
      utmCampaign?: string;
      utmContent?: string;
      utmTerm?: string;
      websiteHoneypot?: string;
    },
    ipAddress?: string,
  ) {
    // Honeypot anti-spam trap: reject automated bots without error leak
    if (dto.websiteHoneypot && dto.websiteHoneypot.trim().length > 0) {
      throw new BadRequestException('Spam verification failed');
    }
    const mobile = normalizeEnquiryMobile(dto.mobile);
    if (!mobile) {
      throw new BadRequestException('Valid Indian or international phone number is required');
    }
    if (!isValidOptionalEmail(dto.email)) {
      throw new BadRequestException('Invalid email format');
    }

    const emailNormalized = dto.email?.trim()
      ? dto.email.trim().toLowerCase()
      : undefined;

    const enquiryCode = await this.counterService.nextCode(
      'ENQ',
      LCW_ID_PREFIXES.ENQUIRY,
    );

    const ipHash = ipAddress
      ? crypto.createHash('sha256').update(ipAddress).digest('hex')
      : undefined;

    const dup = await this.detectDuplicateCandidates({
      mobile,
      email: emailNormalized,
    });

    const enquiry = await this.enquiryModel.create({
      enquiryCode,
      source: EnquirySource.WEBSITE,
      sourcePlatform: 'WEBSITE',
      customerName: dto.customerName.trim(),
      mobile,
      email: emailNormalized,
      serviceCategory: dto.serviceCategory,
      location: dto.location.trim(),
      projectDescription: dto.projectDescription?.trim() || '',
      attachmentKeys: (dto.attachmentKeys || []).slice(0, 5),
      sourcePage: dto.sourcePage?.trim() || dto.websitePage?.trim() || undefined,
      websitePage: dto.websitePage?.trim() || dto.sourcePage?.trim() || undefined,
      landingPage: dto.landingPage?.trim() || undefined,
      enquiryForm: dto.enquiryForm?.trim() || undefined,
      referrer: dto.referrer?.trim() || undefined,
      utmSource: dto.utmSource?.trim() || undefined,
      utmMedium: dto.utmMedium?.trim() || undefined,
      utmCampaign: dto.utmCampaign?.trim() || undefined,
      utmContent: dto.utmContent?.trim() || undefined,
      utmTerm: dto.utmTerm?.trim() || undefined,
      receivedAt: new Date(),
      duplicateOfEnquiryId: dup.duplicateOfEnquiryId,
      needsDuplicateReview: dup.needsDuplicateReview,
      duplicateMatchReasons: dup.duplicateMatchReasons,
      leadStatus: LeadStatus.NEW,
      consentOptIn: true,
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
      priority?: LeadPriority;
      campaignName?: string;
      notes?: string;
      nextFollowUpDate?: string;
      assignedTo?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) throw new BadRequestException('Valid mobile number required');
    if (!isValidOptionalEmail(dto.email)) {
      throw new BadRequestException('Invalid email');
    }

    const emailNormalized = dto.email?.trim()
      ? dto.email.trim().toLowerCase()
      : undefined;

    const source = dto.source || EnquirySource.MANUAL_CRM;
    const parsedFollowUp = dto.nextFollowUpDate
      ? parseFollowUpDateInput(dto.nextFollowUpDate)
      : undefined;

    const dup = await this.detectDuplicateCandidates({
      mobile,
      email: emailNormalized,
    });

    const enquiryCode = await this.counterService.nextCode(
      'ENQ',
      LCW_ID_PREFIXES.ENQUIRY,
    );

    const assigneeId =
      dto.assignedTo && Types.ObjectId.isValid(dto.assignedTo)
        ? new Types.ObjectId(dto.assignedTo)
        : new Types.ObjectId(actorId);

    const created = await this.enquiryModel.create({
      enquiryCode,
      source,
      sourcePlatform: source,
      customerName: dto.customerName.trim(),
      mobile,
      email: emailNormalized,
      serviceCategory: dto.serviceCategory,
      location: dto.location.trim(),
      projectDescription: dto.projectDescription.trim(),
      priority: dto.priority || LeadPriority.MEDIUM,
      campaignName: dto.campaignName?.trim() || undefined,
      notes: dto.notes?.trim() || undefined,
      nextFollowUpDate: parsedFollowUp,
      receivedAt: new Date(),
      leadStatus: LeadStatus.NEW,
      assignedTo: assigneeId,
      duplicateOfEnquiryId: dup.duplicateOfEnquiryId,
      needsDuplicateReview: dup.needsDuplicateReview,
      duplicateMatchReasons: dup.duplicateMatchReasons,
      consentOptIn: true,
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'MANUAL_ENQUIRY_CREATED',
      entityType: 'Enquiry',
      entityId: created._id.toString(),
      afterState: { enquiryCode, source },
    });

    return serializeEnquiryResponse(
      created as unknown as Record<string, unknown>,
    );
  }

  async getStats() {
    const now = new Date();
    const [
      totalLeads,
      newLeads,
      websiteLeads,
      whatsappLeads,
      instagramLeads,
      metaAdsLeads,
      googleAdsLeads,
      manualLeads,
      followUpsDue,
      duplicateReviewCount,
    ] = await Promise.all([
      this.enquiryModel.countDocuments({}),
      this.enquiryModel.countDocuments({ leadStatus: LeadStatus.NEW }),
      this.enquiryModel.countDocuments({ source: EnquirySource.WEBSITE }),
      this.enquiryModel.countDocuments({ source: EnquirySource.WHATSAPP }),
      this.enquiryModel.countDocuments({ source: EnquirySource.INSTAGRAM_DM }),
      this.enquiryModel.countDocuments({
        source: {
          $in: [
            EnquirySource.FACEBOOK_LEAD_AD,
            EnquirySource.INSTAGRAM_LEAD_AD,
          ],
        },
      }),
      this.enquiryModel.countDocuments({ source: EnquirySource.GOOGLE_ADS }),
      this.enquiryModel.countDocuments({
        source: {
          $in: [
            EnquirySource.MANUAL_CRM,
            EnquirySource.PHONE,
            EnquirySource.REFERRAL,
          ],
        },
      }),
      this.enquiryModel.countDocuments({
        leadStatus: { $nin: [LeadStatus.CONVERTED, LeadStatus.LOST] },
        $or: [
          { nextFollowUpDate: { $lte: now } },
          { 'followUps.nextFollowUpDate': { $lte: now } },
          { 'followUps.nextFollowUpAt': { $lte: now } },
        ],
      }),
      this.enquiryModel.countDocuments({ needsDuplicateReview: true }),
    ]);

    return {
      totalLeads,
      newLeads,
      websiteLeads,
      whatsappLeads,
      instagramLeads,
      metaAdsLeads,
      googleAdsLeads,
      manualLeads,
      followUpsDue,
      duplicateReviewCount,
    };
  }

  async findAll(query: {
    page?: number | string;
    limit?: number | string;
    leadStatus?: LeadStatus;
    source?: EnquirySource;
    priority?: LeadPriority;
    assignedTo?: string;
    followUpDue?: boolean;
    needsDuplicateReview?: boolean;
    campaign?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    sortBy?: string;
    sortOrder?: string;
  }) {
    const { page, limit, skip, search, sort } = resolveNestPagination(query, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      allowedSortFields: [
        'createdAt',
        'updatedAt',
        'receivedAt',
        'customerName',
        'enquiryCode',
        'leadStatus',
        'priority',
        'source',
        'nextFollowUpDate',
      ],
    });
    const filter: FilterQuery<EnquiryDocument> = {};
    if (query.leadStatus) filter.leadStatus = query.leadStatus;
    if (query.source) filter.source = query.source;
    if (query.priority) filter.priority = query.priority;
    if (query.needsDuplicateReview) filter.needsDuplicateReview = true;
    if (query.campaign?.trim()) {
      const c = query.campaign.trim();
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { campaignName: { $regex: c, $options: 'i' } },
            { utmCampaign: { $regex: c, $options: 'i' } },
          ],
        },
      ];
    }
    if (query.dateFrom || query.dateTo) {
      const createdAtRange: Record<string, Date> = {};
      if (query.dateFrom) {
        const d = new Date(query.dateFrom);
        if (!Number.isNaN(d.getTime())) createdAtRange.$gte = d;
      }
      if (query.dateTo) {
        const d = new Date(query.dateTo);
        if (!Number.isNaN(d.getTime())) {
          d.setUTCHours(23, 59, 59, 999);
          createdAtRange.$lte = d;
        }
      }
      if (Object.keys(createdAtRange).length > 0) {
        filter.createdAt = createdAtRange;
      }
    }
    if (query.assignedTo && Types.ObjectId.isValid(query.assignedTo)) {
      filter.assignedTo = new Types.ObjectId(query.assignedTo);
    }
    if (query.followUpDue) {
      filter.$or = [
        { nextFollowUpDate: { $lte: new Date() } },
        { 'followUps.nextFollowUpDate': { $lte: new Date() } },
        { 'followUps.nextFollowUpAt': { $lte: new Date() } },
      ];
      if (!query.leadStatus) {
        filter.leadStatus = { $nin: [LeadStatus.CONVERTED, LeadStatus.LOST] };
      }
    }
    if (search) {
      const searchFilter = [
        { enquiryCode: { $regex: search, $options: 'i' } },
        { customerName: { $regex: search, $options: 'i' } },
        { mobile: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { location: { $regex: search, $options: 'i' } },
        { campaignName: { $regex: search, $options: 'i' } },
        { externalLeadId: { $regex: search, $options: 'i' } },
      ];
      if (filter.$or) {
        filter.$and = [
          ...(Array.isArray(filter.$and) ? filter.$and : []),
          { $or: filter.$or },
          { $or: searchFilter },
        ];
        delete filter.$or;
      } else {
        filter.$or = searchFilter;
      }
    }

    const [items, total] = await Promise.all([
      this.enquiryModel
        .find(filter)
        .populate('assignedTo', 'fullName department')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.enquiryModel.countDocuments(filter),
    ]);

    const serialized = items.map((item) =>
      serializeEnquiryResponse(item as unknown as Record<string, unknown>),
    );
    return formatNestPaginated(serialized, total, page, limit);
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

    const updatedDoc = await this.enquiryModel
      .findById(enq._id)
      .populate('assignedTo', 'fullName department')
      .lean();
    return updatedDoc
      ? serializeEnquiryResponse(
          updatedDoc as unknown as Record<string, unknown>,
        )
      : null;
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

    return serializeEnquiryResponse(
      enq as unknown as Record<string, unknown>,
    );
  }

  async addFollowUp(
    id: string,
    dto: { note: string; nextFollowUpDate?: string; nextFollowUpAt?: string },
    actorId: string,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Enquiry not found');
    if (typeof dto.note !== 'string' || dto.note.trim().length < 2) {
      throw new BadRequestException(
        'Follow-up note must be at least 2 characters.',
      );
    }

    const rawNextDate = dto.nextFollowUpDate ?? dto.nextFollowUpAt;
    const parsedNextDate = parseFollowUpDateInput(rawNextDate);

    const enq = await this.enquiryModel.findById(id);
    if (!enq) throw new NotFoundException('Enquiry not found');

    const loggedAt = new Date();
    enq.followUps.push({
      note: dto.note,
      loggedAt,
      createdAt: loggedAt,
      ...(parsedNextDate
        ? {
            nextFollowUpDate: parsedNextDate,
            nextFollowUpAt: parsedNextDate,
          }
        : {}),
      createdBy: new Types.ObjectId(actorId),
    });
    if (parsedNextDate) {
      enq.nextFollowUpDate = parsedNextDate;
    }
    await enq.save();
    return serializeEnquiryResponse(
      enq as unknown as Record<string, unknown>,
    );
  }

  async resolveDuplicate(
    id: string,
    dto: { resolution: 'DISMISS_DUPLICATE' | 'LINK_EXISTING'; linkedCustomerId?: string },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Enquiry not found');
    const enq = await this.enquiryModel.findById(id);
    if (!enq) throw new NotFoundException('Enquiry not found');

    if (dto.resolution === 'LINK_EXISTING') {
      if (!dto.linkedCustomerId || !Types.ObjectId.isValid(dto.linkedCustomerId)) {
        throw new BadRequestException('Valid linkedCustomerId required');
      }
      enq.convertedCustomerId = new Types.ObjectId(dto.linkedCustomerId);
      enq.leadStatus = LeadStatus.CONVERTED;
    }
    enq.needsDuplicateReview = false;
    await enq.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ENQUIRY_DUPLICATE_RESOLVED',
      entityType: 'Enquiry',
      entityId: enq._id.toString(),
      afterState: dto,
    });

    return serializeEnquiryResponse(
      enq as unknown as Record<string, unknown>,
    );
  }

  async importCsvLeads(
    rows: Array<{
      customerName: string;
      mobile?: string;
      email?: string;
      location?: string;
      serviceCategory?: ServiceCategory;
      projectDescription?: string;
      campaignName?: string;
      externalLeadId?: string;
    }>,
    source: EnquirySource,
    actorId: string,
    actorRole: string,
  ) {
    let imported = 0;
    let duplicates = 0;
    let failed = 0;
    const errors: Array<{ row: number; reason: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        if (!r.customerName?.trim()) {
          failed++;
          errors.push({ row: i + 1, reason: 'Missing customerName' });
          continue;
        }
        const extId = r.externalLeadId?.trim();
        const res = await this.ingestExternalLead({
          source: source || EnquirySource.GOOGLE_ADS,
          sourcePlatform: source || 'CSV_IMPORT',
          customerName: r.customerName.trim(),
          mobile: r.mobile?.trim(),
          email: r.email?.trim(),
          location: r.location?.trim(),
          serviceCategory: r.serviceCategory || ServiceCategory.PASSENGER_ELEVATOR,
          projectDescription: r.projectDescription?.trim() || 'Imported via CSV',
          campaignName: r.campaignName?.trim(),
          externalLeadId: extId,
          idempotencyKey: extId ? `CSV:${source}:${extId}` : undefined,
        });
        if (res.duplicate) duplicates++;
        else imported++;
      } catch (err) {
        failed++;
        errors.push({
          row: i + 1,
          reason: err instanceof Error ? err.message : 'Invalid row',
        });
      }
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ENQUIRY_CSV_IMPORTED',
      entityType: 'Enquiry',
      entityId: 'bulk-csv',
      afterState: { source, total: rows.length, imported, duplicates, failed },
    });

    return { total: rows.length, imported, duplicates, failed, errors };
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

    // Deduplicate strictly by verified phone or email — NEVER merge by matching name alone.
    const matchClauses: Array<Record<string, unknown>> = [];
    if (enq.mobile) matchClauses.push({ primaryMobile: enq.mobile });
    if (enq.email) matchClauses.push({ email: enq.email.toLowerCase() });

    if (matchClauses.length > 0) {
      const matchedCustomer = await this.customerModel
        .findOne({ $or: matchClauses })
        .lean();
      if (matchedCustomer) {
        enq.convertedCustomerId = matchedCustomer._id as Types.ObjectId;
        enq.leadStatus = LeadStatus.CONVERTED;
        enq.needsDuplicateReview = false;
        await enq.save();

        await this.auditLogsService.log({
          actorUserId: actorId,
          actorRole,
          action: 'ENQUIRY_LINKED_EXISTING_CUSTOMER',
          entityType: 'Enquiry',
          entityId: enq._id.toString(),
          afterState: { customerId: String(matchedCustomer._id) },
        });
        return { enquiry: enq, customer: matchedCustomer };
      }
    }

    if (!enq.mobile) {
      throw new BadRequestException(
        'Mobile number is required before creating a new customer record.',
      );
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
    enq.needsDuplicateReview = false;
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

  async getAttachmentSignedUrl(enquiryId: string, rawStorageKey?: string) {
    if (!Types.ObjectId.isValid(enquiryId)) {
      throw new NotFoundException('Enquiry not found');
    }
    const enq = await this.enquiryModel.findById(enquiryId).lean();
    if (!enq) throw new NotFoundException('Enquiry not found');

    const storageKey = (rawStorageKey || '').trim().replace(/^\/+/, '');
    if (!storageKey) {
      throw new BadRequestException('storageKey query parameter is required');
    }
    const allowedKeys = Array.isArray(enq.attachmentKeys) ? enq.attachmentKeys : [];
    if (!allowedKeys.includes(storageKey)) {
      throw new NotFoundException('Enquiry attachment not found');
    }

    const lower = storageKey.toLowerCase();
    const mimeType = lower.endsWith('.pdf')
      ? 'application/pdf'
      : lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';

    const token = this.uploadsService.createSignedDownloadToken({
      bucket: 'lcw-private-documents',
      storageKey,
      mimeType,
      encrypted: false,
      ttlSeconds: 120,
    });
    return {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 120,
    };
  }
}

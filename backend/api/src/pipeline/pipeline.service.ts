import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  GstSupplyType,
  LCW_ID_PREFIXES,
  parsePaginationQuery,
  ProjectStatus,
  QuotationItemType,
  QuotationStatus,
  SiteSurveyStatus,
  WorkOrderStatus,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import {
  applyDivisionFilter,
  assertDivisionAccess,
} from '../common/guards/department.util';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import { Quotation, QuotationDocument } from '../quotations/quotation.schema';
import { SiteSurvey, SiteSurveyDocument } from './schemas/site-survey.schema';
import { WorkOrder, WorkOrderDocument } from './schemas/work-order.schema';

@Injectable()
export class PipelineService {
  constructor(
    @InjectModel(SiteSurvey.name)
    private readonly surveyModel: Model<SiteSurveyDocument>,
    @InjectModel(WorkOrder.name)
    private readonly workOrderModel: Model<WorkOrderDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Quotation.name)
    private readonly quotationModel: Model<QuotationDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    private readonly counters: CounterService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listSiteSurveys(
    user: AuthenticatedUser,
    query: Record<string, string | undefined>,
  ) {
    const parsed = parsePaginationQuery(query, { limit: 10 });
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const filter: FilterQuery<SiteSurveyDocument> = {};
    if (query.status) filter.status = query.status;
    applyDivisionFilter(filter as Record<string, unknown>, user, query.division);
    const skip = (parsed.page - 1) * parsed.limit;
    const [data, total] = await Promise.all([
      this.surveyModel
        .find(filter)
        .populate('customerId', 'customerCode name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parsed.limit)
        .lean(),
      this.surveyModel.countDocuments(filter),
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

  async createSiteSurvey(
    user: AuthenticatedUser,
    body: Record<string, unknown>,
  ) {
    const division =
      (body.division as BusinessDivision) || BusinessDivision.LIFTS_ELEVATORS;
    assertDivisionAccess(user, division);
    const customerId = String(body.customerId || '');
    if (!Types.ObjectId.isValid(customerId)) {
      throw new BadRequestException('Valid customerId is required');
    }
    const cust = await this.customerModel.findById(customerId).lean();
    if (!cust) throw new NotFoundException('Customer not found');

    const surveyCode = await this.counters.nextCode(
      'SURVEY',
      LCW_ID_PREFIXES.SITE_SURVEY,
    );
    const created = await this.surveyModel.create({
      surveyCode,
      customerId: new Types.ObjectId(customerId),
      title: String(body.title || 'Site Technical Survey').trim(),
      division,
      siteAddress: String(body.siteAddress || cust.billingAddress || '').trim(),
      googleMapsLink:
        typeof body.googleMapsLink === 'string' ? body.googleMapsLink.trim() : undefined,
      floors: Number(body.floors || 4),
      stops: Number(body.stops || 4),
      capacityPersons: Number(body.capacityPersons || 6),
      powerSupply:
        typeof body.powerSupply === 'string' ? body.powerSupply : '3 Phase, 415V, 50Hz',
      recommendations:
        typeof body.recommendations === 'string' ? body.recommendations : undefined,
      status: SiteSurveyStatus.COMPLETED,
      surveyedBy: new Types.ObjectId(user.userId),
    });

    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'SITE_SURVEY_CREATED',
      entityType: 'SiteSurvey',
      entityId: String(created._id),
      afterState: { surveyCode, division },
    });
    return created.toObject();
  }

  async approveSiteSurvey(user: AuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Site survey not found');
    const updated = await this.surveyModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            status: SiteSurveyStatus.APPROVED,
            approvedBy: new Types.ObjectId(user.userId),
          },
        },
        { new: true },
      )
      .lean();
    if (!updated) throw new NotFoundException('Site survey not found');
    return updated;
  }

  async convertSurveyToQuotation(user: AuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Site survey not found');
    const survey = await this.surveyModel.findById(id).lean();
    if (!survey) throw new NotFoundException('Site survey not found');

    const quotationCode = await this.counters.nextCode(
      'QUO',
      LCW_ID_PREFIXES.QUOTATION,
    );
    const quotation = await this.quotationModel.create({
      quotationCode,
      customerId: survey.customerId,
      title: survey.title,
      division: survey.division,
      status: QuotationStatus.DRAFT,
      version: 1,
      supplyType: GstSupplyType.INTRA_STATE,
      gstRatePercent: 18,
      items: [
        {
          itemType: QuotationItemType.SERVICE,
          description: `Supply & Installation (${survey.title})`,
          quantity: 1,
          unit: 'Set',
          unitPrice: 0,
        },
      ],
      createdBy: new Types.ObjectId(user.userId),
    });

    await this.surveyModel.findByIdAndUpdate(id, {
      $set: {
        status: SiteSurveyStatus.CONVERTED_TO_QUOTATION,
        quotationId: quotation._id,
      },
    });
    return { quotation: quotation.toObject(), surveyId: id };
  }

  async listWorkOrders(
    user: AuthenticatedUser,
    query: Record<string, string | undefined>,
  ) {
    const parsed = parsePaginationQuery(query, { limit: 10 });
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const filter: FilterQuery<WorkOrderDocument> = {};
    if (query.status) filter.status = query.status;
    applyDivisionFilter(filter as Record<string, unknown>, user, query.division);
    const skip = (parsed.page - 1) * parsed.limit;
    const [data, total] = await Promise.all([
      this.workOrderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parsed.limit).lean(),
      this.workOrderModel.countDocuments(filter),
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

  async createWorkOrder(user: AuthenticatedUser, body: Record<string, unknown>) {
    const division =
      (body.division as BusinessDivision) || BusinessDivision.LIFTS_ELEVATORS;
    assertDivisionAccess(user, division);
    const customerId = String(body.customerId || '');
    if (!Types.ObjectId.isValid(customerId)) {
      throw new BadRequestException('Valid customerId is required');
    }
    const cust = await this.customerModel.findById(customerId).lean();
    if (!cust) throw new NotFoundException('Customer not found');

    const workOrderCode = await this.counters.nextCode(
      'WO',
      LCW_ID_PREFIXES.WORK_ORDER,
    );
    const created = await this.workOrderModel.create({
      workOrderCode,
      customerId: new Types.ObjectId(customerId),
      customerName: cust.name,
      ...(typeof body.quotationId === 'string' && Types.ObjectId.isValid(body.quotationId)
        ? { quotationId: new Types.ObjectId(body.quotationId) }
        : {}),
      title: String(body.title || 'Project Work Order').trim(),
      division,
      siteAddress:
        typeof body.siteAddress === 'string' ? body.siteAddress : cust.billingAddress,
      scopeOfWork: typeof body.scopeOfWork === 'string' ? body.scopeOfWork : undefined,
      contractValue: Number(body.contractValue || 0),
      status: WorkOrderStatus.DRAFT,
      createdBy: new Types.ObjectId(user.userId),
    });

    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'WORK_ORDER_CREATED',
      entityType: 'WorkOrder',
      entityId: String(created._id),
      afterState: { workOrderCode },
    });
    return created.toObject();
  }

  async convertWorkOrderToProject(user: AuthenticatedUser, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Work order not found');
    const wo = await this.workOrderModel.findById(id).lean();
    if (!wo) throw new NotFoundException('Work order not found');
    const projectCode = await this.counters.nextCode('PRJ', LCW_ID_PREFIXES.PROJECT);
    const proj = await this.projectModel.create({
      projectCode,
      customerId: wo.customerId,
      quotationId: wo.quotationId,
      agreementId: wo.agreementId,
      workOrderId: wo._id,
      title: wo.title,
      division: wo.division,
      status: wo.supervisorId ? ProjectStatus.ASSIGNED : ProjectStatus.PLANNED,
      budget: wo.contractValue,
      siteAddress: wo.siteAddress,
      googleMapsLink: wo.googleMapsLink,
      createdBy: new Types.ObjectId(user.userId),
    });
    await this.workOrderModel.findByIdAndUpdate(id, {
      $set: { status: WorkOrderStatus.ACTIVE, projectId: proj._id },
    });
    return proj.toObject();
  }
}

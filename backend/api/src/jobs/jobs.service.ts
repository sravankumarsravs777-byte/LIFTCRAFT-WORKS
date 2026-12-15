import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  AssignmentStatus,
  BusinessDivision,
  DocumentTypeCode,
  JobPriority,
  JobStatus,
  JobType,
  LCW_ID_PREFIXES,
  NotificationType,
  PdfTemplateType,
  VerificationStatus,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import {
  Assignment,
  AssignmentDocument,
} from '../assignments/assignment.schema';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { TransactionService } from '../database/transaction.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import {
  ResolvedPdfPaymentSnapshot,
  SettingsService,
} from '../settings/settings.service';
import { Site, SiteDocument } from '../sites/site.schema';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';
import { UploadsService } from '../uploads/uploads.service';
import { Job, JobDocument } from './job.schema';

@Injectable()
export class JobsService {
  constructor(
    @InjectModel(Job.name) private readonly jobModel: Model<JobDocument>,
    @InjectModel(Site.name) private readonly siteModel: Model<SiteDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Assignment.name)
    private readonly assignmentModel: Model<AssignmentDocument>,
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    private readonly counterService: CounterService,
    private readonly transactionService: TransactionService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly uploadsService: UploadsService,
    private readonly settingsService: SettingsService,
    private readonly lcwPdfService: LcwPdfService,
  ) {}

  async create(
    dto: {
      siteId: string;
      title: string;
      description?: string;
      division: BusinessDivision;
      priority?: JobPriority;
      jobType?: JobType;
      amcContractId?: string;
      scheduledDate?: string;
      checklistTemplate?: Array<{
        itemId: string;
        label: string;
        required?: boolean;
      }>;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(dto.siteId)) {
      throw new NotFoundException('Site not found');
    }
    const site = await this.siteModel.findById(dto.siteId);
    if (!site) throw new NotFoundException('Site not found');

    const jobCode = await this.counterService.nextCode(
      'JOB',
      LCW_ID_PREFIXES.JOB,
    );

    const job = await this.jobModel.create({
      jobCode,
      projectId: site.projectId,
      siteId: site._id,
      title: dto.title.trim(),
      description: dto.description?.trim(),
      division: dto.division,
      priority: dto.priority || JobPriority.MEDIUM,
      jobType: dto.jobType || JobType.INSTALLATION,
      amcContractId:
        dto.amcContractId && Types.ObjectId.isValid(dto.amcContractId)
          ? new Types.ObjectId(dto.amcContractId)
          : undefined,
      status: JobStatus.OPEN,
      scheduledDate: dto.scheduledDate ? new Date(dto.scheduledDate) : undefined,
      checklistTemplate: (dto.checklistTemplate || []).map((c) => ({
        itemId: c.itemId,
        label: c.label,
        required: c.required ?? true,
      })),
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'JOB_CREATED',
      entityType: 'Job',
      entityId: job._id.toString(),
      afterState: { jobCode, siteId: site._id.toString(), title: job.title },
    });

    return job;
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    siteId?: string;
    status?: JobStatus;
    priority?: JobPriority;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<JobDocument> = {};
    if (query.siteId && Types.ObjectId.isValid(query.siteId)) {
      filter.siteId = new Types.ObjectId(query.siteId);
    }
    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;

    const [items, total] = await Promise.all([
      this.jobModel
        .find(filter)
        .populate('siteId', 'siteCode siteName registeredAddress')
        .populate('activeTechnicianIds', 'technicianCode firstName lastName mobile')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.jobModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Job not found');
    const job = await this.jobModel
      .findById(id)
      .populate('siteId', 'siteCode siteName registeredAddress registeredCoordinates')
      .populate('projectId', 'projectCode title division')
      .populate('activeTechnicianIds', 'technicianCode firstName lastName mobile')
      .lean();
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  async assignTechnicians(
    jobId: string,
    technicianIds: string[],
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundException('Job not found');
    const job = await this.jobModel.findById(jobId);
    if (!job) throw new NotFoundException('Job not found');

    const objectIds = technicianIds.map((id) => {
      if (!Types.ObjectId.isValid(id)) {
        throw new BadRequestException(`Invalid technician ID: ${id}`);
      }
      return new Types.ObjectId(id);
    });

    const techs = await this.technicianModel
      .find({ _id: { $in: objectIds } })
      .lean();
    if (techs.length !== objectIds.length) {
      throw new BadRequestException('One or more technicians not found');
    }

    for (const tech of techs) {
      if (
        tech.verificationStatus !== VerificationStatus.VERIFIED ||
        !tech.isActive
      ) {
        throw new BadRequestException(
          `Technician ${tech.technicianCode} is not verified and active; unapproved technicians cannot receive jobs`,
        );
      }
    }

    const createdAssignments = [];
    for (const tech of techs) {
      const existingActive = await this.assignmentModel.findOne({
        jobId: job._id,
        technicianId: tech._id,
        status: AssignmentStatus.ACTIVE,
      });
      if (existingActive) continue;

      const assignment = await this.assignmentModel.create({
        jobId: job._id,
        siteId: job.siteId,
        technicianId: tech._id,
        status: AssignmentStatus.ACTIVE,
        assignedAt: new Date(),
        assignedBy: new Types.ObjectId(actorId),
      });
      createdAssignments.push(assignment);

      if (
        !job.activeTechnicianIds.some(
          (id) => id.toString() === tech._id.toString(),
        )
      ) {
        job.activeTechnicianIds.push(tech._id);
      }

      await this.notificationsService.notifyUser({
        recipientUserId: tech.userId.toString(),
        type: NotificationType.JOB_ASSIGNED,
        title: `New Job Assigned (${job.jobCode})`,
        message: `You have been assigned to ${job.title}.`,
        entityType: 'Job',
        entityId: job._id.toString(),
      });
    }

    if (job.status === JobStatus.OPEN && job.activeTechnicianIds.length > 0) {
      job.status = JobStatus.ASSIGNED;
    }
    await job.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'JOB_TECHNICIANS_ASSIGNED',
      entityType: 'Job',
      entityId: job._id.toString(),
      afterState: {
        jobCode: job.jobCode,
        assignedTechnicianIds: technicianIds,
      },
    });

    return { job, createdAssignments };
  }

  /**
   * Non-destructive reassignment: closes the previous technician's assignment
   * while preserving start/end dates, work summary, and all previous reports.
   */
  async reassignTechnician(
    jobId: string,
    dto: {
      previousTechnicianId: string;
      newTechnicianId: string;
      reason: string;
      workSummary?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (
      !Types.ObjectId.isValid(jobId) ||
      !Types.ObjectId.isValid(dto.previousTechnicianId) ||
      !Types.ObjectId.isValid(dto.newTechnicianId)
    ) {
      throw new BadRequestException('Invalid ID provided');
    }

    const txResult = await this.transactionService.run(async (session) => {
      const job = await this.jobModel.findById(jobId).session(session ?? null);
      if (!job) throw new NotFoundException('Job not found');

      const prevAssignment = await this.assignmentModel
        .findOne({
          jobId: job._id,
          technicianId: new Types.ObjectId(dto.previousTechnicianId),
          status: AssignmentStatus.ACTIVE,
        })
        .session(session ?? null);
      if (!prevAssignment) {
        throw new NotFoundException(
          'Active assignment for the previous technician was not found',
        );
      }

      const newTech = await this.technicianModel
        .findById(dto.newTechnicianId)
        .session(session ?? null)
        .lean();
      if (!newTech) {
        throw new NotFoundException('Replacement technician not found');
      }
      if (
        newTech.verificationStatus !== VerificationStatus.VERIFIED ||
        !newTech.isActive
      ) {
        throw new BadRequestException(
          'Replacement technician must be verified and active',
        );
      }

      prevAssignment.status = AssignmentStatus.REASSIGNED;
      prevAssignment.endedAt = new Date();
      prevAssignment.reassignedBy = new Types.ObjectId(actorId);
      prevAssignment.reassignmentReason = dto.reason.trim();
      if (dto.workSummary) {
        prevAssignment.workSummary = dto.workSummary.trim();
      }
      await prevAssignment.save({ session });

      const [newAssignment] = await this.assignmentModel.create(
        [
          {
            jobId: job._id,
            siteId: job.siteId,
            technicianId: newTech._id,
            status: AssignmentStatus.ACTIVE,
            assignedAt: new Date(),
            assignedBy: new Types.ObjectId(actorId),
            replacedAssignmentId: prevAssignment._id,
          },
        ],
        { session },
      );

      job.activeTechnicianIds = job.activeTechnicianIds.filter(
        (id) => id.toString() !== dto.previousTechnicianId,
      );
      if (
        !job.activeTechnicianIds.some(
          (id) => id.toString() === newTech._id.toString(),
        )
      ) {
        job.activeTechnicianIds.push(newTech._id);
      }
      await job.save({ session });

      await this.auditLogsService.log(
        {
          actorUserId: actorId,
          actorRole,
          action: 'JOB_TECHNICIAN_REASSIGNED',
          entityType: 'Job',
          entityId: job._id.toString(),
          beforeState: {
            previousTechnicianId: dto.previousTechnicianId,
            previousAssignmentId: prevAssignment._id.toString(),
          },
          afterState: {
            newTechnicianId: dto.newTechnicianId,
            newAssignmentId: newAssignment._id.toString(),
            reason: dto.reason,
          },
        },
        session,
      );

      return {
        previousAssignment: prevAssignment,
        newAssignment,
        job,
        newTechUserId: newTech.userId.toString(),
      };
    });

    await this.notificationsService.notifyUser({
      recipientUserId: txResult.newTechUserId,
      type: NotificationType.JOB_ASSIGNED,
      title: `Job Reassigned to You (${txResult.job.jobCode})`,
      message: `You have been assigned to ${txResult.job.title}.`,
      entityType: 'Job',
      entityId: txResult.job._id.toString(),
    });

    return {
      previousAssignment: txResult.previousAssignment,
      newAssignment: txResult.newAssignment,
      job: txResult.job,
    };
  }

  async getAssignmentHistory(jobId: string) {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundException('Job not found');
    return this.assignmentModel
      .find({ jobId: new Types.ObjectId(jobId) })
      .populate('technicianId', 'technicianCode firstName lastName mobile')
      .populate('assignedBy', 'fullName')
      .populate('reassignedBy', 'fullName')
      .sort({ assignedAt: -1 })
      .lean();
  }

  async issueServiceReport(
    jobId: string,
    dto: {
      findings?: string;
      customerSignoffName?: string;
      issueDate?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundException('Job not found');
    const job = await this.jobModel.findById(jobId);
    if (!job) throw new NotFoundException('Job not found');

    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();
    if (!job.serviceReportCode) {
      const allocated = await this.counterService.nextMonthlyDocumentNumber(
        DocumentTypeCode.SRV,
        issueDate,
      );
      job.serviceReportCode = allocated.documentNumber;
      job.serviceReportIssuedAt = issueDate;
    }
    if (dto.findings !== undefined) {
      job.serviceReportFindings = dto.findings.trim();
    }
    const snapshot = await this.settingsService.capturePaymentSnapshot(
      PdfTemplateType.SERVICE_REPORT,
    );
    job.serviceReportSnapshot = snapshot as unknown as Record<string, unknown>;

    const pdfBuffer = await this.renderServiceReportBuffer(
      job,
      snapshot,
      dto.customerSignoffName,
    );
    const stored = await this.uploadsService.storeBuffer({
      buffer: pdfBuffer,
      bucket: 'lcw-private-documents',
      folder: `service-reports/${job.jobCode}`,
      fileName: `${job.serviceReportCode}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    job.serviceReportPdfKey = stored.storageKey;
    await job.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'SERVICE_REPORT_ISSUED',
      entityType: 'Job',
      entityId: job._id.toString(),
      afterState: { serviceReportCode: job.serviceReportCode },
    });

    return this.findById(jobId);
  }

  private async renderServiceReportBuffer(
    job: JobDocument,
    snapshot?: ResolvedPdfPaymentSnapshot,
    customerSignoffName?: string,
  ): Promise<Buffer> {
    const site = await this.siteModel.findById(job.siteId).lean();
    const project =
      job.projectId || site?.projectId
        ? await this.projectModel
            .findById(job.projectId || site?.projectId)
            .lean()
        : null;
    const customer = project?.customerId
      ? await this.customerModel.findById(project.customerId).lean()
      : null;
    const techs = job.activeTechnicianIds.length
      ? await this.technicianModel
          .find({ _id: { $in: job.activeTechnicianIds } })
          .lean()
      : [];

    const reportNumber = job.serviceReportCode || `DRAFT-SRV-${job.jobCode}`;
    const techNames = techs
      .map((t) => `${t.firstName} ${t.lastName} (${t.technicianCode})`)
      .join(', ');

    return this.lcwPdfService.generateDocumentPdf({
      templateType: PdfTemplateType.SERVICE_REPORT,
      documentTitle: 'FIELD SERVICE REPORT',
      documentBadge: job.jobType.replace(/_/g, ' '),
      documentNumber: reportNumber,
      issueDate: job.serviceReportIssuedAt || new Date(),
      customer: {
        name: customer?.name || 'Site Customer',
        companyName: customer?.companyName,
        customerCode: customer?.customerCode,
        billingAddress: customer?.billingAddress,
        phone: customer?.primaryMobile,
        email: customer?.email,
      },
      project: {
        projectCode: job.jobCode,
        projectName: job.title,
        division: job.division,
        projectLocation: site?.registeredAddress || site?.siteName,
      },
      sections: [
        {
          title: 'Service Visit Summary & Technical Findings',
          rows: [
            { label: 'Work Order / Job', value: `${job.jobCode} - ${job.title}` },
            {
              label: 'Site',
              value: site ? `${site.siteCode} (${site.siteName})` : 'N/A',
            },
            { label: 'Job Type / Status', value: `${job.jobType} / ${job.status}` },
            { label: 'Assigned Technician(s)', value: techNames || 'Unassigned' },
            {
              label: 'Findings & Action Taken',
              value:
                job.serviceReportFindings ||
                job.description ||
                'Standard inspection, preventive lubrication, and operational test performed.',
            },
          ],
        },
      ],
      checklist: (job.checklistTemplate || []).map((c) => ({
        label: c.label,
        status: job.status === JobStatus.COMPLETED ? 'PASSED' : 'CHECKED',
        remarks: c.required ? 'Mandatory check' : 'Optional',
      })),
      terms: [
        'All service safety procedures and interlock inspections were verified before equipment handover.',
      ],
      preparedBy: techNames || undefined,
      showCustomerSignature: true,
      customerSignatureName: customerSignoffName,
      paymentSnapshot: snapshot,
    });
  }

  async generateServiceReportPdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Job not found');
    const job = await this.jobModel.findById(id);
    if (!job) throw new NotFoundException('Job not found');

    if (job.serviceReportPdfKey && job.serviceReportCode) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-private-documents',
        job.serviceReportPdfKey,
        false,
      );
      return { filename: `${job.serviceReportCode}.pdf`, buffer };
    }

    const buffer = await this.renderServiceReportBuffer(
      job,
      job.serviceReportSnapshot as ResolvedPdfPaymentSnapshot | undefined,
    );
    return {
      filename: `${job.serviceReportCode || job.jobCode}-service-report.pdf`,
      buffer,
    };
  }
}

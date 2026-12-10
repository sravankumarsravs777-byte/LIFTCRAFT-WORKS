import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  AssignmentStatus,
  JobStatus,
  LeadStatus,
  MaterialRequestStatus,
  NotificationType,
  ProgressStatus,
  ProjectStatus,
  SiteStatus,
} from '@lcw/shared';
import { Model, Types } from 'mongoose';
import { AmcService } from '../amc/amc.service';
import {
  Assignment,
  AssignmentDocument,
} from '../assignments/assignment.schema';
import { AuditLog, AuditLogDocument } from '../audit-logs/audit-log.schema';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { Enquiry, EnquiryDocument } from '../enquiries/enquiry.schema';
import { FinanceService } from '../finance/finance.service';
import { GpsCheckin, GpsCheckinDocument } from '../gps/gps-checkin.schema';
import { Job, JobDocument } from '../jobs/job.schema';
import {
  MaterialRequest,
  MaterialRequestDocument,
} from '../materials/schemas/material-request.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import { Site, SiteDocument } from '../sites/site.schema';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';
import {
  SiteProgress,
  SiteProgressDocument,
} from './schemas/site-progress.schema';
import { SiteReport, SiteReportDocument } from './schemas/site-report.schema';

@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(SiteProgress.name)
    private readonly progressModel: Model<SiteProgressDocument>,
    @InjectModel(SiteReport.name)
    private readonly reportModel: Model<SiteReportDocument>,
    @InjectModel(Assignment.name)
    private readonly assignmentModel: Model<AssignmentDocument>,
    @InjectModel(Job.name) private readonly jobModel: Model<JobDocument>,
    @InjectModel(Site.name) private readonly siteModel: Model<SiteDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Enquiry.name)
    private readonly enquiryModel: Model<EnquiryDocument>,
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    @InjectModel(MaterialRequest.name)
    private readonly materialRequestModel: Model<MaterialRequestDocument>,
    @InjectModel(GpsCheckin.name)
    private readonly gpsModel: Model<GpsCheckinDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditModel: Model<AuditLogDocument>,
    private readonly notificationsService: NotificationsService,
    private readonly financeService: FinanceService,
    private readonly amcService: AmcService,
  ) {}

  private mapProgressToJobStatus(progress: ProgressStatus): JobStatus | null {
    switch (progress) {
      case ProgressStatus.WORK_STARTED:
      case ProgressStatus.WORK_IN_PROGRESS:
        return JobStatus.IN_PROGRESS;
      case ProgressStatus.WORK_PAUSED:
        return JobStatus.PAUSED;
      case ProgressStatus.MATERIAL_REQUIRED:
      case ProgressStatus.MATERIAL_EXHAUSTED:
      case ProgressStatus.WAITING_FOR_MATERIAL:
        return JobStatus.WAITING_MATERIAL;
      case ProgressStatus.WORK_COMPLETED:
        return JobStatus.COMPLETED;
      case ProgressStatus.FOLLOW_UP_REQUIRED:
        return JobStatus.FOLLOW_UP_REQUIRED;
      default:
        return null;
    }
  }

  async recordMobileProgress(
    technicianId: string,
    dto: {
      operationId?: string;
      jobId: string;
      progressStatus: ProgressStatus;
      notes?: string;
      photoKeys?: Array<{ storageKey: string; tag: 'SITE' | 'BEFORE' | 'AFTER' }>;
      gpsSnapshot?: {
        lat: number;
        lng: number;
        accuracyMeters?: number;
        capturedAt?: string;
      };
      recordedAt?: string;
    },
  ) {
    if (dto.operationId) {
      const existing = await this.progressModel
        .findOne({ operationId: dto.operationId })
        .lean();
      if (existing) return existing;
    }

    if (!Types.ObjectId.isValid(dto.jobId)) {
      throw new NotFoundException('Job not found');
    }
    const job = await this.jobModel.findById(dto.jobId);
    if (!job) throw new NotFoundException('Job not found');

    const isAssigned = job.activeTechnicianIds.some(
      (id) => id.toString() === technicianId,
    );
    if (!isAssigned) {
      throw new ForbiddenException(
        'You are not actively assigned to this job',
      );
    }

    const progress = await this.progressModel.create({
      operationId: dto.operationId,
      jobId: job._id,
      siteId: job.siteId,
      technicianId: new Types.ObjectId(technicianId),
      progressStatus: dto.progressStatus,
      notes: dto.notes?.trim(),
      photoKeys: dto.photoKeys || [],
      gpsSnapshot: dto.gpsSnapshot
        ? {
            lat: dto.gpsSnapshot.lat,
            lng: dto.gpsSnapshot.lng,
            accuracyMeters: dto.gpsSnapshot.accuracyMeters,
            capturedAt: dto.gpsSnapshot.capturedAt
              ? new Date(dto.gpsSnapshot.capturedAt)
              : new Date(),
          }
        : undefined,
      recordedAt: dto.recordedAt ? new Date(dto.recordedAt) : new Date(),
      syncedAt: new Date(),
    });

    const mappedJobStatus = this.mapProgressToJobStatus(dto.progressStatus);
    if (mappedJobStatus) {
      job.status = mappedJobStatus;
      await job.save();
    }

    if (
      dto.progressStatus === ProgressStatus.WORK_STARTED ||
      dto.progressStatus === ProgressStatus.WORK_IN_PROGRESS
    ) {
      await this.siteModel.updateOne(
        { _id: job.siteId, status: SiteStatus.NOT_STARTED },
        { $set: { status: SiteStatus.ACTIVE } },
      );
    }

    await this.notificationsService.notifyCrmAdmins({
      type:
        dto.progressStatus === ProgressStatus.WORK_COMPLETED
          ? NotificationType.JOB_COMPLETED
          : NotificationType.SITE_PROGRESS_UPDATE,
      title: `${job.jobCode}: ${dto.progressStatus}`,
      message: dto.notes?.trim() || `Technician updated job ${job.jobCode}.`,
      entityType: 'Job',
      entityId: job._id.toString(),
    });

    return progress;
  }

  async submitMobileReport(
    technicianId: string,
    dto: {
      operationId?: string;
      jobId: string;
      reportType:
        | 'PROGRESS_REPORT'
        | 'MAINTENANCE_CHECKLIST'
        | 'COMPLETION_REPORT'
        | 'ADDITIONAL_WORK_REQUEST';
      summary: string;
      checklistResponses?: Array<{
        itemId: string;
        label: string;
        passed: boolean;
        remarks?: string;
      }>;
      photoKeys?: string[];
      customerSignOffName?: string;
      customerSignOffMobile?: string;
      customerSignatureNote?: string;
      submittedAt?: string;
    },
  ) {
    if (dto.operationId) {
      const existing = await this.reportModel
        .findOne({ operationId: dto.operationId })
        .lean();
      if (existing) return existing;
    }

    if (!Types.ObjectId.isValid(dto.jobId)) {
      throw new NotFoundException('Job not found');
    }
    const job = await this.jobModel.findById(dto.jobId);
    if (!job) throw new NotFoundException('Job not found');

    if (
      !job.activeTechnicianIds.some((id) => id.toString() === technicianId)
    ) {
      throw new ForbiddenException('You are not assigned to this job');
    }

    const report = await this.reportModel.create({
      operationId: dto.operationId,
      jobId: job._id,
      siteId: job.siteId,
      technicianId: new Types.ObjectId(technicianId),
      reportType: dto.reportType,
      summary: dto.summary.trim(),
      checklistResponses: dto.checklistResponses || [],
      photoKeys: dto.photoKeys || [],
      customerSignOffName: dto.customerSignOffName?.trim() || undefined,
      customerSignOffMobile: dto.customerSignOffMobile?.trim() || undefined,
      customerSignatureNote: dto.customerSignatureNote?.trim() || undefined,
      customerSignedAt: dto.customerSignOffName?.trim() ? new Date() : undefined,
      submittedAt: dto.submittedAt ? new Date(dto.submittedAt) : new Date(),
    });

    if (
      dto.reportType === 'COMPLETION_REPORT' &&
      job.status !== JobStatus.COMPLETED
    ) {
      job.status = JobStatus.COMPLETED;
      await job.save();
      await this.assignmentModel.updateMany(
        {
          jobId: job._id,
          technicianId: new Types.ObjectId(technicianId),
          status: AssignmentStatus.ACTIVE,
        },
        { $set: { status: AssignmentStatus.COMPLETED, endedAt: new Date() } },
      );
    }

    return report;
  }

  async respondToAssignment(
    technicianId: string,
    userId: string,
    jobId: string,
    dto: { decision: 'ACCEPT' | 'REJECT'; reason?: string },
  ) {
    if (!Types.ObjectId.isValid(jobId)) {
      throw new NotFoundException('Job not found');
    }
    const job = await this.jobModel.findById(jobId);
    if (!job) throw new NotFoundException('Job not found');

    const techObjId = new Types.ObjectId(technicianId);
    if (!job.activeTechnicianIds.some((id) => id.toString() === technicianId)) {
      throw new ForbiddenException('You are not actively assigned to this job');
    }

    const assignment = await this.assignmentModel.findOne({
      jobId: job._id,
      technicianId: techObjId,
      status: AssignmentStatus.ACTIVE,
    });
    if (!assignment) {
      throw new NotFoundException('Active assignment record not found');
    }

    if (dto.decision === 'ACCEPT') {
      assignment.responseStatus = 'ACCEPTED';
      assignment.respondedAt = new Date();
      await assignment.save();

      if (
        job.status === JobStatus.OPEN ||
        job.status === JobStatus.ASSIGNED
      ) {
        job.status = JobStatus.IN_PROGRESS;
        await job.save();
      }

      await this.auditModel.create({
        actorUserId: new Types.ObjectId(userId),
        actorRole: 'TECHNICIAN',
        action: 'ASSIGNMENT_ACCEPTED',
        entityType: 'Job',
        entityId: job._id.toString(),
        afterState: { technicianId, jobCode: job.jobCode },
      });

      return { job, assignment, decision: 'ACCEPTED' };
    }

    assignment.status = AssignmentStatus.REJECTED;
    assignment.responseStatus = 'REJECTED';
    assignment.respondedAt = new Date();
    assignment.endedAt = new Date();
    assignment.rejectionReason = dto.reason?.trim() || 'Technician declined assignment';
    await assignment.save();

    job.activeTechnicianIds = job.activeTechnicianIds.filter(
      (id) => id.toString() !== technicianId,
    );
    if (
      job.activeTechnicianIds.length === 0 &&
      job.status === JobStatus.ASSIGNED
    ) {
      job.status = JobStatus.OPEN;
    }
    await job.save();

    await this.auditModel.create({
      actorUserId: new Types.ObjectId(userId),
      actorRole: 'TECHNICIAN',
      action: 'ASSIGNMENT_REJECTED',
      entityType: 'Job',
      entityId: job._id.toString(),
      afterState: {
        technicianId,
        jobCode: job.jobCode,
        reason: assignment.rejectionReason,
      },
    });

    await this.notificationsService.notifyCrmAdmins({
      type: NotificationType.JOB_ASSIGNED,
      title: `Assignment Rejected (${job.jobCode})`,
      message: `Technician declined ${job.title}: ${assignment.rejectionReason}`,
      entityType: 'Job',
      entityId: job._id.toString(),
    });

    return { job, assignment, decision: 'REJECTED' };
  }

  async getMobileDashboard(technicianId: string) {
    const techObjId = new Types.ObjectId(technicianId);
    const [assignedJobs, pendingJobs, inProgressJobs, completedJobs, materialRequests] =
      await Promise.all([
        this.jobModel.countDocuments({ activeTechnicianIds: techObjId }),
        this.jobModel.countDocuments({
          activeTechnicianIds: techObjId,
          status: { $in: [JobStatus.OPEN, JobStatus.ASSIGNED] },
        }),
        this.jobModel.countDocuments({
          activeTechnicianIds: techObjId,
          status: {
            $in: [
              JobStatus.IN_PROGRESS,
              JobStatus.PAUSED,
              JobStatus.WAITING_MATERIAL,
            ],
          },
        }),
        this.jobModel.countDocuments({
          activeTechnicianIds: techObjId,
          status: JobStatus.COMPLETED,
        }),
        this.materialRequestModel.countDocuments({
          requestedByTechnicianId: techObjId,
        }),
      ]);

    return {
      assignedJobs,
      pendingJobs,
      inProgressJobs,
      completedJobs,
      materialRequests,
    };
  }

  async getMobileJobs(technicianId: string) {
    return this.jobModel
      .find({ activeTechnicianIds: new Types.ObjectId(technicianId) })
      .populate(
        'siteId',
        'siteCode siteName registeredAddress registeredCoordinates contactPersonName contactPersonMobile status progressPercent',
      )
      .populate('projectId', 'projectCode title division')
      .sort({ updatedAt: -1 })
      .lean();
  }

  async getMobileJobById(technicianId: string, jobId: string) {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundException('Job not found');
    const job = await this.jobModel
      .findOne({
        _id: new Types.ObjectId(jobId),
        activeTechnicianIds: new Types.ObjectId(technicianId),
      })
      .populate(
        'siteId',
        'siteCode siteName registeredAddress registeredCoordinates contactPersonName contactPersonMobile status progressPercent',
      )
      .populate('projectId', 'projectCode title division')
      .lean();
    if (!job) {
      throw new ForbiddenException(
        'Job not found or not assigned to your account',
      );
    }
    return job;
  }

  async getSiteTimeline(siteId: string) {
    if (!Types.ObjectId.isValid(siteId)) {
      throw new NotFoundException('Site not found');
    }
    const siteObjId = new Types.ObjectId(siteId);
    const [progress, reports, gps] = await Promise.all([
      this.progressModel
        .find({ siteId: siteObjId })
        .populate('technicianId', 'technicianCode firstName lastName')
        .populate('jobId', 'jobCode title')
        .sort({ recordedAt: -1 })
        .lean(),
      this.reportModel
        .find({ siteId: siteObjId })
        .populate('technicianId', 'technicianCode firstName lastName')
        .populate('jobId', 'jobCode title')
        .sort({ submittedAt: -1 })
        .lean(),
      this.gpsModel
        .find({ siteId: siteObjId })
        .populate('technicianId', 'technicianCode firstName lastName')
        .populate('jobId', 'jobCode title')
        .sort({ capturedAt: -1 })
        .lean(),
    ]);

    return { progress, reports, gps };
  }

  async getDashboardSummary(): Promise<Record<string, unknown>> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const [
      totalCustomers,
      totalEnquiries,
      newEnquiries,
      totalProjects,
      activeProjects,
      totalSites,
      activeTechnicians,
      assignedJobs,
      pendingMaterialRequests,
      completedJobs,
      recentActivities,
      financeSummary,
      expiringAmcs,
      todaysServiceJobsCount,
      todaysServiceJobs,
      activeProjectsDocs,
    ] = await Promise.all([
      this.customerModel.countDocuments(),
      this.enquiryModel.countDocuments(),
      this.enquiryModel.countDocuments({ leadStatus: LeadStatus.NEW }),
      this.projectModel.countDocuments(),
      this.projectModel.countDocuments({ status: ProjectStatus.IN_PROGRESS }),
      this.siteModel.countDocuments(),
      this.technicianModel.countDocuments({ isActive: true }),
      this.jobModel.countDocuments({
        status: {
          $in: [
            JobStatus.ASSIGNED,
            JobStatus.IN_PROGRESS,
            JobStatus.PAUSED,
            JobStatus.WAITING_MATERIAL,
          ],
        },
      }),
      this.materialRequestModel.countDocuments({
        workflowStatus: MaterialRequestStatus.REQUESTED,
      }),
      this.jobModel.countDocuments({ status: JobStatus.COMPLETED }),
      this.auditModel
        .find()
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('actorUserId', 'fullName')
        .lean(),
      this.financeService.getSummaryAndMonthlyAnalytics(),
      this.amcService.findExpiring(30).catch(() => []),
      this.jobModel.countDocuments({
        $or: [
          { scheduledDate: { $gte: startOfToday, $lte: endOfToday } },
          {
            status: {
              $in: [JobStatus.OPEN, JobStatus.ASSIGNED, JobStatus.IN_PROGRESS],
            },
          },
        ],
      }),
      this.jobModel
        .find({
          status: {
            $in: [
              JobStatus.OPEN,
              JobStatus.ASSIGNED,
              JobStatus.IN_PROGRESS,
              JobStatus.WAITING_MATERIAL,
              JobStatus.FOLLOW_UP_REQUIRED,
            ],
          },
        })
        .populate('siteId', 'siteName')
        .populate('projectId', 'projectCode title')
        .sort({ scheduledDate: 1, updatedAt: -1 })
        .limit(6)
        .lean(),
      this.projectModel
        .find({
          status: { $in: [ProjectStatus.IN_PROGRESS, ProjectStatus.PLANNED] },
        })
        .populate('customerId', 'name companyName')
        .sort({ updatedAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const activeProjectsList = activeProjectsDocs.map((proj) => {
      const milestones = proj.milestones || [];
      const completedMilestones = milestones.filter((m) => m.completed).length;
      const progressPercent =
        milestones.length > 0
          ? Math.round((completedMilestones / milestones.length) * 100)
          : proj.status === ProjectStatus.COMPLETED
            ? 100
            : proj.status === ProjectStatus.IN_PROGRESS
              ? 50
              : 15;
      return {
        _id: proj._id,
        projectCode: proj.projectCode,
        title: proj.title,
        division: proj.division,
        status: proj.status,
        targetEndDate: proj.targetEndDate,
        customerId: proj.customerId,
        progressPercent,
      };
    });

    return {
      totalCustomers,
      totalEnquiries,
      newEnquiries,
      totalProjects,
      activeProjects,
      totalSites,
      activeTechnicians,
      assignedJobs,
      pendingMaterialRequests,
      completedJobs,
      amcRenewalsCount: Array.isArray(expiringAmcs) ? expiringAmcs.length : 0,
      todaysServiceJobsCount,
      todaysServiceJobs,
      activeProjectsList,
      pendingQuotations: financeSummary.pendingQuotations,
      totalInvoiced: financeSummary.totalInvoiced,
      totalCollected: financeSummary.totalCollected,
      outstandingBalance: financeSummary.outstandingBalance,
      totalExpenses: financeSummary.totalExpenses,
      monthlyAnalytics: financeSummary.monthlyAnalytics,
      recentActivities,
    };
  }

  async getSiteReportsList(siteId?: string) {
    const filter =
      siteId && Types.ObjectId.isValid(siteId)
        ? { siteId: new Types.ObjectId(siteId) }
        : {};
    return this.reportModel
      .find(filter)
      .populate('siteId', 'siteCode siteName')
      .populate('jobId', 'jobCode title')
      .populate('technicianId', 'technicianCode firstName lastName')
      .sort({ submittedAt: -1 })
      .limit(100)
      .lean();
  }

  async getProjectProgressReport(projectId: string) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(projectId).lean();
    if (!project) throw new NotFoundException('Project not found');

    const sites = await this.siteModel
      .find({ projectId: project._id })
      .lean();
    const avgProgress =
      sites.length > 0
        ? Math.round(
            sites.reduce((acc, s) => acc + (s.progressPercent || 0), 0) /
              sites.length,
          )
        : 0;

    return { project, sites, overallProgressPercent: avgProgress };
  }

  async getTechnicianSummaryReport() {
    const [technicians, assignments, gpsCountByTech] = await Promise.all([
      this.technicianModel.find().sort({ createdAt: -1 }).lean(),
      this.jobModel
        .find()
        .select('activeTechnicianIds status')
        .lean(),
      this.gpsModel.aggregate([
        { $group: { _id: '$technicianId', totalCheckins: { $sum: 1 } } },
      ]),
    ]);

    const gpsMap = new Map<string, number>(
      gpsCountByTech.map((g: { _id: Types.ObjectId; totalCheckins: number }) => [
        String(g._id),
        g.totalCheckins,
      ]),
    );

    return technicians.map((t) => {
      const idStr = t._id.toString();
      const myJobs = assignments.filter((j) =>
        j.activeTechnicianIds.some((tid) => tid.toString() === idStr),
      );
      return {
        _id: t._id,
        technicianCode: t.technicianCode,
        name: `${t.firstName} ${t.lastName}`,
        mobile: t.mobile,
        verificationStatus: t.verificationStatus,
        isActive: t.isActive,
        activeJobs: myJobs.filter((j) => j.status !== JobStatus.COMPLETED).length,
        completedJobs: myJobs.filter((j) => j.status === JobStatus.COMPLETED).length,
        totalGpsEvents: gpsMap.get(idStr) || 0,
      };
    });
  }

  async getJobSummaryReport() {
    return this.jobModel
      .find()
      .populate('siteId', 'siteCode siteName')
      .populate('projectId', 'projectCode title')
      .populate('activeTechnicianIds', 'technicianCode firstName lastName')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
  }

  async getMaterialSummaryReport() {
    return this.materialRequestModel
      .find()
      .populate('projectId', 'projectCode title')
      .populate('siteId', 'siteCode siteName')
      .populate('requestedByTechnicianId', 'technicianCode firstName lastName')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
  }

  async getAmcExpiryReport(days = 30) {
    return this.amcService.findExpiring(days);
  }
}

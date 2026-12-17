import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  DocumentTypeCode,
  LCW_ID_PREFIXES,
  PdfTemplateType,
  ProjectStatus,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { Job, JobDocument } from '../jobs/job.schema';
import {
  ResolvedPdfPaymentSnapshot,
  SettingsService,
} from '../settings/settings.service';
import { Site, SiteDocument } from '../sites/site.schema';
import { UploadsService } from '../uploads/uploads.service';
import { Project, ProjectDocument } from './project.schema';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Site.name)
    private readonly siteModel: Model<SiteDocument>,
    @InjectModel(Job.name)
    private readonly jobModel: Model<JobDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
    private readonly uploadsService: UploadsService,
    private readonly lcwPdfService: LcwPdfService,
    private readonly settingsService: SettingsService,
  ) {}

  async create(
    dto: {
      customerId: string;
      title: string;
      division: BusinessDivision;
      status?: ProjectStatus;
      budget?: number;
      projectManagerId?: string;
      milestones?: Array<{
        title: string;
        dueDate?: string;
        completed?: boolean;
      }>;
      startDate?: string;
      targetEndDate?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(dto.customerId)) {
      throw new NotFoundException('Customer not found');
    }
    const customer = await this.customerModel.findById(dto.customerId);
    if (!customer) throw new NotFoundException('Customer not found');

    const projectCode = await this.counterService.nextCode(
      'PRJ',
      LCW_ID_PREFIXES.PROJECT,
    );

    const project = await this.projectModel.create({
      projectCode,
      customerId: customer._id,
      title: dto.title.trim(),
      division: dto.division,
      status: dto.status || ProjectStatus.PLANNED,
      budget: dto.budget,
      projectManagerId:
        dto.projectManagerId && Types.ObjectId.isValid(dto.projectManagerId)
          ? new Types.ObjectId(dto.projectManagerId)
          : undefined,
      milestones: (dto.milestones || []).map((m) => ({
        title: m.title.trim(),
        dueDate: m.dueDate ? new Date(m.dueDate) : undefined,
        completed: Boolean(m.completed),
        completedAt: m.completed ? new Date() : undefined,
      })),
      startDate: dto.startDate ? new Date(dto.startDate) : undefined,
      targetEndDate: dto.targetEndDate
        ? new Date(dto.targetEndDate)
        : undefined,
      createdBy: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'PROJECT_CREATED',
      entityType: 'Project',
      entityId: project._id.toString(),
      afterState: { projectCode, title: project.title },
    });

    return project;
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    customerId?: string;
    status?: ProjectStatus;
    search?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<ProjectDocument> = {};
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.status) filter.status = query.status;
    if (query.search) {
      filter.$or = [
        { projectCode: { $regex: query.search, $options: 'i' } },
        { title: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.projectModel
        .find(filter)
        .populate('customerId', 'customerCode name primaryMobile')
        .populate('projectManagerId', 'fullName department')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.projectModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel
      .findById(id)
      .populate('customerId', 'customerCode name primaryMobile email')
      .populate('projectManagerId', 'fullName department')
      .lean();
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  async update(
    id: string,
    dto: {
      title?: string;
      status?: ProjectStatus;
      budget?: number;
      projectManagerId?: string;
      milestones?: Array<{
        title: string;
        dueDate?: string;
        completed?: boolean;
      }>;
      targetEndDate?: string;
      completionSummary?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(id);
    if (!project) throw new NotFoundException('Project not found');

    if (dto.title !== undefined) project.title = dto.title.trim();
    if (dto.status !== undefined) {
      project.status = dto.status;
      if (dto.status === ProjectStatus.COMPLETED && !project.completedAt) {
        project.completedAt = new Date();
      }
    }
    if (dto.budget !== undefined) project.budget = dto.budget;
    if (dto.projectManagerId !== undefined) {
      project.projectManagerId =
        dto.projectManagerId && Types.ObjectId.isValid(dto.projectManagerId)
          ? new Types.ObjectId(dto.projectManagerId)
          : undefined;
    }
    if (dto.milestones !== undefined) {
      project.milestones = dto.milestones.map((m) => ({
        title: m.title.trim(),
        dueDate: m.dueDate ? new Date(m.dueDate) : undefined,
        completed: Boolean(m.completed),
        completedAt: m.completed ? new Date() : undefined,
      }));
    }
    if (dto.targetEndDate !== undefined) {
      project.targetEndDate = dto.targetEndDate
        ? new Date(dto.targetEndDate)
        : undefined;
    }
    if (dto.completionSummary !== undefined) {
      project.completionSummary = dto.completionSummary.trim();
    }

    await project.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'PROJECT_UPDATED',
      entityType: 'Project',
      entityId: project._id.toString(),
      afterState: {
        status: project.status,
        budget: project.budget,
        milestonesCount: project.milestones.length,
      },
    });

    return this.findById(id);
  }

  async getCompletionReport(id: string) {
    const project = await this.findById(id);
    const projectObjId = new Types.ObjectId(id);
    const [sites, jobs] = await Promise.all([
      this.siteModel.find({ projectId: projectObjId }).lean(),
      this.jobModel
        .find({ projectId: projectObjId })
        .populate('activeTechnicianIds', 'technicianCode firstName lastName')
        .lean(),
    ]);

    const completedMilestones = (project.milestones || []).filter(
      (m) => m.completed,
    ).length;
    const avgSiteProgress =
      sites.length > 0
        ? Math.round(
            sites.reduce((sum, s) => sum + (s.progressPercent || 0), 0) /
              sites.length,
          )
        : 0;

    return {
      project,
      sites,
      jobs,
      completedMilestones,
      totalMilestones: (project.milestones || []).length,
      overallProgressPercent: avgSiteProgress,
    };
  }

  async attachDocument(
    projectId: string,
    file: Express.Multer.File,
    name: string | undefined,
    actorId: string,
  ) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(projectId);
    if (!project) throw new NotFoundException('Project not found');

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-private-documents',
      folder: `projects/${project.projectCode}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
      encrypt: false,
    });

    project.documents.push({
      name: name?.trim() || file.originalname || 'Document',
      storageKey: stored.storageKey,
      uploadedBy: new Types.ObjectId(actorId),
      uploadedAt: new Date(),
    });
    try {
      await project.save();
    } catch (error) {
      await this.uploadsService
        .deleteFile(stored.bucket, stored.storageKey)
        .catch(() => undefined);
      throw error;
    }
    return project;
  }

  async getDocumentSignedUrl(projectId: string, rawStorageKey?: string) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(projectId).lean();
    if (!project) throw new NotFoundException('Project not found');

    const storageKey = (rawStorageKey || '').trim().replace(/^\/+/, '');
    if (!storageKey) {
      throw new BadRequestException('storageKey query parameter is required');
    }
    const docRef = (project.documents || []).find(
      (doc) => doc.storageKey === storageKey,
    );
    if (!docRef) {
      throw new NotFoundException('Project document not found');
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
      storageKey: docRef.storageKey,
      mimeType,
      encrypted: false,
      ttlSeconds: 120,
    });
    return {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 120,
    };
  }

  async issueCompletionCertificate(
    projectId: string,
    dto: {
      completionSummary?: string;
      customerSignoffName?: string;
      issueDate?: string;
      markCompleted?: boolean;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(projectId);
    if (!project) throw new NotFoundException('Project not found');
    if (project.completionCertCode && project.completionCertPdfKey) {
      throw new BadRequestException(
        `Completion certificate ${project.completionCertCode} already issued`,
      );
    }

    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();
    const allocated = await this.counterService.nextMonthlyDocumentNumber(
      DocumentTypeCode.WCC,
      issueDate,
    );
    const snapshot = await this.settingsService.capturePaymentSnapshot(
      PdfTemplateType.COMPLETION_CERTIFICATE,
    );

    project.completionCertCode = allocated.documentNumber;
    project.completionCertIssuedAt = issueDate;
    project.completionCertNotes =
      dto.completionSummary?.trim() || project.completionSummary;
    project.completionSignoffCustomer = dto.customerSignoffName?.trim();
    project.completionCertSnapshot =
      snapshot as unknown as Record<string, unknown>;
    if (dto.markCompleted !== false) {
      project.status = ProjectStatus.COMPLETED;
      project.completedAt = project.completedAt || issueDate;
    }

    const pdfBuffer = await this.renderCompletionCertificateBuffer(
      project,
      snapshot,
    );
    const stored = await this.uploadsService.storeBuffer({
      buffer: pdfBuffer,
      bucket: 'lcw-operations-media',
      folder: `certificates/${project.projectCode}`,
      fileName: `${allocated.documentNumber}.pdf`,
      mimeType: 'application/pdf',
      encrypt: false,
    });
    project.completionCertPdfKey = stored.storageKey;
    await project.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'PROJECT_COMPLETION_CERTIFICATE_ISSUED',
      entityType: 'Project',
      entityId: project._id.toString(),
      afterState: { completionCertCode: allocated.documentNumber },
    });

    return this.findById(projectId);
  }

  private async renderCompletionCertificateBuffer(
    project: ProjectDocument,
    snapshot?: ResolvedPdfPaymentSnapshot,
  ): Promise<Buffer> {
    const [customer, sites, jobs] = await Promise.all([
      this.customerModel.findById(project.customerId).lean(),
      this.siteModel.find({ projectId: project._id }).lean(),
      this.jobModel
        .find({ projectId: project._id })
        .populate('activeTechnicianIds', 'technicianCode firstName lastName')
        .lean(),
    ]);

    const certNumber =
      project.completionCertCode || `DRAFT-WCC-${project.projectCode}`;
    return this.lcwPdfService.generateDocumentPdf({
      templateType: PdfTemplateType.COMPLETION_CERTIFICATE,
      documentTitle: 'WORK COMPLETION CERTIFICATE',
      documentBadge: 'Completion & Handover',
      documentNumber: certNumber,
      issueDate: project.completionCertIssuedAt || new Date(),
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
        projectCode: project.projectCode,
        projectName: project.title,
        division: project.division,
        projectLocation: sites[0]?.registeredAddress,
      },
      sections: [
        {
          title: 'Project Commissioning & Handover Certification',
          rows: [
            { label: 'Project Scope', value: project.title },
            {
              label: 'Completion Date',
              value: (project.completedAt || new Date())
                .toISOString()
                .slice(0, 10),
            },
            {
              label: 'Sites / Units',
              value:
                sites.length > 0
                  ? sites.map((s) => `${s.siteCode} - ${s.siteName}`).join(', ')
                  : 'Primary Site',
            },
            {
              label: 'Executed Jobs',
              value:
                jobs.length > 0
                  ? `${jobs.length} work order(s) verified`
                  : 'Verified per project plan',
            },
            {
              label: 'Handover Remarks',
              value:
                project.completionCertNotes ||
                project.completionSummary ||
                'All safety interlocks, commissioning tests, and site handover checks completed satisfactorily.',
            },
          ],
        },
      ],
      checklist: (project.milestones || []).map((m) => ({
        label: m.title,
        status: m.completed ? 'COMPLETED' : 'VERIFIED',
        remarks: m.completedAt
          ? `Completed ${new Date(m.completedAt).toISOString().slice(0, 10)}`
          : undefined,
      })),
      terms: [
        'This certificate confirms mechanical, electrical, and safety commissioning completion per project specifications.',
        'Warranty coverage begins from the date of handover stated above.',
      ],
      showCustomerSignature: true,
      customerSignatureName: project.completionSignoffCustomer,
      paymentSnapshot: snapshot,
    });
  }

  async generateCompletionCertificatePdfBuffer(
    id: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(id);
    if (!project) throw new NotFoundException('Project not found');

    if (project.completionCertPdfKey && project.completionCertCode) {
      const buffer = await this.uploadsService.readFileBuffer(
        'lcw-operations-media',
        project.completionCertPdfKey,
        false,
      );
      return {
        filename: `${project.completionCertCode}.pdf`,
        buffer,
      };
    }

    const buffer = await this.renderCompletionCertificateBuffer(
      project,
      project.completionCertSnapshot as ResolvedPdfPaymentSnapshot | undefined,
    );
    return {
      filename: `${project.completionCertCode || project.projectCode}-completion.pdf`,
      buffer,
    };
  }
}

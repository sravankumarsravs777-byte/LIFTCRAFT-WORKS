import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  LCW_ID_PREFIXES,
  ProjectStatus,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { Customer, CustomerDocument } from '../customers/customer.schema';
import { CounterService } from '../database/counter.service';
import { UploadsService } from '../uploads/uploads.service';
import { Project, ProjectDocument } from './project.schema';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    @InjectModel(Customer.name)
    private readonly customerModel: Model<CustomerDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
    private readonly uploadsService: UploadsService,
  ) {}

  async create(
    dto: {
      customerId: string;
      title: string;
      division: BusinessDivision;
      status?: ProjectStatus;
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
      .lean();
    if (!project) throw new NotFoundException('Project not found');
    return project;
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
      bucket: 'lcw-operations-media',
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
    await project.save();
    return project;
  }
}

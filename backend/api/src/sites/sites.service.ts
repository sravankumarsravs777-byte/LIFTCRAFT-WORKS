import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { LCW_ID_PREFIXES, SiteStatus } from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CounterService } from '../database/counter.service';
import { Project, ProjectDocument } from '../projects/project.schema';
import { Site, SiteDocument } from './site.schema';

@Injectable()
export class SitesService {
  constructor(
    @InjectModel(Site.name) private readonly siteModel: Model<SiteDocument>,
    @InjectModel(Project.name)
    private readonly projectModel: Model<ProjectDocument>,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async create(
    projectId: string,
    dto: {
      siteName: string;
      registeredAddress: string;
      registeredCoordinates?: { lat: number; lng: number };
      contactPersonName?: string;
      contactPersonMobile?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new NotFoundException('Project not found');
    }
    const project = await this.projectModel.findById(projectId);
    if (!project) throw new NotFoundException('Project not found');

    const siteCode = await this.counterService.nextCode(
      'SITE',
      LCW_ID_PREFIXES.SITE,
    );

    const site = await this.siteModel.create({
      siteCode,
      projectId: project._id,
      siteName: dto.siteName.trim(),
      registeredAddress: dto.registeredAddress.trim(),
      registeredCoordinates: dto.registeredCoordinates,
      contactPersonName: dto.contactPersonName?.trim(),
      contactPersonMobile: dto.contactPersonMobile?.trim(),
      progressPercent: 0,
      status: SiteStatus.NOT_STARTED,
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'SITE_CREATED',
      entityType: 'Site',
      entityId: site._id.toString(),
      afterState: { siteCode, projectId, siteName: site.siteName },
    });

    return site;
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    projectId?: string;
    status?: SiteStatus;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<SiteDocument> = {};
    if (query.projectId && Types.ObjectId.isValid(query.projectId)) {
      filter.projectId = new Types.ObjectId(query.projectId);
    }
    if (query.status) filter.status = query.status;

    const [items, total] = await Promise.all([
      this.siteModel
        .find(filter)
        .populate('projectId', 'projectCode title division')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.siteModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Site not found');
    const site = await this.siteModel
      .findById(id)
      .populate('projectId', 'projectCode title customerId')
      .lean();
    if (!site) throw new NotFoundException('Site not found');
    return site;
  }

  async updateProgress(
    id: string,
    dto: { progressPercent?: number; status?: SiteStatus },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Site not found');
    const site = await this.siteModel.findById(id);
    if (!site) throw new NotFoundException('Site not found');

    const beforeState = {
      progressPercent: site.progressPercent,
      status: site.status,
    };
    if (typeof dto.progressPercent === 'number') {
      site.progressPercent = Math.max(0, Math.min(100, dto.progressPercent));
    }
    if (dto.status) site.status = dto.status;
    await site.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'SITE_PROGRESS_UPDATED',
      entityType: 'Site',
      entityId: site._id.toString(),
      beforeState,
      afterState: { progressPercent: site.progressPercent, status: site.status },
    });

    return site;
  }
}

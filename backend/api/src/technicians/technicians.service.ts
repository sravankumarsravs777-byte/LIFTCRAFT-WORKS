import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { VerificationStatus } from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { Technician, TechnicianDocument } from './technician.schema';

@Injectable()
export class TechniciansService {
  constructor(
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async findAll(query: {
    page?: number;
    limit?: number;
    verificationStatus?: VerificationStatus;
    isActive?: boolean;
    search?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<TechnicianDocument> = {};
    if (query.verificationStatus) {
      filter.verificationStatus = query.verificationStatus;
    }
    if (typeof query.isActive === 'boolean') {
      filter.isActive = query.isActive;
    }
    if (query.search) {
      filter.$or = [
        { technicianCode: { $regex: query.search, $options: 'i' } },
        { firstName: { $regex: query.search, $options: 'i' } },
        { lastName: { $regex: query.search, $options: 'i' } },
        { mobile: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.technicianModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.technicianModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Technician not found');
    }
    const tech = await this.technicianModel.findById(id).lean();
    if (!tech) throw new NotFoundException('Technician not found');
    return tech;
  }

  async updateActiveStatus(
    id: string,
    isActive: boolean,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Technician not found');
    }
    const tech = await this.technicianModel.findById(id);
    if (!tech) throw new NotFoundException('Technician not found');

    const prev = tech.isActive;
    tech.isActive =
      tech.verificationStatus === VerificationStatus.VERIFIED ? isActive : false;
    await tech.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'TECHNICIAN_STATUS_UPDATED',
      entityType: 'Technician',
      entityId: tech._id.toString(),
      beforeState: { isActive: prev },
      afterState: { isActive: tech.isActive },
    });

    return tech;
  }
}

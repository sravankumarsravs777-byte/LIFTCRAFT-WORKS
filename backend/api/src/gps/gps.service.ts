import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { AttendanceStatus } from '@lcw/shared';
import { Model, Types } from 'mongoose';
import { Job, JobDocument } from '../jobs/job.schema';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';
import {
  AttendanceDocument,
  AttendanceRecord,
} from '../users/schemas/attendance.schema';
import { GpsCheckin, GpsCheckinDocument } from './gps-checkin.schema';

@Injectable()
export class GpsService {
  constructor(
    @InjectModel(GpsCheckin.name)
    private readonly gpsModel: Model<GpsCheckinDocument>,
    @InjectModel(Job.name) private readonly jobModel: Model<JobDocument>,
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    @InjectModel(AttendanceRecord.name)
    private readonly attendanceModel: Model<AttendanceDocument>,
  ) {}

  async recordEvent(
    technicianId: string,
    dto: {
      operationId?: string;
      jobId: string;
      eventType: 'CHECK_IN' | 'CHECK_OUT' | 'GPS_FAILURE_REPORT';
      latitude?: number;
      longitude?: number;
      accuracyMeters?: number;
      failureReason?: string;
      capturedAt?: string;
    },
  ) {
    if (dto.operationId) {
      const existing = await this.gpsModel
        .findOne({ operationId: dto.operationId })
        .lean();
      if (existing) return existing;
    }

    if (!Types.ObjectId.isValid(dto.jobId)) {
      throw new NotFoundException('Job not found');
    }
    const job = await this.jobModel.findById(dto.jobId).lean();
    if (!job) throw new NotFoundException('Job not found');

    const isAssigned = job.activeTechnicianIds.some(
      (id) => id.toString() === technicianId,
    );
    if (!isAssigned) {
      throw new ForbiddenException(
        'You are not actively assigned to this job',
      );
    }

    const created = await this.gpsModel.create({
      operationId: dto.operationId,
      technicianId: new Types.ObjectId(technicianId),
      jobId: job._id,
      siteId: job.siteId,
      eventType: dto.eventType,
      latitude: dto.latitude,
      longitude: dto.longitude,
      accuracyMeters: dto.accuracyMeters,
      failureReason: dto.failureReason,
      capturedAt: dto.capturedAt ? new Date(dto.capturedAt) : new Date(),
    });

    if (dto.eventType === 'CHECK_IN') {
      const tech = await this.technicianModel
        .findById(technicianId)
        .select('userId')
        .lean();
      if (tech?.userId) {
        const dateKey = new Date().toISOString().slice(0, 10);
        await this.attendanceModel.updateOne(
          { userId: tech.userId, date: dateKey },
          {
            $set: {
              userId: tech.userId,
              technicianId: new Types.ObjectId(technicianId),
              date: dateKey,
              status: AttendanceStatus.PRESENT,
              checkInNote: `Field check-in for job ${job.jobCode}`,
              source: 'MOBILE_GPS',
            },
          },
          { upsert: true },
        );
      }
    }

    return created;
  }

  async listBySite(siteId: string) {
    if (!Types.ObjectId.isValid(siteId)) {
      throw new NotFoundException('Site not found');
    }
    return this.gpsModel
      .find({ siteId: new Types.ObjectId(siteId) })
      .populate('technicianId', 'technicianCode firstName lastName')
      .populate('jobId', 'jobCode title')
      .sort({ capturedAt: -1 })
      .lean();
  }
}

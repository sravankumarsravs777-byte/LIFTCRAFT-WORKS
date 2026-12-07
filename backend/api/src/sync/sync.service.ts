import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  NotificationType,
  ProgressStatus,
  SyncOperationInput,
  SyncOperationResult,
} from '@lcw/shared';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { GpsService } from '../gps/gps.service';
import { Job, JobDocument } from '../jobs/job.schema';
import { MaterialsService } from '../materials/materials.service';
import {
  MaterialRequest,
  MaterialRequestDocument,
} from '../materials/schemas/material-request.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { ReportsService } from '../reports/reports.service';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';

@Injectable()
export class SyncService {
  constructor(
    private readonly gpsService: GpsService,
    private readonly reportsService: ReportsService,
    private readonly materialsService: MaterialsService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    @InjectModel(Job.name) private readonly jobModel: Model<JobDocument>,
    @InjectModel(MaterialRequest.name)
    private readonly materialRequestModel: Model<MaterialRequestDocument>,
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
  ) {}

  async pushOperations(
    technicianId: string,
    userId: string,
    operations: SyncOperationInput[],
  ): Promise<{ results: SyncOperationResult[] }> {
    const results: SyncOperationResult[] = [];

    for (const op of operations) {
      try {
        let serverId: string | undefined;
        let serverCode: string | undefined;
        const payload = op.payload || {};

        switch (op.entityType) {
          case 'JOB_RESPONSE': {
            const saved = await this.reportsService.respondToAssignment(
              technicianId,
              userId,
              String(payload.jobId || ''),
              {
                decision: payload.decision === 'REJECT' ? 'REJECT' : 'ACCEPT',
                reason:
                  typeof payload.reason === 'string'
                    ? payload.reason
                    : undefined,
              },
            );
            serverId = String((saved.assignment as { _id: unknown })._id);
            break;
          }

          case 'GPS_CHECKIN':
          case 'GPS_CHECKOUT':
          case 'GPS_FAILURE': {
            const eventType =
              op.entityType === 'GPS_CHECKIN'
                ? 'CHECK_IN'
                : op.entityType === 'GPS_CHECKOUT'
                  ? 'CHECK_OUT'
                  : 'GPS_FAILURE_REPORT';
            const saved = await this.gpsService.recordEvent(technicianId, {
              operationId: op.operationId,
              jobId: String(payload.jobId || ''),
              eventType,
              latitude:
                typeof payload.latitude === 'number'
                  ? payload.latitude
                  : undefined,
              longitude:
                typeof payload.longitude === 'number'
                  ? payload.longitude
                  : undefined,
              accuracyMeters:
                typeof payload.accuracyMeters === 'number'
                  ? payload.accuracyMeters
                  : undefined,
              failureReason:
                typeof payload.failureReason === 'string'
                  ? payload.failureReason
                  : undefined,
              capturedAt: op.deviceTimestamp,
            });
            serverId = String((saved as { _id: unknown })._id);
            break;
          }

          case 'SITE_PROGRESS': {
            const saved = await this.reportsService.recordMobileProgress(
              technicianId,
              {
                operationId: op.operationId,
                jobId: String(payload.jobId || ''),
                progressStatus: payload.progressStatus as ProgressStatus,
                notes:
                  typeof payload.notes === 'string' ? payload.notes : undefined,
                photoKeys: Array.isArray(payload.photoKeys)
                  ? (payload.photoKeys as Array<{
                      storageKey: string;
                      tag: 'SITE' | 'BEFORE' | 'AFTER';
                    }>)
                  : undefined,
                gpsSnapshot: payload.gpsSnapshot as
                  | { lat: number; lng: number; accuracyMeters?: number }
                  | undefined,
                recordedAt: op.deviceTimestamp,
              },
            );
            serverId = String((saved as { _id: unknown })._id);
            break;
          }

          case 'SITE_REPORT': {
            const saved = await this.reportsService.submitMobileReport(
              technicianId,
              {
                operationId: op.operationId,
                jobId: String(payload.jobId || ''),
                reportType: payload.reportType as
                  | 'PROGRESS_REPORT'
                  | 'MAINTENANCE_CHECKLIST'
                  | 'COMPLETION_REPORT'
                  | 'ADDITIONAL_WORK_REQUEST',
                summary: String(payload.summary || ''),
                checklistResponses: Array.isArray(payload.checklistResponses)
                  ? (payload.checklistResponses as Array<{
                      itemId: string;
                      label: string;
                      passed: boolean;
                      remarks?: string;
                    }>)
                  : undefined,
                photoKeys: Array.isArray(payload.photoKeys)
                  ? (payload.photoKeys as string[])
                  : undefined,
                customerSignOffName:
                  typeof payload.customerSignOffName === 'string'
                    ? payload.customerSignOffName
                    : undefined,
                customerSignOffMobile:
                  typeof payload.customerSignOffMobile === 'string'
                    ? payload.customerSignOffMobile
                    : undefined,
                customerSignatureNote:
                  typeof payload.customerSignatureNote === 'string'
                    ? payload.customerSignatureNote
                    : undefined,
                submittedAt: op.deviceTimestamp,
              },
            );
            serverId = String((saved as { _id: unknown })._id);
            break;
          }

          case 'MATERIAL_REQUEST': {
            const saved = await this.materialsService.createRequest(
              {
                operationId: op.operationId,
                jobId: String(payload.jobId || ''),
                materialId:
                  typeof payload.materialId === 'string'
                    ? payload.materialId
                    : undefined,
                materialName: String(payload.materialName || ''),
                unit: String(payload.unit || 'pcs'),
                requestedQty: Number(payload.requestedQty || 1),
                description:
                  typeof payload.description === 'string'
                    ? payload.description
                    : undefined,
                photoKey:
                  typeof payload.photoKey === 'string'
                    ? payload.photoKey
                    : undefined,
              },
              { userId, technicianId },
            );
            serverId = String((saved as { _id: unknown })._id);
            serverCode = (saved as { requestCode?: string }).requestCode;
            break;
          }

          case 'MATERIAL_RECEIPT': {
            const saved = await this.materialsService.confirmReceipt(
              String(payload.materialRequestId || ''),
              Number(payload.receivedQty || 0),
              { userId, technicianId },
            );
            serverId = String(saved._id);
            break;
          }

          case 'MATERIAL_USAGE': {
            const saved = await this.materialsService.logUsage(
              String(payload.materialRequestId || ''),
              Number(payload.usedQty || 0),
              { userId, technicianId },
            );
            serverId = String(saved._id);
            break;
          }
        }

        results.push({
          operationId: op.operationId,
          status: 'SYNCED',
          serverId,
          serverCode,
          serverTimestamp: new Date().toISOString(),
        });
      } catch (err) {
        // Preserve offline work on reassignment/permission conflicts rather than discarding it
        if (err instanceof ForbiddenException) {
          await this.auditLogsService.log({
            actorUserId: userId,
            actorRole: 'TECHNICIAN',
            action: 'OFFLINE_SYNC_CONFLICT_PRESERVED',
            entityType: op.entityType,
            entityId: op.operationId,
            afterState: {
              technicianId,
              deviceTimestamp: op.deviceTimestamp,
              payload: op.payload,
              reason: err.message,
            },
          });

          await this.notificationsService.notifyCrmAdmins({
            type: NotificationType.SITE_PROGRESS_UPDATE,
            title: 'Offline Sync Conflict Preserved',
            message: `Technician submitted ${op.entityType} offline after reassignment; preserved in audit logs.`,
            entityType: 'SyncOperation',
            entityId: op.operationId,
          });

          results.push({
            operationId: op.operationId,
            status: 'CONFLICT',
            serverTimestamp: new Date().toISOString(),
            error: err.message,
          });
        } else {
          results.push({
            operationId: op.operationId,
            status: 'REJECTED',
            serverTimestamp: new Date().toISOString(),
            error: err instanceof Error ? err.message : 'Sync failed',
          });
        }
      }
    }

    return { results };
  }

  async pullDelta(technicianId: string, userId: string, since?: string) {
    const sinceDate = since ? new Date(since) : undefined;
    const updatedFilter =
      sinceDate && !Number.isNaN(sinceDate.getTime())
        ? { updatedAt: { $gte: sinceDate } }
        : {};

    const techObjId = new Types.ObjectId(technicianId);
    const [technician, jobs, materialRequests, notifications] =
      await Promise.all([
        this.technicianModel.findById(techObjId).lean(),
        this.jobModel
          .find({
            activeTechnicianIds: techObjId,
            ...updatedFilter,
          })
          .populate(
            'siteId',
            'siteCode siteName registeredAddress registeredCoordinates contactPersonName contactPersonMobile status progressPercent',
          )
          .populate('projectId', 'projectCode title division')
          .lean(),
        this.materialRequestModel
          .find({
            requestedByTechnicianId: techObjId,
            ...updatedFilter,
          })
          .lean(),
        this.notificationsService.listForUser(userId, 1, 30),
      ]);

    return {
      serverTimestamp: new Date().toISOString(),
      technician,
      jobs,
      materialRequests,
      notifications: notifications.items,
    };
  }
}

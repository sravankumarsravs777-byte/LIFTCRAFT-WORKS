import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  InventoryTransactionType,
  LCW_ID_PREFIXES,
  MaterialRequestStatus,
  MaterialStockReportStatus,
  NotificationType,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import {
  buildSearchRegex,
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { CounterService } from '../database/counter.service';
import { TransactionService } from '../database/transaction.service';
import {
  InventoryTransaction,
  InventoryTransactionDocument,
} from '../inventory/inventory-transaction.schema';
import { Job, JobDocument } from '../jobs/job.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { Material, MaterialDocument } from './schemas/material.schema';
import {
  MaterialRequest,
  MaterialRequestDocument,
} from './schemas/material-request.schema';

@Injectable()
export class MaterialsService {
  constructor(
    @InjectModel(Material.name)
    private readonly materialModel: Model<MaterialDocument>,
    @InjectModel(MaterialRequest.name)
    private readonly requestModel: Model<MaterialRequestDocument>,
    @InjectModel(InventoryTransaction.name)
    private readonly txModel: Model<InventoryTransactionDocument>,
    @InjectModel(Job.name) private readonly jobModel: Model<JobDocument>,
    private readonly counterService: CounterService,
    private readonly transactionService: TransactionService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createMaterial(
    dto: {
      sku: string;
      name: string;
      category?: string;
      unit: string;
      initialStock?: number;
      reorderLevel?: number;
    },
    actorId: string,
    actorRole: string,
  ) {
    const existing = await this.materialModel.findOne({ sku: dto.sku.trim() });
    if (existing) throw new ConflictException('Material SKU already exists');

    const initialStock = Math.max(0, Number(dto.initialStock || 0));
    const material = await this.materialModel.create({
      sku: dto.sku.trim(),
      name: dto.name.trim(),
      category: dto.category?.trim() || 'General',
      unit: dto.unit.trim(),
      currentStock: initialStock,
      reorderLevel: Math.max(0, Number(dto.reorderLevel ?? 5)),
    });

    if (initialStock > 0) {
      await this.txModel.create({
        materialId: material._id,
        transactionType: InventoryTransactionType.RESTOCK,
        quantityDelta: initialStock,
        balanceAfter: initialStock,
        performedBy: new Types.ObjectId(actorId),
        remarks: 'Initial stock',
      });
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'MATERIAL_CREATED',
      entityType: 'Material',
      entityId: material._id.toString(),
      afterState: { sku: material.sku, currentStock: material.currentStock },
    });

    return material;
  }

  async listMaterials(rawQuery?: string | Record<string, unknown>) {
    const queryObj =
      typeof rawQuery === 'string'
        ? { search: rawQuery }
        : rawQuery || {};
    const { page, limit, skip, search, sort } = resolveNestPagination(queryObj, {
      defaultLimit: 10,
      defaultSortBy: 'name',
      defaultSortOrder: 'asc',
      allowedSortFields: [
        'name',
        'sku',
        'category',
        'currentStock',
        'reorderLevel',
        'createdAt',
      ],
    });

    const filter: FilterQuery<MaterialDocument> = {};
    const category =
      typeof queryObj.category === 'string' ? queryObj.category.trim() : '';
    if (category) filter.category = category;

    const searchRegex = buildSearchRegex(search);
    if (searchRegex) {
      filter.$or = [
        { sku: searchRegex },
        { name: searchRegex },
        { category: searchRegex },
      ];
    }

    const [items, total] = await Promise.all([
      this.materialModel
        .find(filter)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.materialModel.countDocuments(filter),
    ]);
    return formatNestPaginated(items, total, page, limit);
  }

  async listLowStock() {
    return this.materialModel
      .find({ $expr: { $lte: ['$currentStock', '$reorderLevel'] } })
      .sort({ currentStock: 1 })
      .lean();
  }

  async restockMaterial(
    id: string,
    dto: {
      quantity: number;
      vendorName?: string;
      invoiceReference?: string;
      remarks?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Material not found');
    }
    const qty = Number(dto.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BadRequestException('Restock quantity must be positive');
    }

    const updated = await this.materialModel.findByIdAndUpdate(
      id,
      { $inc: { currentStock: qty } },
      { new: true },
    );
    if (!updated) throw new NotFoundException('Material not found');

    const noteParts = [
      dto.vendorName ? `Vendor: ${dto.vendorName.trim()}` : '',
      dto.invoiceReference ? `Ref: ${dto.invoiceReference.trim()}` : '',
      dto.remarks?.trim() || '',
    ].filter(Boolean);

    await this.txModel.create({
      materialId: updated._id,
      transactionType: InventoryTransactionType.RESTOCK,
      quantityDelta: qty,
      balanceAfter: updated.currentStock,
      performedBy: new Types.ObjectId(actorId),
      remarks: noteParts.join(' | ') || 'Purchase restock',
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'MATERIAL_RESTOCKED',
      entityType: 'Material',
      entityId: updated._id.toString(),
      afterState: {
        sku: updated.sku,
        addedQty: qty,
        currentStock: updated.currentStock,
      },
    });

    return updated;
  }

  async createRequest(
    dto: {
      operationId?: string;
      jobId: string;
      materialId?: string;
      materialName: string;
      unit: string;
      requestedQty: number;
      stockStatusReported?: MaterialStockReportStatus;
      description?: string;
      photoKey?: string;
    },
    actor: { userId: string; technicianId?: string },
  ) {
    if (dto.operationId) {
      const existing = await this.requestModel
        .findOne({ operationId: dto.operationId })
        .lean();
      if (existing) return existing;
    }

    if (!actor.technicianId) {
      throw new ForbiddenException('Verified technician account required');
    }

    if (!Types.ObjectId.isValid(dto.jobId)) {
      throw new NotFoundException('Job not found');
    }
    const job = await this.jobModel.findById(dto.jobId).lean();
    if (!job) throw new NotFoundException('Job not found');

    if (
      !job.activeTechnicianIds.some(
        (id) => id.toString() === actor.technicianId,
      )
    ) {
      throw new ForbiddenException(
        'You are not assigned to this job/site',
      );
    }

    const requestCode = await this.counterService.nextCode(
      'MAT',
      LCW_ID_PREFIXES.MATERIAL_REQUEST,
    );

    const request = await this.requestModel.create({
      requestCode,
      operationId: dto.operationId,
      projectId: job.projectId,
      siteId: job.siteId,
      jobId: job._id,
      requestedByTechnicianId: actor.technicianId
        ? new Types.ObjectId(actor.technicianId)
        : undefined,
      stockStatusReported:
        dto.stockStatusReported || MaterialStockReportStatus.REQUIRED,
      materialId:
        dto.materialId && Types.ObjectId.isValid(dto.materialId)
          ? new Types.ObjectId(dto.materialId)
          : undefined,
      materialName: dto.materialName.trim(),
      unit: dto.unit.trim(),
      requestedQty: dto.requestedQty,
      description: dto.description?.trim(),
      photoKey: dto.photoKey,
      workflowStatus: MaterialRequestStatus.REQUESTED,
    });

    await this.notificationsService.notifyCrmAdmins({
      type: NotificationType.MATERIAL_REQUEST,
      title: `Material Request (${requestCode})`,
      message: `${dto.requestedQty} ${dto.unit} of ${dto.materialName} requested for job ${job.jobCode}.`,
      entityType: 'MaterialRequest',
      entityId: request._id.toString(),
    });

    return request;
  }

  async listRequests(query: {
    page?: unknown;
    limit?: unknown;
    search?: unknown;
    sortBy?: unknown;
    sortOrder?: unknown;
    siteId?: string;
    workflowStatus?: MaterialRequestStatus;
    status?: MaterialRequestStatus;
    technicianId?: string;
  }) {
    const { page, limit, skip, search, sort } = resolveNestPagination(
      query as Record<string, unknown>,
      {
        defaultLimit: 10,
        defaultSortBy: 'createdAt',
        defaultSortOrder: 'desc',
        allowedSortFields: ['createdAt', 'requestCode', 'workflowStatus', 'requestedQty'],
      },
    );
    const filter: FilterQuery<MaterialRequestDocument> = {};
    if (query.siteId && Types.ObjectId.isValid(query.siteId)) {
      filter.siteId = new Types.ObjectId(query.siteId);
    }
    const statusFilter = query.workflowStatus || query.status;
    if (statusFilter) filter.workflowStatus = statusFilter;
    if (query.technicianId && Types.ObjectId.isValid(query.technicianId)) {
      filter.requestedByTechnicianId = new Types.ObjectId(query.technicianId);
    }
    const searchRegex = buildSearchRegex(search);
    if (searchRegex) {
      filter.$or = [{ requestCode: searchRegex }, { materialName: searchRegex }];
    }

    const [items, total] = await Promise.all([
      this.requestModel
        .find(filter)
        .populate('siteId', 'siteCode siteName')
        .populate('jobId', 'jobCode title')
        .populate('requestedByTechnicianId', 'technicianCode firstName lastName')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.requestModel.countDocuments(filter),
    ]);

    return formatNestPaginated(items, total, page, limit);
  }

  async approveRequest(
    id: string,
    approvedQty: number,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Material request not found');
    }
    const reqDoc = await this.requestModel.findById(id);
    if (!reqDoc) throw new NotFoundException('Material request not found');
    if (reqDoc.workflowStatus !== MaterialRequestStatus.REQUESTED) {
      throw new BadRequestException('Only REQUESTED items can be approved');
    }

    reqDoc.approvedQty = approvedQty;
    reqDoc.workflowStatus = MaterialRequestStatus.APPROVED;
    reqDoc.reviewedBy = new Types.ObjectId(actorId);
    await reqDoc.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'MATERIAL_REQUEST_APPROVED',
      entityType: 'MaterialRequest',
      entityId: reqDoc._id.toString(),
      afterState: { requestCode: reqDoc.requestCode, approvedQty },
    });

    return reqDoc;
  }

  async rejectRequest(
    id: string,
    reason: string,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Material request not found');
    }
    const reqDoc = await this.requestModel.findById(id);
    if (!reqDoc) throw new NotFoundException('Material request not found');

    reqDoc.workflowStatus = MaterialRequestStatus.REJECTED;
    reqDoc.reviewedBy = new Types.ObjectId(actorId);
    reqDoc.description = `${reqDoc.description || ''}\nRejection: ${reason}`.trim();
    await reqDoc.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'MATERIAL_REQUEST_REJECTED',
      entityType: 'MaterialRequest',
      entityId: reqDoc._id.toString(),
      afterState: { requestCode: reqDoc.requestCode, reason },
    });

    return reqDoc;
  }

  async dispatchRequest(
    id: string,
    dispatchedQty: number,
    materialId: string | undefined,
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Material request not found');
    }

    return this.transactionService.run(async (session) => {
      const reqDoc = await this.requestModel.findById(id).session(session ?? null);
      if (!reqDoc) throw new NotFoundException('Material request not found');
      if (
        reqDoc.workflowStatus !== MaterialRequestStatus.APPROVED &&
        reqDoc.workflowStatus !== MaterialRequestStatus.REQUESTED
      ) {
        throw new BadRequestException(
          'Request is not in an approvable/dispatchable state',
        );
      }

      const linkedMaterialId = materialId
        ? new Types.ObjectId(materialId)
        : reqDoc.materialId;

      let balanceAfter = 0;
      if (linkedMaterialId) {
        const updatedMaterial = await this.materialModel.findOneAndUpdate(
          { _id: linkedMaterialId, currentStock: { $gte: dispatchedQty } },
          { $inc: { currentStock: -dispatchedQty } },
          { new: true, session },
        );
        if (!updatedMaterial) {
          throw new BadRequestException(
            'Insufficient central inventory stock for dispatch',
          );
        }
        balanceAfter = updatedMaterial.currentStock;
        reqDoc.materialId = linkedMaterialId;
        if (updatedMaterial.currentStock <= updatedMaterial.reorderLevel) {
          await this.notificationsService.notifyCrmAdmins({
            type: NotificationType.MATERIAL_REQUEST,
            title: `Low Stock Alert: ${updatedMaterial.name}`,
            message: `SKU ${updatedMaterial.sku} dropped to ${updatedMaterial.currentStock} ${updatedMaterial.unit} (reorder level ${updatedMaterial.reorderLevel}).`,
            entityType: 'Material',
            entityId: updatedMaterial._id.toString(),
          });
        }
      }

      reqDoc.dispatchedQty = dispatchedQty;
      if (reqDoc.approvedQty === 0) reqDoc.approvedQty = dispatchedQty;
      reqDoc.dispatchedBy = new Types.ObjectId(actorId);
      reqDoc.dispatchedAt = new Date();
      reqDoc.workflowStatus = MaterialRequestStatus.DISPATCHED;
      await reqDoc.save({ session });

      await this.txModel.create(
        [
          {
            materialId: linkedMaterialId,
            materialRequestId: reqDoc._id,
            projectId: reqDoc.projectId,
            siteId: reqDoc.siteId,
            transactionType: InventoryTransactionType.DISPATCH,
            quantityDelta: -dispatchedQty,
            balanceAfter,
            performedBy: new Types.ObjectId(actorId),
            remarks: `Dispatched for ${reqDoc.requestCode}`,
          },
        ],
        { session },
      );

      await this.auditLogsService.log(
        {
          actorUserId: actorId,
          actorRole,
          action: 'MATERIAL_DISPATCHED',
          entityType: 'MaterialRequest',
          entityId: reqDoc._id.toString(),
          afterState: { requestCode: reqDoc.requestCode, dispatchedQty },
        },
        session,
      );

      return reqDoc;
    });
  }

  private async assertAssignedTechnician(
    jobId: Types.ObjectId,
    technicianId?: string,
  ): Promise<void> {
    if (!technicianId || !Types.ObjectId.isValid(technicianId)) {
      throw new ForbiddenException('Verified technician account required');
    }
    const job = await this.jobModel.findById(jobId).lean();
    if (
      !job ||
      !job.activeTechnicianIds.some((id) => id.toString() === technicianId)
    ) {
      throw new ForbiddenException('You are not assigned to this job/site');
    }
  }

  async confirmReceipt(
    id: string,
    receivedQty: number,
    actor: { userId: string; technicianId?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Material request not found');
    }
    return this.transactionService.run(async (session) => {
      const reqDoc = await this.requestModel.findById(id).session(session ?? null);
      if (!reqDoc) throw new NotFoundException('Material request not found');
      await this.assertAssignedTechnician(reqDoc.jobId, actor.technicianId);
      if (reqDoc.workflowStatus !== MaterialRequestStatus.DISPATCHED) {
        throw new BadRequestException('Only DISPATCHED materials can be received');
      }

      reqDoc.receivedQty = receivedQty;
      reqDoc.remainingQty = Math.max(0, receivedQty - reqDoc.usedQty);
      reqDoc.receivedAt = new Date();
      reqDoc.workflowStatus = MaterialRequestStatus.RECEIVED;
      await reqDoc.save({ session });

      await this.txModel.create(
        [
          {
            materialId: reqDoc.materialId,
            materialRequestId: reqDoc._id,
            projectId: reqDoc.projectId,
            siteId: reqDoc.siteId,
            transactionType: InventoryTransactionType.RECEIPT,
            quantityDelta: receivedQty,
            balanceAfter: reqDoc.remainingQty,
            performedBy: new Types.ObjectId(actor.userId),
            remarks: `Site receipt confirmed for ${reqDoc.requestCode}`,
          },
        ],
        { session },
      );

      return reqDoc;
    });
  }

  async logUsage(
    id: string,
    usedQtyDelta: number,
    actor: { userId: string; technicianId?: string },
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Material request not found');
    }
    return this.transactionService.run(async (session) => {
      const reqDoc = await this.requestModel.findById(id).session(session ?? null);
      if (!reqDoc) throw new NotFoundException('Material request not found');
      await this.assertAssignedTechnician(reqDoc.jobId, actor.technicianId);
      if (usedQtyDelta <= 0) {
        throw new BadRequestException('Used quantity must be positive');
      }
      if (reqDoc.usedQty + usedQtyDelta > reqDoc.receivedQty) {
        throw new BadRequestException('Used quantity cannot exceed received quantity');
      }

      reqDoc.usedQty += usedQtyDelta;
      reqDoc.remainingQty = Math.max(0, reqDoc.receivedQty - reqDoc.usedQty);
      reqDoc.workflowStatus =
        reqDoc.remainingQty === 0
          ? MaterialRequestStatus.CLOSED
          : MaterialRequestStatus.PARTIALLY_USED;
      await reqDoc.save({ session });

      await this.txModel.create(
        [
          {
            materialId: reqDoc.materialId,
            materialRequestId: reqDoc._id,
            projectId: reqDoc.projectId,
            siteId: reqDoc.siteId,
            transactionType: InventoryTransactionType.USAGE,
            quantityDelta: -usedQtyDelta,
            balanceAfter: reqDoc.remainingQty,
            performedBy: new Types.ObjectId(actor.userId),
            remarks: `Site material usage logged for ${reqDoc.requestCode}`,
          },
        ],
        { session },
      );

      return reqDoc;
    });
  }

  async listInventoryTransactions(query: Record<string, unknown>) {
    const { page, limit, skip, search, sort } = resolveNestPagination(query, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'transactionType', 'quantityDelta', 'balanceAfter'],
    });
    const filter: FilterQuery<InventoryTransactionDocument> = {};
    const projectId = typeof query.projectId === 'string' ? query.projectId : undefined;
    const siteId = typeof query.siteId === 'string' ? query.siteId : undefined;
    const materialId = typeof query.materialId === 'string' ? query.materialId : undefined;

    if (projectId && Types.ObjectId.isValid(projectId)) {
      filter.projectId = new Types.ObjectId(projectId);
    }
    if (siteId && Types.ObjectId.isValid(siteId)) {
      filter.siteId = new Types.ObjectId(siteId);
    }
    if (materialId && Types.ObjectId.isValid(materialId)) {
      filter.materialId = new Types.ObjectId(materialId);
    }
    const searchRegex = buildSearchRegex(search);
    if (searchRegex) {
      filter.$or = [{ transactionType: searchRegex }, { remarks: searchRegex }];
    }

    const [items, total] = await Promise.all([
      this.txModel
        .find(filter)
        .populate('materialId', 'sku name unit')
        .populate('materialRequestId', 'requestCode')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.txModel.countDocuments(filter),
    ]);
    return formatNestPaginated(items, total, page, limit);
  }
}

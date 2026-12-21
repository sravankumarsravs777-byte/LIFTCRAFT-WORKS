import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  computeDocumentPricing,
  GstSupplyType,
  InventoryTransactionType,
  LCW_ID_PREFIXES,
  parsePaginationQuery,
  PurchaseOrderStatus,
  QuotationItemType,
  StockTransferStatus,
} from '@lcw/shared';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import {
  applyDivisionFilter,
  assertDivisionAccess,
} from '../common/guards/department.util';
import { CounterService } from '../database/counter.service';
import { Material, MaterialDocument } from '../materials/schemas/material.schema';
import {
  MaterialReceiptNote,
  MaterialReceiptNoteDocument,
} from './schemas/mrn.schema';
import {
  PurchaseOrder,
  PurchaseOrderDocument,
} from './schemas/purchase-order.schema';
import {
  StockTransfer,
  StockTransferDocument,
} from './schemas/stock-transfer.schema';
import { Supplier, SupplierDocument } from './schemas/supplier.schema';

@Injectable()
export class ProcurementService {
  constructor(
    @InjectModel(Supplier.name)
    private readonly supplierModel: Model<SupplierDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly poModel: Model<PurchaseOrderDocument>,
    @InjectModel(MaterialReceiptNote.name)
    private readonly mrnModel: Model<MaterialReceiptNoteDocument>,
    @InjectModel(StockTransfer.name)
    private readonly transferModel: Model<StockTransferDocument>,
    @InjectModel(Material.name)
    private readonly materialModel: Model<MaterialDocument>,
    private readonly counters: CounterService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async listSuppliers(query: Record<string, string | undefined>) {
    const parsed = parsePaginationQuery(query, { limit: 10 });
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const skip = (parsed.page - 1) * parsed.limit;
    const [data, total] = await Promise.all([
      this.supplierModel.find().sort({ createdAt: -1 }).skip(skip).limit(parsed.limit).lean(),
      this.supplierModel.countDocuments(),
    ]);
    return {
      data,
      meta: { total, page: parsed.page, limit: parsed.limit, totalPages: Math.max(1, Math.ceil(total / parsed.limit)) },
    };
  }

  async createSupplier(user: AuthenticatedUser, body: Record<string, unknown>) {
    const phone = String(body.phone || '').trim();
    const gst = typeof body.gstNumber === 'string' ? body.gstNumber.trim().toUpperCase() : undefined;
    if (!phone || typeof body.name !== 'string') {
      throw new BadRequestException('Supplier name and phone required');
    }
    const dup = await this.supplierModel
      .findOne({ $or: [{ phone }, ...(gst ? [{ gstNumber: gst }] : [])] })
      .lean();
    if (dup) throw new ConflictException(`Supplier already exists (${dup.supplierCode})`);

    const supplierCode = await this.counters.nextCode('SUP', LCW_ID_PREFIXES.SUPPLIER);
    const created = await this.supplierModel.create({
      supplierCode,
      name: body.name.trim(),
      contactPerson: typeof body.contactPerson === 'string' ? body.contactPerson.trim() : undefined,
      phone,
      email: typeof body.email === 'string' ? body.email.trim() : undefined,
      gstNumber: gst,
      address: typeof body.address === 'string' ? body.address.trim() : undefined,
      createdBy: new Types.ObjectId(user.userId),
    });
    return created.toObject();
  }

  async listPurchaseOrders(
    user: AuthenticatedUser,
    query: Record<string, string | undefined>,
  ) {
    const parsed = parsePaginationQuery(query, { limit: 10 });
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const filter: FilterQuery<PurchaseOrderDocument> = {};
    if (query.status) filter.status = query.status;
    applyDivisionFilter(filter as Record<string, unknown>, user, query.division);
    const skip = (parsed.page - 1) * parsed.limit;
    const [data, total] = await Promise.all([
      this.poModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parsed.limit).lean(),
      this.poModel.countDocuments(filter),
    ]);
    return {
      data,
      meta: { total, page: parsed.page, limit: parsed.limit, totalPages: Math.max(1, Math.ceil(total / parsed.limit)) },
    };
  }

  async createPurchaseOrder(user: AuthenticatedUser, body: Record<string, unknown>) {
    const division = (body.division as BusinessDivision) || BusinessDivision.LIFTS_ELEVATORS;
    assertDivisionAccess(user, division);
    const supplierId = String(body.supplierId || '');
    if (!Types.ObjectId.isValid(supplierId)) throw new BadRequestException('Valid supplierId required');
    const sup = await this.supplierModel.findById(supplierId).lean();
    if (!sup) throw new NotFoundException('Supplier not found');

    const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
    if (rawItems.length === 0) throw new BadRequestException('PO items are required');

    const pricing = computeDocumentPricing({
      items: rawItems.map((it) => ({
        itemType: QuotationItemType.MATERIAL,
        description: String(it.description || 'Material'),
        hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
        quantity: Number(it.quantity || 1),
        unit: String(it.unit || 'pcs'),
        unitPrice: Number(it.unitPrice || 0),
      })),
      gstRatePercent: Number(body.gstRatePercent ?? 18),
      supplyType: (body.supplyType as GstSupplyType) || GstSupplyType.INTRA_STATE,
    });

    const poCode = await this.counters.nextCode('PO', LCW_ID_PREFIXES.PURCHASE_ORDER);
    const created = await this.poModel.create({
      poCode,
      supplierId: new Types.ObjectId(supplierId),
      supplierName: sup.name,
      division,
      items: rawItems,
      pricing,
      grandTotal: pricing.grandTotal,
      status: PurchaseOrderStatus.ISSUED,
      createdBy: new Types.ObjectId(user.userId),
    });
    await this.auditLogs.log({
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'PURCHASE_ORDER_CREATED',
      entityType: 'PurchaseOrder',
      entityId: String(created._id),
      afterState: { poCode, grandTotal: pricing.grandTotal },
    });
    return created.toObject();
  }

  async createMrn(user: AuthenticatedUser, body: Record<string, unknown>) {
    const supplierId = String(body.supplierId || '');
    const supplierInvoiceNo = String(body.supplierInvoiceNo || '').trim();
    if (!Types.ObjectId.isValid(supplierId) || !supplierInvoiceNo) {
      throw new BadRequestException('Valid supplierId and supplierInvoiceNo required');
    }
    const dup = await this.mrnModel
      .findOne({ supplierId: new Types.ObjectId(supplierId), supplierInvoiceNo })
      .lean();
    if (dup) throw new ConflictException(`Duplicate MRN for supplier invoice ${supplierInvoiceNo}`);

    const sup = await this.supplierModel.findById(supplierId).lean();
    if (!sup) throw new NotFoundException('Supplier not found');

    const rawItems = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
    const mrnCode = await this.counters.nextCode('MRN', LCW_ID_PREFIXES.MATERIAL_RECEIPT);
    for (const line of rawItems) {
      const mid = String(line.materialId || '');
      const qty = Number(line.receivedQty || 0);
      if (!Types.ObjectId.isValid(mid) || qty <= 0) {
        throw new BadRequestException('Each MRN item requires valid materialId & positive qty');
      }
      await this.materialModel.findByIdAndUpdate(mid, { $inc: { currentStock: qty } });
    }

    if (typeof body.purchaseOrderId === 'string' && Types.ObjectId.isValid(body.purchaseOrderId)) {
      await this.poModel.findByIdAndUpdate(body.purchaseOrderId, {
        $set: { status: PurchaseOrderStatus.RECEIVED },
      });
    }

    const created = await this.mrnModel.create({
      mrnCode,
      supplierId: new Types.ObjectId(supplierId),
      supplierName: sup.name,
      supplierInvoiceNo,
      items: rawItems,
      receivedBy: new Types.ObjectId(user.userId),
    });
    return created.toObject();
  }

  async listMrns(query: Record<string, string | undefined>) {
    const parsed = parsePaginationQuery(query, { limit: 10 });
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const skip = (parsed.page - 1) * parsed.limit;
    const [data, total] = await Promise.all([
      this.mrnModel.find().sort({ createdAt: -1 }).skip(skip).limit(parsed.limit).lean(),
      this.mrnModel.countDocuments(),
    ]);
    return {
      data,
      meta: { total, page: parsed.page, limit: parsed.limit, totalPages: Math.max(1, Math.ceil(total / parsed.limit)) },
    };
  }

  async adjustStock(
    materialId: string,
    delta: number,
    txType: InventoryTransactionType,
  ) {
    if (!Types.ObjectId.isValid(materialId)) throw new NotFoundException('Material not found');
    const mat = await this.materialModel.findById(materialId);
    if (!mat) throw new NotFoundException('Material not found');
    const next = Number(mat.currentStock || 0) + delta;
    if (next < 0) {
      throw new BadRequestException(
        `Insufficient stock for ${mat.name}: available ${mat.currentStock}, requested ${Math.abs(delta)} (${txType})`,
      );
    }
    mat.currentStock = next;
    await mat.save();
    return mat.toObject();
  }

  async listTransfers(query: Record<string, string | undefined>) {
    const parsed = parsePaginationQuery(query, { limit: 10 });
    if (!parsed.ok) throw new BadRequestException(parsed.error);
    const skip = (parsed.page - 1) * parsed.limit;
    const [data, total] = await Promise.all([
      this.transferModel.find().sort({ createdAt: -1 }).skip(skip).limit(parsed.limit).lean(),
      this.transferModel.countDocuments(),
    ]);
    return {
      data,
      meta: { total, page: parsed.page, limit: parsed.limit, totalPages: Math.max(1, Math.ceil(total / parsed.limit)) },
    };
  }

  async createTransfer(user: AuthenticatedUser, body: Record<string, unknown>) {
    const mid = String(body.materialId || '');
    const qty = Number(body.quantity || 0);
    if (!Types.ObjectId.isValid(mid) || qty <= 0) {
      throw new BadRequestException('Valid materialId and positive quantity required');
    }
    const mat = await this.materialModel.findById(mid).lean();
    if (!mat) throw new NotFoundException('Material not found');
    if (Number(mat.currentStock || 0) < qty) {
      throw new BadRequestException('Insufficient stock for transfer');
    }
    const transferCode = await this.counters.nextCode('STN', LCW_ID_PREFIXES.STOCK_TRANSFER);
    const created = await this.transferModel.create({
      transferCode,
      materialId: new Types.ObjectId(mid),
      materialName: mat.name,
      quantity: qty,
      fromLocation: String(body.fromLocation || 'Main Warehouse'),
      toLocation: String(body.toLocation || 'Site'),
      status: StockTransferStatus.DISPATCHED,
      transferredBy: new Types.ObjectId(user.userId),
    });
    return created.toObject();
  }
}

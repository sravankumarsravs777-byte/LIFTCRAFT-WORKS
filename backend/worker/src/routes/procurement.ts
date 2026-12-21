import {
  BusinessDivision,
  computeDocumentPricing,
  GstSupplyType,
  InventoryTransactionType,
  LCW_ID_PREFIXES,
  PdfTemplateType,
  PurchaseOrderStatus,
  QuotationItemType,
  StockTransferStatus,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import { buildStudioDocumentPdfBytes } from '../lib/studio-pdf';
import {
  applyWorkerDivisionFilter,
  assertWorkerDivisionAccess,
  requireAuth,
  requirePermissions,
} from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const supplierSchema = z.object({
  name: z.string().min(2).max(160),
  contactPerson: z.string().max(120).optional(),
  phone: z.string().min(6).max(24),
  email: z.string().email().optional().or(z.literal('')),
  gstNumber: z.string().max(24).optional(),
  address: z.string().max(400).optional(),
  division: z.nativeEnum(BusinessDivision).optional(),
});

const poSchema = z.object({
  supplierId: z.string().min(1),
  projectId: z.string().optional(),
  division: z.nativeEnum(BusinessDivision).default(BusinessDivision.LIFTS_ELEVATORS),
  items: z
    .array(
      z.object({
        materialId: z.string().optional(),
        description: z.string().min(1).max(240),
        hsnSac: z.string().max(30).optional(),
        quantity: z.number().positive(),
        unit: z.string().max(30).default('pcs'),
        unitPrice: z.number().min(0),
      }),
    )
    .min(1),
  gstRatePercent: z.number().min(0).max(28).default(18),
  supplyType: z.nativeEnum(GstSupplyType).default(GstSupplyType.INTRA_STATE),
  expectedDeliveryDate: z.string().optional(),
  notes: z.string().max(600).optional(),
});

const mrnSchema = z.object({
  purchaseOrderId: z.string().optional(),
  supplierId: z.string().min(1),
  projectId: z.string().optional(),
  division: z.nativeEnum(BusinessDivision).default(BusinessDivision.LIFTS_ELEVATORS),
  supplierInvoiceNo: z.string().min(1).max(80),
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        receivedQty: z.number().positive(),
        remarks: z.string().max(200).optional(),
      }),
    )
    .min(1),
});

const stockTransferSchema = z.object({
  materialId: z.string().min(1),
  quantity: z.number().positive(),
  fromLocation: z.string().min(2).max(120),
  toLocation: z.string().min(2).max(120),
  projectId: z.string().optional(),
  division: z.nativeEnum(BusinessDivision).default(BusinessDivision.LIFTS_ELEVATORS),
  remarks: z.string().max(300).optional(),
});

function pdfResponse(bytes: Uint8Array, fileName: string, inline: boolean) {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Response(ab, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

export const procurementRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

// ========================
// SUPPLIERS
// ========================

procurementRoutes.get(
  '/suppliers',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['supplierCode', 'name', 'phone', 'gstNumber']);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.SUPPLIERS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.SUPPLIERS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

procurementRoutes.post(
  '/suppliers',
  requireAuth,
  requirePermissions('materials.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = supplierSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid supplier payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const db = new WorkerDb(c.env);
    const dupConditions: Array<Record<string, unknown>> = [{ phone: dto.phone.trim() }];
    if (dto.gstNumber?.trim()) dupConditions.push({ gstNumber: dto.gstNumber.trim().toUpperCase() });
    const dup = await db.findOne<Record<string, unknown>>(COLLECTIONS.SUPPLIERS, {
      $or: dupConditions,
    });
    if (dup) {
      return fail(c, 409, `Supplier already exists (${String(dup.supplierCode)})`, 'ConflictException');
    }

    const actor = c.get('user')!;
    const supplierCode = await db.nextCode('SUP', LCW_ID_PREFIXES.SUPPLIER);
    const now = new Date();
    const doc = {
      supplierCode,
      name: dto.name.trim(),
      contactPerson: dto.contactPerson?.trim(),
      phone: dto.phone.trim(),
      email: dto.email?.trim() || undefined,
      gstNumber: dto.gstNumber?.trim().toUpperCase() || undefined,
      address: dto.address?.trim(),
      division: dto.division,
      isActive: true,
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.SUPPLIERS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPLIER_CREATED',
      entityType: 'Supplier',
      entityId: String(ins.insertedId),
      afterState: { supplierCode, name: doc.name },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

// ========================
// PURCHASE ORDERS
// ========================

procurementRoutes.get(
  '/purchase-orders',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    const status = c.req.query('status')?.trim();
    const division = c.req.query('division')?.trim();
    if (status) filter.status = status;
    const divCheck = applyWorkerDivisionFilter(filter, c.get('user'), division);
    if (!divCheck.ok) return fail(c, 403, divCheck.message, 'ForbiddenException');
    applySearchFilter(filter, searchRegex, ['poCode', 'supplierName', 'status']);

    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.PURCHASE_ORDERS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.PURCHASE_ORDERS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

procurementRoutes.post(
  '/purchase-orders',
  requireAuth,
  requirePermissions('materials.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = poSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid PO payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const divErr = assertWorkerDivisionAccess(c.get('user'), dto.division);
    if (divErr) return fail(c, 403, divErr, 'ForbiddenException');

    const supOid = toObjectId(dto.supplierId);
    if (!supOid) return fail(c, 400, 'Invalid supplierId', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const sup = await db.findOne<Record<string, unknown>>(COLLECTIONS.SUPPLIERS, { _id: supOid });
    if (!sup) return fail(c, 404, 'Supplier not found', 'NotFoundException');

    const pricing = computeDocumentPricing({
      items: dto.items.map((it) => ({
        itemType: QuotationItemType.MATERIAL,
        description: it.description,
        hsnSac: it.hsnSac,
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitPrice,
      })),
      gstRatePercent: dto.gstRatePercent,
      supplyType: dto.supplyType,
    });

    const actor = c.get('user')!;
    const poCode = await db.nextCode('PO', LCW_ID_PREFIXES.PURCHASE_ORDER);
    const now = new Date();
    const doc = {
      poCode,
      supplierId: supOid,
      supplierName: sup.name,
      supplierPhone: sup.phone,
      supplierGstin: sup.gstNumber,
      ...(dto.projectId && toObjectId(dto.projectId)
        ? { projectId: toObjectId(dto.projectId) }
        : {}),
      division: dto.division,
      items: dto.items,
      pricing,
      grandTotal: pricing.grandTotal,
      status: PurchaseOrderStatus.ISSUED,
      ...(dto.expectedDeliveryDate
        ? { expectedDeliveryDate: new Date(dto.expectedDeliveryDate) }
        : {}),
      notes: dto.notes?.trim(),
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.PURCHASE_ORDERS, doc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PURCHASE_ORDER_CREATED',
      entityType: 'PurchaseOrder',
      entityId: String(ins.insertedId),
      afterState: { poCode, grandTotal: pricing.grandTotal },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

procurementRoutes.get(
  '/purchase-orders/:id/pdf',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Purchase order not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const po = await db.findOne<Record<string, unknown>>(COLLECTIONS.PURCHASE_ORDERS, { _id: oid });
    if (!po) return fail(c, 404, 'Purchase order not found', 'NotFoundException');

    const bytes = await buildStudioDocumentPdfBytes({
      templateType: PdfTemplateType.PURCHASE_ORDER,
      division: String(po.division || BusinessDivision.LIFTS_ELEVATORS),
      documentNumber: String(po.poCode),
      documentTitle: 'PURCHASE ORDER',
      status: String(po.status || 'ISSUED'),
      customer: {
        name: String(po.supplierName || 'Supplier'),
        phone: typeof po.supplierPhone === 'string' ? po.supplierPhone : undefined,
        gstin: typeof po.supplierGstin === 'string' ? po.supplierGstin : undefined,
      },
      items: Array.isArray(po.items)
        ? (po.items as Array<Record<string, unknown>>).map((it) => ({
            description: String(it.description || 'Material'),
            hsnSac: typeof it.hsnSac === 'string' ? it.hsnSac : undefined,
            quantity: Number(it.quantity || 1),
            unit: typeof it.unit === 'string' ? it.unit : 'pcs',
            unitPrice: Number(it.unitPrice || 0),
          }))
        : [],
      pricing: po.pricing as ReturnType<typeof computeDocumentPricing> | undefined,
    });
    return pdfResponse(bytes, `${String(po.poCode)}.pdf`, c.req.query('inline') === 'true');
  },
);

// ========================
// MATERIAL RECEIPT NOTES (MRN)
// ========================

procurementRoutes.get(
  '/mrns',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['mrnCode', 'supplierInvoiceNo', 'supplierName']);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.MATERIAL_RECEIPT_NOTES, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.MATERIAL_RECEIPT_NOTES, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

procurementRoutes.post(
  '/mrns',
  requireAuth,
  requirePermissions('materials.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = mrnSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid MRN payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const supOid = toObjectId(dto.supplierId);
    if (!supOid) return fail(c, 400, 'Invalid supplierId', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const dupInv = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIAL_RECEIPT_NOTES, {
      supplierId: supOid,
      supplierInvoiceNo: dto.supplierInvoiceNo.trim(),
    });
    if (dupInv) {
      return fail(c, 409, `Duplicate MRN for supplier invoice ${dto.supplierInvoiceNo}`, 'ConflictException');
    }

    const sup = await db.findOne<Record<string, unknown>>(COLLECTIONS.SUPPLIERS, { _id: supOid });
    if (!sup) return fail(c, 404, 'Supplier not found', 'NotFoundException');

    const actor = c.get('user')!;
    const mrnCode = await db.nextCode('MRN', LCW_ID_PREFIXES.MATERIAL_RECEIPT);
    const now = new Date();
    const receivedLines: Array<Record<string, unknown>> = [];

    for (const line of dto.items) {
      const matOid = toObjectId(line.materialId);
      if (!matOid) return fail(c, 400, 'Invalid materialId in MRN', 'BadRequestException');
      const mat = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIALS, { _id: matOid });
      if (!mat) return fail(c, 404, `Material not found (${line.materialId})`, 'NotFoundException');

      const nextStock = Number(mat.currentStock || 0) + Number(line.receivedQty);
      await db.updateOne(
        COLLECTIONS.MATERIALS,
        { _id: matOid },
        { $set: { currentStock: nextStock, updatedAt: now } },
      );
      await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
        materialId: matOid,
        transactionType: InventoryTransactionType.RESTOCK,
        quantityDelta: Number(line.receivedQty),
        balanceAfter: nextStock,
        performedBy: toObjectId(actor.userId),
        remarks: `MRN ${mrnCode} (Sup Inv: ${dto.supplierInvoiceNo})`,
        createdAt: now,
        updatedAt: now,
      });
      receivedLines.push({
        materialId: matOid,
        materialName: mat.name,
        sku: mat.sku || mat.skuCode,
        receivedQty: line.receivedQty,
        balanceAfter: nextStock,
      });
    }

    if (dto.purchaseOrderId && toObjectId(dto.purchaseOrderId)) {
      await db.updateOne(
        COLLECTIONS.PURCHASE_ORDERS,
        { _id: toObjectId(dto.purchaseOrderId) },
        { $set: { status: PurchaseOrderStatus.RECEIVED, updatedAt: now } },
      );
    }

    const mrnDoc = {
      mrnCode,
      supplierId: supOid,
      supplierName: sup.name,
      ...(dto.purchaseOrderId && toObjectId(dto.purchaseOrderId)
        ? { purchaseOrderId: toObjectId(dto.purchaseOrderId) }
        : {}),
      division: dto.division,
      supplierInvoiceNo: dto.supplierInvoiceNo.trim(),
      items: receivedLines,
      receivedBy: toObjectId(actor.userId),
      receivedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(COLLECTIONS.MATERIAL_RECEIPT_NOTES, mrnDoc);
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MRN_RECORDED',
      entityType: 'MaterialReceiptNote',
      entityId: String(ins.insertedId),
      afterState: { mrnCode, itemsCount: receivedLines.length },
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...mrnDoc }), 201);
  },
);

// ========================
// STOCK MOVEMENTS & TRANSFERS (Issue / Return / Damaged / Adjust / Transfer)
// Strictly prevents negative stock!
// ========================

async function applyStockMovement(
  db: WorkerDb,
  params: {
    materialId: string;
    delta: number;
    txType: InventoryTransactionType;
    actorUserId: string;
    remarks: string;
  },
) {
  const oid = toObjectId(params.materialId);
  if (!oid) return { ok: false as const, status: 404, message: 'Material not found' };
  const mat = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIALS, { _id: oid });
  if (!mat) return { ok: false as const, status: 404, message: 'Material not found' };

  const currentStock = Number(mat.currentStock || 0);
  const nextStock = currentStock + params.delta;
  if (nextStock < 0) {
    return {
      ok: false as const,
      status: 400,
      message: `Insufficient stock for ${String(mat.name)}: available ${currentStock}, requested deduction ${Math.abs(params.delta)}`,
    };
  }

  const now = new Date();
  const updated = await db.findOneAndUpdate<Record<string, unknown>>(
    COLLECTIONS.MATERIALS,
    { _id: oid },
    { $set: { currentStock: nextStock, updatedAt: now } },
  );
  await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
    materialId: oid,
    transactionType: params.txType,
    quantityDelta: params.delta,
    balanceAfter: nextStock,
    performedBy: toObjectId(params.actorUserId),
    remarks: params.remarks,
    createdAt: now,
    updatedAt: now,
  });
  return { ok: true as const, material: updated || mat };
}

for (const actionSpec of [
  { route: '/materials/:id/issue', deltaSign: -1, txType: InventoryTransactionType.ISSUE, perm: 'materials.write' },
  { route: '/materials/:id/return', deltaSign: 1, txType: InventoryTransactionType.RETURN, perm: 'materials.write' },
  { route: '/materials/:id/damaged', deltaSign: -1, txType: InventoryTransactionType.DAMAGED, perm: 'materials.write' },
] as const) {
  procurementRoutes.post(
    actionSpec.route,
    requireAuth,
    requirePermissions(actionSpec.perm),
    async (c) => {
      const body = (await c.req.json().catch(() => ({}))) as { quantity?: number; remarks?: string; projectCode?: string };
      const qty = Number(body.quantity || 0);
      if (!Number.isFinite(qty) || qty <= 0) {
        return fail(c, 400, 'Quantity must be positive', 'BadRequestException');
      }
      const actor = c.get('user')!;
      const db = new WorkerDb(c.env);
      const res = await applyStockMovement(db, {
        materialId: c.req.param('id'),
        delta: actionSpec.deltaSign * qty,
        txType: actionSpec.txType,
        actorUserId: actor.userId,
        remarks:
          [body.projectCode ? `Project: ${body.projectCode}` : '', body.remarks || actionSpec.txType]
            .filter(Boolean)
            .join(' | '),
      });
      if (!res.ok) return fail(c, res.status, res.message, 'BadRequestException');
      return ok(c, serializeDoc(res.material));
    },
  );
}

procurementRoutes.post(
  '/materials/:id/adjust',
  requireAuth,
  requirePermissions('materials.approve'),
  async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { quantityDelta?: number; remarks?: string };
    const delta = Number(body.quantityDelta || 0);
    if (!Number.isFinite(delta) || delta === 0 || !body.remarks?.trim()) {
      return fail(c, 400, 'Non-zero quantityDelta and adjustment remarks are required', 'BadRequestException');
    }
    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const res = await applyStockMovement(db, {
      materialId: c.req.param('id'),
      delta,
      txType: InventoryTransactionType.ADJUSTMENT,
      actorUserId: actor.userId,
      remarks: `Adjustment: ${body.remarks.trim()}`,
    });
    if (!res.ok) return fail(c, res.status, res.message, 'BadRequestException');
    return ok(c, serializeDoc(res.material));
  },
);

procurementRoutes.get(
  '/stock-transfers',
  requireAuth,
  requirePermissions('materials.read'),
  async (c) => {
    const db = new WorkerDb(c.env);
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const filter: Record<string, unknown> = {};
    applySearchFilter(filter, searchRegex, ['transferCode', 'materialName', 'fromLocation', 'toLocation']);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.STOCK_TRANSFERS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.STOCK_TRANSFERS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, serializeDoc);
  },
);

procurementRoutes.post(
  '/stock-transfers',
  requireAuth,
  requirePermissions('materials.write'),
  async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = stockTransferSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid stock transfer payload', 'BadRequestException');
    }
    const dto = parsed.data;
    const matOid = toObjectId(dto.materialId);
    if (!matOid) return fail(c, 400, 'Invalid materialId', 'BadRequestException');

    const db = new WorkerDb(c.env);
    const mat = await db.findOne<Record<string, unknown>>(COLLECTIONS.MATERIALS, { _id: matOid });
    if (!mat) return fail(c, 404, 'Material not found', 'NotFoundException');
    if (Number(mat.currentStock || 0) < dto.quantity) {
      return fail(c, 400, 'Insufficient warehouse stock for transfer', 'BadRequestException');
    }

    const actor = c.get('user')!;
    const transferCode = await db.nextCode('STN', LCW_ID_PREFIXES.STOCK_TRANSFER);
    const now = new Date();
    const doc = {
      transferCode,
      materialId: matOid,
      materialName: mat.name,
      sku: mat.sku || mat.skuCode,
      quantity: dto.quantity,
      fromLocation: dto.fromLocation.trim(),
      toLocation: dto.toLocation.trim(),
      division: dto.division,
      ...(dto.projectId && toObjectId(dto.projectId)
        ? { projectId: toObjectId(dto.projectId) }
        : {}),
      status: StockTransferStatus.DISPATCHED,
      remarks: dto.remarks?.trim(),
      transferredBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };

    const ins = await db.insertOne(COLLECTIONS.STOCK_TRANSFERS, doc);
    await db.insertOne(COLLECTIONS.INVENTORY_TRANSACTIONS, {
      materialId: matOid,
      transactionType: InventoryTransactionType.TRANSFER,
      quantityDelta: 0,
      balanceAfter: Number(mat.currentStock || 0),
      performedBy: toObjectId(actor.userId),
      remarks: `Transfer ${transferCode}: ${dto.fromLocation} -> ${dto.toLocation} (${dto.quantity})`,
      createdAt: now,
      updatedAt: now,
    });
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

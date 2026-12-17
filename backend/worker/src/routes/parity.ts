import { LCW_ID_PREFIXES } from '@lcw/shared';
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
import { requireAuth, requirePermissions, requireVerifiedTechnician } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

type RouteMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface RouteSpec {
  method: RouteMethod;
  path: string;
  collection?: string;
  permission?: string;
  technician?: boolean;
  public?: boolean;
  action?: 'list' | 'get' | 'create' | 'update' | 'delete' | 'action' | 'pdf';
}

const routes: RouteSpec[] = [
  { method:'GET', path:'/roles', collection:COLLECTIONS.ROLES, permission:'employees.read', action:'list' },
  { method:'GET', path:'/permissions', collection:COLLECTIONS.PERMISSIONS, permission:'employees.read', action:'list' },

  { method:'GET', path:'/customers', collection:COLLECTIONS.CUSTOMERS, permission:'customers.read', action:'list' },
  { method:'GET', path:'/customers/:id', collection:COLLECTIONS.CUSTOMERS, permission:'customers.read', action:'get' },
  { method:'PATCH', path:'/customers/:id', collection:COLLECTIONS.CUSTOMERS, permission:'customers.write', action:'update' },

  { method:'PATCH', path:'/quotations/:id', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.write', action:'update' },

  { method:'GET', path:'/projects/:id', collection:COLLECTIONS.PROJECTS, permission:'projects.read', action:'get' },
  { method:'GET', path:'/projects/:id/completion-report', collection:COLLECTIONS.PROJECTS, permission:'projects.read', action:'get' },
  { method:'PATCH', path:'/projects/:id', collection:COLLECTIONS.PROJECTS, permission:'projects.write', action:'update' },

  { method:'GET', path:'/sites/:id', collection:COLLECTIONS.SITES, permission:'sites.read', action:'get' },
  { method:'GET', path:'/sites/:siteId/gps', collection:COLLECTIONS.GPS_EVENTS, permission:'sites.read', action:'list' },

  { method:'GET', path:'/materials', collection:COLLECTIONS.MATERIALS, permission:'materials.read', action:'list' },
  { method:'GET', path:'/technicians', collection:COLLECTIONS.TECHNICIANS, permission:'technicians.read', action:'list' },
  { method:'GET', path:'/technicians/:id', collection:COLLECTIONS.TECHNICIANS, permission:'technicians.read', action:'get' },

  { method:'GET', path:'/finance/advances/:id', collection:COLLECTIONS.ADVANCES, permission:'finance.read', action:'get' },
  { method:'PATCH', path:'/finance/advances/:id', collection:COLLECTIONS.ADVANCES, permission:'finance.write', action:'update' },
  { method:'POST', path:'/finance/advances/:id/cancel', collection:COLLECTIONS.ADVANCES, permission:'finance.write', action:'action' },
  { method:'GET', path:'/finance/invoices/:id', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'get' },
  { method:'PATCH', path:'/finance/invoices/:id', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'update' },
  { method:'POST', path:'/finance/invoices/:id/credit-note', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'create' },
  { method:'POST', path:'/finance/invoices/:id/debit-note', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'create' },
  { method:'GET', path:'/finance/expenses', collection:COLLECTIONS.EXPENSES, permission:'finance.read', action:'list' },

  { method:'GET', path:'/reports/projects/:projectId/progress', collection:COLLECTIONS.PROJECTS, permission:'reports.read', action:'get' },

  { method:'GET', path:'/agreements/templates/:key', collection:COLLECTIONS.AGREEMENT_TEMPLATES, permission:'projects.read', action:'get' },
  { method:'PATCH', path:'/agreements/:id', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'update' },
  { method:'DELETE', path:'/agreements/:id', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'delete' },
  { method:'POST', path:'/agreements/:id/duplicate', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'action' },
  { method:'POST', path:'/agreements/:id/issue', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'action' },

  { method:'GET', path:'/audit-logs', collection:COLLECTIONS.AUDIT_LOGS, permission:'audit.read', action:'list' },
];

const bodySchema = z.record(z.unknown()).refine((value) => Object.keys(value).length <= 200);

const COLLECTION_LIST_CONFIG: Record<
  string,
  { searchFields: string[]; allowedSortFields: string[]; defaultSortBy?: string }
> = {
  [COLLECTIONS.USERS]: {
    searchFields: ['fullName', 'mobile', 'email', 'employeeCode', 'department'],
    allowedSortFields: ['createdAt', 'fullName', 'employeeCode', 'role', 'status'],
  },
  [COLLECTIONS.CUSTOMERS]: {
    searchFields: ['customerCode', 'name', 'companyName', 'primaryMobile', 'email', 'gstNumber'],
    allowedSortFields: ['createdAt', 'updatedAt', 'customerCode', 'name', 'companyName'],
  },
  [COLLECTIONS.QUOTATIONS]: {
    searchFields: ['quotationCode', 'title', 'division', 'status'],
    allowedSortFields: ['createdAt', 'updatedAt', 'quotationCode', 'title', 'grandTotal', 'status', 'validUntil'],
  },
  [COLLECTIONS.PROJECTS]: {
    searchFields: ['projectCode', 'title', 'division', 'status'],
    allowedSortFields: ['createdAt', 'updatedAt', 'projectCode', 'title', 'status', 'progressPercent', 'targetEndDate'],
  },
  [COLLECTIONS.SITES]: {
    searchFields: ['siteCode', 'siteName', 'address', 'city'],
    allowedSortFields: ['createdAt', 'updatedAt', 'siteCode', 'siteName', 'status', 'progressPercent'],
  },
  [COLLECTIONS.JOBS]: {
    searchFields: ['jobCode', 'title', 'division', 'priority', 'status'],
    allowedSortFields: ['createdAt', 'updatedAt', 'scheduledDate', 'jobCode', 'title', 'priority', 'status'],
  },
  [COLLECTIONS.MATERIALS]: {
    searchFields: ['skuCode', 'name', 'category', 'unit'],
    allowedSortFields: ['createdAt', 'name', 'skuCode', 'currentStock', 'minimumStock', 'category'],
  },
  [COLLECTIONS.MATERIAL_REQUESTS]: {
    searchFields: ['requestCode', 'status', 'notes'],
    allowedSortFields: ['createdAt', 'updatedAt', 'requestCode', 'status'],
  },
  [COLLECTIONS.INVENTORY_TRANSACTIONS]: {
    searchFields: ['transactionCode', 'type', 'referenceCode', 'notes'],
    allowedSortFields: ['createdAt', 'type', 'quantity'],
  },
  [COLLECTIONS.TECHNICIANS]: {
    searchFields: ['technicianCode', 'firstName', 'lastName', 'fullName', 'mobile', 'email', 'city'],
    allowedSortFields: ['createdAt', 'technicianCode', 'firstName', 'verificationStatus', 'isActive'],
  },
  [COLLECTIONS.AMC_CONTRACTS]: {
    searchFields: ['contractCode', 'title', 'division', 'frequency', 'status'],
    allowedSortFields: ['createdAt', 'contractCode', 'title', 'endDate', 'nextServiceDate', 'contractValue', 'status'],
  },
  [COLLECTIONS.INVOICES]: {
    searchFields: ['invoiceCode', 'title', 'status', 'invoiceType'],
    allowedSortFields: ['createdAt', 'invoiceDate', 'dueDate', 'invoiceCode', 'grandTotal', 'balanceDue', 'status'],
  },
  [COLLECTIONS.PAYMENTS]: {
    searchFields: ['receiptCode', 'referenceNumber', 'paymentMethod', 'notes'],
    allowedSortFields: ['createdAt', 'paymentDate', 'receiptCode', 'amount', 'paymentMethod'],
  },
  [COLLECTIONS.EXPENSES]: {
    searchFields: ['expenseCode', 'title', 'category', 'vendorName'],
    allowedSortFields: ['createdAt', 'expenseDate', 'amount', 'category'],
  },
  [COLLECTIONS.ADVANCES]: {
    searchFields: ['advanceCode', 'title', 'status'],
    allowedSortFields: ['createdAt', 'advanceCode', 'amount', 'balanceAmount', 'status'],
  },
  [COLLECTIONS.AGREEMENTS]: {
    searchFields: ['agreementCode', 'title', 'agreementType', 'status'],
    allowedSortFields: ['createdAt', 'updatedAt', 'agreementCode', 'title', 'agreementType', 'status', 'agreementDate', 'totalValue'],
  },
  [COLLECTIONS.DOCUMENTS]: {
    searchFields: ['documentCode', 'title', 'category', 'fileName'],
    allowedSortFields: ['createdAt', 'updatedAt', 'title', 'category'],
  },
  [COLLECTIONS.AUDIT_LOGS]: {
    searchFields: ['action', 'entityType', 'entityId', 'actorRole'],
    allowedSortFields: ['createdAt', 'action', 'entityType', 'actorRole'],
  },
  [COLLECTIONS.NOTIFICATIONS]: {
    searchFields: ['title', 'message', 'type'],
    allowedSortFields: ['createdAt', 'read', 'type'],
  },
  [COLLECTIONS.EMPLOYEE_ATTENDANCE]: {
    searchFields: ['status', 'notes'],
    allowedSortFields: ['date', 'createdAt', 'status'],
  },
  [COLLECTIONS.EMPLOYEE_LEAVES]: {
    searchFields: ['reason', 'leaveType', 'status'],
    allowedSortFields: ['createdAt', 'startDate', 'status'],
  },
};

function parseSummaryTotals(row: Record<string, unknown> | undefined) {
  return {
    totalInvoiced: Number(row?.totalInvoiced || 0),
    outstandingBalance: Number(row?.outstandingBalance || 0),
    overdueInvoicesCount: Number(row?.overdueInvoicesCount || 0),
  };
}

function pdfResponse(c: any, title: string) {
  const escaped = title.replace(/[^\x20-\x7E]/g, ' ');
  const stream = `BT /F1 18 Tf 72 760 Td (${escaped}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj\n5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n%%EOF`;
  return c.body(pdf, 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment',
    'Cache-Control': 'private, no-store',
  });
}

export const parityRoutes = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

parityRoutes.get('/dashboard/summary', requireAuth, requirePermissions('dashboard.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const cutoff = new Date(Date.now() + 30 * 86400 * 1000);
  const now = new Date();
  const [
    totalCustomers,
    totalEnquiries,
    newEnquiries,
    totalProjects,
    activeProjects,
    totalSites,
    activeTechnicians,
    assignedJobs,
    completedJobs,
    pendingMaterialRequests,
    pendingQuotations,
    amcRenewalsCount,
    activeProjectsList,
    todaysServiceJobs,
    recentActivities,
    invoiceAgg,
    paymentAgg,
    expenseAgg,
  ] = await Promise.all([
    db.count(COLLECTIONS.CUSTOMERS),
    db.count(COLLECTIONS.ENQUIRIES),
    db.count(COLLECTIONS.ENQUIRIES, { leadStatus: 'NEW' }),
    db.count(COLLECTIONS.PROJECTS),
    db.count(COLLECTIONS.PROJECTS, { status: { $in: ['PLANNED', 'IN_PROGRESS'] } }),
    db.count(COLLECTIONS.SITES),
    db.count(COLLECTIONS.TECHNICIANS, { isActive: true }),
    db.count(COLLECTIONS.JOBS, { status: { $in: ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'] } }),
    db.count(COLLECTIONS.JOBS, { status: 'COMPLETED' }),
    db.count(COLLECTIONS.MATERIAL_REQUESTS, { status: 'PENDING' }),
    db.count(COLLECTIONS.QUOTATIONS, { status: { $in: ['DRAFT', 'SENT', 'VIEWED'] } }),
    db.count(COLLECTIONS.AMC_CONTRACTS, {
      $or: [{ endDate: { $lte: cutoff } }, { nextServiceDate: { $lte: cutoff } }],
    }),
    db.find<Record<string, unknown>>(
      COLLECTIONS.PROJECTS,
      { status: { $in: ['PLANNED', 'IN_PROGRESS'] } },
      { sort: { updatedAt: -1 }, limit: 6 },
    ),
    db.find<Record<string, unknown>>(
      COLLECTIONS.JOBS,
      { status: { $in: ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'] } },
      { sort: { scheduledDate: 1 }, limit: 6 },
    ),
    db.find<Record<string, unknown>>(
      COLLECTIONS.AUDIT_LOGS,
      {},
      { sort: { createdAt: -1 }, limit: 8 },
    ),
    db.aggregate<Record<string, unknown>>(COLLECTIONS.INVOICES, [
      {
        $group: {
          _id: null,
          totalInvoiced: { $sum: { $ifNull: ['$grandTotal', 0] } },
          outstandingBalance: { $sum: { $ifNull: ['$balanceDue', 0] } },
          overdueInvoicesCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gt: [{ $ifNull: ['$balanceDue', 0] }, 0] },
                    { $lt: ['$dueDate', now] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    db.aggregate<{ totalCollected?: number }>(COLLECTIONS.PAYMENTS, [
      { $group: { _id: null, totalCollected: { $sum: { $ifNull: ['$amount', 0] } } } },
    ]),
    db.aggregate<{ totalExpenses?: number }>(COLLECTIONS.EXPENSES, [
      { $group: { _id: null, totalExpenses: { $sum: { $ifNull: ['$amount', 0] } } } },
    ]),
  ]);

  const invTotals = parseSummaryTotals(invoiceAgg[0]);
  const totalCollected = Number(paymentAgg[0]?.totalCollected || 0);
  const totalExpenses = Number(expenseAgg[0]?.totalExpenses || 0);

  return ok(c, {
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
    pendingQuotations,
    totalInvoiced: invTotals.totalInvoiced,
    totalCollected,
    outstandingBalance: invTotals.outstandingBalance,
    totalExpenses,
    amcRenewalsCount,
    todaysServiceJobsCount: todaysServiceJobs.length,
    todaysServiceJobs: todaysServiceJobs.map((j) => serializeDoc(j)),
    activeProjectsList: activeProjectsList.map((p) => serializeDoc(p)),
    monthlyAnalytics: [],
    recentActivities: recentActivities.map((a) => serializeDoc(a)),
  });
});

parityRoutes.get('/finance/summary', requireAuth, requirePermissions('finance.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const now = new Date();
  const [invoiceAgg, paymentAgg, expenseAgg] = await Promise.all([
    db.aggregate<Record<string, unknown>>(COLLECTIONS.INVOICES, [
      {
        $group: {
          _id: null,
          totalInvoiced: { $sum: { $ifNull: ['$grandTotal', 0] } },
          outstandingBalance: { $sum: { $ifNull: ['$balanceDue', 0] } },
          overdueInvoicesCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gt: [{ $ifNull: ['$balanceDue', 0] }, 0] },
                    { $lt: ['$dueDate', now] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    db.aggregate<{ totalCollected?: number }>(COLLECTIONS.PAYMENTS, [
      { $group: { _id: null, totalCollected: { $sum: { $ifNull: ['$amount', 0] } } } },
    ]),
    db.aggregate<{ totalExpenses?: number }>(COLLECTIONS.EXPENSES, [
      { $group: { _id: null, totalExpenses: { $sum: { $ifNull: ['$amount', 0] } } } },
    ]),
  ]);
  const invTotals = parseSummaryTotals(invoiceAgg[0]);
  return ok(c, {
    overdueInvoicesCount: invTotals.overdueInvoicesCount,
    totalInvoiced: invTotals.totalInvoiced,
    totalCollected: Number(paymentAgg[0]?.totalCollected || 0),
    outstandingBalance: invTotals.outstandingBalance,
    totalExpenses: Number(expenseAgg[0]?.totalExpenses || 0),
  });
});

parityRoutes.get('/amc/expiring', requireAuth, requirePermissions('projects.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const cutoff = new Date(Date.now() + 30 * 86400 * 1000);
  const contracts = await db.find<Record<string, unknown>>(
    COLLECTIONS.AMC_CONTRACTS,
    { $or: [{ endDate: { $lte: cutoff } }, { nextServiceDate: { $lte: cutoff } }] },
    { sort: { endDate: 1 }, limit: 25 },
  );
  return ok(c, contracts.map((doc) => serializeDoc(doc)));
});

for (const spec of routes) {
  const guards = [requireAuth];
  if (spec.technician) guards.push(requireVerifiedTechnician());
  if (spec.permission) guards.push(requirePermissions(spec.permission));
  const register = (handler: any) =>
    parityRoutes.on([spec.method], [spec.path], ...guards, handler);

  register(async (c: any) => {
    const actor = c.get('user');
    const db = new WorkerDb(c.env);

    if (spec.action === 'pdf') return pdfResponse(c, spec.path);
    if (!spec.collection) return ok(c, {});

    const id = c.req.param('id') || c.req.param('jobId');
    if (spec.action === 'get') {
      if (id) {
        const oid = toObjectId(id);
        const doc = await db.findOne(spec.collection, oid ? { _id: oid } : { _id: id });
        if (!doc) return fail(c, 404, 'Resource not found', 'NotFoundException');
        return ok(c, serializeDoc(doc));
      }
      return ok(c, {});
    }

    if (spec.action === 'list') {
      const cfg = COLLECTION_LIST_CONFIG[spec.collection];
      const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
        defaultLimit: 10,
        defaultSortBy: cfg?.defaultSortBy || 'createdAt',
        defaultSortOrder: 'desc',
        allowedSortFields: cfg?.allowedSortFields,
      });

      const filter: Record<string, unknown> = {};
      for (const key of [
        'status',
        'category',
        'action',
        'entityType',
        'division',
        'agreementType',
        'verificationStatus',
        'role',
        'department',
        'priority',
        'source',
        'paymentMethod',
        'invoiceType',
        'frequency',
      ]) {
        const value = c.req.query(key)?.trim();
        if (value) filter[key] = value;
      }

      for (const oidKey of ['actorUserId', 'customerId', 'projectId', 'invoiceId', 'advanceId', 'userId']) {
        const value = c.req.query(oidKey)?.trim();
        if (value) {
          const oid = toObjectId(value);
          filter[oidKey] = oid || value;
        }
      }

      const isActive = c.req.query('isActive');
      if (isActive === 'true') filter.isActive = true;
      else if (isActive === 'false') filter.isActive = false;

      const dateFrom = c.req.query('dateFrom');
      const dateTo = c.req.query('dateTo');
      if (dateFrom || dateTo) {
        const dateRange: Record<string, Date> = {};
        if (dateFrom) {
          const d = new Date(dateFrom);
          if (!Number.isNaN(d.getTime())) dateRange.$gte = d;
        }
        if (dateTo) {
          const d = new Date(dateTo);
          if (!Number.isNaN(d.getTime())) {
            d.setHours(23, 59, 59, 999);
            dateRange.$lte = d;
          }
        }
        if (Object.keys(dateRange).length > 0) filter.createdAt = dateRange;
      }

      const searchFields = cfg?.searchFields || [
        'name',
        'companyName',
        'primaryMobile',
        'mobile',
        'email',
        'title',
        'code',
      ];
      applySearchFilter(filter, searchRegex, searchFields);

      const siteId = c.req.param('siteId');
      if (siteId) {
        const oid = toObjectId(siteId);
        filter.siteId = oid || siteId;
      }
      const [items, total] = await Promise.all([
        db.find(spec.collection, filter, { sort, skip, limit }),
        db.count(spec.collection, filter),
      ]);
      return paginatedOk(c, items, total, page, limit, (item) => serializeDoc(item));
    }

    if (spec.action === 'create' || spec.action === 'update' || spec.action === 'delete' || spec.action === 'action') {
      const raw = spec.method === 'DELETE' ? {} : await c.req.json().catch(() => null);
      if (spec.method !== 'DELETE') {
        const parsed = bodySchema.safeParse(raw);
        if (!parsed.success) return fail(c, 400, 'Invalid request payload', 'BadRequestException');
      }
      const now = new Date();
      if (spec.action === 'delete' && id) {
        const oid = toObjectId(id);
        if (!oid) return fail(c, 400, 'Invalid resource ID');
        const result = await db.deleteOne(spec.collection, { _id: oid });
        if (!result.deletedCount) return fail(c, 404, 'Resource not found', 'NotFoundException');
        await recordAuditLog(db, { actorUserId: actor?.userId, actorRole: actor?.role, action: 'RESOURCE_DELETED', entityType: spec.collection, entityId: id });
        return ok(c, { deleted: true });
      }
      if (id) {
        const oid = toObjectId(id);
        if (!oid) return fail(c, 400, 'Invalid resource ID');
        const before = await db.findOne(spec.collection, { _id: oid });
        const body = raw as Record<string, unknown>;
        const update: Record<string, unknown> = { $set: { ...body, updatedAt: now } };
        if (spec.action === 'action') {
          update.$set = { ...body, status: inferActionStatus(spec.path), actionAt: now, updatedAt: now };
        }
        const updated = await db.findOneAndUpdate(spec.collection, { _id: oid }, update);
        if (!updated) return fail(c, 404, 'Resource not found', 'NotFoundException');
        await recordAuditLog(db, {
          actorUserId: actor?.userId,
          actorRole: actor?.role,
          action: `${spec.collection.toUpperCase()}_${spec.action.toUpperCase()}`,
          entityType: spec.collection,
          entityId: id,
          beforeState: before ? serializeDoc(before) : undefined,
          afterState: serializeDoc(updated),
        });
        return ok(c, serializeDoc(updated), spec.action === 'create' ? 201 : 200);
      }
      const body = (raw || {}) as Record<string, unknown>;
      const doc: Record<string, unknown> = { ...body, createdAt: now, updatedAt: now };
      if (spec.collection === COLLECTIONS.CUSTOMERS && !doc.customerCode) {
        doc.customerCode = await db.nextCode('CUSTOMER', LCW_ID_PREFIXES.CUSTOMER);
      }
      const inserted = await db.insertOne(spec.collection, doc);
      await recordAuditLog(db, { actorUserId: actor?.userId, actorRole: actor?.role, action: `${spec.collection.toUpperCase()}_CREATED`, entityType: spec.collection, entityId: String(inserted.insertedId), afterState: doc });
      return ok(c, serializeDoc({ _id: inserted.insertedId, ...doc }), 201);
    }

    return ok(c, {});
  });
}

function inferActionStatus(path: string): string | undefined {
  if (path.endsWith('/approve')) return 'APPROVED';
  if (path.endsWith('/reject')) return 'REJECTED';
  if (path.endsWith('/accept')) return 'ACCEPTED';
  if (path.endsWith('/expire')) return 'EXPIRED';
  if (path.endsWith('/issue')) return 'ISSUED';
  if (path.endsWith('/cancel')) return 'CANCELLED';
  if (path.endsWith('/dispatch')) return 'DISPATCHED';
  if (path.endsWith('/receive')) return 'RECEIVED';
  if (path.endsWith('/renew')) return 'RENEWED';
  if (path.endsWith('/assign') || path.endsWith('/reassign')) return 'ASSIGNED';
  return undefined;
}

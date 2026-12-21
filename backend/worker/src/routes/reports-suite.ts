import {
  BusinessDivision,
  InvoiceStatus,
  PdfTemplateType,
  UserRole,
} from '@lcw/shared';
import { Hono } from 'hono';
import { COLLECTIONS, serializeDoc, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import { buildStudioDocumentPdfBytes } from '../lib/studio-pdf';
import { applyWorkerDivisionFilter, requireAuth } from '../middleware/auth';
import type { AppVariables, AuthenticatedWorkerUser, WorkerEnv } from '../types';

export const REPORT_DEFINITIONS = [
  { key: 'project-revenue', title: 'Project-Wise Revenue', permission: 'finance.read' },
  { key: 'project-expenses', title: 'Project-Wise Expenses', permission: 'finance.read' },
  { key: 'project-profitability', title: 'Project-Wise Profitability', permission: 'finance.read' },
  { key: 'customer-outstanding', title: 'Customer Outstanding Payments', permission: 'finance.read' },
  { key: 'technician-outstanding', title: 'Technician Outstanding Payments', permission: 'finance.read' },
  { key: 'invoice-register', title: 'Invoice Register', permission: 'finance.read' },
  { key: 'payment-receipt-register', title: 'Payment Receipt Register', permission: 'finance.read' },
  { key: 'department-revenue', title: 'Department Revenue Summary', permission: 'finance.read' },
  { key: 'amc-expiry', title: 'AMC Expiry Tracker', permission: 'reports.read' },
  { key: 'inventory-stock', title: 'Inventory Stock Report', permission: 'materials.read' },
  { key: 'technician-performance', title: 'Technician Performance Report', permission: 'reports.read' },
  { key: 'monthly-summary', title: 'Monthly Income & Expense Summary', permission: 'finance.read' },
] as const;

export type ReportSuiteKey = (typeof REPORT_DEFINITIONS)[number]['key'];

function canViewReport(user: AuthenticatedWorkerUser, perm: string): boolean {
  return (
    user.role === UserRole.SUPER_ADMIN ||
    user.permissions.includes('*') ||
    user.permissions.includes(perm) ||
    (perm !== 'finance.read' && user.permissions.includes('reports.read'))
  );
}

function escapeCsv(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function computeReportRows(
  db: WorkerDb,
  user: AuthenticatedWorkerUser,
  key: ReportSuiteKey,
  division?: string,
): Promise<{ title: string; columns: string[]; rows: Array<Record<string, unknown>> }> {
  const divFilter: Record<string, unknown> = {};
  const divCheck = applyWorkerDivisionFilter(divFilter, user, division);
  if (!divCheck.ok) {
    throw new Error(divCheck.message);
  }

  switch (key) {
    case 'project-revenue': {
      const [projects, invoices, payments] = await Promise.all([
        db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, divFilter, { limit: 500 }),
        db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, { status: { $ne: InvoiceStatus.CANCELLED } }, { limit: 2000 }),
        db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { isRefund: { $ne: true } }, { limit: 2000 }),
      ]);
      const rows = projects.map((p) => {
        const pid = String(p._id);
        const invoiced = invoices.filter((i) => String(i.projectId) === pid).reduce((s, i) => s + Number(i.grandTotal || 0), 0);
        const collected = payments.filter((pay) => String(pay.projectId) === pid).reduce((s, pay) => s + Number(pay.amount || 0), 0);
        return {
          projectCode: p.projectCode,
          title: p.title,
          division: p.division,
          contractBudget: Number(p.budget || 0),
          invoicedAmount: Math.round(invoiced * 100) / 100,
          collectedAmount: Math.round(collected * 100) / 100,
          outstanding: Math.max(0, Math.round((invoiced - collected) * 100) / 100),
        };
      });
      return {
        title: 'Project-Wise Revenue Report',
        columns: ['projectCode', 'title', 'division', 'contractBudget', 'invoicedAmount', 'collectedAmount', 'outstanding'],
        rows,
      };
    }

    case 'project-expenses': {
      const [projects, expenses, techPayments] = await Promise.all([
        db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, divFilter, { limit: 500 }),
        db.find<Record<string, unknown>>(COLLECTIONS.EXPENSES, {}, { limit: 2000 }),
        db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, {}, { limit: 1000 }),
      ]);
      const rows = projects.map((p) => {
        const pid = String(p._id);
        const directExp = expenses.filter((e) => String(e.projectId) === pid).reduce((s, e) => s + Number(e.amount || 0), 0);
        const techCost = techPayments.filter((t) => String(t.projectId) === pid).reduce((s, t) => s + Number(t.paidAmount || t.grossPayable || 0), 0);
        return {
          projectCode: p.projectCode,
          title: p.title,
          division: p.division,
          siteExpenses: Math.round(directExp * 100) / 100,
          technicianCosts: Math.round(techCost * 100) / 100,
          totalExpense: Math.round((directExp + techCost) * 100) / 100,
        };
      });
      return {
        title: 'Project-Wise Expenses Report',
        columns: ['projectCode', 'title', 'division', 'siteExpenses', 'technicianCosts', 'totalExpense'],
        rows,
      };
    }

    case 'project-profitability': {
      const [projects, invoices, expenses, techPayments] = await Promise.all([
        db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, divFilter, { limit: 500 }),
        db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, { status: { $ne: InvoiceStatus.CANCELLED } }, { limit: 2000 }),
        db.find<Record<string, unknown>>(COLLECTIONS.EXPENSES, {}, { limit: 2000 }),
        db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, {}, { limit: 1000 }),
      ]);
      const rows = projects.map((p) => {
        const pid = String(p._id);
        const revenue = invoices.filter((i) => String(i.projectId) === pid).reduce((s, i) => s + Number(i.grandTotal || 0), 0);
        const cost =
          expenses.filter((e) => String(e.projectId) === pid).reduce((s, e) => s + Number(e.amount || 0), 0) +
          techPayments.filter((t) => String(t.projectId) === pid).reduce((s, t) => s + Number(t.paidAmount || 0), 0);
        const netMargin = Math.round((revenue - cost) * 100) / 100;
        const marginPct = revenue > 0 ? Math.round((netMargin / revenue) * 1000) / 10 : 0;
        return {
          projectCode: p.projectCode,
          title: p.title,
          division: p.division,
          revenue: Math.round(revenue * 100) / 100,
          totalCost: Math.round(cost * 100) / 100,
          netMargin,
          marginPercent: `${marginPct}%`,
        };
      });
      return {
        title: 'Project-Wise Profitability Report',
        columns: ['projectCode', 'title', 'division', 'revenue', 'totalCost', 'netMargin', 'marginPercent'],
        rows,
      };
    }

    case 'customer-outstanding': {
      const [customers, invoices] = await Promise.all([
        db.find<Record<string, unknown>>(COLLECTIONS.CUSTOMERS, {}, { limit: 500 }),
        db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, { balanceDue: { $gt: 0 }, status: { $ne: InvoiceStatus.CANCELLED } }, { limit: 2000 }),
      ]);
      const custMap = new Map(customers.map((cu) => [String(cu._id), cu]));
      const byCust = new Map<string, { customerCode: string; customerName: string; openInvoices: number; totalDue: number }>();
      for (const inv of invoices) {
        const cid = String(inv.customerId || '');
        const cObj = custMap.get(cid);
        const cur = byCust.get(cid) || {
          customerCode: String(cObj?.customerCode || cid),
          customerName: String(cObj?.name || 'Customer'),
          openInvoices: 0,
          totalDue: 0,
        };
        cur.openInvoices += 1;
        cur.totalDue = Math.round((cur.totalDue + Number(inv.balanceDue || 0)) * 100) / 100;
        byCust.set(cid, cur);
      }
      return {
        title: 'Customer Outstanding Payments Report',
        columns: ['customerCode', 'customerName', 'openInvoices', 'totalDue'],
        rows: Array.from(byCust.values()),
      };
    }

    case 'technician-outstanding': {
      const items = await db.find<Record<string, unknown>>(
        COLLECTIONS.TECHNICIAN_PAYMENTS,
        { pendingBalance: { $gt: 0 }, ...divFilter },
        { limit: 500 },
      );
      return {
        title: 'Technician Outstanding Payments Report',
        columns: ['paymentCode', 'technicianName', 'projectCode', 'division', 'grossPayable', 'paidAmount', 'pendingBalance', 'approvalStatus'],
        rows: items.map((r) => ({
          paymentCode: r.paymentCode,
          technicianName: r.technicianName || '-',
          projectCode: r.projectCode || '-',
          division: r.division,
          grossPayable: Number(r.grossPayable || 0),
          paidAmount: Number(r.paidAmount || 0),
          pendingBalance: Number(r.pendingBalance || 0),
          approvalStatus: r.approvalStatus,
        })),
      };
    }

    case 'invoice-register': {
      const invoices = await db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, divFilter, { sort: { createdAt: -1 }, limit: 500 });
      return {
        title: 'Invoice Register',
        columns: ['invoiceCode', 'invoiceType', 'status', 'taxableAmount', 'gstAmount', 'grandTotal', 'paidAmount', 'balanceDue'],
        rows: invoices.map((i) => ({
          invoiceCode: i.invoiceCode,
          invoiceType: i.invoiceType,
          status: i.status,
          taxableAmount: Number(i.taxableAmount || 0),
          gstAmount: Number(i.gstAmount || 0),
          grandTotal: Number(i.grandTotal || 0),
          paidAmount: Number(i.paidAmount || 0),
          balanceDue: Number(i.balanceDue || 0),
        })),
      };
    }

    case 'payment-receipt-register': {
      const payments = await db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, {}, { sort: { paidAt: -1 }, limit: 500 });
      return {
        title: 'Payment Receipt Register',
        columns: ['receiptCode', 'method', 'amount', 'isRefund', 'referenceNumber', 'paidAt'],
        rows: payments.map((p) => ({
          receiptCode: p.receiptCode || p.paymentCode,
          method: p.method,
          amount: Number(p.amount || 0),
          isRefund: p.isRefund ? 'REFUND' : 'RECEIPT',
          referenceNumber: p.referenceNumber || '-',
          paidAt: p.paidAt instanceof Date ? p.paidAt.toISOString().slice(0, 10) : String(p.paidAt || '').slice(0, 10),
        })),
      };
    }

    case 'department-revenue': {
      const [projects, invoices] = await Promise.all([
        db.find<Record<string, unknown>>(COLLECTIONS.PROJECTS, divFilter, { limit: 1000 }),
        db.find<Record<string, unknown>>(COLLECTIONS.INVOICES, { status: { $ne: InvoiceStatus.CANCELLED } }, { limit: 2000 }),
      ]);
      const projDiv = new Map(projects.map((p) => [String(p._id), String(p.division || BusinessDivision.LIFTS_ELEVATORS)]));
      const buckets = new Map<string, { division: string; invoiceCount: number; invoicedTotal: number; collectedTotal: number }>();
      for (const inv of invoices) {
        const div = String(inv.division || projDiv.get(String(inv.projectId || '')) || BusinessDivision.LIFTS_ELEVATORS);
        const cur = buckets.get(div) || { division: div, invoiceCount: 0, invoicedTotal: 0, collectedTotal: 0 };
        cur.invoiceCount += 1;
        cur.invoicedTotal = Math.round((cur.invoicedTotal + Number(inv.grandTotal || 0)) * 100) / 100;
        cur.collectedTotal = Math.round((cur.collectedTotal + Number(inv.paidAmount || 0)) * 100) / 100;
        buckets.set(div, cur);
      }
      return {
        title: 'Department Revenue Report',
        columns: ['division', 'invoiceCount', 'invoicedTotal', 'collectedTotal'],
        rows: Array.from(buckets.values()),
      };
    }

    case 'amc-expiry': {
      const contracts = await db.find<Record<string, unknown>>(COLLECTIONS.AMC_CONTRACTS, divFilter, { sort: { endDate: 1 }, limit: 200 });
      return {
        title: 'AMC Expiry Tracker',
        columns: ['contractCode', 'title', 'division', 'frequency', 'endDate', 'status'],
        rows: contracts.map((c) => ({
          contractCode: c.contractCode,
          title: c.title,
          division: c.division || '-',
          frequency: c.frequency,
          endDate: c.endDate instanceof Date ? c.endDate.toISOString().slice(0, 10) : String(c.endDate || '').slice(0, 10),
          status: c.status,
        })),
      };
    }

    case 'inventory-stock': {
      const mats = await db.find<Record<string, unknown>>(COLLECTIONS.MATERIALS, {}, { sort: { currentStock: 1 }, limit: 500 });
      return {
        title: 'Inventory Stock Report',
        columns: ['sku', 'name', 'category', 'unit', 'currentStock', 'reorderLevel', 'stockState'],
        rows: mats.map((m) => ({
          sku: m.sku || m.skuCode,
          name: m.name,
          category: m.category,
          unit: m.unit,
          currentStock: Number(m.currentStock || 0),
          reorderLevel: Number(m.reorderLevel || 0),
          stockState: Number(m.currentStock || 0) <= Number(m.reorderLevel || 0) ? 'LOW_STOCK' : 'HEALTHY',
        })),
      };
    }

    case 'technician-performance': {
      const [techs, jobs] = await Promise.all([
        db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIANS, {}, { limit: 300 }),
        db.find<Record<string, unknown>>(COLLECTIONS.JOBS, divFilter, { limit: 2000 }),
      ]);
      const rows = techs.map((t) => {
        const tid = String(t._id);
        const myJobs = jobs.filter((j) => String(j.assignedTechnicianId || j.technicianId) === tid);
        const completed = myJobs.filter((j) => j.status === 'COMPLETED').length;
        return {
          technicianCode: t.technicianCode,
          name: t.fullName || `${String(t.firstName || '')} ${String(t.lastName || '')}`.trim(),
          verificationStatus: t.verificationStatus,
          totalAssigned: myJobs.length,
          completedJobs: completed,
          completionRate: myJobs.length > 0 ? `${Math.round((completed / myJobs.length) * 100)}%` : '0%',
        };
      });
      return {
        title: 'Technician Performance Report',
        columns: ['technicianCode', 'name', 'verificationStatus', 'totalAssigned', 'completedJobs', 'completionRate'],
        rows,
      };
    }

    case 'monthly-summary': {
      const [payments, expenses, techPayments] = await Promise.all([
        db.find<Record<string, unknown>>(COLLECTIONS.PAYMENTS, { isRefund: { $ne: true } }, { limit: 2000 }),
        db.find<Record<string, unknown>>(COLLECTIONS.EXPENSES, {}, { limit: 2000 }),
        db.find<Record<string, unknown>>(COLLECTIONS.TECHNICIAN_PAYMENTS, { approvalStatus: 'PAID' }, { limit: 1000 }),
      ]);
      const months = new Map<string, { month: string; income: number; expenses: number; techPayouts: number; netCashflow: number }>();
      const getMonth = (d: unknown) => {
        const dt = d ? new Date(String(d)) : new Date();
        return Number.isNaN(dt.getTime()) ? new Date().toISOString().slice(0, 7) : dt.toISOString().slice(0, 7);
      };
      for (const p of payments) {
        const m = getMonth(p.paidAt || p.createdAt);
        const b = months.get(m) || { month: m, income: 0, expenses: 0, techPayouts: 0, netCashflow: 0 };
        b.income = Math.round((b.income + Number(p.amount || 0)) * 100) / 100;
        months.set(m, b);
      }
      for (const e of expenses) {
        const m = getMonth(e.expenseDate || e.incurredAt || e.createdAt);
        const b = months.get(m) || { month: m, income: 0, expenses: 0, techPayouts: 0, netCashflow: 0 };
        b.expenses = Math.round((b.expenses + Number(e.amount || 0)) * 100) / 100;
        months.set(m, b);
      }
      for (const tp of techPayments) {
        const m = getMonth(tp.paidAt || tp.createdAt);
        const b = months.get(m) || { month: m, income: 0, expenses: 0, techPayouts: 0, netCashflow: 0 };
        b.techPayouts = Math.round((b.techPayouts + Number(tp.paidAmount || 0)) * 100) / 100;
        months.set(m, b);
      }
      const rows = Array.from(months.values())
        .map((r) => ({ ...r, netCashflow: Math.round((r.income - r.expenses - r.techPayouts) * 100) / 100 }))
        .sort((a, b) => b.month.localeCompare(a.month));
      return {
        title: 'Monthly Income & Expense Summary',
        columns: ['month', 'income', 'expenses', 'techPayouts', 'netCashflow'],
        rows,
      };
    }
  }
}

export const reportsSuiteRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

reportsSuiteRoutes.get('/reports/suite/catalog', requireAuth, async (c) => {
  const user = c.get('user')!;
  return ok(c, {
    reports: REPORT_DEFINITIONS.filter((r) => canViewReport(user, r.permission)),
  });
});

reportsSuiteRoutes.get('/reports/suite/:key', requireAuth, async (c) => {
  const user = c.get('user')!;
  const key = c.req.param('key') as ReportSuiteKey;
  const def = REPORT_DEFINITIONS.find((r) => r.key === key);
  if (!def) return fail(c, 404, `Unknown report key: ${key}`, 'NotFoundException');
  if (!canViewReport(user, def.permission)) {
    return fail(c, 403, `Missing permission (${def.permission}) to access this report`, 'ForbiddenException');
  }
  const db = new WorkerDb(c.env);
  try {
    const result = await computeReportRows(db, user, key, c.req.query('division')?.trim());
    return ok(c, result);
  } catch (err) {
    return fail(c, 403, err instanceof Error ? err.message : 'Report access denied', 'ForbiddenException');
  }
});

reportsSuiteRoutes.get('/reports/suite/:key/export', requireAuth, async (c) => {
  const user = c.get('user')!;
  const key = c.req.param('key') as ReportSuiteKey;
  const def = REPORT_DEFINITIONS.find((r) => r.key === key);
  if (!def) return fail(c, 404, `Unknown report key: ${key}`, 'NotFoundException');
  if (!canViewReport(user, def.permission)) {
    return fail(c, 403, `Missing permission (${def.permission}) to export this report`, 'ForbiddenException');
  }
  const db = new WorkerDb(c.env);
  const { title, columns, rows } = await computeReportRows(
    db,
    user,
    key,
    c.req.query('division')?.trim(),
  );
  const format = c.req.query('format') === 'pdf' ? 'pdf' : 'csv';

  if (format === 'csv') {
    const lines = [
      columns.map(escapeCsv).join(','),
      ...rows.map((r) => columns.map((col) => escapeCsv(r[col])).join(',')),
    ];
    return new Response(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="lcw-${key}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const pdfBytes = await buildStudioDocumentPdfBytes({
    templateType: PdfTemplateType.CUSTOMER_STATEMENT,
    documentNumber: `RPT-${key.toUpperCase()}`,
    documentTitle: title.toUpperCase(),
    status: 'GENERATED',
    customer: { name: `LIFTCRAFTWORKS Management Report (${rows.length} rows)` },
    customFields: rows.slice(0, 60).map((r, i) => ({
      label: `#${i + 1} ${String(r[columns[0]] ?? '')}`,
      value: columns
        .slice(1)
        .map((cCol) => `${cCol}: ${String(r[cCol] ?? '-')}`)
        .join(' | '),
    })),
    gstRatePercent: 0,
    terms: ['Confidential internal management report.'],
  });
  const ab = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength,
  ) as ArrayBuffer;
  return new Response(ab, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="lcw-${key}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
});

// Direct alias routes matching all 12 standard paths
for (const def of REPORT_DEFINITIONS) {
  if (def.key === 'amc-expiry') continue;
  reportsSuiteRoutes.get(`/reports/${def.key}`, requireAuth, async (c) => {
    const user = c.get('user')!;
    if (!canViewReport(user, def.permission)) {
      return fail(c, 403, `Missing permission (${def.permission})`, 'ForbiddenException');
    }
    const db = new WorkerDb(c.env);
    const data = await computeReportRows(db, user, def.key, c.req.query('division')?.trim());
    return ok(c, serializeDoc(data));
  });
}

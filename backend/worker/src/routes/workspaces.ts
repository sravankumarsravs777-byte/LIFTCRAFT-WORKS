import {
  BusinessDivision,
  DEPARTMENT_WORKSPACES,
  DepartmentWorkspace,
  resolveUserDepartmentWorkspaces,
} from '@lcw/shared';
import { Hono } from 'hono';
import { COLLECTIONS, serializeDoc, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import { requireAuth } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const SLUG_TO_WORKSPACE: Record<string, DepartmentWorkspace> = {
  elevators: DepartmentWorkspace.ELEVATORS,
  cctv: DepartmentWorkspace.CCTV_SECURITY,
  electrical: DepartmentWorkspace.ELECTRICAL,
  sales: DepartmentWorkspace.SALES_CRM,
  finance: DepartmentWorkspace.FINANCE_ACCOUNTS,
  technicians: DepartmentWorkspace.EMPLOYEES_TECHNICIANS,
  inventory: DepartmentWorkspace.INVENTORY_PROCUREMENT,
  amc: DepartmentWorkspace.AMC_SERVICE,
  'super-admin': DepartmentWorkspace.SUPER_ADMIN,
};

export const workspacesRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

workspacesRoutes.get('/workspaces', requireAuth, async (c) => {
  const user = c.get('user')!;
  const allowedIds = resolveUserDepartmentWorkspaces(user);
  const workspaces = DEPARTMENT_WORKSPACES.filter((w) => allowedIds.includes(w.id));
  return ok(c, { workspaces });
});

workspacesRoutes.get('/workspaces/:slug/summary', requireAuth, async (c) => {
  const user = c.get('user')!;
  const rawSlug = c.req.param('slug').trim().toLowerCase();
  const wsId =
    SLUG_TO_WORKSPACE[rawSlug] ||
    (Object.values(DepartmentWorkspace).includes(rawSlug.toUpperCase() as DepartmentWorkspace)
      ? (rawSlug.toUpperCase() as DepartmentWorkspace)
      : null);

  if (!wsId) {
    return fail(c, 404, `Unknown workspace: ${rawSlug}`, 'NotFoundException');
  }

  const allowedIds = resolveUserDepartmentWorkspaces(user);
  if (!allowedIds.includes(wsId)) {
    return fail(
      c,
      403,
      `Access denied: workspace ${wsId} is outside your assigned department permissions`,
      'ForbiddenException',
    );
  }

  const config = DEPARTMENT_WORKSPACES.find((w) => w.id === wsId)!;
  const db = new WorkerDb(c.env);

  // Scoped metrics strictly for the requested workspace only (no cross-department dump)
  if (
    wsId === DepartmentWorkspace.ELEVATORS ||
    wsId === DepartmentWorkspace.CCTV_SECURITY ||
    wsId === DepartmentWorkspace.ELECTRICAL
  ) {
    const div = config.divisions[0] || BusinessDivision.LIFTS_ELEVATORS;
    const [
      projects,
      quotations,
      agreements,
      jobs,
      surveys,
      workOrders,
      amcs,
      recentProjects,
      recentQuotations,
    ] = await Promise.all([
      db.count(COLLECTIONS.PROJECTS, { division: div }),
      db.count(COLLECTIONS.QUOTATIONS, { division: div }),
      db.count(COLLECTIONS.STUDIO_DOCUMENTS, { division: div, templateType: 'AGREEMENT' }),
      db.count(COLLECTIONS.JOBS, { division: div }),
      db.count(COLLECTIONS.SITE_SURVEYS, { division: div }),
      db.count(COLLECTIONS.WORK_ORDERS, { division: div }),
      db.count(COLLECTIONS.AMC_CONTRACTS, { division: div }),
      db.find<Record<string, unknown>>(
        COLLECTIONS.PROJECTS,
        { division: div },
        { sort: { updatedAt: -1 }, limit: 5 },
      ),
      db.find<Record<string, unknown>>(
        COLLECTIONS.QUOTATIONS,
        { division: div },
        { sort: { updatedAt: -1 }, limit: 5 },
      ),
    ]);
    return ok(c, {
      workspace: config,
      division: div,
      metrics: [
        { label: 'Department Projects', value: projects },
        { label: 'Quotations', value: quotations },
        { label: 'Works Agreements', value: agreements },
        { label: 'Service & Install Jobs', value: jobs },
        { label: 'AMC Contracts', value: amcs },
        { label: 'Site Surveys', value: surveys },
        { label: 'Work Orders', value: workOrders },
      ],
      recentItems: recentProjects.map((p) => serializeDoc(p)),
      recentQuotations: recentQuotations.map((q) => serializeDoc(q)),
    });
  }

  if (wsId === DepartmentWorkspace.SALES_CRM) {
    const [enquiries, customers, quotations, surveys] = await Promise.all([
      db.count(COLLECTIONS.ENQUIRIES),
      db.count(COLLECTIONS.CUSTOMERS),
      db.count(COLLECTIONS.QUOTATIONS),
      db.count(COLLECTIONS.SITE_SURVEYS),
    ]);
    return ok(c, {
      workspace: config,
      metrics: [
        { label: 'Enquiries & Leads', value: enquiries },
        { label: 'Customers 360', value: customers },
        { label: 'Quotations', value: quotations },
        { label: 'Site Surveys', value: surveys },
      ],
      recentItems: [],
    });
  }

  if (wsId === DepartmentWorkspace.FINANCE_ACCOUNTS) {
    const [invoices, payments, techPayments, expenses] = await Promise.all([
      db.count(COLLECTIONS.INVOICES),
      db.count(COLLECTIONS.PAYMENTS),
      db.count(COLLECTIONS.TECHNICIAN_PAYMENTS),
      db.count(COLLECTIONS.EXPENSES),
    ]);
    return ok(c, {
      workspace: config,
      metrics: [
        { label: 'Tax & Milestone Invoices', value: invoices },
        { label: 'Customer Receipts', value: payments },
        { label: 'Technician Payouts', value: techPayments },
        { label: 'Expenses & Claims', value: expenses },
      ],
      recentItems: [],
    });
  }

  if (wsId === DepartmentWorkspace.EMPLOYEES_TECHNICIANS) {
    const [staff, technicians, pendingReg, techPayments] = await Promise.all([
      db.count(COLLECTIONS.USERS),
      db.count(COLLECTIONS.TECHNICIANS),
      db.count(COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS, { status: 'PENDING' }),
      db.count(COLLECTIONS.TECHNICIAN_PAYMENTS, { approvalStatus: 'PENDING_SUPERVISOR' }),
    ]);
    return ok(c, {
      workspace: config,
      metrics: [
        { label: 'CRM Staff Users', value: staff },
        { label: 'Registered Technicians', value: technicians },
        { label: 'Pending Registrations', value: pendingReg },
        { label: 'Pending Payout Reviews', value: techPayments },
      ],
      recentItems: [],
    });
  }

  if (wsId === DepartmentWorkspace.INVENTORY_PROCUREMENT) {
    const [materials, suppliers, pos, mrns] = await Promise.all([
      db.count(COLLECTIONS.MATERIALS),
      db.count(COLLECTIONS.SUPPLIERS),
      db.count(COLLECTIONS.PURCHASE_ORDERS),
      db.count(COLLECTIONS.MATERIAL_RECEIPT_NOTES),
    ]);
    return ok(c, {
      workspace: config,
      metrics: [
        { label: 'Stock SKUs', value: materials },
        { label: 'Suppliers', value: suppliers },
        { label: 'Purchase Orders', value: pos },
        { label: 'Material Receipts (MRN)', value: mrns },
      ],
      recentItems: [],
    });
  }

  if (wsId === DepartmentWorkspace.AMC_SERVICE) {
    const [amcContracts, jobs, pendingJobs] = await Promise.all([
      db.count(COLLECTIONS.AMC_CONTRACTS),
      db.count(COLLECTIONS.JOBS),
      db.count(COLLECTIONS.JOBS, { status: { $in: ['ASSIGNED', 'IN_PROGRESS'] } }),
    ]);
    return ok(c, {
      workspace: config,
      metrics: [
        { label: 'AMC Contracts', value: amcContracts },
        { label: 'Total Service Jobs', value: jobs },
        { label: 'Open / Active Jobs', value: pendingJobs },
      ],
      recentItems: [],
    });
  }

  // Super Admin summary
  const [projects, invoices, studioDocs, techReg] = await Promise.all([
    db.count(COLLECTIONS.PROJECTS),
    db.count(COLLECTIONS.INVOICES),
    db.count(COLLECTIONS.STUDIO_DOCUMENTS),
    db.count(COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS, { status: 'PENDING' }),
  ]);
  return ok(c, {
    workspace: config,
    metrics: [
      { label: 'All Projects', value: projects },
      { label: 'All Invoices', value: invoices },
      { label: 'Studio Documents', value: studioDocs },
      { label: 'Pending Tech Approvals', value: techReg },
    ],
    recentItems: [],
  });
});

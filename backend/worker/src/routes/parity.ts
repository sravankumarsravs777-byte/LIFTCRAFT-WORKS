import { LCW_ID_PREFIXES } from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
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
  { method:'GET', path:'/employees', collection:COLLECTIONS.USERS, permission:'employees.read', action:'list' },
  { method:'GET', path:'/employees/attendance', collection:COLLECTIONS.EMPLOYEE_ATTENDANCE, permission:'employees.read', action:'list' },
  { method:'POST', path:'/employees/attendance', collection:COLLECTIONS.EMPLOYEE_ATTENDANCE, permission:'employees.write', action:'create' },
  { method:'GET', path:'/employees/leaves', collection:COLLECTIONS.EMPLOYEE_LEAVES, permission:'employees.read', action:'list' },
  { method:'POST', path:'/employees/leaves', collection:COLLECTIONS.EMPLOYEE_LEAVES, action:'create' },
  { method:'PATCH', path:'/employees/leaves/:id/decision', collection:COLLECTIONS.EMPLOYEE_LEAVES, permission:'employees.write', action:'update' },
  { method:'POST', path:'/employees', collection:COLLECTIONS.USERS, permission:'employees.write', action:'create' },
  { method:'PATCH', path:'/employees/:id/permissions', collection:COLLECTIONS.USERS, permission:'employees.write', action:'update' },

  { method:'GET', path:'/customers', collection:COLLECTIONS.CUSTOMERS, permission:'customers.read', action:'list' },
  { method:'GET', path:'/customers/:id', collection:COLLECTIONS.CUSTOMERS, permission:'customers.read', action:'get' },
  { method:'GET', path:'/customers/:id/history', collection:COLLECTIONS.CUSTOMERS, permission:'customers.read', action:'get' },
  { method:'POST', path:'/customers', collection:COLLECTIONS.CUSTOMERS, permission:'customers.write', action:'create' },
  { method:'PATCH', path:'/customers/:id', collection:COLLECTIONS.CUSTOMERS, permission:'customers.write', action:'update' },

  { method:'GET', path:'/quotations', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.read', action:'list' },
  { method:'GET', path:'/quotations/:id', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.read', action:'get' },
  { method:'GET', path:'/quotations/:id/pdf', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.read', action:'pdf' },
  { method:'POST', path:'/quotations', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.write', action:'create' },
  { method:'PATCH', path:'/quotations/:id', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.write', action:'update' },
  { method:'POST', path:'/quotations/:id/send', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.write', action:'action' },
  { method:'POST', path:'/quotations/:id/viewed', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.write', action:'action' },
  { method:'POST', path:'/quotations/:id/accept', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.approve', action:'action' },
  { method:'POST', path:'/quotations/:id/approve', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.approve', action:'action' },
  { method:'POST', path:'/quotations/:id/reject', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.approve', action:'action' },
  { method:'POST', path:'/quotations/:id/expire', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.write', action:'action' },
  { method:'POST', path:'/quotations/:id/convert-to-project', collection:COLLECTIONS.QUOTATIONS, permission:'quotations.write', action:'action' },

  { method:'GET', path:'/projects', collection:COLLECTIONS.PROJECTS, permission:'projects.read', action:'list' },
  { method:'GET', path:'/projects/:id', collection:COLLECTIONS.PROJECTS, permission:'projects.read', action:'get' },
  { method:'GET', path:'/projects/:id/completion-report', collection:COLLECTIONS.PROJECTS, permission:'projects.read', action:'get' },
  { method:'POST', path:'/projects/:id/completion-certificate', collection:COLLECTIONS.PROJECTS, permission:'projects.write', action:'action' },
  { method:'GET', path:'/projects/:id/completion-certificate/pdf', collection:COLLECTIONS.PROJECTS, permission:'projects.read', action:'pdf' },
  { method:'POST', path:'/projects', collection:COLLECTIONS.PROJECTS, permission:'projects.write', action:'create' },
  { method:'PATCH', path:'/projects/:id', collection:COLLECTIONS.PROJECTS, permission:'projects.write', action:'update' },
  { method:'POST', path:'/projects/:id/documents', collection:COLLECTIONS.DOCUMENTS, permission:'projects.write', action:'create' },

  { method:'GET', path:'/sites', collection:COLLECTIONS.SITES, permission:'sites.read', action:'list' },
  { method:'GET', path:'/sites/:id', collection:COLLECTIONS.SITES, permission:'sites.read', action:'get' },
  { method:'POST', path:'/projects/:projectId/sites', collection:COLLECTIONS.SITES, permission:'sites.write', action:'create' },
  { method:'PATCH', path:'/sites/:id', collection:COLLECTIONS.SITES, permission:'sites.write', action:'update' },

  { method:'GET', path:'/jobs', collection:COLLECTIONS.JOBS, permission:'jobs.read', action:'list' },
  { method:'GET', path:'/jobs/:id', collection:COLLECTIONS.JOBS, permission:'jobs.read', action:'get' },
  { method:'POST', path:'/jobs', collection:COLLECTIONS.JOBS, permission:'jobs.write', action:'create' },
  { method:'POST', path:'/jobs/:id/assign', collection:COLLECTIONS.JOBS, permission:'jobs.write', action:'action' },
  { method:'POST', path:'/jobs/:id/reassign', collection:COLLECTIONS.JOBS, permission:'jobs.write', action:'action' },
  { method:'GET', path:'/jobs/:id/assignments', collection:COLLECTIONS.JOBS, permission:'jobs.read', action:'get' },
  { method:'POST', path:'/jobs/:id/service-report', collection:COLLECTIONS.JOBS, permission:'jobs.write', action:'action' },
  { method:'GET', path:'/jobs/:id/service-report/pdf', collection:COLLECTIONS.JOBS, permission:'jobs.read', action:'pdf' },

  { method:'POST', path:'/mobile/gps/checkin', collection:COLLECTIONS.GPS_EVENTS, technician:true, action:'create' },
  { method:'POST', path:'/mobile/gps/checkout', collection:COLLECTIONS.GPS_EVENTS, technician:true, action:'create' },
  { method:'POST', path:'/mobile/gps/failure', collection:COLLECTIONS.GPS_EVENTS, technician:true, action:'create' },
  { method:'GET', path:'/sites/:siteId/gps', collection:COLLECTIONS.GPS_EVENTS, permission:'sites.read', action:'list' },

  { method:'GET', path:'/materials', collection:COLLECTIONS.MATERIALS, permission:'materials.read', action:'list' },
  { method:'GET', path:'/materials/low-stock', collection:COLLECTIONS.MATERIALS, permission:'materials.read', action:'list' },
  { method:'POST', path:'/materials', collection:COLLECTIONS.MATERIALS, permission:'materials.write', action:'create' },
  { method:'POST', path:'/materials/:id/restock', collection:COLLECTIONS.MATERIALS, permission:'materials.write', action:'action' },
  { method:'GET', path:'/material-requests', collection:COLLECTIONS.MATERIAL_REQUESTS, permission:'materials.read', action:'list' },
  { method:'POST', path:'/material-requests', collection:COLLECTIONS.MATERIAL_REQUESTS, permission:'materials.write', action:'create' },
  { method:'POST', path:'/material-requests/:id/approve', collection:COLLECTIONS.MATERIAL_REQUESTS, permission:'materials.approve', action:'action' },
  { method:'POST', path:'/material-requests/:id/reject', collection:COLLECTIONS.MATERIAL_REQUESTS, permission:'materials.approve', action:'action' },
  { method:'POST', path:'/material-requests/:id/dispatch', collection:COLLECTIONS.MATERIAL_REQUESTS, permission:'materials.write', action:'action' },
  { method:'POST', path:'/material-requests/:id/receive', collection:COLLECTIONS.MATERIAL_REQUESTS, permission:'materials.write', action:'action' },
  { method:'POST', path:'/material-requests/:id/usage', collection:COLLECTIONS.MATERIAL_REQUESTS, permission:'materials.write', action:'action' },
  { method:'GET', path:'/inventory/transactions', collection:COLLECTIONS.INVENTORY_TRANSACTIONS, permission:'materials.read', action:'list' },

  { method:'GET', path:'/technicians', collection:COLLECTIONS.TECHNICIANS, permission:'technicians.read', action:'list' },
  { method:'GET', path:'/technicians/:id', collection:COLLECTIONS.TECHNICIANS, permission:'technicians.read', action:'get' },

  { method:'POST', path:'/verification/profile-photo', collection:COLLECTIONS.TECHNICIANS, technician:true, action:'action' },
  { method:'POST', path:'/verification/documents', collection:COLLECTIONS.VERIFICATION_DOCUMENTS, technician:true, action:'create' },
  { method:'GET', path:'/verification/my-status', collection:COLLECTIONS.TECHNICIANS, technician:true, action:'get' },
  { method:'GET', path:'/verification/pending', collection:COLLECTIONS.TECHNICIANS, permission:'technicians.verify', action:'list' },
  { method:'GET', path:'/verification/documents/:docId/signed-url', collection:COLLECTIONS.VERIFICATION_DOCUMENTS, technician:true, action:'get' },
  { method:'POST', path:'/verification/:technicianId/decision', collection:COLLECTIONS.TECHNICIANS, permission:'technicians.verify', action:'action' },

  { method:'GET', path:'/amc', collection:COLLECTIONS.AMC_CONTRACTS, permission:'projects.read', action:'list' },
  { method:'GET', path:'/amc/expiring', collection:COLLECTIONS.AMC_CONTRACTS, permission:'reports.read', action:'list' },
  { method:'POST', path:'/amc', collection:COLLECTIONS.AMC_CONTRACTS, permission:'projects.write', action:'create' },
  { method:'POST', path:'/amc/:id/generate-job', collection:COLLECTIONS.AMC_CONTRACTS, permission:'jobs.write', action:'action' },
  { method:'GET', path:'/amc/:id/pdf', collection:COLLECTIONS.AMC_CONTRACTS, permission:'projects.read', action:'pdf' },
  { method:'POST', path:'/amc/:id/renew', collection:COLLECTIONS.AMC_CONTRACTS, permission:'projects.write', action:'action' },
  { method:'GET', path:'/amc/:id/renewal-pdf', collection:COLLECTIONS.AMC_CONTRACTS, permission:'projects.read', action:'pdf' },

  { method:'GET', path:'/finance/summary', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'get' },
  { method:'GET', path:'/finance/gst-report', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'list' },
  { method:'GET', path:'/finance/projects/:projectId/summary', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'get' },
  { method:'POST', path:'/finance/projects/:projectId/milestone-invoice', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'create' },
  { method:'POST', path:'/finance/projects/:projectId/final-invoice', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'create' },
  { method:'GET', path:'/finance/customers/:customerId/statement', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'list' },
  { method:'GET', path:'/finance/advances', collection:COLLECTIONS.ADVANCES, permission:'finance.read', action:'list' },
  { method:'GET', path:'/finance/advances/:id', collection:COLLECTIONS.ADVANCES, permission:'finance.read', action:'get' },
  { method:'GET', path:'/finance/advances/:id/pdf', collection:COLLECTIONS.ADVANCES, permission:'finance.read', action:'pdf' },
  { method:'POST', path:'/finance/advances', collection:COLLECTIONS.ADVANCES, permission:'finance.write', action:'create' },
  { method:'PATCH', path:'/finance/advances/:id', collection:COLLECTIONS.ADVANCES, permission:'finance.write', action:'update' },
  { method:'POST', path:'/finance/advances/:id/issue', collection:COLLECTIONS.ADVANCES, permission:'finance.write', action:'action' },
  { method:'POST', path:'/finance/advances/:id/cancel', collection:COLLECTIONS.ADVANCES, permission:'finance.write', action:'action' },
  { method:'POST', path:'/finance/advances/:id/payments', collection:COLLECTIONS.PAYMENTS, permission:'finance.write', action:'create' },
  { method:'GET', path:'/finance/invoices', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'list' },
  { method:'GET', path:'/finance/invoices/:id', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'get' },
  { method:'GET', path:'/finance/invoices/:id/pdf', collection:COLLECTIONS.INVOICES, permission:'finance.read', action:'pdf' },
  { method:'POST', path:'/finance/invoices', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'create' },
  { method:'PATCH', path:'/finance/invoices/:id', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'update' },
  { method:'POST', path:'/finance/invoices/:id/issue', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'action' },
  { method:'POST', path:'/finance/invoices/:id/cancel', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'action' },
  { method:'POST', path:'/finance/invoices/:id/credit-note', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'create' },
  { method:'POST', path:'/finance/invoices/:id/debit-note', collection:COLLECTIONS.INVOICES, permission:'finance.write', action:'create' },
  { method:'GET', path:'/finance/payments', collection:COLLECTIONS.PAYMENTS, permission:'finance.read', action:'list' },
  { method:'GET', path:'/finance/payments/:id/pdf', collection:COLLECTIONS.PAYMENTS, permission:'finance.read', action:'pdf' },
  { method:'POST', path:'/finance/invoices/:id/payments', collection:COLLECTIONS.PAYMENTS, permission:'finance.write', action:'create' },
  { method:'POST', path:'/finance/payments/:id/refund', collection:COLLECTIONS.PAYMENTS, permission:'finance.write', action:'action' },
  { method:'GET', path:'/finance/expenses', collection:COLLECTIONS.EXPENSES, permission:'finance.read', action:'list' },
  { method:'POST', path:'/finance/expenses', collection:COLLECTIONS.EXPENSES, permission:'finance.write', action:'create' },

  { method:'GET', path:'/dashboard/summary', permission:'reports.read', action:'get' },
  { method:'GET', path:'/sites/:siteId/timeline', collection:COLLECTIONS.SITES, permission:'reports.read', action:'get' },
  { method:'GET', path:'/reports/sites', collection:COLLECTIONS.SITES, permission:'reports.read', action:'list' },
  { method:'GET', path:'/reports/projects/:projectId/progress', collection:COLLECTIONS.PROJECTS, permission:'reports.read', action:'get' },
  { method:'GET', path:'/reports/technicians', collection:COLLECTIONS.TECHNICIANS, permission:'reports.read', action:'list' },
  { method:'GET', path:'/reports/jobs', collection:COLLECTIONS.JOBS, permission:'reports.read', action:'list' },
  { method:'GET', path:'/reports/materials', collection:COLLECTIONS.MATERIALS, permission:'reports.read', action:'list' },
  { method:'GET', path:'/reports/amc-expiry', collection:COLLECTIONS.AMC_CONTRACTS, permission:'reports.read', action:'list' },
  { method:'GET', path:'/mobile/dashboard', permission:'jobs.read', action:'get' },
  { method:'GET', path:'/mobile/jobs', collection:COLLECTIONS.JOBS, technician:true, action:'list' },
  { method:'GET', path:'/mobile/jobs/:jobId', collection:COLLECTIONS.JOBS, technician:true, action:'get' },
  { method:'POST', path:'/mobile/jobs/:jobId/respond', collection:COLLECTIONS.JOBS, technician:true, action:'action' },
  { method:'POST', path:'/mobile/progress', collection:COLLECTIONS.MOBILE_PROGRESS, technician:true, action:'create' },
  { method:'POST', path:'/mobile/reports', collection:COLLECTIONS.MOBILE_REPORTS, technician:true, action:'create' },

  { method:'GET', path:'/settings/terms-templates', collection:COLLECTIONS.SETTINGS, permission:'projects.read', action:'list' },
  { method:'GET', path:'/settings/payment', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'get' },
  { method:'PUT', path:'/settings/payment', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'update' },
  { method:'POST', path:'/settings/payment/upi-qr', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'action' },
  { method:'DELETE', path:'/settings/payment/upi-qr', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'action' },
  { method:'GET', path:'/settings/payment/upi-qr-image', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'get' },
  { method:'POST', path:'/settings/payment/signature', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'action' },
  { method:'DELETE', path:'/settings/payment/signature', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'action' },
  { method:'GET', path:'/settings/payment/signature-image', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'get' },
  { method:'POST', path:'/settings/payment/seal', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'action' },
  { method:'DELETE', path:'/settings/payment/seal', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'action' },
  { method:'GET', path:'/settings/payment/seal-image', collection:COLLECTIONS.SETTINGS, permission:'settings.payment.manage', action:'get' },

  { method:'GET', path:'/agreements/templates', collection:COLLECTIONS.AGREEMENT_TEMPLATES, permission:'projects.read', action:'list' },
  { method:'GET', path:'/agreements/templates/:key', collection:COLLECTIONS.AGREEMENT_TEMPLATES, permission:'projects.read', action:'get' },
  { method:'PATCH', path:'/agreements/templates/:id', collection:COLLECTIONS.AGREEMENT_TEMPLATES, permission:'agreements.templates.manage', action:'update' },
  { method:'GET', path:'/agreements/templates/:id/versions', collection:COLLECTIONS.AGREEMENT_TEMPLATES, permission:'projects.read', action:'list' },
  { method:'POST', path:'/agreements/templates/:id/logo', collection:COLLECTIONS.AGREEMENT_TEMPLATES, permission:'agreements.templates.manage', action:'action' },
  { method:'GET', path:'/agreements/templates/:id/logo-image', collection:COLLECTIONS.AGREEMENT_TEMPLATES, permission:'projects.read', action:'get' },
  { method:'POST', path:'/agreements/preview-pdf', collection:COLLECTIONS.AGREEMENTS, permission:'projects.read', action:'pdf' },
  { method:'GET', path:'/agreements', collection:COLLECTIONS.AGREEMENTS, permission:'projects.read', action:'list' },
  { method:'GET', path:'/agreements/:id', collection:COLLECTIONS.AGREEMENTS, permission:'projects.read', action:'get' },
  { method:'GET', path:'/agreements/:id/pdf', collection:COLLECTIONS.AGREEMENTS, permission:'projects.read', action:'pdf' },
  { method:'POST', path:'/agreements', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'create' },
  { method:'PATCH', path:'/agreements/:id', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'update' },
  { method:'DELETE', path:'/agreements/:id', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'delete' },
  { method:'POST', path:'/agreements/:id/duplicate', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'action' },
  { method:'POST', path:'/agreements/:id/workflow', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'action' },
  { method:'POST', path:'/agreements/:id/issue', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'action' },
  { method:'POST', path:'/agreements/:id/customer-signature', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'action' },
  { method:'GET', path:'/agreements/:id/customer-signature-image', collection:COLLECTIONS.AGREEMENTS, permission:'projects.read', action:'get' },
  { method:'POST', path:'/agreements/:id/upload-pdf', collection:COLLECTIONS.AGREEMENTS, permission:'projects.write', action:'action' },
  { method:'GET', path:'/documents', collection:COLLECTIONS.DOCUMENTS, permission:'projects.read', action:'list' },
  { method:'POST', path:'/documents', collection:COLLECTIONS.DOCUMENTS, permission:'projects.write', action:'create' },
  { method:'POST', path:'/documents/:id/versions', collection:COLLECTIONS.DOCUMENTS, permission:'projects.write', action:'action' },
  { method:'GET', path:'/documents/:id/signed-url', collection:COLLECTIONS.DOCUMENTS, permission:'projects.read', action:'get' },
  { method:'POST', path:'/documents/preview-pdf', collection:COLLECTIONS.DOCUMENTS, permission:'projects.read', action:'pdf' },

  { method:'POST', path:'/sync/push', technician:true, action:'create', collection:COLLECTIONS.SYNC_OPERATIONS },
  { method:'GET', path:'/sync/pull', technician:true, action:'list', collection:COLLECTIONS.SYNC_OPERATIONS },
  { method:'GET', path:'/audit-logs', collection:COLLECTIONS.AUDIT_LOGS, permission:'audit.read', action:'list' },
  { method:'GET', path:'/notifications', collection:COLLECTIONS.NOTIFICATIONS, action:'list' },
  { method:'PATCH', path:'/notifications/:id/read', collection:COLLECTIONS.NOTIFICATIONS, action:'update' },
];

const bodySchema = z.record(z.unknown()).refine((value) => Object.keys(value).length <= 200);

function pagination(c: any) {
  const page = Math.max(1, Number(c.req.query('page') || 1));
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 20)));
  const sortField = c.req.query('sort') || 'createdAt';
  const sortDirection: 1 | -1 = c.req.query('order') === 'asc' ? 1 : -1;
  const sortKey = sortField.replace(/[^a-zA-Z0-9_.]/g, '') || 'createdAt';
  const sort: Record<string, 1 | -1> = { [sortKey]: sortDirection };
  return { page, limit, sort };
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
    activeProjectsList,
    todaysServiceJobs,
    recentActivities,
    invoices,
    payments,
    expenses,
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
    db.find<{ grandTotal?: number; balanceDue?: number }>(COLLECTIONS.INVOICES, {}, { limit: 100 }),
    db.find<{ amount?: number }>(COLLECTIONS.PAYMENTS, {}, { limit: 100 }),
    db.find<{ amount?: number }>(COLLECTIONS.EXPENSES, {}, { limit: 100 }),
  ]);

  const totalInvoiced = invoices.reduce((sum, inv) => sum + Number(inv.grandTotal || 0), 0);
  const outstandingBalance = invoices.reduce((sum, inv) => sum + Number(inv.balanceDue || 0), 0);
  const totalCollected = payments.reduce((sum, pay) => sum + Number(pay.amount || 0), 0);
  const totalExpenses = expenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);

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
    totalInvoiced,
    totalCollected,
    outstandingBalance,
    totalExpenses,
    amcRenewalsCount: 0,
    todaysServiceJobsCount: todaysServiceJobs.length,
    todaysServiceJobs: todaysServiceJobs.map((j) => serializeDoc(j)),
    activeProjectsList: activeProjectsList.map((p) => serializeDoc(p)),
    monthlyAnalytics: [],
    recentActivities: recentActivities.map((a) => serializeDoc(a)),
  });
});

parityRoutes.get('/finance/summary', requireAuth, requirePermissions('finance.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const [invoices, payments, expenses] = await Promise.all([
    db.find<{ grandTotal?: number; balanceDue?: number; dueDate?: string; status?: string }>(
      COLLECTIONS.INVOICES,
      {},
      { limit: 100 },
    ),
    db.find<{ amount?: number }>(COLLECTIONS.PAYMENTS, {}, { limit: 100 }),
    db.find<{ amount?: number }>(COLLECTIONS.EXPENSES, {}, { limit: 100 }),
  ]);
  const now = Date.now();
  const overdueInvoicesCount = invoices.filter(
    (inv) => Number(inv.balanceDue || 0) > 0 && inv.dueDate && new Date(inv.dueDate).getTime() < now,
  ).length;
  return ok(c, {
    overdueInvoicesCount,
    totalInvoiced: invoices.reduce((s, i) => s + Number(i.grandTotal || 0), 0),
    totalCollected: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
    outstandingBalance: invoices.reduce((s, i) => s + Number(i.balanceDue || 0), 0),
    totalExpenses: expenses.reduce((s, e) => s + Number(e.amount || 0), 0),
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
      const { page, limit, sort } = pagination(c);
      const filter: Record<string, unknown> = {};
      for (const key of ['status', 'category', 'action', 'entityType', 'actorUserId', 'customerId', 'projectId', 'invoiceId', 'advanceId', 'division']) {
        const value = c.req.query(key);
        if (value) filter[key] = key === 'actorUserId' && toObjectId(value) ? toObjectId(value) : value;
      }
      const search = c.req.query('search')?.trim();
      if (search) filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
        { primaryMobile: { $regex: search, $options: 'i' } },
        { mobile: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { customerCode: { $regex: search, $options: 'i' } },
        { enquiryCode: { $regex: search, $options: 'i' } },
        { quotationCode: { $regex: search, $options: 'i' } },
        { technicianCode: { $regex: search, $options: 'i' } },
        { projectCode: { $regex: search, $options: 'i' } },
        { jobCode: { $regex: search, $options: 'i' } },
        { invoiceCode: { $regex: search, $options: 'i' } },
      ];
      const siteId = c.req.param('siteId');
      if (siteId) {
        const oid = toObjectId(siteId);
        filter.siteId = oid || siteId;
      }
      if (spec.path === '/notifications' && actor) {
        const oid = toObjectId(actor.userId);
        if (oid) filter.recipientUserId = oid;
      }
      const [items, total] = await Promise.all([
        db.find(spec.collection, filter, { sort, skip: (page - 1) * limit, limit }),
        db.count(spec.collection, filter),
      ]);
      return ok(c, { items: items.map((item) => serializeDoc(item)), total, page, limit });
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

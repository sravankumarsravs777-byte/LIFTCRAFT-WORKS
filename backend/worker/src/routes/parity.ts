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
import {
  createSignedStorageUrl,
  deleteStoredFile,
  storeFileInSupabase,
} from '../lib/supabase-storage';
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
  { method:'GET', path:'/verification/my-status', collection:COLLECTIONS.TECHNICIANS, technician:true, action:'get' },
  { method:'GET', path:'/verification/pending', collection:COLLECTIONS.TECHNICIANS, permission:'technicians.verify', action:'list' },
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
  { method:'POST', path:'/documents/preview-pdf', collection:COLLECTIONS.DOCUMENTS, permission:'projects.read', action:'pdf' },

  { method:'POST', path:'/sync/push', technician:true, action:'create', collection:COLLECTIONS.SYNC_OPERATIONS },
  { method:'GET', path:'/sync/pull', technician:true, action:'list', collection:COLLECTIONS.SYNC_OPERATIONS },
  { method:'GET', path:'/audit-logs', collection:COLLECTIONS.AUDIT_LOGS, permission:'audit.read', action:'list' },
  { method:'GET', path:'/notifications', collection:COLLECTIONS.NOTIFICATIONS, action:'list' },
  { method:'PATCH', path:'/notifications/:id/read', collection:COLLECTIONS.NOTIFICATIONS, action:'update' },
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
    searchFields: ['technicianCode', 'firstName', 'lastName', 'mobile', 'city'],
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

function maskDocumentNumber(value: string): string {
  const clean = value.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  return `${'*'.repeat(Math.max(0, clean.length - 4))}${clean.slice(-4)}`;
}

export const parityRoutes = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();

parityRoutes.post(
  '/mobile/uploads/media',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'File upload is required', 'BadRequestException');
    }

    const actor = c.get('user')!;
    const documentNumber = String(form.documentNumber || '').trim();
    const stored = await storeFileInSupabase(c.env, file, {
      bucket: 'lcw-private-documents',
      folder: `field/${actor.technicianCode || actor.userId}`,
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    const db = new WorkerDb(c.env);
    const now = new Date();
    try {
      await db.insertOne(COLLECTIONS.MEDIA_ASSETS, {
        folder: 'FIELD_OPERATIONS',
        title: file.name || 'Field media',
        bucket: stored.bucket,
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        uploadedBy: toObjectId(actor.userId),
        technicianId: actor.technicianId ? toObjectId(actor.technicianId) : undefined,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      await deleteStoredFile(c.env, stored.bucket, stored.storageKey);
      throw err;
    }

    return ok(c, {
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
    }, 201);
  },
);

parityRoutes.post(
  '/verification/documents',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const form = await c.req.parseBody();
    const file = form.file;
    const documentCategory = String(form.documentCategory || '');
    const documentType = String(form.documentType || '').trim();
    if (
      !(file instanceof File) ||
      !['IDENTITY_PROOF', 'ADDRESS_PROOF'].includes(documentCategory) ||
      !documentType
    ) {
      return fail(c, 400, 'Document category, type, and file are required', 'BadRequestException');
    }

    const actor = c.get('user')!;
    const documentNumber = String(form.documentNumber || '').trim();
    const stored = await storeFileInSupabase(c.env, file, {
      bucket: 'lcw-private-documents',
      folder: `kyc/${actor.technicianCode || actor.userId}`,
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    });
    const db = new WorkerDb(c.env);
    const now = new Date();
    const document = {
      technicianId: toObjectId(actor.technicianId || ''),
      userId: toObjectId(actor.userId),
      documentCategory,
      documentType,
      documentContainsAddress: form.documentContainsAddress === 'true',
      documentNumberMasked: documentNumber
        ? maskDocumentNumber(documentNumber)
        : undefined,
      bucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      sha256Checksum: stored.sha256Checksum,
      verificationStatus: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };
    let inserted: Awaited<ReturnType<WorkerDb['insertOne']>>;
    try {
      inserted = await db.insertOne(COLLECTIONS.VERIFICATION_DOCUMENTS, document);
    } catch (err) {
      await deleteStoredFile(c.env, stored.bucket, stored.storageKey);
      throw err;
    }
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'VERIFICATION_DOCUMENT_UPLOADED',
      entityType: 'VerificationDocument',
      entityId: String(inserted.insertedId),
      afterState: {
        documentCategory,
        documentType,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
      },
    });

    return ok(c, {
      document: serializeDoc({ _id: inserted.insertedId, ...document }),
    }, 201);
  },
);

parityRoutes.get(
  '/verification/documents/:docId/signed-url',
  requireAuth,
  async (c) => {
    const id = toObjectId(c.req.param('docId'));
    if (!id) return fail(c, 400, 'Invalid document ID', 'BadRequestException');
    const actor = c.get('user')!;
    const db = new WorkerDb(c.env);
    const document = await db.findOne<{
      technicianId?: unknown;
      bucket: 'lcw-private-documents';
      storageKey: string;
      mimeType: string;
    }>(COLLECTIONS.VERIFICATION_DOCUMENTS, { _id: id });
    if (!document) return fail(c, 404, 'Document not found', 'NotFoundException');
    const canVerify =
      actor.role === 'SUPER_ADMIN' ||
      actor.permissions.includes('*') ||
      actor.permissions.includes('technicians.verify');
    const ownsDocument =
      actor.technicianId &&
      document.technicianId &&
      String(document.technicianId) === actor.technicianId;
    if (!canVerify && !ownsDocument) {
      return fail(c, 403, 'Document access is forbidden', 'ForbiddenException');
    }
    const signedUrl = await createSignedStorageUrl(
      c.env,
      document.bucket,
      document.storageKey,
      300,
    );
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'VERIFICATION_DOCUMENT_ACCESS_GRANTED',
      entityType: 'VerificationDocument',
      entityId: String(id),
    });
    return ok(c, {
      signedUrl,
      signedPath: new URL(signedUrl).pathname,
      expiresInSeconds: 300,
      mimeType: document.mimeType,
    });
  },
);

parityRoutes.post(
  '/documents',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const form = await c.req.parseBody();
    const file = form.file;
    const title = String(form.title || '').trim();
    const category = String(form.category || '').trim();
    if (!(file instanceof File) || !title || !category) {
      return fail(c, 400, 'File, title, and category are required', 'BadRequestException');
    }

    const stored = await storeFileInSupabase(c.env, file, {
      bucket: 'lcw-private-documents',
      folder: `documents/${category.toLowerCase()}`,
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    });
    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    const now = new Date();
    const documentCode = await db.nextCode('DOCUMENT', LCW_ID_PREFIXES.DOCUMENT);
    const customerId = typeof form.customerId === 'string'
      ? toObjectId(form.customerId)
      : null;
    const projectId = typeof form.projectId === 'string'
      ? toObjectId(form.projectId)
      : null;
    const document = {
      documentCode,
      category,
      title,
      referenceCode: String(form.referenceCode || '').trim() || undefined,
      customerId,
      projectId,
      note: String(form.note || '').trim() || undefined,
      currentVersion: 1,
      versions: [{
        version: 1,
        fileName: file.name,
        bucket: stored.bucket,
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        uploadedAt: now,
        note: String(form.note || '').trim() || undefined,
      }],
      createdBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    let inserted: Awaited<ReturnType<WorkerDb['insertOne']>>;
    try {
      inserted = await db.insertOne(COLLECTIONS.DOCUMENTS, document);
    } catch (err) {
      await deleteStoredFile(c.env, stored.bucket, stored.storageKey);
      throw err;
    }
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'Document',
      entityId: String(inserted.insertedId),
      afterState: { documentCode, category, title },
    });
    return ok(c, serializeDoc({ _id: inserted.insertedId, ...document }), 201);
  },
);

parityRoutes.post(
  '/documents/:id/versions',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid document ID', 'BadRequestException');
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'File upload is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const before = await db.findOne<{
      category: string;
      currentVersion: number;
      versions?: unknown[];
    }>(COLLECTIONS.DOCUMENTS, { _id: id });
    if (!before) return fail(c, 404, 'Document not found', 'NotFoundException');
    const stored = await storeFileInSupabase(c.env, file, {
      bucket: 'lcw-private-documents',
      folder: `documents/${before.category.toLowerCase()}`,
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    });
    const now = new Date();
    const nextVersion = Number(before.currentVersion || 0) + 1;
    const version = {
      version: nextVersion,
      fileName: file.name,
      bucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      sha256Checksum: stored.sha256Checksum,
      uploadedAt: now,
      note: String(form.note || '').trim() || undefined,
    };
    const updated = await db.findOneAndUpdate(COLLECTIONS.DOCUMENTS, { _id: id }, {
      $set: {
        currentVersion: nextVersion,
        updatedAt: now,
      },
      $push: { versions: version },
    });
    if (!updated) {
      await deleteStoredFile(c.env, stored.bucket, stored.storageKey);
      return fail(c, 404, 'Document not found', 'NotFoundException');
    }
    return ok(c, serializeDoc(updated));
  },
);

parityRoutes.get(
  '/documents/:id/signed-url',
  requireAuth,
  requirePermissions('projects.read'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid document ID', 'BadRequestException');
    const versionNumber = Number(c.req.query('version') || 0);
    const document = await new WorkerDb(c.env).findOne<{
      versions?: Array<{
        version: number;
        fileName: string;
        bucket: 'lcw-private-documents';
        storageKey: string;
      }>;
    }>(COLLECTIONS.DOCUMENTS, { _id: id });
    const version =
      document?.versions?.find((item) =>
        versionNumber > 0 ? item.version === versionNumber : true,
      ) ||
      document?.versions?.[document.versions.length - 1];
    if (!version) return fail(c, 404, 'Document version not found', 'NotFoundException');
    const signedUrl = await createSignedStorageUrl(
      c.env,
      version.bucket,
      version.storageKey,
      300,
    );
    return ok(c, {
      signedUrl,
      signedPath: new URL(signedUrl).pathname,
      fileName: version.fileName,
      expiresInSeconds: 300,
    });
  },
);

parityRoutes.delete(
  '/documents/:id',
  requireAuth,
  requirePermissions('projects.write'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid document ID', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const document = await db.findOne<{
      versions?: Array<{
        bucket: 'lcw-private-documents';
        storageKey: string;
      }>;
    }>(COLLECTIONS.DOCUMENTS, { _id: id });
    if (!document) return fail(c, 404, 'Document not found', 'NotFoundException');
    for (const version of document.versions || []) {
      await deleteStoredFile(c.env, version.bucket, version.storageKey);
    }
    const deleted = await db.deleteOne(COLLECTIONS.DOCUMENTS, { _id: id });
    if (!deleted.deletedCount) {
      return fail(c, 404, 'Document not found', 'NotFoundException');
    }
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'DOCUMENT_DELETED',
      entityType: 'Document',
      entityId: String(id),
    });
    return ok(c, { deleted: true, id: String(id) });
  },
);

parityRoutes.get('/dashboard/summary', requireAuth, requirePermissions('dashboard.read'), async (c) => {
  const db = new WorkerDb(c.env);
  const cutoff = new Date(Date.now() + 30 * 86400 * 1000);
  const now = new Date();
  const isStaging = c.env.NODE_ENV === 'staging';
  const routeStartedAt = isStaging ? performance.now() : 0;
  const operationTimings: Record<string, number> | undefined = isStaging ? {} : undefined;

  const timed = async <T>(
    label: string,
    operation: () => Promise<T>,
  ): Promise<T> => {
    if (!isStaging) {
      return operation();
    }

    const startedAt = performance.now();

    try {
      return await operation();
    } finally {
      operationTimings![label] = Number(
        (performance.now() - startedAt).toFixed(1),
      );
    }
  };
  const parallelDbStartedAt = isStaging ? performance.now() : 0;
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
    timed('customers.count', () => db.count(COLLECTIONS.CUSTOMERS)),
    timed('enquiries.count', () => db.count(COLLECTIONS.ENQUIRIES)),
    timed('enquiries.new', () => db.count(COLLECTIONS.ENQUIRIES, { leadStatus: 'NEW' })),
    timed('projects.count', () => db.count(COLLECTIONS.PROJECTS)),
    timed('projects.active', () => db.count(COLLECTIONS.PROJECTS, { status: { $in: ['PLANNED', 'IN_PROGRESS'] } })),
    timed('sites.count', () => db.count(COLLECTIONS.SITES)),
    timed('technicians.active', () => db.count(COLLECTIONS.TECHNICIANS, { isActive: true })),
    timed('jobs.assigned', () => db.count(COLLECTIONS.JOBS, { status: { $in: ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'] } })),
    timed('jobs.completed', () => db.count(COLLECTIONS.JOBS, { status: 'COMPLETED' })),
    timed('material_requests.pending', () => db.count(COLLECTIONS.MATERIAL_REQUESTS, { status: 'PENDING' })),
    timed('quotations.pending', () => db.count(COLLECTIONS.QUOTATIONS, { status: { $in: ['DRAFT', 'SENT', 'VIEWED'] } })),
    timed('amc.renewals', () => db.count(COLLECTIONS.AMC_CONTRACTS, {
      $or: [{ endDate: { $lte: cutoff } }, { nextServiceDate: { $lte: cutoff } }],
    })),
    timed('projects.list', () => db.find<Record<string, unknown>>(
      COLLECTIONS.PROJECTS,
      { status: { $in: ['PLANNED', 'IN_PROGRESS'] } },
      { sort: { updatedAt: -1 }, limit: 6 },
    )),
    timed('jobs.list', () => db.find<Record<string, unknown>>(
      COLLECTIONS.JOBS,
      { status: { $in: ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS'] } },
      { sort: { scheduledDate: 1 }, limit: 6 },
    )),
    timed('audit_logs.recent', () => db.find<Record<string, unknown>>(
      COLLECTIONS.AUDIT_LOGS,
      {},
      { sort: { createdAt: -1 }, limit: 8 },
    )),
    timed('invoices.aggregate', () => db.aggregate<Record<string, unknown>>(COLLECTIONS.INVOICES, [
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
    ])),
    timed('payments.aggregate', () => db.aggregate<{ totalCollected?: number }>(COLLECTIONS.PAYMENTS, [
      { $group: { _id: null, totalCollected: { $sum: { $ifNull: ['$amount', 0] } } } },
    ])),
    timed('expenses.aggregate', () => db.aggregate<{ totalExpenses?: number }>(COLLECTIONS.EXPENSES, [
      { $group: { _id: null, totalExpenses: { $sum: { $ifNull: ['$amount', 0] } } } },
    ])),
  ]);
  const parallelDbWallMs = isStaging
    ? Number((performance.now() - parallelDbStartedAt).toFixed(1))
    : undefined;

  const invTotals = parseSummaryTotals(invoiceAgg[0]);
  const totalCollected = Number(paymentAgg[0]?.totalCollected || 0);
  const totalExpenses = Number(expenseAgg[0]?.totalExpenses || 0);

  const response = ok(c, {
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

  if (isStaging) {
    console.info('dashboard.summary.timing', {
      route: 'GET /api/v1/dashboard/summary',
      parallelDbWallMs,
      totalRouteMs: Number(
        (performance.now() - routeStartedAt).toFixed(1),
      ),
      operationTimings,
    });
  }

  return response;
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
      if (spec.path === '/notifications' && actor) {
        const oid = toObjectId(actor.userId);
        if (oid) filter.recipientUserId = oid;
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

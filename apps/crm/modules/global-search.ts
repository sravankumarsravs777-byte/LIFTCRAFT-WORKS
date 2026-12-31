import { fetchPaginated } from './api-client';
import type { CrmIconName } from '../components/CrmIcons';

export interface SearchHit {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  kind: string;
  icon: CrmIconName;
  permission?: string;
}

export const RECORD_SEARCH_PERMISSIONS = [
  'customers.read', 'enquiries.read', 'quotations.read',
  'projects.read', 'jobs.read', 'finance.read',
] as const;

/** Invoked only by an explicit search action. Never queries an unauthorized module. */
export async function searchCrmRecords(
  query: string,
  hasPermission: (permission: string) => boolean,
): Promise<{ hits: SearchHit[]; failedSources: number }> {
  const trimmed = query.trim();
  const hits: SearchHit[] = [];
  let failedSources = 0;
  if (trimmed.length < 2) return { hits, failedSources };
  const tasks: Promise<void>[] = [];
  if (hasPermission('customers.read')) {
    tasks.push(
      fetchPaginated<{
          _id: string;
          customerCode: string;
          name: string;
          companyName?: string;
        }>('/customers', { search: trimmed, limit: 4 })
        .then((res) => {
          for (const c of res.data.slice(0, 4)) {
            hits.push({
              id: `cust-${c._id}`,
              title: c.name,
              subtitle: `${c.customerCode}${c.companyName ? ` • ${c.companyName}` : ''}`,
              href: '/customers',
              kind: 'Customer',
              permission: 'customers.read',
              icon: 'customers',
            });
          }
        })
        .catch(() => { failedSources += 1; }),
    );
  }

  if (hasPermission('enquiries.read')) {
    tasks.push(
      fetchPaginated<{
          _id: string;
          enquiryCode: string;
          customerName: string;
          location?: string;
        }>('/enquiries', { search: trimmed, limit: 4 })
        .then((res) => {
          for (const enq of res.data.slice(0, 4)) {
            hits.push({
              id: `enq-${enq._id}`,
              title: enq.customerName,
              subtitle: `${enq.enquiryCode}${enq.location ? ` • ${enq.location}` : ''}`,
              href: '/enquiries',
              kind: 'Lead',
              permission: 'enquiries.read',
              icon: 'leads',
            });
          }
        })
        .catch(() => { failedSources += 1; }),
    );
  }

  if (hasPermission('quotations.read')) {
    tasks.push(
      fetchPaginated<{
          _id: string;
          quotationCode: string;
          title: string;
        }>('/quotations', { search: trimmed, limit: 4 })
        .then((res) => {
          for (const q of res.data.slice(0, 4)) {
            hits.push({
              id: `quot-${q._id}`,
              title: q.title || q.quotationCode,
              subtitle: q.quotationCode,
              href: '/quotations',
              kind: 'Quotation',
              permission: 'quotations.read',
              icon: 'quotations',
            });
          }
        })
        .catch(() => { failedSources += 1; }),
    );
  }

  if (hasPermission('projects.read')) {
    tasks.push(
      fetchPaginated<{
          _id: string;
          projectCode: string;
          title: string;
        }>('/projects', { search: trimmed, limit: 4 })
        .then((res) => {
          for (const p of res.data.slice(0, 4)) {
            hits.push({
              id: `proj-${p._id}`,
              title: p.title,
              subtitle: p.projectCode,
              href: '/projects',
              kind: 'Project',
              permission: 'projects.read',
              icon: 'projects',
            });
          }
        })
        .catch(() => { failedSources += 1; }),
    );
  }

  if (hasPermission('jobs.read')) {
    tasks.push(
      fetchPaginated<{
          _id: string;
          jobCode: string;
          title: string;
        }>('/jobs', { search: trimmed, limit: 4 })
        .then((res) => {
          for (const j of res.data.slice(0, 4)) {
            hits.push({
              id: `job-${j._id}`,
              title: j.title,
              subtitle: j.jobCode,
              href: '/jobs',
              kind: 'Service Job',
              permission: 'jobs.read',
              icon: 'services',
            });
          }
        })
        .catch(() => { failedSources += 1; }),
    );
  }

  if (hasPermission('finance.read')) {
    tasks.push(
      fetchPaginated<{
          _id: string;
          invoiceCode: string;
          customerId?: { name: string };
        }>('/finance/invoices', { search: trimmed, limit: 4 })
        .then((res) => {
          for (const inv of res.data.slice(0, 4)) {
            hits.push({
              id: `inv-${inv._id}`,
              title: inv.invoiceCode,
              subtitle: inv.customerId?.name || 'Invoice Record',
              href: '/finance?tab=invoices',
              kind: 'Invoice',
              permission: 'finance.read',
              icon: 'invoices',
            });
          }
        })
        .catch(() => { failedSources += 1; }),
    );
  }


  await Promise.all(tasks);
  // Stable grouping independent of network completion order.
  hits.sort((a, b) => RECORD_SEARCH_PERMISSIONS.indexOf(a.permission as typeof RECORD_SEARCH_PERMISSIONS[number]) -
    RECORD_SEARCH_PERMISSIONS.indexOf(b.permission as typeof RECORD_SEARCH_PERMISSIONS[number]));
  return { hits, failedSources };
}

'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import {
  BusinessDivision,
  DEPARTMENT_WORKSPACES,
  DepartmentWorkspace,
  type DepartmentWorkspaceConfig,
  resolveUserDepartmentWorkspaces,
} from '@lcw/shared';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';
import { CrmShell } from './CrmShell';
import { StatusBadge } from './StatusBadge';

interface WorkspaceSummaryResponse {
  workspace: DepartmentWorkspaceConfig;
  division?: BusinessDivision;
  metrics: Array<{ label: string; value: number }>;
  recentItems: Array<{
    _id: string;
    projectCode?: string;
    title?: string;
    status?: string;
    progressPercent?: number;
  }>;
  recentQuotations?: Array<{
    _id: string;
    quotationCode?: string;
    title?: string;
    status?: string;
    grandTotal?: number;
  }>;
}

const WORKSPACE_QUICK_LINKS: Record<
  DepartmentWorkspace,
  Array<{ label: string; href: string }>
> = {
  [DepartmentWorkspace.ELEVATORS]: [
    { label: 'Lift Quotations', href: '/quotations?division=LIFTS_ELEVATORS' },
    { label: 'Elevator Works Agreements', href: '/documents?templateType=AGREEMENT&division=LIFTS_ELEVATORS' },
    { label: 'Elevator Projects', href: '/projects?division=LIFTS_ELEVATORS' },
    { label: 'Site Surveys', href: '/site-surveys?division=LIFTS_ELEVATORS' },
    { label: 'Work Orders', href: '/work-orders?division=LIFTS_ELEVATORS' },
    { label: 'Invoices & Payments', href: '/finance?tab=invoices' },
    { label: 'AMC & Warranty', href: '/amc?division=LIFTS_ELEVATORS' },
    { label: 'Service & Breakdown Jobs', href: '/jobs?division=LIFTS_ELEVATORS' },
    { label: 'Shared Customers 360', href: '/customers' },
  ],
  [DepartmentWorkspace.CCTV_SECURITY]: [
    { label: 'CCTV Quotations', href: '/quotations?division=CCTV_SECURITY' },
    { label: 'CCTV Works Agreements', href: '/documents?templateType=AGREEMENT&division=CCTV_SECURITY' },
    { label: 'CCTV Projects', href: '/projects?division=CCTV_SECURITY' },
    { label: 'Site Surveys', href: '/site-surveys?division=CCTV_SECURITY' },
    { label: 'Work Orders', href: '/work-orders?division=CCTV_SECURITY' },
    { label: 'Invoices & Payments', href: '/finance?tab=invoices' },
    { label: 'AMC & Warranty', href: '/amc?division=CCTV_SECURITY' },
    { label: 'Service & Breakdown Jobs', href: '/jobs?division=CCTV_SECURITY' },
    { label: 'Shared Customers 360', href: '/customers' },
  ],
  [DepartmentWorkspace.ELECTRICAL]: [
    { label: 'Electrical Quotations', href: '/quotations?division=ELECTRICAL' },
    { label: 'Electrical Works Agreements', href: '/documents?templateType=AGREEMENT&division=ELECTRICAL' },
    { label: 'Electrical Projects', href: '/projects?division=ELECTRICAL' },
    { label: 'Site Surveys', href: '/site-surveys?division=ELECTRICAL' },
    { label: 'Work Orders', href: '/work-orders?division=ELECTRICAL' },
    { label: 'Invoices & Payments', href: '/finance?tab=invoices' },
    { label: 'AMC & Warranty', href: '/amc?division=ELECTRICAL' },
    { label: 'Service & Breakdown Jobs', href: '/jobs?division=ELECTRICAL' },
    { label: 'Shared Customers 360', href: '/customers' },
  ],
  [DepartmentWorkspace.SALES_CRM]: [
    { label: 'Leads & Enquiries', href: '/enquiries' },
    { label: 'Customers 360', href: '/customers' },
    { label: 'Site Surveys', href: '/site-surveys' },
    { label: 'Quotations', href: '/quotations' },
    { label: 'Work Orders', href: '/work-orders' },
  ],
  [DepartmentWorkspace.FINANCE_ACCOUNTS]: [
    { label: 'Invoices & Advances', href: '/finance?tab=invoices' },
    { label: 'Customer Receipts', href: '/finance?tab=payments' },
    { label: 'Technician Payments', href: '/finance?tab=tech_payments' },
    { label: 'Expenses & Claims', href: '/finance?tab=expenses' },
    { label: 'Financial Reports', href: '/reports' },
  ],
  [DepartmentWorkspace.EMPLOYEES_TECHNICIANS]: [
    { label: 'Technicians & Approvals', href: '/technicians' },
    { label: 'Staff & RBAC', href: '/employees' },
    { label: 'Attendance & Leaves', href: '/employees?tab=attendance' },
  ],
  [DepartmentWorkspace.INVENTORY_PROCUREMENT]: [
    { label: 'Stock Catalog', href: '/materials?tab=catalog' },
    { label: 'Suppliers', href: '/materials?tab=suppliers' },
    { label: 'Purchase Orders & MRNs', href: '/materials?tab=pos' },
    { label: 'Stock Transfers', href: '/materials?tab=transfers' },
  ],
  [DepartmentWorkspace.AMC_SERVICE]: [
    { label: 'AMC Contracts', href: '/amc' },
    { label: 'Service & Breakdown Jobs', href: '/jobs' },
    { label: 'Project Handovers', href: '/projects' },
  ],
  [DepartmentWorkspace.SUPER_ADMIN]: [
    { label: 'Document Studio', href: '/documents' },
    { label: 'Company Settings', href: '/settings/payment' },
    { label: 'Users & Permissions', href: '/employees' },
    { label: '12-Report Suite', href: '/reports' },
  ],
};

const CORE_DEPARTMENT_META: Partial<
  Record<
    DepartmentWorkspace,
    { division: BusinessDivision; quoteLabel: string; agreementLabel: string; agreementCode: string }
  >
> = {
  [DepartmentWorkspace.ELEVATORS]: {
    division: BusinessDivision.LIFTS_ELEVATORS,
    quoteLabel: '+ New Lift Quotation',
    agreementLabel: '+ New Elevator Works Agreement',
    agreementCode: 'LCW/WCA/{YEAR}/{SERIAL}',
  },
  [DepartmentWorkspace.CCTV_SECURITY]: {
    division: BusinessDivision.CCTV_SECURITY,
    quoteLabel: '+ New CCTV Quotation',
    agreementLabel: '+ New CCTV Works Agreement',
    agreementCode: 'LCW/CCTV/WCA/{YEAR}/{SERIAL}',
  },
  [DepartmentWorkspace.ELECTRICAL]: {
    division: BusinessDivision.ELECTRICAL,
    quoteLabel: '+ New Electrical Quotation',
    agreementLabel: '+ New Electrical Works Agreement',
    agreementCode: 'LCW/ELEC/WCA/{YEAR}/{SERIAL}',
  },
};

export function WorkspaceView({
  slug,
  workspaceId,
}: {
  slug: string;
  workspaceId: DepartmentWorkspace;
}) {
  const { user, loading } = useAuth();
  const cfg = DEPARTMENT_WORKSPACES.find((w) => w.id === workspaceId)!;
  const deptMeta = CORE_DEPARTMENT_META[workspaceId];
  const [summary, setSummary] = useState<WorkspaceSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

  const loadSummary = useCallback(async () => {
    if (loading || !user) return;
    setFetching(true);
    setError(null);
    try {
      const data = await apiFetch<WorkspaceSummaryResponse>(
        `/workspaces/${encodeURIComponent(slug)}/summary`,
      );
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load workspace summary',
      );
    } finally {
      setFetching(false);
    }
  }, [loading, user, slug]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const links = WORKSPACE_QUICK_LINKS[workspaceId] || [];
  const allowedCoreDepts = [
    DepartmentWorkspace.ELEVATORS,
    DepartmentWorkspace.CCTV_SECURITY,
    DepartmentWorkspace.ELECTRICAL,
  ].filter((id) => (user ? resolveUserDepartmentWorkspaces(user).includes(id) : false));

  return (
    <CrmShell
      title={cfg.label}
      subtitle={cfg.description}
      actions={
        <div className="flex flex-wrap gap-2">
          {deptMeta && (
            <>
              <Link
                href={`/quotations?new=1&division=${deptMeta.division}`}
                className="rounded-lg bg-lcw-blue px-3 py-2 text-xs font-bold text-white hover:bg-lcw-navy"
              >
                {deptMeta.quoteLabel}
              </Link>
              <Link
                href={`/documents?new=1&template=AGREEMENT&division=${deptMeta.division}`}
                className="rounded-lg bg-lcw-navy px-3 py-2 text-xs font-bold text-white hover:bg-lcw-blue"
              >
                {deptMeta.agreementLabel}
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={loadSummary}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
          >
            Refresh
          </button>
          <Link
            href="/"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
          >
            Main Dashboard
          </Link>
        </div>
      }
    >
      {/* Quick switcher across the 3 authorized core departments */}
      {allowedCoreDepts.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            Switch Department:
          </span>
          {allowedCoreDepts.map((id) => {
            const w = DEPARTMENT_WORKSPACES.find((item) => item.id === id)!;
            const active = id === workspaceId;
            return (
              <Link
                key={id}
                href={w.defaultRoute}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-lcw-navy text-white'
                    : 'border border-slate-200 bg-slate-50 text-lcw-navy hover:border-lcw-blue'
                }`}
              >
                {w.label}
              </Link>
            );
          })}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-xl border border-slate-300 bg-white p-4 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      {!error && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(summary?.metrics || []).map((m) => (
              <div
                key={m.label}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <p className="text-xs font-semibold text-slate-500">{m.label}</p>
                <p className="mt-1 text-2xl font-extrabold text-lcw-navy">
                  {fetching ? '...' : m.value}
                </p>
              </div>
            ))}
          </div>

          {deptMeta && (
            <div className="rounded-xl border border-lcw-blue/30 bg-blue-50/40 p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-lcw-navy">
                    Department Quotation &amp; Agreement Generators
                  </h3>
                  <p className="text-xs text-slate-600">
                    Department-scoped technical specifications, pricing, terms, Annexures A–J, and branded A4 PDFs ({deptMeta.agreementCode})
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/quotations?new=1&division=${deptMeta.division}`}
                    className="rounded-lg bg-lcw-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-lcw-navy"
                  >
                    {deptMeta.quoteLabel}
                  </Link>
                  <Link
                    href={`/documents?new=1&template=AGREEMENT&division=${deptMeta.division}`}
                    className="rounded-lg bg-lcw-navy px-3.5 py-2 text-xs font-bold text-white hover:bg-lcw-blue"
                  >
                    {deptMeta.agreementLabel}
                  </Link>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-lcw-navy">
              Department Workflows &amp; Shared Customer Ledger
            </h3>
            <div className="flex flex-wrap gap-2">
              {links.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg bg-lcw-blue/10 px-4 py-2 text-xs font-bold text-lcw-navy hover:bg-lcw-blue hover:text-white"
                >
                  {item.label} →
                </Link>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {(summary?.recentItems || []).length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-3 text-sm font-bold text-lcw-navy">
                  Recent Department Projects
                </h3>
                <div className="space-y-2">
                  {summary?.recentItems.map((p) => (
                    <div
                      key={p._id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-lcw-navy">
                          {p.projectCode}
                        </span>{' '}
                        — {p.title}
                      </div>
                      <div className="flex items-center gap-2">
                        {p.status && <StatusBadge status={p.status} />}
                        <span className="font-semibold text-slate-600">
                          {p.progressPercent ?? 0}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(summary?.recentQuotations || []).length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-3 text-sm font-bold text-lcw-navy">
                  Recent Department Quotations
                </h3>
                <div className="space-y-2">
                  {summary?.recentQuotations?.map((q) => (
                    <div
                      key={q._id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-lcw-navy">
                          {q.quotationCode}
                        </span>{' '}
                        — {q.title}
                      </div>
                      <div className="flex items-center gap-2">
                        {q.status && <StatusBadge status={q.status} />}
                        <span className="font-bold text-lcw-navy">
                          Rs. {Number(q.grandTotal || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </CrmShell>
  );
}

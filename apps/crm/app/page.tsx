'use client';

import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import {
  InvoiceStatus,
  LeadStatus,
  QuotationStatus,
  VerificationStatus,
} from '@lcw/shared';
import { CrmShell } from '../components/CrmShell';
import {
  FunnelStage,
  LeadConversionChart,
  MonthlyRevenueChart,
  PipelineStage,
  SalesPipelineCard,
} from '../components/DashboardCharts';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { StatCard } from '../components/ui/StatCard';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';

interface DashboardSummary {
  totalCustomers: number;
  totalEnquiries: number;
  newEnquiries: number;
  totalProjects: number;
  activeProjects: number;
  totalSites: number;
  activeTechnicians: number;
  assignedJobs: number;
  pendingMaterialRequests: number;
  completedJobs: number;
  pendingQuotations?: number;
  totalInvoiced?: number;
  totalCollected?: number;
  outstandingBalance?: number;
  totalExpenses?: number;
  monthlyAnalytics?: Array<{
    month: string;
    invoiced: number;
    collected: number;
    expenses: number;
  }>;
  recentActivities: Array<{
    _id: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
    actorUserId?: { fullName: string };
  }>;
}

interface EnquirySummaryRow {
  _id: string;
  enquiryCode: string;
  customerName: string;
  location: string;
  leadStatus: LeadStatus;
  followUps?: Array<{ note: string; nextFollowUpAt?: string; createdAt: string }>;
}

interface QuotationSummaryRow {
  _id: string;
  quotationCode: string;
  title: string;
  grandTotal: number;
  status: QuotationStatus;
  validUntil?: string;
  customerId?: { name: string };
}

interface InvoiceSummaryRow {
  _id: string;
  invoiceCode: string;
  grandTotal: number;
  balanceDue: number;
  status: InvoiceStatus;
  isDraft: boolean;
  dueDate?: string;
  customerId?: { name: string };
}

interface TechnicianSummaryRow {
  _id: string;
  technicianCode: string;
  firstName: string;
  lastName: string;
  specializations: string[];
  verificationStatus: VerificationStatus;
  isActive: boolean;
}

interface AmcExpiringRow {
  _id: string;
  contractCode: string;
  title: string;
  nextServiceDate: string;
  endDate: string;
  customerId?: { name: string };
}

interface FinanceExtraSummary {
  overdueInvoicesCount?: number;
}

export default function CrmDashboardPage() {
  const { user, hasPermission } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [financeExtra, setFinanceExtra] = useState<FinanceExtraSummary | null>(null);
  const [enquiries, setEnquiries] = useState<EnquirySummaryRow[]>([]);
  const [quotations, setQuotations] = useState<QuotationSummaryRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceSummaryRow[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianSummaryRow[]>([]);
  const [expiringAmcs, setExpiringAmcs] = useState<AmcExpiringRow[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canDashboard = hasPermission('dashboard.read');
  const canEnquiries = hasPermission('enquiries.read');
  const canQuotations = hasPermission('quotations.read');
  const canFinance = hasPermission('finance.read');
  const canTechnicians = hasPermission('technicians.read');
  const canProjects = hasPermission('projects.read');

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingData(true);

    const requests: Promise<void>[] = [];

    if (canDashboard) {
      requests.push(
        apiFetch<DashboardSummary>('/dashboard/summary')
          .then((res) => {
            if (active) setSummary(res);
          })
          .catch((err) => {
            if (active) {
              setError(
                err instanceof Error ? err.message : 'Failed to load dashboard',
              );
            }
          }),
      );
    }

    if (canEnquiries) {
      requests.push(
        apiFetch<{ items: EnquirySummaryRow[] }>('/enquiries?limit=100')
          .then((res) => {
            if (active) setEnquiries(res.items || []);
          })
          .catch(() => {}),
      );
    }

    if (canQuotations) {
      requests.push(
        apiFetch<{ items: QuotationSummaryRow[] }>('/quotations?limit=100')
          .then((res) => {
            if (active) setQuotations(res.items || []);
          })
          .catch(() => {}),
      );
    }

    if (canFinance) {
      requests.push(
        apiFetch<FinanceExtraSummary>('/finance/summary')
          .then((res) => {
            if (active) setFinanceExtra(res);
          })
          .catch(() => {}),
      );
      requests.push(
        apiFetch<{ items: InvoiceSummaryRow[] }>('/finance/invoices?limit=50')
          .then((res) => {
            if (active) setInvoices(res.items || []);
          })
          .catch(() => {}),
      );
    }

    if (canTechnicians) {
      requests.push(
        apiFetch<{ items: TechnicianSummaryRow[] }>('/technicians?limit=100')
          .then((res) => {
            if (active) setTechnicians(res.items || []);
          })
          .catch(() => {}),
      );
    }

    if (canProjects) {
      requests.push(
        apiFetch<AmcExpiringRow[]>('/amc/expiring')
          .then((res) => {
            if (active) setExpiringAmcs(Array.isArray(res) ? res : []);
          })
          .catch(() => {}),
      );
    }

    Promise.all(requests).finally(() => {
      if (active) setLoadingData(false);
    });

    return () => {
      active = false;
    };
  }, [
    user,
    canDashboard,
    canEnquiries,
    canQuotations,
    canFinance,
    canTechnicians,
    canProjects,
  ]);

  const latestMonthInvoiced = useMemo(() => {
    const list = summary?.monthlyAnalytics;
    if (!list || list.length === 0) return null;
    return list[list.length - 1]?.invoiced ?? 0;
  }, [summary]);

  const pipelineData = useMemo<{
    stages: PipelineStage[];
    totalValue: number;
  }>(() => {
    const defs: Array<{ key: QuotationStatus; label: string; colorClass: string }> = [
      { key: QuotationStatus.DRAFT, label: 'Draft', colorClass: 'bg-slate-400' },
      { key: QuotationStatus.SENT, label: 'Sent', colorClass: 'bg-lcw-blue' },
      { key: QuotationStatus.VIEWED, label: 'Viewed', colorClass: 'bg-[#FF8A00]' },
      { key: QuotationStatus.ACCEPTED, label: 'Accepted', colorClass: 'bg-emerald-500' },
      { key: QuotationStatus.REJECTED, label: 'Rejected / Closed', colorClass: 'bg-rose-400' },
    ];
    const stages = defs.map((d) => {
      const matching = quotations.filter((q) => q.status === d.key);
      return {
        key: d.key,
        label: d.label,
        count: matching.length,
        amount: matching.reduce((acc, q) => acc + (q.grandTotal || 0), 0),
        colorClass: d.colorClass,
      };
    });
    const totalValue = quotations.reduce((acc, q) => acc + (q.grandTotal || 0), 0);
    return { stages, totalValue };
  }, [quotations]);

  const leadFunnelData = useMemo<{
    stages: FunnelStage[];
    totalLeads: number;
    convertedCount: number;
  }>(() => {
    const defs: Array<{ key: LeadStatus; label: string; barClass: string }> = [
      { key: LeadStatus.NEW, label: 'New Enquiries', barClass: 'bg-lcw-navy' },
      { key: LeadStatus.CONTACTED, label: 'Contacted', barClass: 'bg-lcw-blue' },
      { key: LeadStatus.SITE_SURVEY, label: 'Site Survey', barClass: 'bg-[#FF8A00]' },
      { key: LeadStatus.QUOTED, label: 'Quoted', barClass: 'bg-amber-500' },
      { key: LeadStatus.CONVERTED, label: 'Converted', barClass: 'bg-emerald-500' },
      { key: LeadStatus.LOST, label: 'Lost', barClass: 'bg-rose-400' },
    ];
    const stages = defs.map((d) => ({
      key: d.key,
      label: d.label,
      count: enquiries.filter((e) => e.leadStatus === d.key).length,
      barClass: d.barClass,
    }));
    const convertedCount = enquiries.filter(
      (e) => e.leadStatus === LeadStatus.CONVERTED,
    ).length;
    return {
      stages,
      totalLeads: enquiries.length,
      convertedCount,
    };
  }, [enquiries, summary]);

  const pendingQuotesList = useMemo(
    () =>
      quotations
        .filter((q) =>
          [
            QuotationStatus.DRAFT,
            QuotationStatus.SENT,
            QuotationStatus.VIEWED,
          ].includes(q.status),
        )
        .slice(0, 5),
    [quotations],
  );

  const outstandingInvoicesList = useMemo(
    () =>
      invoices
        .filter(
          (inv) =>
            !inv.isDraft &&
            inv.status !== InvoiceStatus.CANCELLED &&
            inv.balanceDue > 0,
        )
        .slice(0, 5),
    [invoices],
  );

  const technicianBreakdown = useMemo(() => {
    const verifiedActive = technicians.filter(
      (t) => t.isActive && t.verificationStatus === VerificationStatus.VERIFIED,
    ).length;
    const pendingKyc = technicians.filter(
      (t) => t.verificationStatus === VerificationStatus.PENDING,
    ).length;
    return {
      total: technicians.length,
      verifiedActive,
      pendingKyc,
    };
  }, [technicians]);

  const upcomingSchedule = useMemo(() => {
    const events: Array<{
      id: string;
      title: string;
      subtitle: string;
      date: string;
      kind: string;
      href: string;
    }> = [];

    for (const enq of enquiries) {
      for (const f of enq.followUps || []) {
        if (f.nextFollowUpAt) {
          events.push({
            id: `enq-${enq._id}-${f.createdAt}`,
            title: `${enq.customerName} (${enq.enquiryCode})`,
            subtitle: f.note || enq.location,
            date: f.nextFollowUpAt,
            kind: 'Follow-up',
            href: '/enquiries',
          });
        }
      }
    }

    for (const amc of expiringAmcs) {
      events.push({
        id: `amc-${amc._id}`,
        title: `${amc.title} (${amc.contractCode})`,
        subtitle: amc.customerId?.name || 'AMC Service Due',
        date: amc.nextServiceDate || amc.endDate,
        kind: 'AMC Visit',
        href: '/amc',
      });
    }

    return events
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 6);
  }, [enquiries, expiringAmcs]);

  return (
    <CrmShell
      title="Operations Dashboard"
      subtitle={`Welcome back, ${user?.fullName || 'Team Member'} — real-time overview across sales, field operations, and finance`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {hasPermission('enquiries.write') && (
            <Link
              href="/enquiries?new=1"
              className="rounded-xl border border-slate-200 bg-lcw-white px-3.5 py-2 text-xs font-semibold text-lcw-navy shadow-sm hover:border-lcw-orange hover:text-lcw-orange"
            >
              + New Lead
            </Link>
          )}
          {hasPermission('quotations.write') && (
            <Link
              href="/quotations?new=1"
              className="rounded-xl bg-lcw-navy px-3.5 py-2 text-xs font-semibold text-lcw-white shadow-sm hover:bg-lcw-dark"
            >
              + New Quotation
            </Link>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {loadingData && !summary ? (
        <div className="space-y-6">
          <LoadingSkeleton variant="cards" count={8} />
          <div className="grid gap-5 lg:grid-cols-3">
            <LoadingSkeleton variant="panel" count={5} />
            <LoadingSkeleton variant="panel" count={5} />
            <LoadingSkeleton variant="panel" count={5} />
          </div>
        </div>
      ) : !canDashboard ? (
        <EmptyState
          title="Role Workspace Ready"
          description="Use the left sidebar or Global Search (Ctrl+K) to access the CRM modules assigned to your role."
        />
      ) : (
        <div className="space-y-6">
          {/* Primary 8 KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Leads"
              value={summary ? summary.totalEnquiries : '—'}
              hint={`${summary?.newEnquiries ?? 0} new enquiries awaiting follow-up`}
              icon="leads"
              accent="navy"
              href={canEnquiries ? '/enquiries' : undefined}
            />
            <StatCard
              label="Total Customers"
              value={summary ? summary.totalCustomers : '—'}
              hint="Registered CRM customer accounts"
              icon="customers"
              accent="blue"
              href={hasPermission('customers.read') ? '/customers' : undefined}
            />
            <StatCard
              label="Total Projects"
              value={summary ? summary.totalProjects : '—'}
              hint={`${summary?.activeProjects ?? 0} in progress • ${summary?.totalSites ?? 0} managed sites`}
              icon="projects"
              accent="navy"
              href={canProjects ? '/projects' : undefined}
            />
            <StatCard
              label="Pending Quotations"
              value={summary?.pendingQuotations ?? 0}
              hint="Draft, sent & viewed proposals"
              icon="quotations"
              accent="orange"
              href={canQuotations ? '/quotations' : undefined}
            />
            <StatCard
              label="Monthly Revenue (Invoiced)"
              value={
                latestMonthInvoiced === null
                  ? '—'
                  : `Rs. ${latestMonthInvoiced.toLocaleString('en-IN')}`
              }
              hint={`Collected to date: Rs. ${(summary?.totalCollected ?? 0).toLocaleString('en-IN')}`}
              icon="trendingUp"
              accent="emerald"
              href={canFinance ? '/finance?tab=invoices' : undefined}
            />
            <StatCard
              label="Pending Payments"
              value={`Rs. ${(summary?.outstandingBalance ?? 0).toLocaleString('en-IN')}`}
              hint={
                financeExtra?.overdueInvoicesCount
                  ? `${financeExtra.overdueInvoicesCount} overdue invoice(s)`
                  : 'Open invoice & advance dues'
              }
              icon="finance"
              accent="orange"
              href={canFinance ? '/finance?tab=payments' : undefined}
            />
            <StatCard
              label="Open Service Jobs"
              value={summary ? summary.assignedJobs : '—'}
              hint={`${summary?.completedJobs ?? 0} jobs completed`}
              icon="services"
              accent="blue"
              href={hasPermission('jobs.read') ? '/jobs' : undefined}
            />
            <StatCard
              label="Active Technicians"
              value={summary ? summary.activeTechnicians : '—'}
              hint={
                canTechnicians
                  ? `${technicianBreakdown.verifiedActive} verified • ${technicianBreakdown.pendingKyc} KYC pending`
                  : 'Active field technicians'
              }
              icon="technicians"
              accent="emerald"
              href={canTechnicians ? '/technicians' : undefined}
            />
          </div>

          {/* Analytics Row: Monthly Revenue Chart + Sales Pipeline + Lead Conversion */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-5">
              <MonthlyRevenueChart data={summary?.monthlyAnalytics || []} />
            </div>
            <div className="xl:col-span-4">
              {canQuotations ? (
                <SalesPipelineCard
                  stages={pipelineData.stages}
                  totalValue={pipelineData.totalValue}
                />
              ) : (
                <EmptyState
                  icon="quotations"
                  title="Sales Pipeline"
                  description="Quotation pipeline breakdown requires quotation read access."
                />
              )}
            </div>
            <div className="xl:col-span-3">
              {canEnquiries ? (
                <LeadConversionChart
                  stages={leadFunnelData.stages}
                  totalLeads={leadFunnelData.totalLeads}
                  convertedCount={leadFunnelData.convertedCount}
                />
              ) : (
                <EmptyState
                  icon="leads"
                  title="Lead Conversion"
                  description="Lead conversion analytics require enquiry read access."
                />
              )}
            </div>
          </div>

          {/* Operational Action Queues: Pending Quotations, Outstanding Payments, Upcoming Appointments */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Pending Quotations */}
            <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-lcw-navy">
                  Pending Quotations
                </h2>
                {canQuotations && (
                  <Link
                    href="/quotations"
                    className="text-xs font-semibold text-lcw-orange hover:underline"
                  >
                    View all
                  </Link>
                )}
              </div>
              {pendingQuotesList.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No open quotations awaiting customer decision.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {pendingQuotesList.map((q) => (
                    <li
                      key={q._id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-lcw-navy">
                          {q.quotationCode} &bull; {q.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {q.customerId?.name || 'Customer'} &bull; Rs.{' '}
                          {(q.grandTotal || 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <StatusBadge status={q.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Outstanding Payments */}
            <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-lcw-navy">
                  Outstanding Payments
                </h2>
                {canFinance && (
                  <Link
                    href="/finance?tab=invoices"
                    className="text-xs font-semibold text-lcw-orange hover:underline"
                  >
                    Open Finance
                  </Link>
                )}
              </div>
              {outstandingInvoicesList.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No unpaid issued invoices at the moment.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {outstandingInvoicesList.map((inv) => (
                    <li
                      key={inv._id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-bold text-lcw-navy">
                          {inv.invoiceCode}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {inv.customerId?.name || 'Customer'} &bull; Due: Rs.{' '}
                          {(inv.balanceDue || 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <StatusBadge status={inv.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Upcoming Follow-ups & Scheduled Visits */}
            <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-lcw-navy">
                  Upcoming Appointments &amp; Visits
                </h2>
                {canProjects && (
                  <Link
                    href="/amc"
                    className="text-xs font-semibold text-lcw-orange hover:underline"
                  >
                    AMC Schedule
                  </Link>
                )}
              </div>
              {upcomingSchedule.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No scheduled follow-ups or AMC visits upcoming.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {upcomingSchedule.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <Link
                          href={ev.href}
                          className="block truncate font-bold text-lcw-navy hover:text-lcw-orange"
                        >
                          {ev.title}
                        </Link>
                        <p className="truncate text-[11px] text-slate-500">
                          {ev.subtitle}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-lcw-bg px-2 py-1 text-[10px] font-bold text-lcw-navy">
                        {new Date(ev.date).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Recent Activities Timeline */}
          <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)]">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
                  Recent Activities
                </h2>
                <p className="text-xs text-slate-500">
                  Latest audited CRM actions across leads, projects, jobs, and finance
                </p>
              </div>
              {hasPermission('audit.read') && (
                <Link
                  href="/audit-logs"
                  className="text-xs font-semibold text-lcw-orange hover:underline"
                >
                  Full Audit Log
                </Link>
              )}
            </div>
            {!summary || summary.recentActivities.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                No recent system activities recorded yet.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {summary.recentActivities.map((act) => (
                  <li
                    key={act._id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <StatusBadge status={act.action} />
                      <span className="text-xs font-semibold text-lcw-navy">
                        {act.entityType}
                      </span>
                      <span className="text-xs text-slate-500">
                        by {act.actorUserId?.fullName || 'System'}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400">
                      {new Date(act.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </CrmShell>
  );
}

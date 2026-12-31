'use client';

import Link from 'next/link';
import React, { useRef, useState } from 'react';
import { BusinessDivision, LeadStatus, QuotationStatus, normalizePaginatedPayload } from '@lcw/shared';
import { CrmIcon, CrmIconName } from '../components/CrmIcons';
import { CrmShell } from '../components/CrmShell';
import { LeadConversionChart, MonthlyRevenueChart, SalesPipelineCard } from '../components/DashboardCharts';
import { StatusBadge } from '../components/StatusBadge';
import { StatCard } from '../components/ui/StatCard';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';
import { dashboardMetric, formatDashboardMoney, type DashboardLoadState } from '../modules/dashboard-view';

interface ActiveProjectSummary {
  _id: string;
  projectCode: string;
  title: string;
  division: BusinessDivision;
  status: string;
  targetEndDate?: string;
  progressPercent: number;
  customerId?: { name?: string; companyName?: string };
}

interface TodayJobSummary {
  _id: string;
  jobCode: string;
  title: string;
  status: string;
  priority: string;
  scheduledDate?: string;
  siteId?: { siteName?: string };
  projectId?: { projectCode?: string; title?: string };
}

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
  amcRenewalsCount?: number;
  todaysServiceJobsCount?: number;
  todaysServiceJobs?: TodayJobSummary[];
  activeProjectsList?: ActiveProjectSummary[];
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


type LeadRow = { _id: string; leadStatus: LeadStatus; customerName: string; enquiryCode: string; followUps?: { note: string; nextFollowUpAt?: string; createdAt: string }[] };
type QuoteRow = { _id: string; status: QuotationStatus; grandTotal: number };
type ModuleLink = { label: string; href: string; icon: CrmIconName; permission: string; superAdmin?: boolean };
const quickActions: ModuleLink[] = [
  { label: 'Add enquiry', href: '/enquiries?new=1', icon: 'leads', permission: 'enquiries.write' },
  { label: 'New quotation', href: '/quotations?new=1', icon: 'quotations', permission: 'quotations.write' },
  { label: 'Add customer', href: '/customers?new=1', icon: 'customers', permission: 'customers.write' },
  { label: 'Create invoice', href: '/finance?tab=invoices&new=1', icon: 'invoices', permission: 'finance.write' },
  { label: 'New project', href: '/projects?new=1', icon: 'projects', permission: 'projects.write' },
  { label: 'Service job', href: '/jobs?new=1', icon: 'services', permission: 'jobs.write' },
];
const workspaceLinks: ModuleLink[] = [
  { label: 'Leads & enquiries', href: '/enquiries', icon: 'leads', permission: 'enquiries.read' },
  { label: 'Customers', href: '/customers', icon: 'customers', permission: 'customers.read' },
  { label: 'Quotations', href: '/quotations', icon: 'quotations', permission: 'quotations.read' },
  { label: 'Agreements', href: '/agreements', icon: 'agreements', permission: 'projects.read' },
  { label: 'Projects', href: '/projects', icon: 'projects', permission: 'projects.read' },
  { label: 'Sites', href: '/sites', icon: 'sites', permission: 'sites.read' },
  { label: 'Technicians', href: '/technicians', icon: 'technicians', permission: 'technicians.read' },
  { label: 'Service jobs', href: '/jobs', icon: 'services', permission: 'jobs.read' },
  { label: 'AMC & warranty', href: '/amc', icon: 'amc', permission: 'projects.read' },
  { label: 'Inventory', href: '/materials', icon: 'inventory', permission: 'materials.read' },
  { label: 'Invoices', href: '/finance?tab=invoices', icon: 'invoices', permission: 'finance.read' },
  { label: 'Payments', href: '/finance?tab=payments', icon: 'finance', permission: 'finance.read' },
  { label: 'Expenses', href: '/finance?tab=expenses', icon: 'expenses', permission: 'finance.read' },
  { label: 'Documents', href: '/documents', icon: 'documents', permission: 'projects.read' },
  { label: 'Employees', href: '/employees', icon: 'employees', permission: 'employees.read' },
  { label: 'Reports', href: '/reports', icon: 'reports', permission: 'reports.read' },
  { label: 'Website CMS', href: '/cms', icon: 'cms', permission: 'cms.read', superAdmin: true },
  { label: 'Blog CMS', href: '/blog-cms', icon: 'blog', permission: 'blog.read', superAdmin: true },
  { label: 'SEO Control Center', href: '/seo', icon: 'seo', permission: 'seo.read', superAdmin: true },
  { label: 'Company settings', href: '/settings/payment', icon: 'settings', permission: 'settings.payment.manage' },
];
const btn = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-lcw-navy hover:border-lcw-blue/50 hover:bg-slate-50 disabled:opacity-50';
const panel = 'min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5';
const dateLabel = (value?: string) => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';

function PanelHeading({ title, action }: { title: string; action?: React.ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold tracking-tight text-lcw-navy">{title}</h2>{action}</div>;
}
function ViewLink({ href }: { href: string }) {
  return <Link href={href} prefetch={false} className="text-xs font-semibold text-lcw-blue hover:underline">View all →</Link>;
}
function PanelMessage({ children }: { children: React.ReactNode }) {
  return <p className="py-4 text-sm leading-relaxed text-slate-500">{children}</p>;
}

export default function CrmDashboardPage() {
  const { user } = useAuth();
  return <CrmShell title="Business Dashboard" hidePageHeader loadHeaderCounts={false}>
    {user && <DashboardWorkspace key={user.id} name={user.fullName} />}
  </CrmShell>;
}

function DashboardWorkspace({ name }: { name: string }) {
  const { hasPermission, isSuperAdmin } = useAuth();
  const can = (permission: string) => hasPermission(permission);
  const canDashboard = can('dashboard.read');
  const validLink = (item: ModuleLink) => can(item.permission) && (!item.superAdmin || isSuperAdmin);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [overviewState, setOverviewState] = useState<DashboardLoadState>('idle');
  const [overviewError, setOverviewError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [leads, setLeads] = useState<LeadRow[] | null>(null);
  const [quotes, setQuotes] = useState<QuoteRow[] | null>(null);
  const [leadState, setLeadState] = useState<DashboardLoadState>('idle');
  const [quoteState, setQuoteState] = useState<DashboardLoadState>('idle');
  const [leadError, setLeadError] = useState('');
  const [quoteError, setQuoteError] = useState('');
  const running = useRef(new Set<string>());

  async function refreshOverview() {
    if (!canDashboard || running.current.has('overview')) return;
    running.current.add('overview');
    setOverviewState('loading'); setOverviewError('');
    try {
      const result = await apiFetch<DashboardSummary>('/dashboard/summary');
      if (!result || typeof result !== 'object') throw new Error('Dashboard response unavailable');
      setSummary(result);
      setLastUpdated(new Date().toLocaleString('en-IN'));
      setOverviewState('ready');
    } catch (error) {
      setOverviewError(error instanceof Error ? error.message : 'Unable to refresh dashboard.');
      setOverviewState('error');
    } finally { running.current.delete('overview'); }
  }

  async function loadLeads() {
    if (!can('enquiries.read') || running.current.has('leads')) return;
    running.current.add('leads'); setLeadState('loading'); setLeadError('');
    try {
      const response = await apiFetch<unknown>('/enquiries?limit=100');
      setLeads(normalizePaginatedPayload<LeadRow>(response).data); setLeadState('ready');
    } catch (error) {
      setLeadError(error instanceof Error ? error.message : 'Unable to retrieve enquiries.'); setLeadState('error');
    } finally { running.current.delete('leads'); }
  }

  async function loadQuotes() {
    if (!can('quotations.read') || running.current.has('quotes')) return;
    running.current.add('quotes'); setQuoteState('loading'); setQuoteError('');
    try {
      const response = await apiFetch<unknown>('/quotations?limit=100');
      setQuotes(normalizePaginatedPayload<QuoteRow>(response).data); setQuoteState('ready');
    } catch (error) {
      setQuoteError(error instanceof Error ? error.message : 'Unable to retrieve quotations.'); setQuoteState('error');
    } finally { running.current.delete('quotes'); }
  }

  const metrics: Array<{ label: string; value: string | number; hint?: string; icon: CrmIconName; href: string; permission: string }> = [
    { label: 'New enquiries', value: dashboardMetric(summary?.newEnquiries), hint: 'Awaiting initial follow-up', icon: 'leads', href: '/enquiries', permission: 'enquiries.read' },
    { label: 'Active projects', value: dashboardMetric(summary?.activeProjects), icon: 'projects', href: '/projects', permission: 'projects.read' },
    { label: 'Pending quotations', value: dashboardMetric(summary?.pendingQuotations), icon: 'quotations', href: '/quotations', permission: 'quotations.read' },
    { label: 'Outstanding payments', value: formatDashboardMoney(summary?.outstandingBalance), icon: 'invoices', href: '/finance?tab=invoices', permission: 'finance.read' },
    { label: 'Service jobs today', value: dashboardMetric(summary?.todaysServiceJobsCount), icon: 'services', href: '/jobs', permission: 'jobs.read' },
    { label: 'Active technicians', value: dashboardMetric(summary?.activeTechnicians), icon: 'technicians', href: '/technicians', permission: 'technicians.read' },
    { label: 'AMC renewals', value: dashboardMetric(summary?.amcRenewalsCount), icon: 'amc', href: '/amc', permission: 'projects.read' },
    { label: 'Total collected', value: formatDashboardMoney(summary?.totalCollected), icon: 'finance', href: '/finance?tab=payments', permission: 'finance.read' },
  ];
  const alerts = [
    { label: 'New enquiries awaiting follow-up', count: summary?.newEnquiries, permission: 'enquiries.read', href: '/enquiries', icon: 'leads' as CrmIconName },
    { label: 'Pending quotations', count: summary?.pendingQuotations, permission: 'quotations.read', href: '/quotations', icon: 'quotations' as CrmIconName },
    { label: 'AMC renewals', count: summary?.amcRenewalsCount, permission: 'projects.read', href: '/amc', icon: 'amc' as CrmIconName },
    { label: 'Material requests', count: summary?.pendingMaterialRequests, permission: 'materials.read', href: '/materials', icon: 'inventory' as CrmIconName },
  ].filter(item => can(item.permission));
  const quoteDefs = [
    { key: QuotationStatus.DRAFT, label: 'Draft', colorClass: 'bg-slate-400' },
    { key: QuotationStatus.SENT, label: 'Sent', colorClass: 'bg-lcw-blue' },
    { key: QuotationStatus.VIEWED, label: 'Viewed', colorClass: 'bg-sky-500' },
    { key: QuotationStatus.ACCEPTED, label: 'Accepted', colorClass: 'bg-lcw-success' },
    { key: QuotationStatus.REJECTED, label: 'Rejected', colorClass: 'bg-lcw-error' },
  ];
  const leadDefs = [
    { key: LeadStatus.NEW, label: 'New', barClass: 'bg-lcw-blue' },
    { key: LeadStatus.CONTACTED, label: 'Contacted', barClass: 'bg-sky-500' },
    { key: LeadStatus.SITE_SURVEY, label: 'Site survey', barClass: 'bg-slate-400' },
    { key: LeadStatus.QUOTED, label: 'Quoted', barClass: 'bg-amber-500' },
    { key: LeadStatus.CONVERTED, label: 'Converted', barClass: 'bg-lcw-success' },
    { key: LeadStatus.LOST, label: 'Lost', barClass: 'bg-rose-400' },
  ];

  return <div className="mx-auto max-w-[1600px] space-y-5 pb-3">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-lcw-navy sm:text-[30px]">Business dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Welcome, {name}.</p>
        <p className="mt-1 text-xs text-slate-500" role="status">{overviewState === 'loading' ? 'Refreshing overview…' : lastUpdated ? 'Last updated ' + lastUpdated : canDashboard ? 'Overview not loaded — select Refresh overview.' : 'Your permitted workspace is below.'}</p>
      </div>
      {canDashboard && <button type="button" onClick={refreshOverview} disabled={overviewState === 'loading'} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-lcw-blue px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{overviewState === 'loading' ? 'Refreshing…' : 'Refresh overview'}</button>}
    </header>
    {overviewError && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{overviewError}{summary ? ' Showing previously retrieved data.' : ''}</div>}
    {quickActions.some(validLink) && <section className={panel}>
      <PanelHeading title="Quick actions" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {quickActions.filter(validLink).map(item => <Link key={item.href} href={item.href} prefetch={false} className="flex min-h-12 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-lcw-navy hover:border-lcw-blue/50 hover:bg-slate-50"><CrmIcon name={item.icon} className="h-4 w-4 shrink-0 text-lcw-blue"/><span>{item.label}</span></Link>)}
      </div>
    </section>}
    {canDashboard && <>
      <section aria-label="Business overview" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.filter(item => can(item.permission)).map(item => <StatCard key={item.label} label={item.label} value={item.value} hint={item.hint} icon={item.icon} href={item.href} />)}
      </section>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {can('finance.read') && <section className={panel}>
          <PanelHeading title="Revenue & collections" action={<ViewLink href="/finance?tab=payments"/>}/>
          {summary ? <MonthlyRevenueChart data={summary.monthlyAnalytics || []}/> : <PanelMessage>Refresh overview to view financial performance.</PanelMessage>}
        </section>}
        {alerts.length > 0 && <section className={panel}>
          <PanelHeading title="Needs attention"/>
          <div className="divide-y divide-slate-100">
            {alerts.map(item => <Link key={item.href} href={item.href} prefetch={false} className="flex items-center gap-3 py-3 hover:text-lcw-blue"><CrmIcon name={item.icon} className="h-4 w-4 shrink-0 text-slate-500"/><span className="min-w-0 flex-1 text-sm text-slate-700">{item.label}</span><span className="text-sm font-semibold tabular-nums text-lcw-navy">{dashboardMetric(item.count)}</span></Link>)}
          </div>
          {can('technicians.verify') && <Link href="/technicians" prefetch={false} className="mt-2 block text-xs font-semibold text-lcw-blue">Review technician approvals →</Link>}
        </section>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {can('projects.read') && <section className={panel}>
          <PanelHeading title="Active projects" action={<ViewLink href="/projects"/>}/>
          {!summary ? <PanelMessage>Refresh overview to retrieve active projects.</PanelMessage> : !(summary.activeProjectsList || []).length ? <PanelMessage>No active project records returned.</PanelMessage> : <ul className="divide-y divide-slate-100">
            {(summary.activeProjectsList || []).slice(0,6).map(project => <li key={project._id} className="py-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><Link prefetch={false} href="/projects" className="block break-words text-sm font-semibold text-lcw-navy hover:text-lcw-blue">{project.title}</Link><p className="mt-1 text-xs text-slate-500">{project.projectCode} · {project.customerId?.companyName || project.customerId?.name || project.division.replace(/_/g,' ')}</p></div><StatusBadge status={project.status}/></div><div className="mt-2 flex items-center gap-3"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-lcw-blue" style={{width: Math.max(0,Math.min(100,project.progressPercent || 0)) + '%'}}/></div><span className="text-xs tabular-nums text-slate-600">{typeof project.progressPercent === 'number' ? dashboardMetric(project.progressPercent) + '%' : '—'}</span><span className="text-xs text-slate-500">Due {dateLabel(project.targetEndDate)}</span></div></li>)}
          </ul>}
        </section>}
        {can('jobs.read') && <section className={panel}>
          <PanelHeading title="Service jobs today" action={<ViewLink href="/jobs"/>}/>
          {!summary ? <PanelMessage>Refresh overview to retrieve scheduled work.</PanelMessage> : !(summary.todaysServiceJobs || []).length ? <PanelMessage>No scheduled job records returned.</PanelMessage> : <ul className="divide-y divide-slate-100">{(summary.todaysServiceJobs || []).slice(0,6).map(job => <li key={job._id} className="flex items-start justify-between gap-2 py-3"><div className="min-w-0"><Link href="/jobs" prefetch={false} className="block break-words text-sm font-semibold text-lcw-navy hover:text-lcw-blue">{job.title}</Link><p className="mt-1 text-xs text-slate-500">{job.jobCode} · {job.siteId?.siteName || job.projectId?.title || dateLabel(job.scheduledDate)}</p></div><StatusBadge status={job.status}/></li>)}</ul>}
        </section>}
      </div>
    </>}
    {(can('enquiries.read') || can('quotations.read')) && <section className={panel}>
      <PanelHeading title="Sales snapshots"/>
      <div className="grid gap-4 lg:grid-cols-2">
        {can('enquiries.read') && <div className="min-w-0 rounded-lg border border-slate-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-lcw-navy">Enquiry conversion</h3><button type="button" className={btn} onClick={loadLeads} disabled={leadState === 'loading'}>{leadState === 'loading' ? 'Loading…' : 'Load sample'}</button></div><p className="mt-2 text-xs text-slate-500">Up to 100 returned enquiries, not the overall conversion rate.</p>{leadError && <p role="alert" className="mt-2 text-xs text-rose-700">{leadError}</p>}{leads && leadState === 'ready' && <div className="mt-3"><LeadConversionChart stages={leadDefs.map(d=>({...d,count:leads.filter(row=>row.leadStatus===d.key || (d.key===LeadStatus.CONVERTED && row.leadStatus===LeadStatus.WON)).length}))} totalLeads={leads.length} convertedCount={leads.filter(row=>row.leadStatus===LeadStatus.CONVERTED || row.leadStatus===LeadStatus.WON).length}/><div className="mt-3"><ViewLink href="/enquiries"/></div><div className="mt-4 border-t border-slate-100 pt-3"><h4 className="text-sm font-medium text-lcw-navy">Follow-ups in this sample</h4>{leads.flatMap(row=>(row.followUps || []).filter(f=>f.nextFollowUpAt).map(f=>({row,f}))).slice(0,5).map(({row,f},index)=><div key={row._id+'-'+f.createdAt+'-'+index} className="mt-2 text-xs text-slate-600"><Link href="/enquiries" prefetch={false} className="font-medium text-lcw-blue">{row.customerName}</Link> · {dateLabel(f.nextFollowUpAt)} · {f.note}</div>)}<p className="mt-2 text-xs text-slate-500">Open enquiries for the complete follow-up workflow.</p></div></div>}</div>}
        {can('quotations.read') && <div className="min-w-0 rounded-lg border border-slate-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-lcw-navy">Quotation pipeline</h3><button type="button" className={btn} onClick={loadQuotes} disabled={quoteState === 'loading'}>{quoteState === 'loading' ? 'Loading…' : 'Load sample'}</button></div><p className="mt-2 text-xs text-slate-500">Up to 100 returned quotations, not the overall pipeline value.</p>{quoteError && <p role="alert" className="mt-2 text-xs text-rose-700">{quoteError}</p>}{quotes && quoteState === 'ready' && <div className="mt-3"><SalesPipelineCard stages={quoteDefs.map(d=>({...d,count:quotes.filter(row=>row.status===d.key).length,amount:quotes.filter(row=>row.status===d.key).reduce((total,row)=>total+(row.grandTotal||0),0)}))} totalValue={quotes.reduce((total,row)=>total+(row.grandTotal||0),0)}/></div>}</div>}
      </div>
    </section>}
    {canDashboard && can('audit.read') && <section className={panel}><PanelHeading title="Recent activity" action={<ViewLink href="/audit-logs"/>}/>{!summary ? <PanelMessage>Refresh overview to retrieve recent audit events.</PanelMessage> : !(summary.recentActivities || []).length ? <PanelMessage>No audit records returned.</PanelMessage> : <ul className="divide-y divide-slate-100">{summary.recentActivities.slice(0,6).map(item=><li key={item._id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm"><div><span className="font-medium text-lcw-navy">{item.action.replace(/_/g,' ')}</span><span className="ml-2 text-slate-500">{item.entityType}</span></div><span className="text-xs text-slate-500">{item.actorUserId?.fullName || 'System'} · {dateLabel(item.createdAt)}</span></li>)}</ul>}</section>}
    <section className={panel}>
      <PanelHeading title="Your workspace"/>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-3 xl:grid-cols-4">{workspaceLinks.filter(validLink).map(item=><Link key={item.href} href={item.href} prefetch={false} className="flex min-h-11 items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-lcw-blue"><CrmIcon name={item.icon} className="h-4 w-4 shrink-0 text-slate-500"/><span>{item.label}</span></Link>)}</div>
    </section>
  </div>;
}

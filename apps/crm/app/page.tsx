'use client';

import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import {
  BusinessDivision,
  DEPARTMENT_WORKSPACES,
  DepartmentWorkspace,
  InvoiceStatus,
  LeadStatus,
  QuotationStatus,
  resolveUserDepartmentWorkspaces,
  VerificationStatus,
} from '@lcw/shared';
import { BrandLogo } from '../components/BrandLogo';
import { CrmIcon, CrmIconName } from '../components/CrmIcons';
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
import { LCWPageLoader, LCWSyncLoader } from '../components/loaders/LcwLoaders';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';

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

function getDivisionThumb(division: BusinessDivision): string {
  switch (division) {
    case BusinessDivision.CCTV_SECURITY:
      return '/images/svc-cctv.jpg';
    case BusinessDivision.ELECTRICAL:
      return '/images/svc-electrical.jpg';
    case BusinessDivision.LIFTS_ELEVATORS:
    default:
      return '/images/svc-passenger.jpg';
  }
}

function formatGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

interface ModuleTileItem {
  key: string;
  label: string;
  icon: CrmIconName;
  href?: string;
  onClick?: () => void;
  permission?: string;
  superAdminOnly?: boolean;
  badgeCount?: number;
  badgeTone?: 'alert' | 'blue' | 'navy';
  iconStyle: string;
}

export default function CrmDashboardPage() {
  const { user, loading, hasPermission, isSuperAdmin } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [financeExtra, setFinanceExtra] = useState<FinanceExtraSummary | null>(null);
  const [enquiries, setEnquiries] = useState<EnquirySummaryRow[]>([]);
  const [quotations, setQuotations] = useState<QuotationSummaryRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceSummaryRow[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianSummaryRow[]>([]);
  const [pendingTechRequests, setPendingTechRequests] = useState<number>(0);
  const [expiringAmcs, setExpiringAmcs] = useState<AmcExpiringRow[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [showOverviewKpis, setShowOverviewKpis] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(window.navigator.onLine);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const canDashboard = hasPermission('dashboard.read');
  const canEnquiries = hasPermission('enquiries.read');
  const canQuotations = hasPermission('quotations.read');
  const canFinance = hasPermission('finance.read');
  const canProjects = hasPermission('projects.read');

  useEffect(() => {
    if (loading || !user || !canDashboard) return;
    let active = true;
    setLoadingData(true);
    setError(null);

    apiFetch<DashboardSummary>('/dashboard/summary')
      .then((res) => {
        if (active) {
          setSummary(res);
          setLastSyncedAt(
            new Date().toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          );
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load dashboard',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });

    return () => {
      active = false;
    };
  }, [loading, user, canDashboard]);

  const latestMonthInvoiced = useMemo(() => {
    const list = summary?.monthlyAnalytics;
    if (!list || list.length === 0) return null;
    return list[list.length - 1]?.invoiced ?? 0;
  }, [summary]);

  const pipelineData = useMemo<{
    stages: PipelineStage[];
    totalValue: number;
    successRate: number;
  }>(() => {
    const defs: Array<{ key: QuotationStatus; label: string; colorClass: string }> = [
      { key: QuotationStatus.DRAFT, label: 'Draft', colorClass: 'bg-slate-400' },
      { key: QuotationStatus.SENT, label: 'Sent', colorClass: 'bg-lcw-blue' },
      { key: QuotationStatus.VIEWED, label: 'Viewed', colorClass: 'bg-lcw-orange' },
      { key: QuotationStatus.ACCEPTED, label: 'Accepted', colorClass: 'bg-lcw-success' },
      { key: QuotationStatus.REJECTED, label: 'Rejected / Closed', colorClass: 'bg-lcw-error' },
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
    const decided = quotations.filter(
      (q) =>
        q.status === QuotationStatus.ACCEPTED ||
        q.status === QuotationStatus.REJECTED,
    );
    const accepted = quotations.filter(
      (q) => q.status === QuotationStatus.ACCEPTED,
    ).length;
    const successRate =
      decided.length > 0 ? Math.round((accepted / decided.length) * 100) : 0;
    return { stages, totalValue, successRate };
  }, [quotations]);

  const leadFunnelData = useMemo<{
    stages: FunnelStage[];
    totalLeads: number;
    convertedCount: number;
    conversionRate: number;
  }>(() => {
    const defs: Array<{ key: LeadStatus; label: string; barClass: string }> = [
      { key: LeadStatus.NEW, label: 'New Enquiries', barClass: 'bg-lcw-blue' },
      { key: LeadStatus.CONTACTED, label: 'Qualified / Contacted', barClass: 'bg-sky-500' },
      { key: LeadStatus.SITE_SURVEY, label: 'Site Survey', barClass: 'bg-lcw-orange' },
      { key: LeadStatus.QUOTED, label: 'Quoted', barClass: 'bg-amber-500' },
      { key: LeadStatus.CONVERTED, label: 'Converted', barClass: 'bg-lcw-success' },
      { key: LeadStatus.LOST, label: 'Lost', barClass: 'bg-rose-400' },
    ];
    const stages = defs.map((d) => ({
      key: d.key,
      label: d.label,
      count: enquiries.filter((e) => e.leadStatus === d.key).length,
      barClass: d.barClass,
    }));
    const convertedCount = enquiries.filter(
      (e) =>
        e.leadStatus === LeadStatus.CONVERTED ||
        e.leadStatus === LeadStatus.WON,
    ).length;
    const totalLeads = enquiries.length;
    const conversionRate =
      totalLeads > 0 ? Math.round((convertedCount / totalLeads) * 100) : 0;
    return { stages, totalLeads, convertedCount, conversionRate };
  }, [enquiries]);

  const technicianBreakdown = useMemo(() => {
    const verifiedActive = technicians.filter(
      (t) => t.isActive && t.verificationStatus === VerificationStatus.VERIFIED,
    ).length;
    const pendingKyc = technicians.filter(
      (t) => t.verificationStatus === VerificationStatus.PENDING,
    ).length;
    return { total: technicians.length, verifiedActive, pendingKyc };
  }, [technicians]);

  const priorityTasks = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      subtitle: string;
      status: string;
      dateLabel: string;
      href: string;
    }> = [];

    for (const job of summary?.todaysServiceJobs || []) {
      items.push({
        id: `job-${job._id}`,
        title: `${job.jobCode} — ${job.title}`,
        subtitle: job.siteId?.siteName || job.projectId?.title || 'Field job',
        status: job.status,
        dateLabel: job.scheduledDate
          ? new Date(job.scheduledDate).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })
          : 'Active',
        href: '/jobs',
      });
    }

    for (const enq of enquiries) {
      for (const f of enq.followUps || []) {
        if (f.nextFollowUpAt) {
          items.push({
            id: `enq-${enq._id}-${f.createdAt}`,
            title: `Follow-up: ${enq.customerName} (${enq.enquiryCode})`,
            subtitle: f.note || enq.location,
            status: enq.leadStatus,
            dateLabel: new Date(f.nextFollowUpAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            }),
            href: '/enquiries',
          });
        }
      }
    }

    for (const amc of expiringAmcs) {
      items.push({
        id: `amc-${amc._id}`,
        title: `AMC Renewal: ${amc.contractCode} — ${amc.title}`,
        subtitle: amc.customerId?.name || 'AMC Contract',
        status: 'DUE_SOON',
        dateLabel: new Date(amc.nextServiceDate || amc.endDate).toLocaleDateString(
          'en-IN',
          { day: 'numeric', month: 'short' },
        ),
        href: '/amc',
      });
    }

    return items.slice(0, 6);
  }, [summary, enquiries, expiringAmcs]);

  const alerts = useMemo(() => {
    const list: Array<{ label: string; href: string; tone: 'error' | 'warning' }> = [];
    const newLeadsWaiting = enquiries.filter(
      (e) => e.leadStatus === LeadStatus.NEW,
    ).length;
    if (newLeadsWaiting > 0) {
      list.push({
        label: `${newLeadsWaiting} new lead(s) awaiting initial follow-up`,
        href: '/enquiries',
        tone: 'warning',
      });
    }
    const awaitingQuotes = quotations.filter(
      (q) =>
        q.status === QuotationStatus.DRAFT ||
        q.status === QuotationStatus.SENT ||
        q.status === QuotationStatus.VIEWED,
    ).length;
    if (awaitingQuotes > 0) {
      list.push({
        label: `${awaitingQuotes} quotation(s) awaiting review or customer approval`,
        href: '/quotations',
        tone: 'warning',
      });
    }
    if ((financeExtra?.overdueInvoicesCount || 0) > 0) {
      list.push({
        label: `${financeExtra?.overdueInvoicesCount} overdue invoice(s) need collection follow-up`,
        href: '/finance?tab=invoices',
        tone: 'error',
      });
    }
    if ((summary?.amcRenewalsCount || expiringAmcs.length) > 0) {
      list.push({
        label: `${summary?.amcRenewalsCount || expiringAmcs.length} AMC contract(s) due or expiring within 30 days`,
        href: '/amc',
        tone: 'warning',
      });
    }
    const totalPendingTechApprovals =
      pendingTechRequests + technicianBreakdown.pendingKyc;
    if (totalPendingTechApprovals > 0) {
      list.push({
        label: `${totalPendingTechApprovals} technician onboarding/KYC approval(s) pending`,
        href: '/technicians',
        tone: 'warning',
      });
    }
    if ((summary?.pendingMaterialRequests || 0) > 0) {
      list.push({
        label: `${summary?.pendingMaterialRequests} material request(s) awaiting dispatch approval`,
        href: '/materials',
        tone: 'warning',
      });
    }
    return list;
  }, [
    enquiries,
    quotations,
    financeExtra,
    summary,
    expiringAmcs.length,
    pendingTechRequests,
    technicianBreakdown.pendingKyc,
  ]);

  const quickActions: Array<{
    label: string;
    href: string;
    icon: CrmIconName;
    permission: string;
  }> = [
    { label: 'Add Lead', href: '/enquiries?new=1', icon: 'leads', permission: 'enquiries.write' },
    { label: 'New Quotation', href: '/quotations?new=1', icon: 'quotations', permission: 'quotations.write' },
    { label: 'Create Invoice', href: '/finance?tab=invoices&new=1', icon: 'invoices', permission: 'finance.write' },
    { label: 'Service Job', href: '/jobs?new=1', icon: 'services', permission: 'jobs.write' },
    { label: 'AMC Contracts', href: '/amc', icon: 'amc', permission: 'projects.read' },
    { label: 'Add Customer', href: '/customers?new=1', icon: 'customers', permission: 'customers.write' },
  ];

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const userInitials = useMemo(() => {
    const parts = (user?.fullName || 'LCW').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'LC';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [user?.fullName]);

  const employeeCode = user?.id ? `LCW-${user.id.slice(-6).toUpperCase()}` : 'LCW-STAFF';

  const moduleTiles: ModuleTileItem[] = useMemo(
    () => [
      {
        key: 'overview',
        label: 'Overview',
        icon: 'dashboard',
        onClick: () => setShowOverviewKpis((v) => !v),
        permission: 'dashboard.read',
        iconStyle: 'bg-blue-100 text-lcw-blue',
      },
      {
        key: 'leads',
        label: 'Leads & Enquiries',
        icon: 'leads',
        href: '/enquiries',
        permission: 'enquiries.read',
        badgeCount: summary?.newEnquiries || undefined,
        badgeTone: 'alert',
        iconStyle: 'bg-blue-50 text-lcw-blue',
      },
      {
        key: 'customers',
        label: 'Customers',
        icon: 'customers',
        href: '/customers',
        permission: 'customers.read',
        badgeCount: summary?.totalCustomers || undefined,
        badgeTone: 'navy',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      {
        key: 'quotations',
        label: 'Quotations',
        icon: 'quotations',
        href: '/quotations',
        permission: 'quotations.read',
        badgeCount: summary?.pendingQuotations || undefined,
        badgeTone: 'blue',
        iconStyle: 'bg-blue-50 text-lcw-blue',
      },
      {
        key: 'agreements',
        label: 'Agreements',
        icon: 'agreements',
        href: '/agreements',
        permission: 'projects.read',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      {
        key: 'projects',
        label: 'Projects & Ops',
        icon: 'projects',
        href: '/projects',
        permission: 'projects.read',
        badgeCount: summary?.activeProjects || undefined,
        badgeTone: 'blue',
        iconStyle: 'bg-blue-100 text-lcw-blue',
      },
      {
        key: 'invoices',
        label: 'Invoices',
        icon: 'invoices',
        href: '/finance?tab=invoices',
        permission: 'finance.read',
        badgeCount: financeExtra?.overdueInvoicesCount || undefined,
        badgeTone: 'alert',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      {
        key: 'payments',
        label: 'Payments',
        icon: 'finance',
        href: '/finance?tab=payments',
        permission: 'finance.read',
        badgeCount: invoices.filter((inv) => inv.balanceDue > 0).length || undefined,
        badgeTone: 'blue',
        iconStyle: 'bg-emerald-50 text-emerald-700',
      },
      {
        key: 'technicians',
        label: 'Technicians',
        icon: 'technicians',
        href: '/technicians',
        permission: 'technicians.read',
        badgeCount:
          pendingTechRequests + technicianBreakdown.pendingKyc > 0
            ? pendingTechRequests + technicianBreakdown.pendingKyc
            : summary?.activeTechnicians || undefined,
        badgeTone:
          pendingTechRequests + technicianBreakdown.pendingKyc > 0
            ? 'alert'
            : 'navy',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      {
        key: 'jobs',
        label: 'Service Jobs',
        icon: 'services',
        href: '/jobs',
        permission: 'jobs.read',
        badgeCount: summary?.todaysServiceJobsCount ?? summary?.assignedJobs ?? undefined,
        badgeTone: 'blue',
        iconStyle: 'bg-blue-50 text-lcw-blue',
      },
      {
        key: 'materials',
        label: 'Inventory & Parts',
        icon: 'inventory',
        href: '/materials',
        permission: 'materials.read',
        badgeCount: summary?.pendingMaterialRequests || undefined,
        badgeTone: 'alert',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      {
        key: 'expenses',
        label: 'Expenses',
        icon: 'expenses',
        href: '/finance?tab=expenses',
        permission: 'finance.read',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      {
        key: 'amc',
        label: 'AMC & Warranty',
        icon: 'amc',
        href: '/amc',
        permission: 'projects.read',
        badgeCount: summary?.amcRenewalsCount ?? (expiringAmcs.length || undefined),
        badgeTone: 'alert',
        iconStyle: 'bg-blue-50 text-lcw-blue',
      },
      {
        key: 'employees',
        label: 'Employees',
        icon: 'employees',
        href: '/employees',
        permission: 'employees.read',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      {
        key: 'reports',
        label: 'Reports',
        icon: 'reports',
        href: '/reports',
        permission: 'reports.read',
        iconStyle: 'bg-blue-50 text-lcw-blue',
      },
      {
        key: 'settings',
        label: 'Settings',
        icon: 'settings',
        href: '/settings/payment',
        permission: 'settings.payment.manage',
        iconStyle: 'bg-slate-100 text-lcw-navy',
      },
      ...(isSuperAdmin
        ? [
            {
              key: 'cms',
              label: 'Website CMS',
              icon: 'cms' as CrmIconName,
              href: '/cms',
              permission: 'cms.read',
              superAdminOnly: true,
              iconStyle: 'bg-blue-100 text-lcw-navy',
            },
          ]
        : []),
    ],
    [
      summary,
      financeExtra,
      invoices,
      pendingTechRequests,
      technicianBreakdown.pendingKyc,
      isSuperAdmin,
    ],
  );

  const visibleTiles = moduleTiles.filter(
    (tile) =>
      (!tile.superAdminOnly || isSuperAdmin) &&
      (!tile.permission || hasPermission(tile.permission)),
  );

  return (
    <CrmShell title="Operations Dashboard" hidePageHeader>
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {loadingData && !summary ? (
        <div className="space-y-6">
          <LCWPageLoader size="md" message="Loading live operations data..." />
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
          description="Use the left sidebar, mobile navigation, or Global Search (Ctrl+K) to access your assigned CRM modules."
        />
      ) : (
        <div className="space-y-5">
          {/* 3 Primary LCW Business Departments */}
          <section
            aria-label="LCW Business Departments"
            className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-lcw-blue" />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-lcw-navy sm:text-sm">
                  LCW Business Departments
                </h2>
              </div>
              <Link
                href="/workspaces"
                className="text-xs font-bold text-lcw-blue hover:underline"
              >
                All Workspaces →
              </Link>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {(
                [
                  {
                    id: DepartmentWorkspace.ELEVATORS,
                    title: '1. Lift Department',
                    badge: 'LIFTS & ELEVATORS',
                    subtitle:
                      'Passenger, Goods, Home, Hospital & Capsule Elevators — Quotations, WCA Contracts, Projects, AMC & Service.',
                    href: '/workspaces/elevators',
                    icon: 'projects' as CrmIconName,
                    quoteHref: '/quotations?new=1&division=LIFTS_ELEVATORS',
                    agreementHref: '/documents?new=1&template=AGREEMENT&division=LIFTS_ELEVATORS',
                  },
                  {
                    id: DepartmentWorkspace.CCTV_SECURITY,
                    title: '2. CCTV & Security Systems',
                    badge: 'CCTV & SURVEILLANCE',
                    subtitle:
                      'IP/HD Cameras, NVR/DVR, Networking, Access Control — Separate Quotations, WCA Agreements, Projects & AMC.',
                    href: '/workspaces/cctv',
                    icon: 'sites' as CrmIconName,
                    quoteHref: '/quotations?new=1&division=CCTV_SECURITY',
                    agreementHref: '/documents?new=1&template=AGREEMENT&division=CCTV_SECURITY',
                  },
                  {
                    id: DepartmentWorkspace.ELECTRICAL,
                    title: '3. Electrical Services',
                    badge: 'ELECTRICAL ENGINEERING',
                    subtitle:
                      'Wiring, DB/MDP/LT Panels, Earthing, Testing & Maintenance — Separate Quotations, WCA Agreements & Jobs.',
                    href: '/workspaces/electrical',
                    icon: 'services' as CrmIconName,
                    quoteHref: '/quotations?new=1&division=ELECTRICAL',
                    agreementHref: '/documents?new=1&template=AGREEMENT&division=ELECTRICAL',
                  },
                ] as const
              )
                .filter((dept) =>
                  user ? resolveUserDepartmentWorkspaces(user).includes(dept.id) : false,
                )
                .map((dept) => (
                  <div
                    key={dept.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-lcw-blue hover:bg-blue-50/20"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="rounded-md bg-lcw-navy px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white">
                          {dept.badge}
                        </span>
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-lcw-blue/10 text-lcw-blue">
                          <CrmIcon name={dept.icon} className="h-4 w-4" />
                        </div>
                      </div>
                      <h3 className="mt-2.5 text-base font-extrabold text-lcw-navy">
                        {dept.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {dept.subtitle}
                      </p>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link
                        href={dept.href}
                        className="inline-flex flex-1 items-center justify-center rounded-xl bg-lcw-navy px-3 py-2 text-xs font-bold text-white transition hover:bg-lcw-blue"
                      >
                        Open Department →
                      </Link>
                      <Link
                        href={dept.quoteHref}
                        className="rounded-xl border border-lcw-blue bg-white px-2.5 py-2 text-[11px] font-bold text-lcw-blue transition hover:bg-lcw-blue hover:text-white"
                      >
                        + Quote
                      </Link>
                      <Link
                        href={dept.agreementHref}
                        className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-bold text-lcw-navy transition hover:border-lcw-blue"
                      >
                        + Agreement
                      </Link>
                    </div>
                  </div>
                ))}
            </div>
          </section>

          {/* Screenshot-Reference Navy Hero Band + Floating Welcome User Card */}
          <section className="relative">
            <div className="rounded-2xl bg-lcw-navy px-4 pb-12 pt-4 text-white shadow-sm sm:rounded-3xl sm:px-6 sm:pb-14 sm:pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <BrandLogo tone="dark" compact />
                  <span className="hidden rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-200 sm:inline-block">
                    Enterprise CRM
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {loadingData && (
                    <LCWSyncLoader
                      backgroundMode="navy"
                      message="Syncing..."
                    />
                  )}
                  {isSuperAdmin && (
                    <Link
                      href="/cms"
                      className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
                    >
                      Website CMS &rarr;
                    </Link>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-[11px] font-bold text-slate-100">
                    <CrmIcon name="calendar" className="h-3.5 w-3.5 text-blue-300" />
                    {todayFormatted}
                  </span>
                </div>
              </div>
            </div>

            {/* Overlapping Clean White User Profile Card */}
            <div className="mx-1 -mt-8 rounded-2xl border border-slate-200/90 bg-lcw-white p-4 shadow-[0_6px_20px_rgba(7,26,50,0.06)] sm:mx-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-lcw-blue bg-blue-50 text-base font-extrabold text-lcw-navy sm:h-14 sm:w-14 sm:text-lg">
                    {userInitials}
                  </div>
                  <div className="min-w-0">
                    <h1 className="truncate text-lg font-extrabold tracking-tight text-lcw-navy sm:text-xl">
                      {formatGreeting()}, {user?.fullName || 'Team Member'}
                    </h1>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-lcw-blue">
                        {user?.role.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        ID: {employeeCode} &bull; {user?.department || 'Operations'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* System / API / Sync Status Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-semibold ${
              isOnline && !error
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  isOnline && !error ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>
                {isOnline && !error
                  ? 'Online Mode • Real-time API Connected'
                  : 'Connection Warning • Check Network or API'}
              </span>
              {lastSyncedAt && (
                <span className="hidden text-[11px] opacity-75 sm:inline">
                  &bull; Last sync {lastSyncedAt}
                </span>
              )}
            </div>
            <span
              className={`rounded-lg border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                isOnline && !error
                  ? 'border-emerald-300 bg-white text-emerald-700'
                  : 'border-amber-300 bg-white text-amber-700'
              }`}
            >
              {isOnline && !error ? 'SYNCED' : 'RETRY'}
            </span>
          </div>

          {/* Quick Actions Bar + Enterprise CRM Application Launcher */}
          <section aria-label="CRM Quick Actions and Applications" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-lcw-white px-4 py-3 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-lcw-blue" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-lcw-navy">
                  Quick Actions
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {quickActions
                  .filter((qa) => hasPermission(qa.permission))
                  .map((qa) => (
                    <Link
                      key={qa.href}
                      href={qa.href}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F5F6F8] px-3 py-1.5 text-xs font-bold text-lcw-navy transition-colors hover:border-lcw-blue hover:bg-blue-50 hover:text-lcw-blue"
                    >
                      <CrmIcon name={qa.icon} className="h-3.5 w-3.5 text-lcw-blue" />
                      <span>{qa.label}</span>
                    </Link>
                  ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
              {visibleTiles.map((tile) => {
                const badgeClass =
                  tile.badgeTone === 'alert'
                    ? 'bg-rose-600 text-white'
                    : tile.badgeTone === 'navy'
                      ? 'bg-lcw-navy text-white'
                      : 'bg-lcw-blue text-white';

                const inner = (
                  <div className="relative flex h-full min-h-[104px] flex-col items-center justify-center rounded-2xl border border-slate-200/90 bg-lcw-white p-3 text-center shadow-[0_2px_8px_rgba(7,26,50,0.04)] transition-colors hover:border-lcw-blue hover:bg-blue-50/20 sm:min-h-[116px] sm:p-4">
                    {typeof tile.badgeCount === 'number' && tile.badgeCount > 0 && (
                      <span
                        className={`absolute right-2 top-2 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold ${badgeClass}`}
                      >
                        {tile.badgeCount > 99 ? '99+' : tile.badgeCount}
                      </span>
                    )}
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl sm:h-11 sm:w-11 ${tile.iconStyle}`}
                    >
                      <CrmIcon name={tile.icon} className="h-5 w-5" />
                    </div>
                    <span className="mt-2 line-clamp-2 text-[11px] font-bold leading-tight text-lcw-navy sm:text-xs">
                      {tile.label}
                    </span>
                  </div>
                );

                if (tile.onClick) {
                  return (
                    <button
                      key={tile.key}
                      type="button"
                      onClick={tile.onClick}
                      className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue"
                    >
                      {inner}
                    </button>
                  );
                }

                return (
                  <Link
                    key={tile.key}
                    href={tile.href || '/'}
                    className="block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue"
                  >
                    {inner}
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Important Action Alerts */}
          {alerts.length > 0 && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {alerts.map((al, i) => (
                <Link
                  key={i}
                  href={al.href}
                  className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                    al.tone === 'error'
                      ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                      : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <CrmIcon name="alert" className="h-4 w-4 shrink-0" />
                  <span className="truncate">{al.label}</span>
                </Link>
              ))}
            </div>
          )}

          {/* 8 Live Business KPI Cards */}
          {showOverviewKpis && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="New Enquiries"
                value={summary ? summary.newEnquiries : 0}
                hint={`${summary?.totalEnquiries ?? 0} total leads recorded`}
                icon="leads"
                accent="blue"
                href="/enquiries"
              />
              <StatCard
                label="Active Projects"
                value={summary ? summary.activeProjects : 0}
                hint={`${summary?.totalProjects ?? 0} projects across ${summary?.totalSites ?? 0} sites`}
                icon="projects"
                accent="navy"
                href="/projects"
              />
              <StatCard
                label="Pending Quotations"
                value={summary?.pendingQuotations ?? 0}
                hint="Draft, sent & viewed proposals"
                icon="quotations"
                accent="blue"
                href="/quotations"
              />
              <StatCard
                label="Outstanding Payments"
                value={`Rs. ${Number(summary?.outstandingBalance ?? 0).toLocaleString('en-IN')}`}
                hint={
                  financeExtra?.overdueInvoicesCount
                    ? `${financeExtra.overdueInvoicesCount} overdue invoice(s)`
                    : 'Across issued invoices'
                }
                icon="invoices"
                accent="navy"
                href="/finance?tab=invoices"
              />
              <StatCard
                label="Today's Service Jobs"
                value={summary?.todaysServiceJobsCount ?? summary?.assignedJobs ?? 0}
                hint={`${summary?.completedJobs ?? 0} completed jobs total`}
                icon="services"
                accent="blue"
                href="/jobs"
              />
              <StatCard
                label="Active Technicians"
                value={summary ? summary.activeTechnicians : 0}
                hint={`${technicianBreakdown.verifiedActive} KYC verified`}
                icon="technicians"
                accent="emerald"
                href="/technicians"
              />
              <StatCard
                label="AMC Renewals"
                value={summary?.amcRenewalsCount ?? expiringAmcs.length}
                hint="Contracts expiring or due in 30 days"
                icon="amc"
                accent="navy"
                href="/amc"
              />
              <StatCard
                label="Monthly Revenue"
                value={`Rs. ${Number(latestMonthInvoiced ?? summary?.totalInvoiced ?? 0).toLocaleString('en-IN')}`}
                hint={`Total collected: Rs. ${Number(summary?.totalCollected ?? 0).toLocaleString('en-IN')}`}
                icon="finance"
                accent="emerald"
                href="/finance?tab=payments"
              />
            </div>
          )}

          {/* Row 2: Business Performance + Priorities + Sales Pipeline */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="space-y-4 xl:col-span-5">
              {canFinance && summary ? (
                <>
                  <MonthlyRevenueChart data={summary.monthlyAnalytics || []} />
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Lead Conversion Rate
                      </p>
                      <p className="mt-1 text-xl font-extrabold text-lcw-navy">
                        {leadFunnelData.conversionRate}%
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {leadFunnelData.convertedCount} of {leadFunnelData.totalLeads} leads converted
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Quotation Success Rate
                      </p>
                      <p className="mt-1 text-xl font-extrabold text-lcw-success">
                        {pipelineData.successRate}%
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Accepted vs closed proposals
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <EmptyState
                  icon="finance"
                  title="Business Performance"
                  description="Revenue analytics display for roles with Finance read access."
                />
              )}
            </div>

            {/* Today's Priority Tasks */}
            <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-sm xl:col-span-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
                    Today&apos;s Priorities ({priorityTasks.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Open service jobs, lead follow-ups &amp; AMC visits
                  </p>
                </div>
                <Link
                  href="/jobs"
                  className="text-xs font-semibold text-lcw-blue hover:underline"
                >
                  View all &rarr;
                </Link>
              </div>
              {priorityTasks.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No open service tasks, scheduled follow-ups, or AMC visits pending right now.
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {priorityTasks.map((task) => (
                    <li key={task.id} className="py-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={task.href}
                            className="block truncate font-bold text-lcw-navy hover:text-lcw-blue"
                          >
                            {task.title}
                          </Link>
                          <p className="truncate text-[11px] text-slate-500">
                            {task.subtitle}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <StatusBadge status={task.status} />
                          <span className="text-[10px] font-semibold text-slate-400">
                            {task.dateLabel}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Sales Pipeline Snapshot */}
            <div className="space-y-4 xl:col-span-3">
              {canQuotations ? (
                <SalesPipelineCard
                  stages={pipelineData.stages}
                  totalValue={pipelineData.totalValue}
                />
              ) : canEnquiries ? (
                <LeadConversionChart
                  stages={leadFunnelData.stages}
                  totalLeads={leadFunnelData.totalLeads}
                  convertedCount={leadFunnelData.convertedCount}
                />
              ) : (
                <EmptyState
                  icon="quotations"
                  title="Sales Pipeline"
                  description="Pipeline metrics require Quotation or Enquiry read permission."
                />
              )}
            </div>
          </div>

          {/* Row 3: Active Projects Table + Recent Activity + Quick Actions */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Active Projects Progress Table */}
            <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-sm xl:col-span-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
                    Active Projects ({summary?.activeProjects ?? 0})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Milestone progress &amp; scheduled delivery
                  </p>
                </div>
                {canProjects && (
                  <Link
                    href="/projects"
                    className="text-xs font-semibold text-lcw-blue hover:underline"
                  >
                    View all &rarr;
                  </Link>
                )}
              </div>

              {(summary?.activeProjectsList || []).length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No active or planned projects yet. Create or convert a project from Quotations/Agreements.
                </div>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="mt-3 space-y-2.5 md:hidden">
                    {(summary?.activeProjectsList || []).map((proj) => (
                      <Link
                        key={proj._id}
                        href="/projects"
                        className="block rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 transition-colors hover:border-lcw-blue hover:bg-lcw-light/30"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <img
                              src={getDivisionThumb(proj.division)}
                              alt={proj.division}
                              loading="lazy"
                              className="h-9 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-lcw-navy">
                                {proj.title}
                              </p>
                              <p className="truncate text-[11px] text-slate-500">
                                {proj.projectCode} &bull;{' '}
                                {proj.customerId?.companyName ||
                                  proj.customerId?.name ||
                                  proj.division.replace(/_/g, ' ')}
                              </p>
                            </div>
                          </div>
                          <StatusBadge status={proj.status} />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-3">
                          <div className="flex-1">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                              <div
                                style={{ width: `${proj.progressPercent}%` }}
                                className="h-full rounded-full bg-lcw-blue"
                              />
                            </div>
                          </div>
                          <span className="text-[11px] font-bold text-lcw-navy">
                            {proj.progressPercent}%
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {proj.targetEndDate
                              ? new Date(proj.targetEndDate).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                })
                              : '—'}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="mt-3 hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="py-2 pr-3">Project / Customer</th>
                          <th className="py-2 pr-3">Progress</th>
                          <th className="py-2 pr-3">Due</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(summary?.activeProjectsList || []).map((proj) => (
                          <tr key={proj._id} className="hover:bg-lcw-bg/50">
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-2.5">
                                <img
                                  src={getDivisionThumb(proj.division)}
                                  alt={proj.division}
                                  loading="lazy"
                                  className="h-9 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                                />
                                <div className="min-w-0">
                                  <Link
                                    href="/projects"
                                    className="block truncate font-bold text-lcw-navy hover:text-lcw-blue"
                                  >
                                    {proj.title}
                                  </Link>
                                  <p className="truncate text-[11px] text-slate-500">
                                    {proj.projectCode} &bull;{' '}
                                    {proj.customerId?.companyName ||
                                      proj.customerId?.name ||
                                      proj.division.replace(/_/g, ' ')}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="w-24">
                                <span className="font-bold text-lcw-navy">
                                  {proj.progressPercent}%
                                </span>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    style={{ width: `${proj.progressPercent}%` }}
                                    className="h-full rounded-full bg-lcw-blue"
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap text-[11px] text-slate-500">
                              {proj.targetEndDate
                                ? new Date(proj.targetEndDate).toLocaleDateString('en-IN', {
                                    day: '2-digit',
                                    month: 'short',
                                  })
                                : '—'}
                            </td>
                            <td className="py-2.5">
                              <StatusBadge status={proj.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            {/* Recent Activity Timeline */}
            <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-sm xl:col-span-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
                    Recent Activity
                  </h2>
                  <p className="text-xs text-slate-500">
                    Latest verified audit events
                  </p>
                </div>
                {hasPermission('audit.read') && (
                  <Link
                    href="/audit-logs"
                    className="text-xs font-semibold text-lcw-blue hover:underline"
                  >
                    Audit Logs &rarr;
                  </Link>
                )}
              </div>
              {summary && Array.isArray(summary.recentActivities) && summary.recentActivities.length > 0 ? (
                <ul className="mt-3 divide-y divide-slate-100">
                  {summary.recentActivities.slice(0, 6).map((act) => (
                    <li key={act._id} className="py-2.5 text-xs">
                      <p className="font-semibold text-lcw-navy">
                        {act.action.replace(/_/g, ' ')}{' '}
                        <span className="font-normal text-slate-500">
                          &bull; {act.entityType}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {act.actorUserId?.fullName || 'System'} &bull;{' '}
                        {new Date(act.createdAt).toLocaleString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="py-8 text-center text-xs text-slate-500">
                  No recent activity logged yet.
                </div>
              )}
            </section>

            {/* Quick Actions Grid */}
            <section className="rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-sm xl:col-span-3">
              <h2 className="text-sm font-bold text-lcw-navy sm:text-base">
                Quick Actions
              </h2>
              <p className="text-xs text-slate-500">
                Common CRM &amp; workflow tasks
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {quickActions
                  .filter((qa) => hasPermission(qa.permission))
                  .map((qa) => (
                    <Link
                      key={qa.href}
                      href={qa.href}
                      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200/90 bg-lcw-bg/60 p-3.5 text-center text-xs font-bold text-lcw-navy transition-all hover:border-lcw-blue hover:bg-lcw-light hover:text-lcw-blue"
                    >
                      <CrmIcon name={qa.icon} className="h-5 w-5 text-lcw-blue" />
                      <span>{qa.label}</span>
                    </Link>
                  ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </CrmShell>
  );
}

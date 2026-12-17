'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';
import { canAccessCrmNavItem } from '../modules/rbac';
import { LCW_BRAND } from '@lcw/shared';
import { BrandLogo } from './BrandLogo';
import { BrandWatermark } from './BrandWatermark';
import { CrmIcon, CrmIconName } from './CrmIcons';
import { SearchableModule } from './GlobalSearch';
import { LCWSplashLoader } from './loaders/LcwLoaders';
import { MobileBottomNav } from './MobileBottomNav';
import { SuperAdminOnlyGuard } from './SuperAdminOnlyGuard';
import { TopNavHeader } from './TopNavHeader';
import { PageHeader } from './ui/PageHeader';

interface NavGroupItem {
  href: string;
  label: string;
  icon: CrmIconName;
  permission?: string;
  superAdminOnly?: boolean;
}

interface NavGroup {
  title: string;
  items: NavGroupItem[];
}

const SIDEBAR_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [
      { href: '/', label: 'Business Dashboard', icon: 'dashboard', permission: 'dashboard.read' },
    ],
  },
  {
    title: 'Sales & Customers',
    items: [
      { href: '/enquiries', label: 'Leads & Enquiries', icon: 'leads', permission: 'enquiries.read' },
      { href: '/customers', label: 'Customers 360', icon: 'customers', permission: 'customers.read' },
      { href: '/quotations', label: 'Quotations', icon: 'quotations', permission: 'quotations.read' },
      { href: '/agreements', label: 'Agreements', icon: 'agreements', permission: 'projects.read' },
    ],
  },
  {
    title: 'Projects & Services',
    items: [
      { href: '/projects', label: 'Projects', icon: 'projects', permission: 'projects.read' },
      { href: '/sites', label: 'Sites', icon: 'sites', permission: 'sites.read' },
      { href: '/jobs', label: 'Service Requests', icon: 'services', permission: 'jobs.read' },
      { href: '/amc', label: 'AMC & Warranty', icon: 'amc', permission: 'projects.read' },
    ],
  },
  {
    title: 'Technicians',
    items: [
      { href: '/technicians', label: 'Technicians & Approvals', icon: 'technicians', permission: 'technicians.read' },
      { href: '/employees?tab=attendance', label: 'Attendance', icon: 'attendance', permission: 'employees.read' },
    ],
  },
  {
    title: 'Billing & Finance',
    items: [
      { href: '/finance?tab=invoices', label: 'Invoices & Billing', icon: 'invoices', permission: 'finance.read' },
      { href: '/finance?tab=payments', label: 'Payments & Receipts', icon: 'finance', permission: 'finance.read' },
      { href: '/finance?tab=expenses', label: 'Expenses', icon: 'expenses', permission: 'finance.read' },
      { href: '/finance?tab=gst', label: 'GST Reports', icon: 'gst', permission: 'finance.read' },
      { href: '/documents', label: 'Document Vault', icon: 'documents', permission: 'projects.read' },
    ],
  },
  {
    title: 'Inventory & Analytics',
    items: [
      { href: '/materials', label: 'Inventory & Stock', icon: 'inventory', permission: 'materials.read' },
      { href: '/reports', label: 'Reports & Analytics', icon: 'reports', permission: 'reports.read' },
      { href: '/notifications', label: 'Notifications', icon: 'notifications' },
    ],
  },
  {
    title: 'Website CMS (Super Admin)',
    items: [
      { href: '/cms', label: 'Website CMS', icon: 'cms', permission: 'cms.read', superAdminOnly: true },
      { href: '/portfolio', label: 'Portfolio Projects', icon: 'portfolio', permission: 'portfolio.read', superAdminOnly: true },
      { href: '/testimonials-cms', label: 'Testimonials & YouTube', icon: 'customers', permission: 'testimonials.read', superAdminOnly: true },
      { href: '/media-library', label: 'Media Library', icon: 'media', permission: 'media.read', superAdminOnly: true },
      { href: '/blog-cms', label: 'Blog CMS', icon: 'blog', permission: 'blog.read', superAdminOnly: true },
      { href: '/seo', label: 'SEO Manager', icon: 'seo', permission: 'seo.read', superAdminOnly: true },
    ],
  },
  {
    title: 'Administration',
    items: [
      { href: '/employees', label: 'Users & Permissions', icon: 'employees', permission: 'employees.read' },
      { href: '/audit-logs', label: 'Audit Logs', icon: 'audit', permission: 'audit.read' },
      { href: '/settings/integrations', label: 'Lead Integrations', icon: 'cms', permission: 'settings.payment.manage', superAdminOnly: true },
      { href: '/settings/payment', label: 'Company Settings', icon: 'settings', permission: 'settings.payment.manage' },
    ],
  },
];

const SIDEBAR_STORAGE_KEY = 'lcw_crm_sidebar_collapsed';

export function CrmShell({
  title,
  subtitle,
  actions,
  hidePageHeader = false,
  superAdminOnly = false,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  hidePageHeader?: boolean;
  superAdminOnly?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout, hasPermission, isSuperAdmin } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [newLeadsCount, setNewLeadsCount] = useState(0);
  const [openJobsCount, setOpenJobsCount] = useState(0);
  const [currentSearch, setCurrentSearch] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setCollapsed(localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1');
      setCurrentSearch(window.location.search);
    }
  }, [pathname]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  const [refreshingIndicators, setRefreshingIndicators] = useState(false);
  const [indicatorError, setIndicatorError] = useState(false);

  async function refreshIndicators() {
    if (loading || !user || refreshingIndicators) return;
    setRefreshingIndicators(true);
    setIndicatorError(false);
    try {
      const requests: Promise<void>[] = [
        apiFetch<{ unreadCount: number }>('/notifications?limit=1')
          .then((res) => setUnreadCount(res.unreadCount || 0)),
      ];
      if (hasPermission('dashboard.read')) {
        requests.push(
          apiFetch<{ newEnquiries?: number; assignedJobs?: number }>('/dashboard/summary')
            .then((res) => {
              setNewLeadsCount(res.newEnquiries || 0);
              setOpenJobsCount(res.assignedJobs || 0);
            }),
        );
      }
      const results = await Promise.allSettled(requests);
      setIndicatorError(results.some((result) => result.status === 'rejected'));
    } finally {
      setRefreshingIndicators(false);
    }
  }

  const visibleGroups = useMemo(() => {
    return SIDEBAR_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        canAccessCrmNavItem(user, item, hasPermission),
      ),
    })).filter((group) => group.items.length > 0);
  }, [user, hasPermission]);

  const searchableModules = useMemo<SearchableModule[]>(() => {
    return visibleGroups.flatMap((group) =>
      group.items.map((item) => ({
        href: item.href,
        label: item.label,
        group: group.title,
        icon: item.icon,
        permission: item.permission,
      })),
    );
  }, [visibleGroups]);

  if (loading || !user) {
    return (
      <LCWSplashLoader
        backgroundMode="light-grey"
        size="lg"
        message="Loading LIFTCRAFT WORKS CRM..."
      />
    );
  }

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      }
      return next;
    });
  }

  function isItemActive(href: string): boolean {
    if (href === '/') return pathname === '/';
    const [basePath, query] = href.split('?');
    if (!pathname.startsWith(basePath)) return false;
    const itemTab = query ? new URLSearchParams(query).get('tab') : null;
    const urlTab = new URLSearchParams(currentSearch).get('tab');

    if (basePath === '/finance') {
      if (itemTab === 'invoices') return !urlTab || urlTab === 'invoices';
      return urlTab === itemTab;
    }
    if (basePath === '/employees') {
      if (itemTab === 'attendance') return urlTab === 'attendance';
      return !urlTab || urlTab === 'staff' || urlTab === 'leaves';
    }
    if (!query) return true;
    return urlTab === itemTab;
  }

  function getItemBadge(href: string): { count: number; tone: 'orange' | 'blue' } | null {
    if (href === '/notifications' && unreadCount > 0) {
      return { count: unreadCount, tone: 'orange' };
    }
    if (href === '/enquiries' && newLeadsCount > 0) {
      return { count: newLeadsCount, tone: 'orange' };
    }
    if (href === '/jobs' && openJobsCount > 0) {
      return { count: openJobsCount, tone: 'orange' };
    }
    return null;
  }

  return (
    <div className="flex min-h-screen bg-lcw-bg text-lcw-text">
      {/* Mobile Drawer Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-lcw-navy/60 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Navy Collapsible Enterprise Sidebar */}
      <aside
        aria-label="Primary Sidebar Navigation"
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col bg-lcw-navy text-lcw-white transition-all duration-200 lg:sticky lg:top-0 lg:h-screen ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-64'
        } w-64 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div
          className={`flex h-16 shrink-0 items-center border-b border-white/10 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <Link
            href="/"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center overflow-hidden"
          >
            {collapsed ? (
              <BrandLogo symbolOnly compact />
            ) : (
              <BrandLogo tone="dark" compact />
            )}
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-lcw-white lg:hidden"
          >
            <CrmIcon name="close" className="h-4 w-4" />
          </button>
        </div>

        <nav
          className="flex-1 space-y-4 overflow-y-auto px-3 py-4"
          aria-label="CRM Modules"
        >
          {visibleGroups.map((group) => (
            <div key={group.title}>
              {!collapsed && (
                <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  {group.title}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isItemActive(item.href);
                  const badge = getItemBadge(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      onClick={() => setSidebarOpen(false)}
                      className={`group relative flex items-center rounded-xl py-2 text-[13px] font-semibold transition-colors ${
                        collapsed
                          ? 'justify-center px-2'
                          : 'justify-between px-3'
                      } ${
                        active
                          ? 'bg-lcw-blue text-lcw-white shadow-sm'
                          : 'text-slate-300 hover:bg-lcw-dark hover:text-lcw-white'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <CrmIcon
                          name={item.icon}
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? 'text-white'
                              : 'text-slate-400 group-hover:text-lcw-white'
                          }`}
                        />
                        {!collapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                      {!collapsed && badge && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-lcw-blue text-white'
                          }`}
                        >
                          {badge.count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {!collapsed && (
          <div className="border-t border-white/10 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-slate-300">
                LIFTCRAFT WORKS
              </p>
              <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sky-300">
                {isSuperAdmin ? 'Super Admin' : 'Staff'}
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              Elevators &bull; Security &bull; Electrical
            </p>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden bg-[#F5F6F8]">
        <TopNavHeader
          user={user}
          unreadCount={unreadCount}
          onUnreadChange={setUnreadCount}
          hasPermission={hasPermission}
          onLogout={logout}
          pageTitle={title}
          modules={searchableModules}
          onOpenMobileMenu={() => setSidebarOpen(true)}
          onToggleCollapse={toggleCollapsed}
          sidebarCollapsed={collapsed}
          onRefreshIndicators={refreshIndicators}
          refreshingIndicators={refreshingIndicators}
          indicatorError={indicatorError}
        />

        <main className="relative flex-1 overflow-x-hidden p-4 pb-24 sm:p-6 md:pb-6">
          <BrandWatermark
            variant="symbol"
            opacity={LCW_BRAND.WATERMARK_OPACITY.CRM_DASHBOARD}
            position="bottom-right"
            size="lg"
            className="print:opacity-[0.04]"
          />
          <div className="relative z-10">
            {superAdminOnly && !isSuperAdmin ? (
              <SuperAdminOnlyGuard moduleName={title} />
            ) : (
              <>
                {!hidePageHeader && (
                  <PageHeader title={title} subtitle={subtitle} actions={actions} />
                )}
                {children}
              </>
            )}
          </div>
        </main>

        <MobileBottomNav
          user={user}
          unreadCount={unreadCount}
          hasPermission={hasPermission}
          isSuperAdmin={isSuperAdmin}
          onLogout={logout}
        />
      </div>
    </div>
  );
}

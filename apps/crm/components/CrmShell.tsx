'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';
import { canAccessCrmNavItem, getFirstAllowedCrmRoute } from '../modules/rbac';
import { BrandLogo } from './BrandLogo';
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
      { href: '/seo', label: 'SEO Control Center', icon: 'seo', permission: 'seo.read', superAdminOnly: true },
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
  loadHeaderCounts = true,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  hidePageHeader?: boolean;
  superAdminOnly?: boolean;
  loadHeaderCounts?: boolean;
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
  const [refreshingCounts, setRefreshingCounts] = useState(false);
  const [countWarning, setCountWarning] = useState('');
  const countsInFlight = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setCollapsed(localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1');
      setCurrentSearch(window.location.search);
    }
  }, [pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const handleEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSidebarOpen(false); };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [sidebarOpen]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  async function refreshHeaderCounts() {
    if (!loadHeaderCounts || loading || !user || countsInFlight.current) return;
    countsInFlight.current = true;
    setRefreshingCounts(true);
    try {
      const tasks: Promise<unknown>[] = [
        apiFetch<{ unreadCount: number }>('/notifications?limit=1')
          .then((res) => setUnreadCount(res.unreadCount || 0)),
      ];
      if (hasPermission('dashboard.read') && pathname !== '/') {
        tasks.push(apiFetch<{ newEnquiries?: number; assignedJobs?: number }>('/dashboard/summary')
          .then((res) => {
            setNewLeadsCount(res.newEnquiries || 0);
            setOpenJobsCount(res.assignedJobs || 0);
          }));
      }
      const result = await Promise.allSettled(tasks);
      if (result.some(item => item.status === 'rejected')) setCountWarning('Some counters could not be refreshed.');
      else setCountWarning('');
    } finally {
      countsInFlight.current = false;
      setRefreshingCounts(false);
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
    if (pathname !== basePath && !pathname.startsWith(basePath + '/')) return false;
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
          className="fixed inset-0 z-30 bg-slate-900/35 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Collapsible workspace navigation */}
      <aside
        aria-label="Primary Sidebar Navigation"
        className={`fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col border-r border-slate-200 bg-white text-lcw-navy transition-[width,transform] duration-200 lg:sticky lg:top-0 lg:h-screen ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]'
        } w-[264px] max-w-[85vw] ${sidebarOpen ? 'visible translate-x-0' : 'invisible -translate-x-full lg:visible lg:translate-x-0'}`}
      >
        <div
          className={`flex h-16 shrink-0 items-center border-b border-slate-100 ${
            collapsed ? 'justify-between px-4 lg:justify-center lg:px-2' : 'justify-between px-4'
          }`}
        >
          <Link
            href={getFirstAllowedCrmRoute(user)}
            prefetch={false}
            onClick={() => setSidebarOpen(false)}
            className="flex items-center overflow-hidden"
          >
            <span className={collapsed ? 'lg:hidden' : ''}><BrandLogo compact /></span>
            {collapsed && <span className="hidden lg:inline-flex"><BrandLogo symbolOnly compact /></span>}
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-lcw-navy lg:hidden"
          >
            <CrmIcon name="close" className="h-4 w-4" />
          </button>
        </div>

        <nav
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
          aria-label="CRM Modules"
        >
          {visibleGroups.map((group) => (
            <div key={group.title}>
              <p className={`mb-1.5 px-2.5 text-[11px] font-medium text-slate-500 ${collapsed ? 'lg:hidden' : ''}`}>{group.title}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isItemActive(item.href);
                  const badge = getItemBadge(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={false}
                      aria-current={active ? 'page' : undefined}
                      aria-label={item.label}
                      title={collapsed ? item.label : undefined}
                      onClick={() => setSidebarOpen(false)}
                      className={`group relative flex items-center rounded-lg py-2.5 text-[13px] font-medium transition-colors ${
                        collapsed
                          ? 'justify-between px-2.5 lg:justify-center lg:px-2'
                          : 'justify-between px-2.5'
                      } ${
                        active
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-lcw-navy'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <CrmIcon
                          name={item.icon}
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? 'text-lcw-blue'
                              : 'text-slate-500 group-hover:text-lcw-navy'
                          }`}
                        />
                        <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                      </span>
                      {badge && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${collapsed ? 'lg:hidden' : ''} ${
                            active
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-slate-100 text-slate-700'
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

        <div className={`border-t border-slate-100 px-4 py-3 text-xs text-slate-500 ${collapsed ? 'lg:hidden' : ''}`}>LCW CRM</div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden bg-lcw-bg">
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
          onRefreshCounts={loadHeaderCounts ? refreshHeaderCounts : undefined}
          refreshingCounts={refreshingCounts}
        />

        <main className="relative flex-1 overflow-x-hidden p-4 pb-24 sm:p-6 lg:p-7 md:pb-6">
          <div className="mx-auto max-w-[1600px]">
            {countWarning && <p className="mb-3 text-xs text-amber-700" role="status">{countWarning}</p>}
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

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
    title: 'Dashboard',
    items: [
      { href: '/', label: 'Department Overview', icon: 'dashboard', permission: 'dashboard.read' },
      { href: '/workspaces', label: 'Department Workspaces (9)', icon: 'apps' },
    ],
  },
  {
    title: 'Sales',
    items: [
      { href: '/enquiries', label: 'Enquiries & Leads', icon: 'leads', permission: 'enquiries.read' },
      { href: '/customers', label: 'Customers 360', icon: 'customers', permission: 'customers.read' },
      { href: '/site-surveys', label: 'Site Surveys', icon: 'sites', permission: 'projects.read' },
      { href: '/quotations', label: 'Quotations', icon: 'quotations', permission: 'quotations.read' },
    ],
  },
  {
    title: 'Projects',
    items: [
      { href: '/agreements', label: 'Agreements', icon: 'agreements', permission: 'projects.read' },
      { href: '/work-orders', label: 'Work Orders', icon: 'documents', permission: 'projects.read' },
      { href: '/projects', label: 'Projects', icon: 'projects', permission: 'projects.read' },
      { href: '/sites', label: 'Sites & GPS', icon: 'sites', permission: 'sites.read' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { href: '/finance?tab=invoices', label: 'Invoices & Advances', icon: 'invoices', permission: 'finance.read' },
      { href: '/finance?tab=payments', label: 'Customer Receipts', icon: 'finance', permission: 'finance.read' },
      { href: '/finance?tab=tech_payments', label: 'Technician Payments', icon: 'finance', permission: 'finance.read' },
      { href: '/finance?tab=expenses', label: 'Expenses & Claims', icon: 'expenses', permission: 'finance.read' },
      { href: '/finance?tab=gst', label: 'GST & Statements', icon: 'gst', permission: 'finance.read' },
    ],
  },
  {
    title: 'Technicians',
    items: [
      { href: '/technicians', label: 'Registrations & Profiles', icon: 'technicians', permission: 'technicians.read' },
      { href: '/employees?tab=attendance', label: 'Attendance & Leaves', icon: 'attendance', permission: 'employees.read' },
    ],
  },
  {
    title: 'Inventory',
    items: [
      { href: '/materials?tab=catalog', label: 'Materials & Stock', icon: 'inventory', permission: 'materials.read' },
      { href: '/materials?tab=suppliers', label: 'Suppliers', icon: 'customers', permission: 'materials.read' },
      { href: '/materials?tab=pos', label: 'Purchases (PO & MRN)', icon: 'invoices', permission: 'materials.read' },
      { href: '/materials?tab=transfers', label: 'Returns & Transfers', icon: 'inventory', permission: 'materials.read' },
    ],
  },
  {
    title: 'Service',
    items: [
      { href: '/jobs', label: 'Service & Breakdown Jobs', icon: 'services', permission: 'jobs.read' },
      { href: '/amc', label: 'AMC & Warranty', icon: 'amc', permission: 'projects.read' },
    ],
  },
  {
    title: 'Documents',
    items: [
      { href: '/documents', label: 'Document Studio (46 Types)', icon: 'documents', permission: 'projects.read' },
    ],
  },
  {
    title: 'Reports',
    items: [
      { href: '/reports', label: '12-Report Suite & Exports', icon: 'reports', permission: 'reports.read' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { href: '/employees', label: 'Users & Permissions', icon: 'employees', permission: 'employees.read' },
      { href: '/settings/payment', label: 'Company Settings', icon: 'settings', permission: 'settings.payment.manage' },
      { href: '/settings/integrations', label: 'Lead Integrations', icon: 'cms', permission: 'settings.payment.manage', superAdminOnly: true },
      { href: '/audit-logs', label: 'Audit Logs', icon: 'audit', permission: 'audit.read' },
      { href: '/notifications', label: 'Notifications', icon: 'notifications' },
    ],
  },
  {
    title: 'Website CMS',
    items: [
      { href: '/cms', label: 'Content', icon: 'cms', permission: 'cms.read', superAdminOnly: true },
      { href: '/media-library', label: 'Images & Media', icon: 'media', permission: 'media.read', superAdminOnly: true },
      { href: '/portfolio', label: 'Portfolio Projects', icon: 'portfolio', permission: 'portfolio.read', superAdminOnly: true },
      { href: '/testimonials-cms', label: 'Testimonials', icon: 'customers', permission: 'testimonials.read', superAdminOnly: true },
      { href: '/blog-cms', label: 'Blog CMS', icon: 'blog', permission: 'blog.read', superAdminOnly: true },
      { href: '/seo', label: 'SEO Manager', icon: 'seo', permission: 'seo.read', superAdminOnly: true },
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

  // Strict Section 11 API optimization: do not fire /notifications or /dashboard/summary
  // background requests on every route navigation; users view notifications or dashboard directly.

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

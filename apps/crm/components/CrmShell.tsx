'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';
import { BrandLogo } from './BrandLogo';
import { CrmIcon, CrmIconName } from './CrmIcons';
import { SearchableModule } from './GlobalSearch';
import { TopNavHeader } from './TopNavHeader';
import { PageHeader } from './ui/PageHeader';

interface NavGroupItem {
  href: string;
  label: string;
  icon: CrmIconName;
  permission?: string;
}

interface NavGroup {
  title: string;
  items: NavGroupItem[];
}

const SIDEBAR_GROUPS: NavGroup[] = [
  {
    title: 'Main Menu',
    items: [
      { href: '/', label: 'Dashboard', icon: 'dashboard', permission: 'dashboard.read' },
      { href: '/enquiries', label: 'Leads', icon: 'leads', permission: 'enquiries.read' },
      { href: '/customers', label: 'Customers', icon: 'customers', permission: 'customers.read' },
      { href: '/quotations', label: 'Quotations', icon: 'quotations', permission: 'quotations.read' },
      { href: '/agreements', label: 'Agreements', icon: 'agreements', permission: 'projects.read' },
      { href: '/finance?tab=invoices', label: 'Invoices', icon: 'invoices', permission: 'finance.read' },
      { href: '/finance?tab=payments', label: 'Payments', icon: 'finance', permission: 'finance.read' },
      { href: '/documents', label: 'Documents', icon: 'documents', permission: 'projects.read' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { href: '/projects', label: 'Projects', icon: 'projects', permission: 'projects.read' },
      { href: '/sites', label: 'Sites', icon: 'sites', permission: 'sites.read' },
      { href: '/jobs', label: 'Service Requests', icon: 'services', permission: 'jobs.read' },
      { href: '/amc', label: 'Maintenance (AMC)', icon: 'amc', permission: 'projects.read' },
      { href: '/technicians', label: 'Technicians', icon: 'technicians', permission: 'technicians.read' },
      { href: '/materials', label: 'Inventory', icon: 'inventory', permission: 'materials.read' },
    ],
  },
  {
    title: 'Growth & Automation',
    items: [
      { href: '/reports', label: 'Reports & Analytics', icon: 'reports', permission: 'reports.read' },
      { href: '/notifications', label: 'Notifications', icon: 'notifications' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { href: '/employees', label: 'Users & Roles', icon: 'employees', permission: 'employees.read' },
      { href: '/audit-logs', label: 'Audit Logs', icon: 'audit', permission: 'audit.read' },
      { href: '/settings/payment', label: 'Settings', icon: 'settings', permission: 'settings.payment.manage' },
    ],
  },
];

const SIDEBAR_STORAGE_KEY = 'lcw_crm_sidebar_collapsed';

export function CrmShell({
  title,
  subtitle,
  actions,
  hidePageHeader = false,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  hidePageHeader?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout, hasPermission } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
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

  useEffect(() => {
    if (!user) return;
    apiFetch<{ unreadCount: number }>('/notifications?limit=1')
      .then((res) => setUnreadCount(res.unreadCount || 0))
      .catch(() => {});
  }, [user, pathname]);

  const visibleGroups = useMemo(() => {
    return SIDEBAR_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permission || hasPermission(item.permission),
      ),
    })).filter((group) => group.items.length > 0);
  }, [hasPermission]);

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
      <div className="flex min-h-screen items-center justify-center bg-lcw-bg text-sm font-semibold text-lcw-navy">
        Loading LIFTCRAFT WORKS CRM...
      </div>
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
    if (!query) return true;
    const itemTab = new URLSearchParams(query).get('tab');
    const urlTab = new URLSearchParams(currentSearch).get('tab');
    if (basePath === '/finance') {
      if (itemTab === 'invoices') {
        return !urlTab || urlTab === 'invoices';
      }
      return urlTab === itemTab;
    }
    return urlTab === itemTab;
  }

  return (
    <div className="flex min-h-screen bg-lcw-bg text-lcw-navy">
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
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lcw-white text-xs font-extrabold tracking-tight text-lcw-navy shadow-sm">
                LCW
              </span>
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
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
          aria-label="CRM Modules"
        >
          {visibleGroups.map((group) => (
            <div key={group.title}>
              {!collapsed && (
                <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  {group.title}
                </p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const active = isItemActive(item.href);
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
                          ? 'bg-lcw-dark text-lcw-white shadow-sm ring-1 ring-white/10'
                          : 'text-slate-300 hover:bg-lcw-dark/60 hover:text-lcw-white'
                      }`}
                    >
                      {active && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-lcw-orange" />
                      )}
                      <span className="flex min-w-0 items-center gap-2.5">
                        <CrmIcon
                          name={item.icon}
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? 'text-lcw-orange'
                              : 'text-slate-400 group-hover:text-lcw-white'
                          }`}
                        />
                        {!collapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                      {!collapsed &&
                        item.href === '/notifications' &&
                        unreadCount > 0 && (
                          <span className="rounded-full bg-lcw-orange px-2 py-0.5 text-[10px] font-bold text-lcw-white">
                            {unreadCount}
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
            <p className="text-[11px] font-semibold text-slate-300">
              LIFTCRAFTWORKS
            </p>
            <p className="text-[10px] text-slate-400">CRM &amp; Operations</p>
          </div>
        )}
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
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

        <main className="flex-1 p-4 sm:p-6">
          {!hidePageHeader && (
            <PageHeader
              title={title}
              subtitle={subtitle}
              actions={actions}
            />
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

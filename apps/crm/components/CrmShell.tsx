'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../modules/api-client';
import { BrandLogo } from './BrandLogo';

interface NavItem {
  href: string;
  label: string;
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Dashboard', permission: 'dashboard.read' },
  { href: '/enquiries', label: 'Enquiries', permission: 'enquiries.read' },
  { href: '/customers', label: 'Customers', permission: 'customers.read' },
  { href: '/projects', label: 'Projects', permission: 'projects.read' },
  { href: '/sites', label: 'Sites', permission: 'sites.read' },
  { href: '/technicians', label: 'Technicians', permission: 'technicians.read' },
  { href: '/jobs', label: 'Jobs', permission: 'jobs.read' },
  { href: '/materials', label: 'Materials', permission: 'materials.read' },
  { href: '/reports', label: 'Reports', permission: 'reports.read' },
  { href: '/employees', label: 'Employees', permission: 'employees.read' },
  { href: '/notifications', label: 'Notifications' },
  { href: '/audit-logs', label: 'Audit Logs', permission: 'audit.read' },
];

export function CrmShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout, hasPermission } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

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

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lcw-bg text-sm font-semibold text-lcw-navy">
        Loading LIFTCRAFT WORKS CRM...
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.permission || hasPermission(item.permission),
  );

  return (
    <div className="flex min-h-screen bg-lcw-bg">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform bg-lcw-navy text-lcw-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-700 px-4">
          <Link href="/" onClick={() => setSidebarOpen(false)}>
            <BrandLogo />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="text-xs text-slate-300 lg:hidden"
          >
            Close
          </button>
        </div>

        <nav className="space-y-1 p-3" aria-label="CRM Modules">
          {visibleNav.map((item) => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-lcw-blue text-lcw-white'
                    : 'text-slate-300 hover:bg-lcw-white/10 hover:text-lcw-white'
                }`}
              >
                <span>{item.label}</span>
                {item.href === '/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-lcw-white px-2 py-0.5 text-[10px] font-bold text-lcw-navy">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-lcw-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-lcw-navy lg:hidden"
            >
              Menu
            </button>
            <div>
              <h1 className="text-base font-bold text-lcw-navy sm:text-lg">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden text-xs text-slate-500 sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-bold text-lcw-navy">{user.fullName}</p>
              <p className="text-[11px] font-medium text-lcw-blue">
                {user.role.replace(/_/g, ' ')} &bull; {user.department}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue"
            >
              Logout
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {actions && (
            <div className="mb-5 flex flex-wrap items-center justify-end gap-3">
              {actions}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

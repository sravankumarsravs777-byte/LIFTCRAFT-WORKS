'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CrmUserProfile } from '../modules/api-client';
import { useWorkspace } from '../hooks/useWorkspace';
import { isWorkspaceHref } from '../modules/workspaces';
import { CrmIcon, CrmIconName } from './CrmIcons';
import { GlobalSearch, SearchableModule } from './GlobalSearch';
import { Breadcrumb } from './ui/Breadcrumb';
import { NotificationPanel } from './ui/NotificationPanel';

interface QuickAddAction {
  label: string;
  href: string;
  icon: CrmIconName;
  permission: string;
}

const QUICK_ADD_ACTIONS: QuickAddAction[] = [
  { label: 'New Lead / Enquiry', href: '/enquiries?new=1', icon: 'leads', permission: 'enquiries.write' },
  { label: 'New Customer', href: '/customers?new=1', icon: 'customers', permission: 'customers.write' },
  { label: 'New Quotation', href: '/quotations?new=1', icon: 'quotations', permission: 'quotations.write' },
  { label: 'New Invoice', href: '/finance?tab=invoices&new=1', icon: 'invoices', permission: 'finance.write' },
  { label: 'New Project', href: '/projects?new=1', icon: 'projects', permission: 'projects.write' },
  { label: 'New Service Job', href: '/jobs?new=1', icon: 'services', permission: 'jobs.write' },
];

interface TopNavHeaderProps {
  user: CrmUserProfile;
  unreadCount: number;
  onUnreadChange?: (count: number) => void;
  hasPermission: (permission: string) => boolean;
  onLogout: () => Promise<void> | void;
  pageTitle?: string;
  modules?: SearchableModule[];
  onOpenMobileMenu?: () => void;
  onToggleCollapse?: () => void;
  sidebarCollapsed?: boolean;
  onRefreshIndicators?: () => void;
  refreshingIndicators?: boolean;
  indicatorError?: boolean;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TopNavHeader({
  user,
  unreadCount,
  onUnreadChange,
  hasPermission,
  onLogout,
  pageTitle = 'Dashboard',
  modules = [],
  onOpenMobileMenu,
  onToggleCollapse,
  sidebarCollapsed = false,
  onRefreshIndicators,
  refreshingIndicators = false,
  indicatorError = false,
}: TopNavHeaderProps) {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const [profileOpen, setProfileOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const quickAddRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setProfileOpen(false);
      }
      if (
        quickAddRef.current &&
        !quickAddRef.current.contains(event.target as Node)
      ) {
        setQuickAddOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        setQuickAddOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const visibleQuickAdds = useMemo(
    () => QUICK_ADD_ACTIONS.filter((a) => hasPermission(a.permission) && isWorkspaceHref(workspace, a.href)),
    [hasPermission, workspace],
  );

  const roleLabel = user.role.replace(/_/g, ' ');
  const initials = getInitials(user.fullName);

  const breadcrumbItems = useMemo(() => {
    if (pageTitle === 'Dashboard' || pageTitle === 'Operations Dashboard') {
      return [{ label: 'LIFTCRAFT WORKS', href: '/' }, { label: 'Dashboard' }];
    }
    return [
      { label: 'Dashboard', href: '/' },
      { label: pageTitle },
    ];
  }, [pageTitle]);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-lcw-white/95 backdrop-blur-sm">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Menu Controls + Breadcrumb */}
        <div className="flex min-w-0 items-center gap-2.5">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-lcw-navy transition-colors hover:border-lcw-orange hover:bg-lcw-bg lg:hidden"
            >
              <CrmIcon name="menu" className="h-5 w-5" />
            </button>
          )}

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-lcw-navy transition-colors hover:border-lcw-orange hover:bg-lcw-bg lg:inline-flex"
            >
              <CrmIcon name="panelLeft" className="h-4 w-4" />
            </button>
          )}

          <div className="hidden min-w-0 sm:block">
            <Breadcrumb items={breadcrumbItems} />
          </div>
        </div>

        {/* Center/Right: Global Search + Quick Add + Notifications + Profile */}
        <div className="flex flex-1 items-center justify-end gap-2 sm:gap-2.5">
          <div className="hidden flex-1 justify-end md:flex">
            <GlobalSearch modules={modules} hasPermission={hasPermission} />
          </div>

          {visibleQuickAdds.length > 0 && (
            <div ref={quickAddRef} className="relative">
              <button
                type="button"
                onClick={() => setQuickAddOpen((prev) => !prev)}
                aria-expanded={quickAddOpen}
                aria-haspopup="menu"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lcw-blue px-3 text-xs font-bold text-lcw-white shadow-sm transition-colors hover:bg-[#1D4ED8]"
              >
                <CrmIcon name="plus" className="h-4 w-4" />
                <span className="hidden sm:inline">Quick Add</span>
              </button>

              {quickAddOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-56 origin-top-right rounded-xl border border-slate-200 bg-lcw-white p-1.5 shadow-2xl"
                >
                  <p className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Quick Create
                  </p>
                  {visibleQuickAdds.map((act) => (
                    <button
                      key={act.href}
                      type="button"
                      onClick={() => {
                        setQuickAddOpen(false);
                        router.push(act.href);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue"
                    >
                      <CrmIcon name={act.icon} className="h-4 w-4 text-lcw-blue" />
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {onRefreshIndicators && (
            <button
              type="button"
              onClick={onRefreshIndicators}
              disabled={refreshingIndicators}
              aria-label="Refresh notification and sidebar counts"
              title={indicatorError ? 'Refresh failed; try again' : 'Refresh notification and sidebar counts'}
              className="inline-flex h-9 shrink-0 items-center rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-lcw-navy disabled:opacity-50"
            >
              {refreshingIndicators ? 'Refreshing…' : indicatorError ? 'Retry counts' : 'Refresh counts'}
            </button>
          )}

          <NotificationPanel
            unreadCount={unreadCount}
            onUnreadChange={onUnreadChange}
          />

          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-lcw-white px-2 py-1.5 text-left transition-colors hover:border-lcw-orange/60 hover:bg-lcw-bg"
            >
              <span className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-lcw-navy text-[11px] font-bold text-lcw-white">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
                <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full border border-lcw-white bg-emerald-500" />
              </span>
              <span className="hidden min-w-0 xl:block">
                <span className="block max-w-[130px] truncate text-xs font-bold text-lcw-navy">
                  {user.fullName}
                </span>
                <span className="block max-w-[130px] truncate text-[10px] font-semibold uppercase tracking-wide text-lcw-blue">
                  {roleLabel}
                </span>
              </span>
              <CrmIcon
                name="chevronDown"
                className={`hidden h-3.5 w-3.5 text-slate-400 transition-transform sm:block ${
                  profileOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {profileOpen && (
              <div
                role="menu"
                className="absolute right-0 z-50 mt-2 w-64 origin-top-right rounded-xl border border-slate-200 bg-lcw-white p-2 shadow-2xl"
              >
                <div className="rounded-xl bg-lcw-bg px-3 py-2.5">
                  <p className="truncate text-sm font-bold text-lcw-navy">
                    {user.fullName}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-lcw-blue">
                    {roleLabel} &bull; {user.department || 'Operations'}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {user.email || user.mobile}
                  </p>
                </div>

                <div className="my-1.5 space-y-0.5">
                  <Link prefetch={false}
                    href="/"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-lcw-navy hover:bg-lcw-bg"
                  >
                    <CrmIcon name="dashboard" className="h-4 w-4 text-lcw-navy" />
                    <span>Dashboard</span>
                  </Link>
                  <Link prefetch={false}
                    href="/notifications"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-lcw-navy hover:bg-lcw-bg"
                  >
                    <span className="flex items-center gap-2.5">
                      <CrmIcon name="notifications" className="h-4 w-4 text-lcw-navy" />
                      <span>Notification Centre</span>
                    </span>
                    {unreadCount > 0 && (
                      <span className="rounded-full bg-lcw-orange px-1.5 py-0.5 text-[10px] font-bold text-lcw-white">
                        {unreadCount}
                      </span>
                    )}
                  </Link>
                  {workspace === 'administration' && hasPermission('settings.payment.manage') && (
                    <Link prefetch={false}
                      href="/settings/payment"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-lcw-navy hover:bg-lcw-bg"
                    >
                      <CrmIcon name="settings" className="h-4 w-4 text-lcw-navy" />
                      <span>Company &amp; Payment Settings</span>
                    </Link>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <CrmIcon name="logout" className="h-4 w-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Search Bar */}
      <div className="border-t border-slate-100 px-4 py-2 md:hidden">
        <GlobalSearch modules={modules} hasPermission={hasPermission} />
      </div>
    </header>
  );
}

'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { CrmUserProfile } from '../modules/api-client';
import { useWorkspace } from '../hooks/useWorkspace';
import { isWorkspaceHref } from '../modules/workspaces';
import { CrmIcon, CrmIconName } from './CrmIcons';

interface QuickActionItem {
  label: string;
  href: string;
  icon: CrmIconName;
  permission: string;
}

const MOBILE_QUICK_ACTIONS: QuickActionItem[] = [
  { label: 'New Lead / Enquiry', href: '/enquiries?new=1', icon: 'leads', permission: 'enquiries.write' },
  { label: 'New Customer', href: '/customers?new=1', icon: 'customers', permission: 'customers.write' },
  { label: 'New Quotation', href: '/quotations?new=1', icon: 'quotations', permission: 'quotations.write' },
  { label: 'Create Invoice', href: '/finance?tab=invoices&new=1', icon: 'invoices', permission: 'finance.write' },
  { label: 'New Project', href: '/projects?new=1', icon: 'projects', permission: 'projects.write' },
  { label: 'New Service Job', href: '/jobs?new=1', icon: 'services', permission: 'jobs.write' },
];

export function MobileBottomNav({
  user,
  unreadCount,
  hasPermission,
  isSuperAdmin,
  onLogout,
}: {
  user: CrmUserProfile;
  unreadCount: number;
  hasPermission: (permission: string) => boolean;
  isSuperAdmin: boolean;
  onLogout: () => Promise<void> | void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { workspace } = useWorkspace();
  const [quickOpen, setQuickOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const visibleQuickActions = MOBILE_QUICK_ACTIONS.filter((a) =>
    hasPermission(a.permission) && isWorkspaceHref(workspace, a.href),
  );

  useEffect(() => {
    setQuickOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setQuickOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const showLeads = workspace === 'sales' && hasPermission('enquiries.read');
  const showJobs = workspace === 'operations' && hasPermission('jobs.read');
  const shortId = user.id ? user.id.slice(-6).toUpperCase() : 'STAFF';

  return (
    <>
      {/* Backdrop for sheets */}
      {(quickOpen || profileOpen) && (
        <div
          className="fixed inset-0 z-40 bg-lcw-navy/50 backdrop-blur-[1px] md:hidden"
          onClick={() => {
            setQuickOpen(false);
            setProfileOpen(false);
          }}
        />
      )}

      {/* Quick Action Sheet */}
      {quickOpen && visibleQuickActions.length > 0 && (
        <div
          role="dialog"
          aria-label="Quick Actions Menu"
          className="fixed inset-x-3 bottom-20 z-50 rounded-2xl border border-slate-200 bg-lcw-white p-4 shadow-2xl md:hidden"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
            <div>
              <p className="text-sm font-extrabold text-lcw-navy">Quick Actions</p>
              <p className="text-[11px] text-slate-500">Create records cleanly</p>
            </div>
            <button
              type="button"
              onClick={() => setQuickOpen(false)}
              aria-label="Close quick actions"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <CrmIcon name="close" className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {visibleQuickActions.map((act) => (
              <button
                key={act.href}
                type="button"
                onClick={() => {
                  setQuickOpen(false);
                  router.push(act.href);
                }}
                className="flex min-h-[46px] items-center gap-2 rounded-xl border border-slate-200 bg-[#F5F6F8] px-3 py-2 text-left text-xs font-bold text-lcw-navy hover:border-lcw-blue hover:bg-blue-50"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-lcw-blue">
                  <CrmIcon name={act.icon} className="h-4 w-4" />
                </span>
                <span className="truncate">{act.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mobile Profile & Account Sheet */}
      {profileOpen && (
        <div
          role="dialog"
          aria-label="User Profile & Account"
          className="fixed inset-x-3 bottom-20 z-50 rounded-2xl border border-slate-200 bg-lcw-white p-4 shadow-2xl md:hidden"
        >
          <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-lcw-navy">
                {user.fullName}
              </p>
              <p className="text-[11px] font-bold uppercase tracking-wide text-lcw-blue">
                {user.role.replace(/_/g, ' ')} &bull; ID #{shortId}
              </p>
              <p className="truncate text-xs text-slate-500">
                {user.email || user.mobile}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setProfileOpen(false)}
              aria-label="Close profile menu"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <CrmIcon name="close" className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5 text-xs">
            {workspace === 'administration' && isSuperAdmin && (
              <Link prefetch={false}
                href="/settings/integrations"
                onClick={() => setProfileOpen(false)}
                className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-lcw-navy hover:bg-[#F5F6F8]"
              >
                <CrmIcon name="cms" className="h-4 w-4 text-lcw-blue" />
                <span>Lead Source Integrations</span>
              </Link>
            )}
            {workspace === 'administration' && hasPermission('settings.payment.manage') && (
              <Link prefetch={false}
                href="/settings/payment"
                onClick={() => setProfileOpen(false)}
                className="flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-lcw-navy hover:bg-[#F5F6F8]"
              >
                <CrmIcon name="settings" className="h-4 w-4 text-lcw-navy" />
                <span>Company Settings</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                onLogout();
              }}
              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-bold text-rose-700 hover:bg-rose-50"
            >
              <CrmIcon name="logout" className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-slate-200 bg-lcw-white/95 px-1 shadow-[0_-4px_16px_rgba(7,26,50,0.06)] backdrop-blur md:hidden"
      >
        <Link prefetch={false}
          href="/"
          className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold ${
            pathname === '/' ? 'text-lcw-blue' : 'text-slate-500'
          }`}
        >
          <CrmIcon name="dashboard" className="h-5 w-5" />
          <span className="truncate">Home</span>
        </Link>

        {showLeads && (
          <Link prefetch={false}
            href="/enquiries"
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold ${
              pathname.startsWith('/enquiries') ? 'text-lcw-blue' : 'text-slate-500'
            }`}
          >
            <CrmIcon name="leads" className="h-5 w-5" />
            <span className="truncate">Leads</span>
          </Link>
        )}

        {visibleQuickActions.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setProfileOpen(false);
              setQuickOpen((v) => !v);
            }}
            aria-label="Quick Actions"
            aria-expanded={quickOpen}
            className="-mt-5 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-4 border-lcw-white bg-lcw-blue text-white shadow-lg transition-transform active:scale-95"
          >
            <CrmIcon name={quickOpen ? 'close' : 'plus'} className="h-5 w-5" />
          </button>
        )}

        {showJobs && (
          <Link prefetch={false}
            href="/jobs"
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold ${
              pathname.startsWith('/jobs') ? 'text-lcw-blue' : 'text-slate-500'
            }`}
          >
            <CrmIcon name="services" className="h-5 w-5" />
            <span className="truncate">Jobs</span>
          </Link>
        )}

        <Link prefetch={false}
          href="/notifications"
          aria-label="Notifications"
          className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold ${
            pathname.startsWith('/notifications')
              ? 'text-lcw-blue'
              : 'text-slate-500'
          }`}
        >
          <span className="relative">
            <CrmIcon name="notifications" className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-lcw-blue px-1 text-[9px] font-extrabold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </span>
          <span className="truncate">Alerts</span>
        </Link>

        <button
          type="button"
          onClick={() => {
            setQuickOpen(false);
            setProfileOpen((v) => !v);
          }}
          aria-label="Profile Menu"
          aria-expanded={profileOpen}
          className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold ${
            profileOpen ? 'text-lcw-blue' : 'text-slate-500'
          }`}
        >
          <CrmIcon name="employees" className="h-5 w-5" />
          <span className="truncate">Profile</span>
        </button>
      </nav>
    </>
  );
}

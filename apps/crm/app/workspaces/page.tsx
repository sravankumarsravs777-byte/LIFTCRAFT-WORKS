'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import {
  DEPARTMENT_WORKSPACES,
  type DepartmentWorkspaceConfig,
  resolveUserDepartmentWorkspaces,
} from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';

export default function WorkspacesDirectoryPage() {
  const { user, loading } = useAuth();
  const [serverList, setServerList] = useState<DepartmentWorkspaceConfig[] | null>(null);

  useEffect(() => {
    if (loading || !user) return;
    apiFetch<{ workspaces: DepartmentWorkspaceConfig[] }>('/workspaces')
      .then((res) => setServerList(res.workspaces))
      .catch(() => {});
  }, [loading, user]);

  const fallbackIds = user ? resolveUserDepartmentWorkspaces(user) : [];
  const visible =
    serverList || DEPARTMENT_WORKSPACES.filter((w) => fallbackIds.includes(w.id));

  return (
    <CrmShell
      title="Department Workspaces"
      subtitle="Select your authorized department workspace. Backend RBAC and division access controls enforce isolation."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((ws) => (
          <Link
            key={ws.id}
            href={ws.defaultRoute}
            className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-lcw-blue hover:shadow-md"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-md bg-lcw-blue/10 px-2.5 py-1 text-[11px] font-bold text-lcw-blue">
                {ws.shortLabel}
              </span>
              <span className="text-xs font-bold text-lcw-navy group-hover:text-lcw-blue">
                Open →
              </span>
            </div>
            <h3 className="mt-3 text-base font-extrabold text-lcw-navy">
              {ws.label}
            </h3>
            <p className="mt-1 text-xs text-slate-600">{ws.description}</p>
          </Link>
        ))}
      </div>
    </CrmShell>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { CrmShell } from '../components/CrmShell';
import { KpiCard } from '../components/KpiCard';
import { StatusBadge } from '../components/StatusBadge';
import { apiFetch } from '../modules/api-client';

interface DashboardSummary {
  totalCustomers: number;
  newEnquiries: number;
  activeProjects: number;
  totalSites: number;
  activeTechnicians: number;
  assignedJobs: number;
  pendingMaterialRequests: number;
  completedJobs: number;
  recentActivities: Array<{
    _id: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
    actorUserId?: { fullName: string };
  }>;
}

export default function CrmDashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<DashboardSummary>('/dashboard/summary')
      .then(setSummary)
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load dashboard'),
      );
  }, []);

  return (
    <CrmShell
      title="Operations Dashboard"
      subtitle="Live overview across enquiries, customers, sites, technicians, jobs, and materials"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-4 text-sm font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      {!summary ? (
        <div className="rounded-xl border border-slate-200 bg-lcw-white p-8 text-center text-sm text-slate-500">
          Loading dashboard metrics...
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Customers"
              value={summary.totalCustomers}
              href="/customers"
            />
            <KpiCard
              label="New Enquiries"
              value={summary.newEnquiries}
              href="/enquiries"
            />
            <KpiCard
              label="Active Projects"
              value={summary.activeProjects}
              href="/projects"
            />
            <KpiCard
              label="Total Sites"
              value={summary.totalSites}
              href="/sites"
            />
            <KpiCard
              label="Active Technicians"
              value={summary.activeTechnicians}
              href="/technicians"
            />
            <KpiCard
              label="Assigned Jobs"
              value={summary.assignedJobs}
              href="/jobs"
            />
            <KpiCard
              label="Pending Material Requests"
              value={summary.pendingMaterialRequests}
              href="/materials"
            />
            <KpiCard
              label="Completed Jobs"
              value={summary.completedJobs}
              href="/jobs"
            />
          </div>

          <section className="rounded-xl border border-slate-200 bg-lcw-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-lcw-navy">
              Recent Activities
            </h2>
            {summary.recentActivities.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No recent system activities recorded yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100">
                {summary.recentActivities.map((act) => (
                  <li
                    key={act._id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  >
                    <div className="flex items-center gap-3">
                      <StatusBadge status={act.action} />
                      <span className="font-medium text-lcw-navy">
                        {act.entityType}
                      </span>
                      <span className="text-xs text-slate-500">
                        by {act.actorUserId?.fullName || 'System'}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400">
                      {new Date(act.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </CrmShell>
  );
}

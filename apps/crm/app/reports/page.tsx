'use client';

import React, { useEffect, useState } from 'react';
import { CrmShell } from '../../components/CrmShell';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { apiFetch } from '../../modules/api-client';

interface SiteReportRow {
  _id: string;
  reportType: string;
  summary: string;
  submittedAt: string;
  siteId?: { siteCode: string; siteName: string };
  jobId?: { jobCode: string; title: string };
  technicianId?: { technicianCode: string; firstName: string; lastName: string };
}

interface TechReportRow {
  _id: string;
  technicianCode: string;
  name: string;
  mobile: string;
  verificationStatus: string;
  activeJobs: number;
  completedJobs: number;
  totalGpsEvents: number;
}

interface JobReportRow {
  _id: string;
  jobCode: string;
  title: string;
  priority: string;
  status: string;
  siteId?: { siteCode: string; siteName: string };
  projectId?: { projectCode: string; title: string };
}

interface MaterialReportRow {
  _id: string;
  requestCode: string;
  materialName: string;
  unit: string;
  requestedQty: number;
  dispatchedQty: number;
  usedQty: number;
  remainingQty: number;
  workflowStatus: string;
  siteId?: { siteCode: string; siteName: string };
}

export default function ReportsPage() {
  const [tab, setTab] = useState<'sites' | 'technicians' | 'jobs' | 'materials'>('sites');
  const [siteReports, setSiteReports] = useState<SiteReportRow[]>([]);
  const [techReports, setTechReports] = useState<TechReportRow[]>([]);
  const [jobReports, setJobReports] = useState<JobReportRow[]>([]);
  const [matReports, setMatReports] = useState<MaterialReportRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<SiteReportRow[]>('/reports/sites'),
      apiFetch<TechReportRow[]>('/reports/technicians'),
      apiFetch<JobReportRow[]>('/reports/jobs'),
      apiFetch<MaterialReportRow[]>('/reports/materials'),
    ])
      .then(([s, t, j, m]) => {
        setSiteReports(s);
        setTechReports(t);
        setJobReports(j);
        setMatReports(m);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load reports'),
      );
  }, []);

  return (
    <CrmShell
      title="Operational Reports"
      subtitle="Site reports, technician activity, job completion metrics, and material consumption"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['sites', `Site Reports (${siteReports.length})`],
            ['technicians', `Technician Reports (${techReports.length})`],
            ['jobs', `Job Reports (${jobReports.length})`],
            ['materials', `Material Reports (${matReports.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              tab === key
                ? 'bg-lcw-blue text-lcw-white'
                : 'border border-slate-200 bg-lcw-white text-lcw-navy'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'sites' && (
        <DataTable
          rowKey={(r) => r._id}
          rows={siteReports}
          columns={[
            {
              key: 'type',
              header: 'Report Type',
              render: (r) => <StatusBadge status={r.reportType} />,
            },
            {
              key: 'site',
              header: 'Site & Job',
              render: (r) => (
                <div className="text-xs">
                  <p className="font-bold text-lcw-navy">
                    {r.siteId?.siteCode} — {r.siteId?.siteName}
                  </p>
                  <p className="text-slate-500">{r.jobId?.jobCode}</p>
                </div>
              ),
            },
            {
              key: 'summary',
              header: 'Summary',
              render: (r) => <span className="text-xs">{r.summary}</span>,
            },
            {
              key: 'date',
              header: 'Submitted',
              render: (r) => (
                <span className="text-xs text-slate-500">
                  {new Date(r.submittedAt).toLocaleString()}
                </span>
              ),
            },
          ]}
        />
      )}

      {tab === 'technicians' && (
        <DataTable
          rowKey={(r) => r._id}
          rows={techReports}
          columns={[
            {
              key: 'code',
              header: 'Technician ID',
              render: (r) => (
                <span className="font-bold text-lcw-navy">
                  {r.technicianCode}
                </span>
              ),
            },
            {
              key: 'name',
              header: 'Name',
              render: (r) => (
                <span className="text-xs font-semibold">{r.name}</span>
              ),
            },
            {
              key: 'kyc',
              header: 'KYC Status',
              render: (r) => <StatusBadge status={r.verificationStatus} />,
            },
            {
              key: 'jobs',
              header: 'Active / Completed Jobs',
              render: (r) => (
                <span className="font-mono text-xs">
                  {r.activeJobs} / {r.completedJobs}
                </span>
              ),
            },
            {
              key: 'gps',
              header: 'GPS Check-ins',
              render: (r) => (
                <span className="font-mono text-xs">{r.totalGpsEvents}</span>
              ),
            },
          ]}
        />
      )}

      {tab === 'jobs' && (
        <DataTable
          rowKey={(r) => r._id}
          rows={jobReports}
          columns={[
            {
              key: 'code',
              header: 'Job ID',
              render: (r) => (
                <span className="font-bold text-lcw-navy">{r.jobCode}</span>
              ),
            },
            {
              key: 'title',
              header: 'Title & Site',
              render: (r) => (
                <div className="text-xs">
                  <p className="font-semibold text-lcw-navy">{r.title}</p>
                  <p className="text-slate-500">
                    {r.projectId?.projectCode} • {r.siteId?.siteCode}
                  </p>
                </div>
              ),
            },
            {
              key: 'priority',
              header: 'Priority',
              render: (r) => <StatusBadge status={r.priority} />,
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      )}

      {tab === 'materials' && (
        <DataTable
          rowKey={(r) => r._id}
          rows={matReports}
          columns={[
            {
              key: 'code',
              header: 'Request ID',
              render: (r) => (
                <span className="font-bold text-lcw-navy">{r.requestCode}</span>
              ),
            },
            {
              key: 'item',
              header: 'Material',
              render: (r) => (
                <span className="text-xs font-semibold">
                  {r.materialName} ({r.unit})
                </span>
              ),
            },
            {
              key: 'site',
              header: 'Site',
              render: (r) => (
                <span className="text-xs text-slate-600">
                  {r.siteId?.siteCode}
                </span>
              ),
            },
            {
              key: 'qty',
              header: 'Req / Disp / Used / Rem',
              render: (r) => (
                <span className="font-mono text-xs">
                  {r.requestedQty} / {r.dispatchedQty} / {r.usedQty} /{' '}
                  {r.remainingQty}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusBadge status={r.workflowStatus} />,
            },
          ]}
        />
      )}
    </CrmShell>
  );
}

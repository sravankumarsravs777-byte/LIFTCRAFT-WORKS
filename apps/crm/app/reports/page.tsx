'use client';

import React, { useState } from 'react';
import { CrmShell } from '../../components/CrmShell';
import { DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';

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
  assignedJobs: number;
  pendingJobs: number;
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

interface AmcExpiryReportRow {
  _id: string;
  contractCode: string;
  title: string;
  frequency: string;
  endDate: string;
  status: string;
  customerId?: { customerCode: string; name: string };
  siteId?: { siteCode: string; siteName: string };
}

export default function ReportsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'sites' | 'technicians' | 'jobs' | 'materials' | 'amc' | 'activity'>('sites');
  const auditTable = useServerTable<{ _id: string; action: string; entityType: string; entityId?: string; actorRole?: string; actorUserId?: string; createdAt: string }>({ endpoint: '/reports/activity', enabled: tab === 'activity' && user?.role === 'SUPER_ADMIN', urlPrefix: 'audit' });
  const siteTable = useServerTable<SiteReportRow>({ endpoint: '/reports/sites', enabled: tab === 'sites', urlPrefix: 'rs' });
  const techTable = useServerTable<TechReportRow>({ endpoint: '/reports/technicians', enabled: tab === 'technicians', urlPrefix: 'rt' });
  const jobTable = useServerTable<JobReportRow>({ endpoint: '/reports/jobs', enabled: tab === 'jobs', urlPrefix: 'rj' });
  const matTable = useServerTable<MaterialReportRow>({ endpoint: '/reports/materials', enabled: tab === 'materials', urlPrefix: 'rm' });
  const amcTable = useServerTable<AmcExpiryReportRow>({
    endpoint: '/reports/amc-expiry', enabled: tab === 'amc',
    urlPrefix: 'ra',
    initialFilters: { days: '60' },
  });
  const error =
    siteTable.error ||
    techTable.error ||
    jobTable.error ||
    matTable.error ||
    amcTable.error || auditTable.error;

  return (
    <CrmShell
      title="Operational Reports"
      subtitle="Select a report to load only that report."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['sites', `Site Reports (${siteTable.totalRecords})`],
            ['technicians', `Technician Reports (${techTable.totalRecords})`],
            ['jobs', `Job Reports (${jobTable.totalRecords})`],
            ['materials', `Material Reports (${matTable.totalRecords})`],
            ['amc', `AMC Expiry (${amcTable.totalRecords})`],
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

      {user?.role === 'SUPER_ADMIN' && <button type="button" onClick={() => setTab('activity')} className="mb-4 rounded border px-4 py-2 text-sm font-bold">Activity Audit</button>}
      {tab === 'activity' && user?.role === 'SUPER_ADMIN' && <DataTable rowKey={r => r._id} {...auditTable.tableProps} toolbar={<TableSearch value={auditTable.search} onChange={auditTable.setSearch} placeholder="Search activities" />} columns={[
        { key: 'action', header: 'Action', render: r => r.action },
        { key: 'entity', header: 'Record', render: r => <>{r.entityType}<br />{r.entityId}</> },
        { key: 'actor', header: 'Actor', render: r => <>{r.actorRole || 'System'}<br />{r.actorUserId}</> },
        { key: 'date', header: 'Time', render: r => new Date(r.createdAt).toLocaleString() }
      ]} />}
      {tab === 'sites' && (
        <DataTable
          rowKey={(r) => r._id}
          {...siteTable.tableProps}
          toolbar={
            <TableSearch
              value={siteTable.search}
              onChange={siteTable.setSearch}
              placeholder="Search site reports..."
              className="sm:max-w-xs"
            />
          }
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
          {...techTable.tableProps}
          toolbar={
            <TableSearch
              value={techTable.search}
              onChange={techTable.setSearch}
              placeholder="Search technicians..."
              className="sm:max-w-xs"
            />
          }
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
              header: 'Assigned / Completed / Pending',
              render: (r) => (
                <span className="font-mono text-xs">
                  {r.assignedJobs} / {r.completedJobs} / {r.pendingJobs}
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
          {...jobTable.tableProps}
          toolbar={
            <TableSearch
              value={jobTable.search}
              onChange={jobTable.setSearch}
              placeholder="Search job reports..."
              className="sm:max-w-xs"
            />
          }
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
          {...matTable.tableProps}
          toolbar={
            <TableSearch
              value={matTable.search}
              onChange={matTable.setSearch}
              placeholder="Search material reports..."
              className="sm:max-w-xs"
            />
          }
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

      {tab === 'amc' && (
        <DataTable
          rowKey={(r) => r._id}
          {...amcTable.tableProps}
          toolbar={
            <TableSearch
              value={amcTable.search}
              onChange={amcTable.setSearch}
              placeholder="Search AMC expiry..."
              className="sm:max-w-xs"
            />
          }
          columns={[
            {
              key: 'code',
              header: 'Contract ID',
              render: (r) => (
                <span className="font-bold text-lcw-navy">{r.contractCode}</span>
              ),
            },
            {
              key: 'title',
              header: 'Contract / Customer',
              render: (r) => (
                <div className="text-xs">
                  <p className="font-semibold text-lcw-navy">{r.title}</p>
                  <p className="text-slate-500">
                    {r.customerId?.name} &bull; {r.siteId?.siteCode}
                  </p>
                </div>
              ),
            },
            {
              key: 'freq',
              header: 'Frequency',
              render: (r) => <span className="text-xs">{r.frequency}</span>,
            },
            {
              key: 'endDate',
              header: 'Expiry Date',
              render: (r) => (
                <span className="text-xs font-bold text-lcw-blue">
                  {new Date(r.endDate).toLocaleDateString()}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusBadge status={r.status} />,
            },
          ]}
        />
      )}
    </CrmShell>
  );
}

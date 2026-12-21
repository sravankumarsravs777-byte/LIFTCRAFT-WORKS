'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BusinessDivision, UserRole } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { DataTable } from '../../components/DataTable';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, downloadApiFile } from '../../modules/api-client';

interface SiteReportRow {
  _id: string;
  reportType: string;
  summary: string;
  submittedAt: string;
  siteId?: { siteCode: string; siteName: string };
  jobId?: { jobCode: string; title: string };
}

interface TechReportRow {
  _id: string;
  technicianCode: string;
  name: string;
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
}

interface AmcExpiryReportRow {
  _id: string;
  contractCode: string;
  title: string;
  frequency: string;
  endDate: string;
  status: string;
  customerId?: { customerCode: string; name: string };
}

interface SuiteReportData {
  title: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
}

const SUITE_REPORTS = [
  { key: 'project-revenue', label: 'Project Revenue', perm: 'finance.read' },
  { key: 'project-expenses', label: 'Project Expenses', perm: 'finance.read' },
  { key: 'project-profitability', label: 'Project Profitability', perm: 'finance.read' },
  { key: 'customer-outstanding', label: 'Customer Outstanding', perm: 'finance.read' },
  { key: 'technician-outstanding', label: 'Technician Outstanding', perm: 'finance.read' },
  { key: 'invoice-register', label: 'Invoice Register', perm: 'finance.read' },
  { key: 'payment-receipt-register', label: 'Payment Receipts', perm: 'finance.read' },
  { key: 'department-revenue', label: 'Department Revenue', perm: 'finance.read' },
  { key: 'monthly-summary', label: 'Monthly Income & Expense', perm: 'finance.read' },
  { key: 'amc-expiry', label: 'AMC Expiry Tracker', perm: 'reports.read' },
  { key: 'inventory-stock', label: 'Inventory Stock', perm: 'materials.read' },
  { key: 'technician-performance', label: 'Technician Performance', perm: 'reports.read' },
] as const;

export default function ReportsPage() {
  const { user, loading, hasPermission } = useAuth();
  const [tab, setTab] = useState<'suite' | 'sites' | 'technicians' | 'jobs' | 'materials' | 'amc'>('suite');

  // 12-Report Management Suite State (manual load on demand!)
  const visibleSuiteReports = useMemo(
    () =>
      SUITE_REPORTS.filter(
        (r) =>
          user?.role === UserRole.SUPER_ADMIN ||
          hasPermission(r.perm) ||
          (r.perm !== 'finance.read' && hasPermission('reports.read')),
      ),
    [user, hasPermission],
  );
  const [selectedKey, setSelectedKey] = useState<string>('project-revenue');
  const [suiteDiv, setSuiteDiv] = useState<string>('');
  const [suiteData, setSuiteData] = useState<SuiteReportData | null>(null);
  const [suiteLoading, setSuiteLoading] = useState(false);
  const [suiteError, setSuiteError] = useState<string | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);

  useEffect(() => {
    if (
      visibleSuiteReports.length > 0 &&
      !visibleSuiteReports.some((r) => r.key === selectedKey)
    ) {
      setSelectedKey(visibleSuiteReports[0].key);
    }
  }, [visibleSuiteReports, selectedKey]);

  const loadSelectedSuiteReport = useCallback(async () => {
    if (loading || !user || tab !== 'suite' || !selectedKey) return;
    setSuiteLoading(true);
    setSuiteError(null);
    try {
      const q = suiteDiv ? `?division=${encodeURIComponent(suiteDiv)}` : '';
      const data = await apiFetch<SuiteReportData>(
        `/reports/suite/${encodeURIComponent(selectedKey)}${q}`,
      );
      setSuiteData(data);
    } catch (err) {
      setSuiteError(err instanceof Error ? err.message : 'Unable to load report');
      setSuiteData(null);
    } finally {
      setSuiteLoading(false);
    }
  }, [loading, user, tab, selectedKey, suiteDiv]);

  useEffect(() => {
    if (tab === 'suite' && visibleSuiteReports.length > 0) {
      loadSelectedSuiteReport();
    }
  }, [tab, loadSelectedSuiteReport, visibleSuiteReports.length]);

  // Operational paginated tables (loaded ONLY when that specific tab is active)
  const siteTable = useServerTable<SiteReportRow>({ endpoint: '/reports/sites', urlPrefix: 'rs', enabled: tab === 'sites' });
  const techTable = useServerTable<TechReportRow>({ endpoint: '/reports/technicians', urlPrefix: 'rt', enabled: tab === 'technicians' });
  const jobTable = useServerTable<JobReportRow>({ endpoint: '/reports/jobs', urlPrefix: 'rj', enabled: tab === 'jobs' });
  const matTable = useServerTable<MaterialReportRow>({ endpoint: '/reports/materials', urlPrefix: 'rm', enabled: tab === 'materials' });
  const amcTable = useServerTable<AmcExpiryReportRow>({
    endpoint: '/reports/amc-expiry',
    urlPrefix: 'ra',
    enabled: tab === 'amc',
    initialFilters: { days: '60' },
  });

  const error =
    suiteError ||
    siteTable.error ||
    techTable.error ||
    jobTable.error ||
    matTable.error ||
    amcTable.error;

  return (
    <CrmShell
      title="Reports & Analytics"
      subtitle="Permission-gated financial, project profitability, inventory, AMC, and technician reports with CSV & A4 PDF export"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['suite', `12-Report Suite (${visibleSuiteReports.length})`],
            ['sites', 'Site Activity Logs'],
            ['technicians', 'Technician Jobs'],
            ['jobs', 'Job Tracker'],
            ['materials', 'Material Consumption'],
            ['amc', 'AMC Renewals'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              tab === key
                ? 'bg-lcw-navy text-lcw-white'
                : 'border border-slate-200 bg-lcw-white text-lcw-navy'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'suite' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-3">
            {visibleSuiteReports.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => setSelectedKey(r.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  selectedKey === r.key
                    ? 'bg-lcw-blue text-white'
                    : 'bg-slate-100 text-lcw-navy hover:bg-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <div className="flex items-center gap-2">
              <select
                value={suiteDiv}
                onChange={(e) => setSuiteDiv(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">All Authorized Departments</option>
                {Object.values(BusinessDivision).map((d) => (
                  <option key={d} value={d}>
                    {d.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={loadSelectedSuiteReport}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-bold text-lcw-navy hover:border-lcw-blue"
              >
                Refresh Report
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadApiFile(
                    `/reports/suite/${encodeURIComponent(selectedKey)}/export?format=csv${suiteDiv ? `&division=${encodeURIComponent(suiteDiv)}` : ''}`,
                    `lcw-${selectedKey}.csv`,
                  )
                }
                className="rounded-lg border border-lcw-navy px-3 py-1.5 font-bold text-lcw-navy"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => setPdfOpen(true)}
                className="rounded-lg bg-lcw-blue px-3 py-1.5 font-bold text-white"
              >
                Preview / Print A4 PDF
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            {suiteLoading ? (
              <div className="p-6 text-center text-xs font-semibold text-slate-500">
                Generating {selectedKey} report...
              </div>
            ) : suiteData && suiteData.rows.length > 0 ? (
              <table className="min-w-full text-left text-xs">
                <thead className="bg-lcw-navy text-white">
                  <tr>
                    {suiteData.columns.map((col) => (
                      <th key={col} className="px-3 py-2.5 font-bold uppercase tracking-wider">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suiteData.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      {suiteData.columns.map((col) => (
                        <td key={col} className="px-3 py-2 text-slate-800">
                          {String(row[col] ?? '-')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="p-6 text-center text-xs text-slate-500">
                No rows found for this report filter.
              </div>
            )}
          </div>
        </div>
      )}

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
            { key: 'type', header: 'Report Type', render: (r) => <StatusBadge status={r.reportType} /> },
            {
              key: 'site',
              header: 'Site & Job',
              render: (r) => (
                <div className="text-xs">
                  <p className="font-bold text-lcw-navy">{r.siteId?.siteCode} — {r.siteId?.siteName}</p>
                  <p className="text-slate-500">{r.jobId?.jobCode}</p>
                </div>
              ),
            },
            { key: 'summary', header: 'Summary', render: (r) => <span className="text-xs">{r.summary}</span> },
            { key: 'date', header: 'Submitted', render: (r) => <span className="text-xs text-slate-500">{new Date(r.submittedAt).toLocaleString()}</span> },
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
            { key: 'code', header: 'Technician ID', render: (r) => <span className="font-bold text-lcw-navy">{r.technicianCode}</span> },
            { key: 'name', header: 'Name', render: (r) => <span className="text-xs font-semibold">{r.name}</span> },
            { key: 'kyc', header: 'KYC Status', render: (r) => <StatusBadge status={r.verificationStatus} /> },
            { key: 'jobs', header: 'Active / Completed', render: (r) => <span className="font-mono text-xs">{r.activeJobs} / {r.completedJobs}</span> },
            { key: 'gps', header: 'GPS Check-ins', render: (r) => <span className="font-mono text-xs">{r.totalGpsEvents}</span> },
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
            { key: 'code', header: 'Job ID', render: (r) => <span className="font-bold text-lcw-navy">{r.jobCode}</span> },
            { key: 'title', header: 'Title', render: (r) => r.title },
            { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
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
              placeholder="Search material consumption..."
              className="sm:max-w-xs"
            />
          }
          columns={[
            { key: 'code', header: 'Request ID', render: (r) => <span className="font-bold text-lcw-navy">{r.requestCode}</span> },
            { key: 'mat', header: 'Material', render: (r) => r.materialName },
            { key: 'qty', header: 'Req / Used / Rem', render: (r) => `${r.requestedQty} / ${r.usedQty} / ${r.remainingQty} ${r.unit}` },
            { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.workflowStatus} /> },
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
              placeholder="Search AMC renewals..."
              className="sm:max-w-xs"
            />
          }
          columns={[
            { key: 'code', header: 'Contract ID', render: (r) => <span className="font-bold text-lcw-navy">{r.contractCode}</span> },
            { key: 'title', header: 'Title', render: (r) => r.title },
            { key: 'end', header: 'Expiry', render: (r) => new Date(r.endDate).toLocaleDateString() },
            { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          ]}
        />
      )}

      <PdfPreviewModal
        open={pdfOpen}
        title={suiteData?.title || `LCW Report — ${selectedKey}`}
        fileName={`lcw-${selectedKey}.pdf`}
        pdfPath={`/reports/suite/${encodeURIComponent(selectedKey)}/export?format=pdf${suiteDiv ? `&division=${encodeURIComponent(suiteDiv)}` : ''}`}
        onClose={() => setPdfOpen(false)}
      />
    </CrmShell>
  );
}

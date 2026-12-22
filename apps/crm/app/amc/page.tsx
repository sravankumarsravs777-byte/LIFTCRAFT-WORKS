'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AmcFrequency, AmcStatus, BusinessDivision, normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, fetchPaginated } from '../../modules/api-client';

interface AmcContractRecord {
  _id: string;
  contractCode: string;
  title: string;
  division: BusinessDivision;
  frequency: AmcFrequency;
  visitsPerYear: number;
  contractValue: number;
  startDate: string;
  endDate: string;
  nextServiceDate: string;
  status: AmcStatus;
  renewalCode?: string;
  customerId?: { customerCode: string; name: string };
  siteId?: { siteCode: string; siteName: string };
}

interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
}

interface SiteOption {
  _id: string;
  siteCode: string;
  siteName: string;
}

export default function AmcPage() {
  const { hasPermission } = useAuth();
  const amcTable = useServerTable<
    AmcContractRecord,
    { division: string; status: string }
  >({
    endpoint: '/amc',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { division: '', status: '' },
  });
  const [expiring, setExpiring] = useState<AmcContractRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [renewTarget, setRenewTarget] = useState<AmcContractRecord | null>(null);
  const [renewEndDate, setRenewEndDate] = useState('');
  const [renewValue, setRenewValue] = useState('');
  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    path: string;
    fileName: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const error = amcTable.error;
  const setError = amcTable.setError;
  const loadData = amcTable.reload;

  const [form, setForm] = useState({
    customerId: '',
    siteId: '',
    title: '',
    division: BusinessDivision.LIFTS_ELEVATORS,
    frequency: AmcFrequency.QUARTERLY,
    contractValue: '24000',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10),
  });

  async function refreshExpiring() {
    try {
      const result = await apiFetch<unknown>('/amc/expiring?days=45');
      setExpiring(normalizePaginatedPayload<AmcContractRecord>(result).data);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to load expiry list'); }
  }

  useEffect(() => {
    if (!createOpen) return;
    Promise.all([
      fetchPaginated<CustomerOption>('/customers', { page: 1, limit: 100 }),
      fetchPaginated<SiteOption>('/sites', { page: 1, limit: 100 }),
    ])
      .then(([custRes, siteRes]) => {
        setCustomers(custRes.data);
        setSites(siteRes.data);
        setForm((prev) => ({
          ...prev,
          customerId: prev.customerId || custRes.data[0]?._id || '',
          siteId: prev.siteId || siteRes.data[0]?._id || '',
        }));
      })
      .catch(() => {});
  }, [createOpen]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/amc', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          contractValue: Number(form.contractValue) || 0,
        }),
      });
      setCreateOpen(false);
      setNotice('AMC contract registered successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create AMC failed');
    }
  }

  async function handleGenerateVisit(contractId: string) {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ job: { jobCode: string } }>(
        `/amc/${contractId}/generate-job`,
        { method: 'POST' },
      );
      setNotice(`Scheduled preventive job ${res.job.jobCode} created.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule job');
    }
  }

  async function handleRenew(e: React.FormEvent) {
    e.preventDefault();
    if (!renewTarget) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ renewalCode: string }>(
        `/amc/${renewTarget._id}/renew`,
        {
          method: 'POST',
          body: JSON.stringify({
            newEndDate: new Date(renewEndDate).toISOString(),
            renewalValue: renewValue ? Number(renewValue) : undefined,
          }),
        },
      );
      setRenewTarget(null);
      setNotice(`AMC renewed as ${res.renewalCode}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AMC renewal failed');
    }
  }

  const columns: ColumnDef<AmcContractRecord>[] = [
    {
      key: 'code',
      header: 'Contract ID',
      render: (r) => <span className="font-bold text-lcw-navy">{r.contractCode}</span>,
    },
    {
      key: 'title',
      header: 'Customer & Site',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.customerId?.name} &bull; {r.siteId?.siteCode}
          </p>
        </div>
      ),
    },
    {
      key: 'freq',
      header: 'Schedule',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold">{r.frequency}</p>
          <p className="text-slate-500">
            Next: {new Date(r.nextServiceDate).toLocaleDateString()}
          </p>
        </div>
      ),
    },
    {
      key: 'end',
      header: 'Expires',
      render: (r) => (
        <span className="text-xs font-medium text-lcw-navy">
          {new Date(r.endDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setPdfPreview({
                title: `AMC Agreement — ${r.contractCode}`,
                path: `/amc/${r._id}/pdf`,
                fileName: `${r.contractCode}.pdf`,
              })
            }
            className="rounded border border-lcw-navy px-2 py-1 text-xs font-bold text-lcw-navy"
          >
            AMC PDF
          </button>
          {r.renewalCode && (
            <button
              type="button"
              onClick={() =>
                setPdfPreview({
                  title: `AMC Renewal — ${r.renewalCode}`,
                  path: `/amc/${r._id}/renewal-pdf`,
                  fileName: `${r.renewalCode}.pdf`,
                })
              }
              className="rounded border border-lcw-blue px-2 py-1 text-xs font-bold text-lcw-blue"
            >
              Renewal PDF
            </button>
          )}
          {hasPermission('projects.write') && (
            <button
              type="button"
              onClick={() => {
                setRenewTarget(r);
                setRenewValue(String(r.contractValue || 0));
              }}
              className="rounded bg-lcw-navy px-2 py-1 text-xs font-bold text-white"
            >
              Renew AMC
            </button>
          )}
          {hasPermission('jobs.write') && r.status === AmcStatus.ACTIVE && (
            <button
              type="button"
              onClick={() => handleGenerateVisit(r._id)}
              className="rounded bg-lcw-blue px-2 py-1 text-xs font-bold text-lcw-white"
            >
              Preventive Job
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="AMC & Preventive Maintenance"
      subtitle="Annual Maintenance Contracts, preventive visit scheduling, and renewal tracking"
      actions={
        hasPermission('projects.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + New AMC Contract
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-lcw-blue/30 bg-lcw-blue/5 p-3 text-xs font-semibold text-lcw-blue">
          {notice}
        </div>
      )}
      <button type="button" onClick={() => void refreshExpiring()} className="mb-4 rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue">Load expiring contracts</button>
      {expiring.length > 0 && (
        <div className="mb-4 rounded-xl border border-lcw-navy/20 bg-lcw-white p-4 text-xs text-lcw-navy">
          <strong>{expiring.length} AMC contract(s)</strong> expiring within 45 days:{' '}
          {expiring.map((c) => `${c.contractCode} (${new Date(c.endDate).toLocaleDateString()})`).join(', ')}
        </div>
      )}

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No AMC contracts created yet."
        {...amcTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={amcTable.search}
              onChange={amcTable.setSearch}
              placeholder="Search contract code or title..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={amcTable.setFilter}
              onResetFilters={amcTable.resetAll}
              fields={[
                {
                  key: 'division',
                  label: 'Division',
                  value: amcTable.filters.division,
                  options: Object.values(BusinessDivision).map((d) => ({
                    value: d,
                    label: d.replace(/_/g, ' '),
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: amcTable.filters.status,
                  options: Object.values(AmcStatus).map((s) => ({
                    value: s,
                    label: s,
                  })),
                },
              ]}
            />
          </div>
        }
      />

      <Modal
        open={createOpen}
        title="Register AMC Contract"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              required
              value={form.customerId}
              onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">Select Customer...</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.customerCode} — {c.name}
                </option>
              ))}
            </select>
            <select
              required
              value={form.siteId}
              onChange={(e) => setForm((f) => ({ ...f, siteId: e.target.value }))}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">Select Site...</option>
              {sites.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.siteCode} — {s.siteName}
                </option>
              ))}
            </select>
          </div>

          <input
            required
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Contract title (e.g., 2x Passenger Lift Annual Comprehensive AMC)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={form.division}
              onChange={(e) =>
                setForm((f) => ({ ...f, division: e.target.value as BusinessDivision }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {Object.values(BusinessDivision).map((d) => (
                <option key={d} value={d}>
                  {d.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <select
              value={form.frequency}
              onChange={(e) =>
                setForm((f) => ({ ...f, frequency: e.target.value as AmcFrequency }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {Object.values(AmcFrequency).map((fq) => (
                <option key={fq} value={fq}>
                  {fq}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              value={form.contractValue}
              onChange={(e) => setForm((f) => ({ ...f, contractValue: e.target.value }))}
              placeholder="Annual Value (INR)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Start Date</label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-lcw-navy">End Date</label>
              <input
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
          >
            Create AMC Contract
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(renewTarget)}
        title={renewTarget ? `Renew AMC — ${renewTarget.contractCode}` : ''}
        onClose={() => setRenewTarget(null)}
      >
        <form onSubmit={handleRenew} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-lcw-navy">New Expiry Date *</label>
            <input
              type="date"
              required
              value={renewEndDate}
              onChange={(e) => setRenewEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <input
            type="number"
            min="0"
            value={renewValue}
            onChange={(e) => setRenewValue(e.target.value)}
            placeholder="Renewal Value (INR)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-navy py-2 text-xs font-bold text-white"
          >
            Issue AMC Renewal (`LCW-AMCR-...`)
          </button>
        </form>
      </Modal>

      <PdfPreviewModal
        open={Boolean(pdfPreview)}
        title={pdfPreview?.title || ''}
        fileName={pdfPreview?.fileName}
        pdfPath={pdfPreview?.path}
        onClose={() => setPdfPreview(null)}
      />
    </CrmShell>
  );
}

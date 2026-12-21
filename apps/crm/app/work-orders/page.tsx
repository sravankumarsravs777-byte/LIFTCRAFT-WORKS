'use client';

import React, { useEffect, useState } from 'react';
import { BusinessDivision, WorkOrderStatus } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, downloadApiFile, fetchPaginated } from '../../modules/api-client';

interface WorkOrderRow {
  _id: string;
  workOrderCode: string;
  customerName?: string;
  title: string;
  division: BusinessDivision;
  contractValue: number;
  siteAddress?: string;
  status: WorkOrderStatus;
  projectId?: string;
  createdAt: string;
}

interface CustomerOpt {
  _id: string;
  customerCode: string;
  name: string;
  billingAddress?: string;
}

export default function WorkOrdersPage() {
  const { hasPermission } = useAuth();
  const table = useServerTable<WorkOrderRow, { status: string; division: string }>({
    endpoint: '/work-orders',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '', division: '' },
  });

  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<WorkOrderRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    customerId: '',
    title: 'Elevator Supply & Installation Work Order',
    division: BusinessDivision.LIFTS_ELEVATORS,
    siteAddress: '',
    scopeOfWork: '',
    contractValue: 0,
  });

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const divParam = sp.get('division') as BusinessDivision | null;
    if (divParam && Object.values(BusinessDivision).includes(divParam)) {
      table.setFilter('division', divParam);
      setForm((prev) => ({ ...prev, division: divParam }));
    }
  }, []);

  useEffect(() => {
    if (!hasPermission('customers.read')) return;
    fetchPaginated<CustomerOpt>('/customers', { page: 1, limit: 100 })
      .then((res) => {
        setCustomers(res.data);
        if (res.data[0]) {
          setForm((prev) => ({
            ...prev,
            customerId: prev.customerId || res.data[0]._id,
            siteAddress: res.data[0].billingAddress || '',
          }));
        }
      })
      .catch(() => {});
  }, [hasPermission]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    table.setError(null);
    try {
      const created = await apiFetch<WorkOrderRow>('/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          contractValue: Number(form.contractValue) || 0,
        }),
      });
      setNotice(`Created Work Order ${created.workOrderCode}.`);
      setCreateOpen(false);
      table.reload();
    } catch (err) {
      table.setError(err instanceof Error ? err.message : 'Failed to create work order');
    } finally {
      setBusy(false);
    }
  }

  async function issueWorkOrder(row: WorkOrderRow) {
    setBusy(true);
    try {
      await apiFetch(`/work-orders/${row._id}/issue`, { method: 'POST' });
      setNotice(`Issued Work Order ${row.workOrderCode}.`);
      table.reload();
    } catch (err) {
      table.setError(err instanceof Error ? err.message : 'Failed to issue work order');
    } finally {
      setBusy(false);
    }
  }

  async function convertToProject(row: WorkOrderRow) {
    setBusy(true);
    try {
      const proj = await apiFetch<{ projectCode: string }>(
        `/work-orders/${row._id}/convert-to-project`,
        { method: 'POST' },
      );
      setNotice(`Launched Project ${proj.projectCode} from ${row.workOrderCode}.`);
      table.reload();
    } catch (err) {
      table.setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setBusy(false);
    }
  }

  const columns: ColumnDef<WorkOrderRow>[] = [
    {
      key: 'code',
      header: 'Work Order ID',
      render: (r) => <span className="font-bold text-lcw-navy">{r.workOrderCode}</span>,
    },
    {
      key: 'title',
      header: 'Customer & Scope',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.customerName || 'Customer'} • {r.siteAddress || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'value',
      header: 'Value',
      render: (r) => (
        <span className="font-semibold text-lcw-navy">
          Rs. {Number(r.contractValue || 0).toLocaleString('en-IN')}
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
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewTarget(r)}
            className="rounded bg-lcw-blue px-2.5 py-1 text-[11px] font-bold text-white"
          >
            Preview PDF
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(`/work-orders/${r._id}/pdf`, `${r.workOrderCode}.pdf`)
            }
            className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-bold text-lcw-navy"
          >
            PDF
          </button>
          {r.status === WorkOrderStatus.DRAFT && hasPermission('projects.write') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => issueWorkOrder(r)}
              className="rounded bg-lcw-navy px-2.5 py-1 text-[11px] font-bold text-white"
            >
              Issue
            </button>
          )}
          {!r.projectId && hasPermission('projects.write') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => convertToProject(r)}
              className="rounded border border-lcw-blue px-2.5 py-1 text-[11px] font-bold text-lcw-blue"
            >
              Launch Project
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Work Orders"
      subtitle="Authorize project execution from approved quotations & agreements and launch tracked field projects"
      actions={
        hasPermission('projects.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-white hover:bg-lcw-navy"
          >
            + New Work Order
          </button>
        )
      }
    >
      {table.error && (
        <div className="mb-3 rounded-lg border border-slate-300 bg-slate-100 p-3 text-xs font-semibold text-lcw-navy">
          {table.error}
        </div>
      )}
      {notice && (
        <div className="mb-3 rounded-lg border border-lcw-blue/40 bg-lcw-blue/10 p-3 text-xs font-semibold text-lcw-navy">
          {notice}
        </div>
      )}

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No work orders found."
        {...table.tableProps}
        toolbar={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TableSearch
              value={table.search}
              onChange={table.setSearch}
              placeholder="Search work order code or title..."
            />
            <TableFilters
              onFilterChange={table.setFilter}
              onResetFilters={table.resetAll}
              fields={[
                {
                  key: 'division',
                  label: 'Division',
                  value: table.filters.division,
                  options: Object.values(BusinessDivision).map((d) => ({
                    value: d,
                    label: d.replace(/_/g, ' '),
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: table.filters.status,
                  options: Object.values(WorkOrderStatus).map((s) => ({
                    value: s,
                    label: s,
                  })),
                },
              ]}
            />
          </div>
        }
      />

      <Modal open={createOpen} title="Create Work Order" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <select
            required
            value={form.customerId}
            onChange={(e) => {
              const cid = e.target.value;
              const c = customers.find((x) => x._id === cid);
              setForm((p) => ({
                ...p,
                customerId: cid,
                siteAddress: c?.billingAddress || p.siteAddress,
              }));
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="">Select Customer</option>
            {customers.map((c) => (
              <option key={c._id} value={c._id}>
                {c.customerCode} — {c.name}
              </option>
            ))}
          </select>
          <input
            required
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            placeholder="Work Order Title"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            value={form.division}
            onChange={(e) =>
              setForm((p) => ({ ...p, division: e.target.value as BusinessDivision }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            {Object.values(BusinessDivision).map((d) => (
              <option key={d} value={d}>
                {d.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            value={form.siteAddress}
            onChange={(e) => setForm((p) => ({ ...p, siteAddress: e.target.value }))}
            placeholder="Site Address"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min="0"
            value={form.contractValue}
            onChange={(e) =>
              setForm((p) => ({ ...p, contractValue: Number(e.target.value) }))
            }
            placeholder="Contract Value (INR)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={form.scopeOfWork}
            onChange={(e) => setForm((p) => ({ ...p, scopeOfWork: e.target.value }))}
            placeholder="Scope of work"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-lcw-navy py-2.5 text-xs font-bold text-white hover:bg-lcw-blue"
          >
            {busy ? 'Creating...' : 'Create Work Order'}
          </button>
        </form>
      </Modal>

      <PdfPreviewModal
        open={Boolean(previewTarget)}
        title={previewTarget ? `Work Order — ${previewTarget.workOrderCode}` : ''}
        fileName={`${previewTarget?.workOrderCode || 'work-order'}.pdf`}
        pdfPath={
          previewTarget ? `/work-orders/${previewTarget._id}/pdf?inline=true` : undefined
        }
        onClose={() => setPreviewTarget(null)}
      />
    </CrmShell>
  );
}

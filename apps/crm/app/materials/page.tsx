'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MaterialRequestStatus, normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch } from '../../modules/api-client';

interface MaterialCatalogItem {
  _id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  reorderLevel: number;
}

interface MaterialRequestRecord {
  _id: string;
  requestCode: string;
  materialId?: string;
  materialName: string;
  unit: string;
  requestedQty: number;
  approvedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  usedQty: number;
  remainingQty: number;
  returnedQty?: number;
  returnQty?: number;
  returnStatus?: string;
  returnOperationId?: string;
  workflowStatus: MaterialRequestStatus;
  siteId?: { siteCode: string; siteName: string };
  jobId?: { jobCode: string; title: string };
  requestedByTechnicianId?: { technicianCode: string; firstName: string; lastName: string };
}

interface InventoryTx {
  _id: string;
  transactionType: string;
  quantityDelta: number;
  balanceAfter: number;
  remarks?: string;
  createdAt: string;
  materialId?: { sku: string; name: string };
  materialRequestId?: { requestCode: string };
}

export default function MaterialsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<'requests' | 'catalog' | 'transactions'>('requests');
  const [dispatchTarget, setDispatchTarget] = useState<MaterialRequestRecord | null>(null);
  const requestsTable = useServerTable<MaterialRequestRecord, { status: string }>({
    endpoint: '/material-requests',
    enabled: tab === 'requests',
    urlPrefix: 'req',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '' },
  });
  const catalogTable = useServerTable<MaterialCatalogItem, { category: string }>({
    endpoint: '/materials',
    enabled: tab === 'catalog' || Boolean(dispatchTarget),
    urlPrefix: 'cat',
    initialSortBy: 'name',
    initialSortOrder: 'asc',
    initialFilters: { category: '' },
  });
  const txTable = useServerTable<InventoryTx>({
    endpoint: '/inventory/transactions',
    enabled: tab === 'transactions',
    urlPrefix: 'tx',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
  });
  const catalog = catalogTable.rows;
  const [lowStockItems, setLowStockItems] = useState<MaterialCatalogItem[]>([]);
  const [createMatOpen, setCreateMatOpen] = useState(false);
  const [restockTarget, setRestockTarget] =
    useState<MaterialCatalogItem | null>(null);
  const [restockQty, setRestockQty] = useState(10);
  const [restockVendor, setRestockVendor] = useState('');
  const [restockRef, setRestockRef] = useState('');
  const [dispatchQty, setDispatchQty] = useState(1);
  const [dispatchMatId, setDispatchMatId] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError || requestsTable.error || catalogTable.error || txTable.error;
  const setError = setLocalError;

  const [matForm, setMatForm] = useState({
    sku: '',
    name: '',
    category: 'Lifts & Elevators',
    unit: 'pcs',
    initialStock: 0,
    reorderLevel: 5,
  });

  const canApprove = hasPermission('materials.approve');

  async function loadData() {
    if (tab === 'requests') requestsTable.reload();
    else if (tab === 'catalog') catalogTable.reload();
    else txTable.reload();
  }

  async function refreshLowStock() {
    try {
      const lowRes = await apiFetch<unknown>('/materials/low-stock?limit=50');
      setLowStockItems(normalizePaginatedPayload<MaterialCatalogItem>(lowRes).data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stock alerts');
    }
  }

  async function handleRestock(e: React.FormEvent) {
    e.preventDefault();
    if (!restockTarget) return;
    setError(null);
    try {
      await apiFetch(`/materials/${restockTarget._id}/restock`, {
        method: 'POST',
        body: JSON.stringify({
          quantity: Number(restockQty),
          vendorName: restockVendor.trim() || undefined,
          invoiceReference: restockRef.trim() || undefined,
        }),
      });
      setRestockTarget(null);
      setRestockVendor('');
      setRestockRef('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restock failed');
    }
  }

  async function handleCreateMaterial(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/materials', {
        method: 'POST',
        body: JSON.stringify({
          ...matForm,
          initialStock: Number(matForm.initialStock),
          reorderLevel: Number(matForm.reorderLevel),
        }),
      });
      setCreateMatOpen(false);
      setMatForm({
        sku: '',
        name: '',
        category: 'Lifts & Elevators',
        unit: 'pcs',
        initialStock: 0,
        reorderLevel: 5,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  }

  async function handleReturnDecision(req: MaterialRequestRecord, decision: 'APPROVED' | 'REJECTED') {
    if (!window.confirm(decision === 'APPROVED' ? 'Confirm physical receipt of unused stock?' : 'Reject this return?')) return;
    try {
      await apiFetch('/material-requests/' + req._id + '/return-decision', { method: 'POST', body: JSON.stringify({ operationId: req.returnOperationId, decision }) });
      await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to review return'); }
  }
  async function handleApprove(req: MaterialRequestRecord) {
    try {
      await apiFetch(`/material-requests/${req._id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approvedQty: req.requestedQty }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  }

  async function handleReject(req: MaterialRequestRecord) {
    try {
      await apiFetch(`/material-requests/${req._id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Rejected by Admin' }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
    }
  }

  async function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!dispatchTarget) return;
    setError(null);
    try {
      await apiFetch(`/material-requests/${dispatchTarget._id}/dispatch`, {
        method: 'POST',
        body: JSON.stringify({
          dispatchedQty: Number(dispatchQty),
          materialId: dispatchMatId || undefined,
        }),
      });
      setDispatchTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dispatch failed');
    }
  }

  const reqColumns: ColumnDef<MaterialRequestRecord>[] = [
    {
      key: 'code',
      header: 'Request ID',
      render: (r) => (
        <span className="font-bold text-lcw-navy">{r.requestCode}</span>
      ),
    },
    {
      key: 'mat',
      header: 'Material & Site',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">
            {r.materialName} ({r.unit})
          </p>
          <p className="text-xs text-slate-500">
            {r.siteId ? `${r.siteId.siteCode} — ${r.siteId.siteName}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Req / App / Disp / Rec / Used / Rem',
      render: (r) => (
        <span className="font-mono text-xs text-lcw-navy">
          {r.requestedQty} / {r.approvedQty} / {r.dispatchedQty} / {r.receivedQty} /{' '}
          {r.usedQty} / <strong>{r.remainingQty}</strong>
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <><StatusBadge status={r.workflowStatus} />{r.returnStatus && <p>Return: {r.returnStatus} ({r.returnQty})</p>}{!!r.returnedQty && <p>Returned: {r.returnedQty}</p>}</>,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canApprove ? (
          <div className="flex flex-wrap gap-1.5">
            {['PENDING','PROCESSING'].includes(r.returnStatus || '') && <><button type="button" onClick={() => handleReturnDecision(r, 'APPROVED')} className="rounded bg-green-700 px-2 py-1 text-white">Confirm return</button>{r.returnStatus === 'PENDING' && <button type="button" onClick={() => handleReturnDecision(r, 'REJECTED')} className="rounded border px-2 py-1">Reject return</button>}</>}
            {r.workflowStatus === MaterialRequestStatus.REQUESTED && (
              <>
                <button
                  type="button"
                  onClick={() => handleApprove(r)}
                  className="rounded bg-lcw-blue px-2.5 py-1 text-xs font-semibold text-lcw-white"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleReject(r)}
                  className="rounded border border-lcw-navy px-2.5 py-1 text-xs font-semibold text-lcw-navy"
                >
                  Reject
                </button>
              </>
            )}
            {(r.workflowStatus === MaterialRequestStatus.APPROVED ||
              r.workflowStatus === MaterialRequestStatus.REQUESTED) && (
              <button
                type="button"
                onClick={() => {
                  setDispatchTarget(r);
                  setDispatchQty(r.approvedQty || r.requestedQty);
                  setDispatchMatId(r.materialId || catalog[0]?._id || '');
                }}
                className="rounded bg-lcw-navy px-2.5 py-1 text-xs font-semibold text-lcw-white"
              >
                Dispatch
              </button>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-400">Read only</span>
        ),
    },
  ];

  const catalogColumns: ColumnDef<MaterialCatalogItem>[] = [
    {
      key: 'sku',
      header: 'SKU',
      render: (m) => <span className="font-bold text-lcw-navy">{m.sku}</span>,
    },
    {
      key: 'name',
      header: 'Material',
      render: (m) => (
        <div>
          <p className="font-semibold text-lcw-navy">{m.name}</p>
          <p className="text-xs text-slate-500">{m.category}</p>
        </div>
      ),
    },
    {
      key: 'stock',
      header: 'Current Stock',
      render: (m) => (
        <span className="font-bold text-lcw-navy">
          {m.currentStock} {m.unit}
        </span>
      ),
    },
    {
      key: 'reorder',
      header: 'Reorder Level',
      render: (m) => (
        <span className="text-xs text-slate-600">
          {m.reorderLevel} {m.unit}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Purchase Restock',
      render: (m) =>
        canApprove ? (
          <button
            type="button"
            onClick={() => {
              setRestockTarget(m);
              setRestockQty(10);
            }}
            className="rounded bg-lcw-blue px-2.5 py-1 text-xs font-bold text-lcw-white"
          >
            + Restock
          </button>
        ) : (
          <span className="text-xs text-slate-400">-</span>
        ),
    },
  ];

  const txColumns: ColumnDef<InventoryTx>[] = [
    {
      key: 'type',
      header: 'Transaction',
      render: (t) => <StatusBadge status={t.transactionType} />,
    },
    {
      key: 'item',
      header: 'Material / Request',
      render: (t) => (
        <div className="text-xs">
          <p className="font-semibold text-lcw-navy">
            {t.materialId?.name || 'Custom Item'}
          </p>
          <p className="text-slate-500">
            {t.materialRequestId?.requestCode || t.remarks}
          </p>
        </div>
      ),
    },
    {
      key: 'delta',
      header: 'Delta',
      render: (t) => (
        <span className="font-mono text-xs font-bold text-lcw-navy">
          {t.quantityDelta > 0 ? `+${t.quantityDelta}` : t.quantityDelta}
        </span>
      ),
    },
    {
      key: 'bal',
      header: 'Balance After',
      render: (t) => <span className="font-mono text-xs">{t.balanceAfter}</span>,
    },
    {
      key: 'date',
      header: 'Timestamp',
      render: (t) => (
        <span className="text-xs text-slate-500">
          {new Date(t.createdAt).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <CrmShell
      title="Material Management & Inventory"
      subtitle="Admin-controlled request approvals, central stock dispatch, and site inventory transactions"
      actions={
        canApprove && (
          <button
            type="button"
            onClick={() => setCreateMatOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + Add Inventory Item
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2"><button type="button" onClick={() => void refreshLowStock()} className="rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue">Load low stock</button></div>
      {lowStockItems.length > 0 && (
        <div className="mb-4 rounded-xl border border-lcw-navy/25 bg-lcw-white p-4 text-xs text-lcw-navy">
          <strong>Low Stock Alert ({lowStockItems.length}):</strong>{' '}
          {lowStockItems
            .map((m) => `${m.sku} ${m.name} (${m.currentStock}/${m.reorderLevel} ${m.unit})`)
            .join(', ')}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('requests')}
          className={`rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'requests'
              ? 'bg-lcw-blue text-lcw-white'
              : 'border border-slate-200 bg-lcw-white text-lcw-navy'
          }`}
        >
          Material Requests ({requestsTable.totalRecords})
        </button>
        <button
          type="button"
          onClick={() => setTab('catalog')}
          className={`rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'catalog'
              ? 'bg-lcw-blue text-lcw-white'
              : 'border border-slate-200 bg-lcw-white text-lcw-navy'
          }`}
        >
          Central Stock ({catalogTable.totalRecords})
        </button>
        <button
          type="button"
          onClick={() => setTab('transactions')}
          className={`rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'transactions'
              ? 'bg-lcw-blue text-lcw-white'
              : 'border border-slate-200 bg-lcw-white text-lcw-navy'
          }`}
        >
          Inventory Ledger ({txTable.totalRecords})
        </button>
      </div>

      {tab === 'requests' && (
        <DataTable
          columns={reqColumns}
          rowKey={(r) => r._id}
          {...requestsTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={requestsTable.search}
                onChange={requestsTable.setSearch}
                placeholder="Search material request code..."
                className="sm:max-w-xs"
              />
              <TableFilters
                onFilterChange={requestsTable.setFilter}
                onResetFilters={requestsTable.resetAll}
                fields={[
                  {
                    key: 'status',
                    label: 'Status',
                    value: requestsTable.filters.status,
                    options: Object.values(MaterialRequestStatus).map((st) => ({
                      value: st,
                      label: st.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
            </div>
          }
        />
      )}
      {tab === 'catalog' && (
        <DataTable
          columns={catalogColumns}
          rowKey={(m) => m._id}
          {...catalogTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={catalogTable.search}
                onChange={catalogTable.setSearch}
                placeholder="Search SKU or material name..."
                className="sm:max-w-xs"
              />
            </div>
          }
        />
      )}
      {tab === 'transactions' && (
        <DataTable
          columns={txColumns}
          rowKey={(t) => t._id}
          {...txTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={txTable.search}
                onChange={txTable.setSearch}
                placeholder="Search transaction code or notes..."
                className="sm:max-w-xs"
              />
            </div>
          }
        />
      )}

      <Modal
        open={createMatOpen}
        title="Add Central Inventory Item"
        onClose={() => setCreateMatOpen(false)}
      >
        <form onSubmit={handleCreateMaterial} className="space-y-3">
          <input
            type="text"
            required
            placeholder="SKU (e.g., RAIL-T89-5M)"
            value={matForm.sku}
            onChange={(e) => setMatForm((f) => ({ ...f, sku: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            placeholder="Material Name"
            value={matForm.name}
            onChange={(e) => setMatForm((f) => ({ ...f, name: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              required
              placeholder="Unit (pcs/m)"
              value={matForm.unit}
              onChange={(e) =>
                setMatForm((f) => ({ ...f, unit: e.target.value }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              placeholder="Initial Stock"
              value={matForm.initialStock}
              onChange={(e) =>
                setMatForm((f) => ({
                  ...f,
                  initialStock: Number(e.target.value),
                }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              placeholder="Reorder Level"
              value={matForm.reorderLevel}
              onChange={(e) =>
                setMatForm((f) => ({
                  ...f,
                  reorderLevel: Number(e.target.value),
                }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Save Material
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(dispatchTarget)}
        title={
          dispatchTarget
            ? `Dispatch Materials — ${dispatchTarget.requestCode}`
            : ''
        }
        onClose={() => setDispatchTarget(null)}
      >
        {dispatchTarget && (
          <form onSubmit={handleDispatch} className="space-y-3 text-sm">
            <p className="text-xs text-slate-600">
              Requested: {dispatchTarget.requestedQty} {dispatchTarget.unit} of{' '}
              <strong>{dispatchTarget.materialName}</strong>
            </p>
            <div>
              <label className="block text-xs font-bold text-lcw-navy">
                Link Central Inventory Item (optional for custom items)
              </label>
              <select
                value={dispatchMatId}
                onChange={(e) => setDispatchMatId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Custom / Unlinked Item</option>
                {catalog.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.sku} — {m.name} (Stock: {m.currentStock} {m.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-lcw-navy">
                Dispatch Quantity
              </label>
              <input
                type="number"
                min={0.01}
                step="any"
                required
                value={dispatchQty}
                onChange={(e) => setDispatchQty(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-lcw-navy px-4 py-2 text-sm font-bold text-lcw-white"
            >
              Confirm Dispatch
            </button>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(restockTarget)}
        title={
          restockTarget
            ? `Record Purchase & Restock — ${restockTarget.sku}`
            : ''
        }
        onClose={() => setRestockTarget(null)}
      >
        {restockTarget && (
          <form onSubmit={handleRestock} className="space-y-3 text-sm">
            <p className="text-xs text-slate-600">
              {restockTarget.name} (Current: {restockTarget.currentStock}{' '}
              {restockTarget.unit})
            </p>
            <input
              type="number"
              min={0.01}
              step="any"
              required
              value={restockQty}
              onChange={(e) => setRestockQty(Number(e.target.value))}
              placeholder="Quantity Purchased"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              type="text"
              value={restockVendor}
              onChange={(e) => setRestockVendor(e.target.value)}
              placeholder="Supplier / Vendor Name (optional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              type="text"
              value={restockRef}
              onChange={(e) => setRestockRef(e.target.value)}
              placeholder="Purchase Invoice Reference (optional)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
            >
              Confirm Purchase & Add Stock
            </button>
          </form>
        )}
      </Modal>
    </CrmShell>
  );
}

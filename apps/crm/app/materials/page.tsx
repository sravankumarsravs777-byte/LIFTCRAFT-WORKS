'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BusinessDivision, MaterialRequestStatus, normalizePaginatedPayload } from '@lcw/shared';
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

interface SupplierRow {
  _id: string;
  supplierCode: string;
  name: string;
  contactPerson?: string;
  phone: string;
  gstNumber?: string;
}

interface PurchaseOrderRow {
  _id: string;
  poCode: string;
  supplierName?: string;
  division: BusinessDivision;
  grandTotal: number;
  status: string;
  createdAt: string;
}

interface MrnRow {
  _id: string;
  mrnCode: string;
  supplierName?: string;
  supplierInvoiceNo: string;
  items: Array<{ materialName: string; receivedQty: number }>;
  createdAt: string;
}

interface TransferRow {
  _id: string;
  transferCode: string;
  materialName?: string;
  quantity: number;
  fromLocation: string;
  toLocation: string;
  status: string;
}

export default function MaterialsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<
    'requests' | 'catalog' | 'transactions' | 'suppliers' | 'pos' | 'mrns' | 'transfers'
  >('requests');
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
    enabled: tab === 'catalog',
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
  const suppliersTable = useServerTable<SupplierRow>({
    endpoint: '/suppliers',
    enabled: tab === 'suppliers',
    urlPrefix: 'sup',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
  });
  const posTable = useServerTable<PurchaseOrderRow>({
    endpoint: '/purchase-orders',
    enabled: tab === 'pos',
    urlPrefix: 'po',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
  });
  const mrnsTable = useServerTable<MrnRow>({
    endpoint: '/mrns',
    enabled: tab === 'mrns',
    urlPrefix: 'mrn',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
  });
  const transfersTable = useServerTable<TransferRow>({
    endpoint: '/stock-transfers',
    enabled: tab === 'transfers',
    urlPrefix: 'stn',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
  });
  const catalog = catalogTable.rows;
  const [lowStockItems, setLowStockItems] = useState<MaterialCatalogItem[]>([]);
  const [supOptions, setSupOptions] = useState<SupplierRow[]>([]);
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [supForm, setSupForm] = useState({ name: '', phone: '', gstNumber: '', contactPerson: '', address: '' });
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poForm, setPoForm] = useState({
    supplierId: '',
    division: BusinessDivision.LIFTS_ELEVATORS,
    description: 'Elevator Traction Wire Rope & Sheaves',
    quantity: 1,
    unitPrice: 25000,
    gstRatePercent: 18,
  });
  const [mrnModalOpen, setMrnModalOpen] = useState(false);
  const [mrnForm, setMrnForm] = useState({ supplierId: '', supplierInvoiceNo: '', materialId: '', receivedQty: 1 });
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({ materialId: '', quantity: 1, fromLocation: 'Main Warehouse', toLocation: 'Site Store' });
  const [stockMoveTarget, setStockMoveTarget] = useState<{ item: MaterialCatalogItem; mode: 'issue' | 'return' | 'damaged' } | null>(null);
  const [stockMoveQty, setStockMoveQty] = useState('1');
  const [stockMoveRemarks, setStockMoveRemarks] = useState('');
  const [poPreview, setPoPreview] = useState<PurchaseOrderRow | null>(null);
  const [createMatOpen, setCreateMatOpen] = useState(false);
  const [restockTarget, setRestockTarget] =
    useState<MaterialCatalogItem | null>(null);
  const [restockQty, setRestockQty] = useState(10);
  const [restockVendor, setRestockVendor] = useState('');
  const [restockRef, setRestockRef] = useState('');
  const [dispatchTarget, setDispatchTarget] =
    useState<MaterialRequestRecord | null>(null);
  const [dispatchQty, setDispatchQty] = useState(1);
  const [dispatchMatId, setDispatchMatId] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const error =
    localError ||
    requestsTable.error ||
    catalogTable.error ||
    txTable.error ||
    suppliersTable.error ||
    posTable.error ||
    mrnsTable.error ||
    transfersTable.error;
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
  const canWrite = hasPermission('materials.write') || canApprove;

  async function ensureDropdowns() {
    if (supOptions.length === 0) {
      fetchPaginated<SupplierRow>('/suppliers', { page: 1, limit: 100 })
        .then((r) => {
          setSupOptions(r.data);
          if (r.data[0]) {
            setPoForm((p) => ({ ...p, supplierId: p.supplierId || r.data[0]._id }));
            setMrnForm((p) => ({ ...p, supplierId: p.supplierId || r.data[0]._id }));
          }
        })
        .catch(() => {});
    }
    if (catalog.length === 0) catalogTable.reload();
  }

  const loadData = useCallback(async () => {
    if (tab === 'requests') requestsTable.reload();
    if (tab === 'catalog') catalogTable.reload();
    if (tab === 'transactions') txTable.reload();
    try {
      const lowRes = await apiFetch<unknown>('/materials/low-stock?limit=50');
      setLowStockItems(normalizePaginatedPayload<MaterialCatalogItem>(lowRes).data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load materials');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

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

  useEffect(() => {
    loadData();
  }, [loadData]);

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
      render: (r) => <StatusBadge status={r.workflowStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canApprove ? (
          <div className="flex flex-wrap gap-1.5">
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
      header: 'Stock Actions',
      render: (m) => (
        <div className="flex flex-wrap gap-1.5">
          {canApprove && (
            <button
              type="button"
              onClick={() => {
                setRestockTarget(m);
                setRestockQty(10);
              }}
              className="rounded bg-lcw-blue px-2 py-1 text-[11px] font-bold text-lcw-white"
            >
              + Restock
            </button>
          )}
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => setStockMoveTarget({ item: m, mode: 'issue' })}
                className="rounded border border-lcw-navy px-2 py-1 text-[11px] font-bold text-lcw-navy"
              >
                Issue
              </button>
              <button
                type="button"
                onClick={() => setStockMoveTarget({ item: m, mode: 'return' })}
                className="rounded border border-lcw-blue px-2 py-1 text-[11px] font-bold text-lcw-blue"
              >
                Return
              </button>
              <button
                type="button"
                onClick={() => setStockMoveTarget({ item: m, mode: 'damaged' })}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700"
              >
                Damaged
              </button>
            </>
          )}
        </div>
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
        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => setSupModalOpen(true)}
                className="rounded-lg border border-lcw-navy px-3 py-2 text-xs font-bold text-lcw-navy"
              >
                + Supplier
              </button>
              <button
                type="button"
                onClick={() => {
                  ensureDropdowns();
                  setPoModalOpen(true);
                }}
                className="rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue"
              >
                + Purchase Order
              </button>
              <button
                type="button"
                onClick={() => {
                  ensureDropdowns();
                  setMrnModalOpen(true);
                }}
                className="rounded-lg bg-lcw-navy px-3 py-2 text-xs font-bold text-white"
              >
                + Record MRN
              </button>
              <button
                type="button"
                onClick={() => {
                  ensureDropdowns();
                  setTransferModalOpen(true);
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-lcw-navy"
              >
                Transfer Stock
              </button>
            </>
          )}
          {canApprove && (
            <button
              type="button"
              onClick={() => setCreateMatOpen(true)}
              className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
            >
              + Add Inventory Item
            </button>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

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
        {(
          [
            ['suppliers', 'Suppliers'],
            ['pos', 'Purchase Orders'],
            ['mrns', 'MRN Receipts'],
            ['transfers', 'Stock Transfers'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              tab === k
                ? 'bg-lcw-blue text-lcw-white'
                : 'border border-slate-200 bg-lcw-white text-lcw-navy'
            }`}
          >
            {lbl}
          </button>
        ))}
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
      {tab === 'suppliers' && (
        <DataTable
          columns={[
            { key: 'code', header: 'Code', render: (s: SupplierRow) => <span className="font-bold text-lcw-navy">{s.supplierCode}</span> },
            { key: 'name', header: 'Supplier Name', render: (s: SupplierRow) => s.name },
            { key: 'phone', header: 'Phone', render: (s: SupplierRow) => s.phone },
            { key: 'gst', header: 'GSTIN', render: (s: SupplierRow) => s.gstNumber || '-' },
          ]}
          rowKey={(s) => s._id}
          {...suppliersTable.tableProps}
        />
      )}
      {tab === 'pos' && (
        <DataTable
          columns={[
            { key: 'code', header: 'PO Code', render: (p: PurchaseOrderRow) => <span className="font-bold text-lcw-navy">{p.poCode}</span> },
            { key: 'sup', header: 'Supplier', render: (p: PurchaseOrderRow) => p.supplierName || '-' },
            { key: 'total', header: 'Total (INR)', render: (p: PurchaseOrderRow) => `Rs. ${Number(p.grandTotal || 0).toLocaleString('en-IN')}` },
            { key: 'status', header: 'Status', render: (p: PurchaseOrderRow) => <StatusBadge status={p.status} /> },
            {
              key: 'act',
              header: 'Actions',
              render: (p: PurchaseOrderRow) => (
                <div className="flex gap-2">
                  <button type="button" onClick={() => setPoPreview(p)} className="text-xs font-bold text-lcw-blue hover:underline">
                    PO PDF
                  </button>
                  <button type="button" onClick={() => downloadApiFile(`/purchase-orders/${p._id}/pdf`, `${p.poCode}.pdf`)} className="text-xs font-bold text-lcw-navy hover:underline">
                    Download
                  </button>
                </div>
              ),
            },
          ]}
          rowKey={(p) => p._id}
          {...posTable.tableProps}
        />
      )}
      {tab === 'mrns' && (
        <DataTable
          columns={[
            { key: 'code', header: 'MRN Code', render: (m: MrnRow) => <span className="font-bold text-lcw-navy">{m.mrnCode}</span> },
            { key: 'sup', header: 'Supplier', render: (m: MrnRow) => m.supplierName || '-' },
            { key: 'inv', header: 'Supplier Inv No', render: (m: MrnRow) => m.supplierInvoiceNo },
            { key: 'items', header: 'Lines Received', render: (m: MrnRow) => `${m.items?.length || 0} item(s)` },
          ]}
          rowKey={(m) => m._id}
          {...mrnsTable.tableProps}
        />
      )}
      {tab === 'transfers' && (
        <DataTable
          columns={[
            { key: 'code', header: 'Transfer No', render: (t: TransferRow) => <span className="font-bold text-lcw-navy">{t.transferCode}</span> },
            { key: 'mat', header: 'Material', render: (t: TransferRow) => t.materialName || '-' },
            { key: 'qty', header: 'Qty', render: (t: TransferRow) => t.quantity },
            { key: 'route', header: 'Route', render: (t: TransferRow) => `${t.fromLocation} -> ${t.toLocation}` },
            { key: 'status', header: 'Status', render: (t: TransferRow) => <StatusBadge status={t.status} /> },
          ]}
          rowKey={(t) => t._id}
          {...transfersTable.tableProps}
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

      {/* Supplier Modal */}
      <Modal open={supModalOpen} title="Add Supplier" onClose={() => setSupModalOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await apiFetch('/suppliers', { method: 'POST', body: JSON.stringify(supForm) });
              setSupModalOpen(false);
              setSupForm({ name: '', phone: '', gstNumber: '', contactPerson: '', address: '' });
              suppliersTable.reload();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Supplier creation failed');
            }
          }}
          className="space-y-3 text-xs"
        >
          <input required value={supForm.name} onChange={(e) => setSupForm((p) => ({ ...p, name: e.target.value }))} placeholder="Supplier Name *" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required value={supForm.phone} onChange={(e) => setSupForm((p) => ({ ...p, phone: e.target.value }))} placeholder="Phone *" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input value={supForm.gstNumber} onChange={(e) => setSupForm((p) => ({ ...p, gstNumber: e.target.value }))} placeholder="GSTIN" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input value={supForm.contactPerson} onChange={(e) => setSupForm((p) => ({ ...p, contactPerson: e.target.value }))} placeholder="Contact Person" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white">Save Supplier</button>
        </form>
      </Modal>

      {/* PO Modal */}
      <Modal open={poModalOpen} title="Issue Purchase Order" onClose={() => setPoModalOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await apiFetch('/purchase-orders', {
                method: 'POST',
                body: JSON.stringify({
                  supplierId: poForm.supplierId,
                  division: poForm.division,
                  gstRatePercent: Number(poForm.gstRatePercent),
                  items: [{ description: poForm.description, quantity: Number(poForm.quantity), unit: 'pcs', unitPrice: Number(poForm.unitPrice) }],
                }),
              });
              setPoModalOpen(false);
              posTable.reload();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'PO creation failed');
            }
          }}
          className="space-y-3 text-xs"
        >
          <select required value={poForm.supplierId} onChange={(e) => setPoForm((p) => ({ ...p, supplierId: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2">
            <option value="">Select Supplier</option>
            {supOptions.map((s) => <option key={s._id} value={s._id}>{s.supplierCode} — {s.name}</option>)}
          </select>
          <input required value={poForm.description} onChange={(e) => setPoForm((p) => ({ ...p, description: e.target.value }))} placeholder="Item Description" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-3 gap-2">
            <input type="number" min="1" value={poForm.quantity} onChange={(e) => setPoForm((p) => ({ ...p, quantity: Number(e.target.value) }))} placeholder="Qty" className="rounded-lg border border-slate-300 px-2 py-2" />
            <input type="number" min="0" value={poForm.unitPrice} onChange={(e) => setPoForm((p) => ({ ...p, unitPrice: Number(e.target.value) }))} placeholder="Rate" className="rounded-lg border border-slate-300 px-2 py-2" />
            <input type="number" min="0" value={poForm.gstRatePercent} onChange={(e) => setPoForm((p) => ({ ...p, gstRatePercent: Number(e.target.value) }))} placeholder="GST %" className="rounded-lg border border-slate-300 px-2 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white">Create & Issue PO</button>
        </form>
      </Modal>

      {/* MRN Modal */}
      <Modal open={mrnModalOpen} title="Record Material Receipt Note (MRN)" onClose={() => setMrnModalOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await apiFetch('/mrns', {
                method: 'POST',
                body: JSON.stringify({
                  supplierId: mrnForm.supplierId,
                  supplierInvoiceNo: mrnForm.supplierInvoiceNo,
                  items: [{ materialId: mrnForm.materialId, receivedQty: Number(mrnForm.receivedQty) }],
                }),
              });
              setMrnModalOpen(false);
              mrnsTable.reload();
              catalogTable.reload();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'MRN failed');
            }
          }}
          className="space-y-3 text-xs"
        >
          <select required value={mrnForm.supplierId} onChange={(e) => setMrnForm((p) => ({ ...p, supplierId: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2">
            <option value="">Select Supplier</option>
            {supOptions.map((s) => <option key={s._id} value={s._id}>{s.supplierCode} — {s.name}</option>)}
          </select>
          <input required value={mrnForm.supplierInvoiceNo} onChange={(e) => setMrnForm((p) => ({ ...p, supplierInvoiceNo: e.target.value }))} placeholder="Supplier Invoice No *" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <select required value={mrnForm.materialId} onChange={(e) => setMrnForm((p) => ({ ...p, materialId: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2">
            <option value="">Select Material SKU</option>
            {catalog.map((m) => <option key={m._id} value={m._id}>{m.sku} — {m.name}</option>)}
          </select>
          <input type="number" min="1" value={mrnForm.receivedQty} onChange={(e) => setMrnForm((p) => ({ ...p, receivedQty: Number(e.target.value) }))} placeholder="Received Qty" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white">Receive Stock & Save MRN</button>
        </form>
      </Modal>

      {/* Transfer Modal */}
      <Modal open={transferModalOpen} title="Transfer Warehouse Stock" onClose={() => setTransferModalOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await apiFetch('/stock-transfers', {
                method: 'POST',
                body: JSON.stringify({ ...transferForm, quantity: Number(transferForm.quantity) }),
              });
              setTransferModalOpen(false);
              transfersTable.reload();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Transfer failed');
            }
          }}
          className="space-y-3 text-xs"
        >
          <select required value={transferForm.materialId} onChange={(e) => setTransferForm((p) => ({ ...p, materialId: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2">
            <option value="">Select Material</option>
            {catalog.map((m) => <option key={m._id} value={m._id}>{m.sku} — {m.name} (Stock: {m.currentStock})</option>)}
          </select>
          <input type="number" min="1" value={transferForm.quantity} onChange={(e) => setTransferForm((p) => ({ ...p, quantity: Number(e.target.value) }))} placeholder="Quantity" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required value={transferForm.fromLocation} onChange={(e) => setTransferForm((p) => ({ ...p, fromLocation: e.target.value }))} placeholder="Source Location" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <input required value={transferForm.toLocation} onChange={(e) => setTransferForm((p) => ({ ...p, toLocation: e.target.value }))} placeholder="Destination Site / Store" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white">Record Transfer</button>
        </form>
      </Modal>

      {/* Issue / Return / Damaged Modal */}
      <Modal
        open={Boolean(stockMoveTarget)}
        title={stockMoveTarget ? `${stockMoveTarget.mode.toUpperCase()} Stock — ${stockMoveTarget.item.name}` : ''}
        onClose={() => setStockMoveTarget(null)}
      >
        {stockMoveTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              try {
                await apiFetch(`/materials/${stockMoveTarget.item._id}/${stockMoveTarget.mode}`, {
                  method: 'POST',
                  body: JSON.stringify({ quantity: Number(stockMoveQty), remarks: stockMoveRemarks.trim() || undefined }),
                });
                setStockMoveTarget(null);
                setStockMoveRemarks('');
                catalogTable.reload();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Stock adjustment failed');
              }
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-slate-600">Current Stock: {stockMoveTarget.item.currentStock} {stockMoveTarget.item.unit}</p>
            <input type="number" min="1" required value={stockMoveQty} onChange={(e) => setStockMoveQty(e.target.value)} placeholder="Quantity" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            <input value={stockMoveRemarks} onChange={(e) => setStockMoveRemarks(e.target.value)} placeholder="Remarks / Project Ref" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            <button type="submit" className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white">Confirm {stockMoveTarget.mode.toUpperCase()}</button>
          </form>
        )}
      </Modal>

      <PdfPreviewModal
        open={Boolean(poPreview)}
        title={poPreview ? `Purchase Order — ${poPreview.poCode}` : ''}
        fileName={`${poPreview?.poCode || 'po'}.pdf`}
        pdfPath={poPreview ? `/purchase-orders/${poPreview._id}/pdf?inline=true` : undefined}
        onClose={() => setPoPreview(null)}
      />
    </CrmShell>
  );
}

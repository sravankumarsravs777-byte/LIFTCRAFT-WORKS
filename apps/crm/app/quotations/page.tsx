'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BusinessDivision,
  QuotationItemType,
  QuotationStatus,
} from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch, downloadApiFile } from '../../modules/api-client';

interface ProjectOption {
  _id: string;
  projectCode: string;
  title: string;
  division: BusinessDivision;
}

interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
  companyName?: string;
}

interface QuotationLineItem {
  itemType: QuotationItemType;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

interface QuotationRecord {
  _id: string;
  quotationCode: string;
  version: number;
  title: string;
  division: BusinessDivision;
  status: QuotationStatus;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  gstRatePercent: number;
  gstAmount: number;
  grandTotal: number;
  serviceSubtotal: number;
  materialSubtotal: number;
  labourSubtotal: number;
  notes?: string;
  rejectionReason?: string;
  customerId?: CustomerOption;
  projectId?: { _id: string; projectCode: string; title: string };
  items: QuotationLineItem[];
  history?: Array<{
    action: string;
    version: number;
    grandTotal: number;
    note?: string;
    recordedAt: string;
    actorUserId?: { fullName: string };
  }>;
  createdAt: string;
}

interface DraftLine {
  itemType: QuotationItemType;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

export default function QuotationsPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<QuotationRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get('new') === '1' &&
      hasPermission('quotations.write')
    ) {
      setCreateOpen(true);
    }
  }, [hasPermission]);
  const [selected, setSelected] = useState<QuotationRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<QuotationRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('existing');
  const [customerId, setCustomerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [newCustCompany, setNewCustCompany] = useState('');
  const [newCustMobile, setNewCustMobile] = useState('');
  const [newCustGst, setNewCustGst] = useState('');
  const [title, setTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [division, setDivision] = useState<BusinessDivision>(
    BusinessDivision.LIFTS_ELEVATORS,
  );
  const [discountPercent, setDiscountPercent] = useState('0');
  const [gstRatePercent, setGstRatePercent] = useState('18');
  const [validUntil, setValidUntil] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState(
    '50% advance, 40% material delivery, 10% commissioning handover. Validity 30 days.',
  );
  const [issueImmediately, setIssueImmediately] = useState(false);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftLine[]>([
    {
      itemType: QuotationItemType.SERVICE,
      description: 'Lift supply & installation package',
      quantity: 1,
      unit: 'lot',
      unitPrice: 250000,
    },
  ]);

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [qRes, cRes, pRes] = await Promise.all([
        apiFetch<{ items: QuotationRecord[] }>(`/quotations?${qs.toString()}`),
        apiFetch<{ items: CustomerOption[] }>('/customers?limit=100'),
        apiFetch<{ items: ProjectOption[] }>('/projects?limit=100'),
      ]);
      setRows(qRes.items);
      setCustomers(cRes.items);
      setProjects(pRes.items);
      if (!customerId && cRes.items.length > 0) {
        setCustomerId(cRes.items[0]._id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quotations');
    }
  }, [statusFilter, search, customerId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const draftSubtotal = items.reduce(
    (acc, item) => acc + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0,
  );
  const draftDiscount = (draftSubtotal * (Number(discountPercent) || 0)) / 100;
  const draftTaxable = Math.max(0, draftSubtotal - draftDiscount);
  const draftGst = (draftTaxable * (Number(gstRatePercent) || 0)) / 100;
  const draftTotal = draftTaxable + draftGst;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/quotations', {
        method: 'POST',
        body: JSON.stringify({
          ...(customerMode === 'new'
            ? {
                newCustomer: {
                  name: newCustName.trim(),
                  companyName: newCustCompany.trim() || undefined,
                  primaryMobile: newCustMobile.trim(),
                  gstNumber: newCustGst.trim() || undefined,
                },
              }
            : { customerId: customerId || undefined }),
          projectId: projectId || undefined,
          title,
          projectDescription: projectDescription.trim() || undefined,
          division,
          discountPercent: Number(discountPercent) || 0,
          gstRatePercent: Number(gstRatePercent) || 0,
          validUntil: validUntil || undefined,
          termsAndConditions: termsAndConditions.trim() || undefined,
          issueImmediately,
          notes: notes.trim() || undefined,
          items: items.map((i) => ({
            ...i,
            quantity: Number(i.quantity),
            unitPrice: Number(i.unitPrice),
          })),
        }),
      });
      setCreateOpen(false);
      setTitle('');
      setProjectDescription('');
      setNewCustName('');
      setNewCustCompany('');
      setNewCustMobile('');
      setNewCustGst('');
      setNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create quotation');
    }
  }

  async function runAction(path: string, body?: unknown) {
    setError(null);
    try {
      const updated = await apiFetch<QuotationRecord>(path, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      setSelected(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  }

  async function handleConvertToProject(id: string) {
    setError(null);
    try {
      const res = await apiFetch<{ quotation: QuotationRecord }>(
        `/quotations/${id}/convert-to-project`,
        { method: 'POST' },
      );
      setSelected(res.quotation);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    }
  }

  const columns: ColumnDef<QuotationRecord>[] = [
    {
      key: 'code',
      header: 'Quotation ID',
      render: (r) => (
        <button
          type="button"
          onClick={() => apiFetch<QuotationRecord>(`/quotations/${r._id}`).then(setSelected)}
          className="font-bold text-lcw-blue hover:underline"
        >
          {r.quotationCode} (v{r.version})
        </button>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">
            {r.customerId?.name || 'Customer'}
          </p>
          <p className="text-xs text-slate-500">{r.customerId?.customerCode}</p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Proposal',
      render: (r) => (
        <div>
          <p className="font-medium text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.division.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Grand Total',
      render: (r) => (
        <span className="font-bold text-lcw-navy">
          Rs. {r.grandTotal.toLocaleString('en-IN')}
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
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => apiFetch<QuotationRecord>(`/quotations/${r._id}`).then(setSelected)}
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Inspect
          </button>
          <button
            type="button"
            onClick={() => setPreviewDoc(r)}
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(
                `/quotations/${r._id}/pdf`,
                `${r.quotationCode}-v${r.version}.pdf`,
              ).catch((err) =>
                setError(err instanceof Error ? err.message : 'PDF export failed'),
              )
            }
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            PDF
          </button>
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Quotations & Proposals"
      subtitle="Generate itemized service, material & labour quotes with GST, approvals, and project conversion"
      actions={
        hasPermission('quotations.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white hover:bg-lcw-navy"
          >
            + New Quotation
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-5 grid gap-3 rounded-xl border border-slate-200 bg-lcw-white p-4 sm:grid-cols-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search quotation code or title..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-lcw-navy"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-lcw-navy"
        >
          <option value="">All Statuses</option>
          {Object.values(QuotationStatus).map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={loadData}
          className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
        >
          Refresh List
        </button>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        emptyMessage="No quotations found."
      />

      <Modal
        open={createOpen}
        title="Create New Commercial Quotation"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-lcw-bg p-2.5 text-xs">
            <label className="flex items-center gap-1.5 font-bold text-lcw-navy">
              <input
                type="radio"
                checked={customerMode === 'existing'}
                onChange={() => setCustomerMode('existing')}
              />
              Existing Customer
            </label>
            <label className="flex items-center gap-1.5 font-bold text-lcw-navy">
              <input
                type="radio"
                checked={customerMode === 'new'}
                onChange={() => setCustomerMode('new')}
              />
              Create New Customer Inline
            </label>
          </div>

          {customerMode === 'new' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                required
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="Customer Full Name *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={newCustMobile}
                onChange={(e) => setNewCustMobile(e.target.value)}
                placeholder="Mobile (+91 / 10-digit) *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={newCustCompany}
                onChange={(e) => setNewCustCompany(e.target.value)}
                placeholder="Company Name (optional)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={newCustGst}
                onChange={(e) => setNewCustGst(e.target.value)}
                placeholder="GSTIN (optional)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-lcw-navy">Customer *</label>
                <select
                  required={!projectId}
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.customerCode} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-lcw-navy">Link Project (Optional)</label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Standalone Manual Quote</option>
                  {projects.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.projectCode} — {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-lcw-navy">Division *</label>
            <select
              value={division}
              onChange={(e) => setDivision(e.target.value as BusinessDivision)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {Object.values(BusinessDivision).map((d) => (
                <option key={d} value={d}>
                  {d.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-lcw-navy">Quotation Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 2x 13-Passenger Elevator Supply & Commissioning"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <input
            value={projectDescription}
            onChange={(e) => setProjectDescription(e.target.value)}
            placeholder="Project Scope / Description (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase text-lcw-navy">
                Line Items (Service / Material / Labour)
              </p>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      itemType: QuotationItemType.MATERIAL,
                      description: '',
                      quantity: 1,
                      unit: 'unit',
                      unitPrice: 0,
                    },
                  ])
                }
                className="text-xs font-bold text-lcw-blue hover:underline"
              >
                + Add Line
              </button>
            </div>
            {items.map((item, idx) => (
              <div key={idx} className="grid gap-2 border-t border-slate-100 pt-2 sm:grid-cols-12">
                <select
                  value={item.itemType}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, itemType: e.target.value as QuotationItemType }
                          : row,
                      ),
                    )
                  }
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-3"
                >
                  {Object.values(QuotationItemType).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={item.description}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, description: e.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Description"
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-4"
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={item.quantity}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, quantity: Number(e.target.value) } : row,
                      ),
                    )
                  }
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-2"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={item.unitPrice}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, unitPrice: Number(e.target.value) } : row,
                      ),
                    )
                  }
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-2"
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-xs font-bold text-slate-500 hover:text-lcw-navy sm:col-span-1"
                  >
                    X
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Discount (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-lcw-navy">GST Rate (%)</label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.1"
                value={gstRatePercent}
                onChange={(e) => setGstRatePercent(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-lg bg-lcw-bg p-3 text-xs font-semibold text-lcw-navy">
            Subtotal: Rs. {draftSubtotal.toLocaleString('en-IN')} &bull; GST: Rs.{' '}
            {draftGst.toLocaleString('en-IN')} &bull; Estimated Total:{' '}
            <span className="font-bold text-lcw-blue">
              Rs. {draftTotal.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Valid Until</label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <label className="mt-5 flex items-center gap-2 text-xs font-semibold text-lcw-navy">
              <input
                type="checkbox"
                checked={issueImmediately}
                onChange={(e) => setIssueImmediately(e.target.checked)}
              />
              Issue quote (`LCW-QUO-...`) immediately (Sent)
            </label>
          </div>

          <textarea
            value={termsAndConditions}
            onChange={(e) => setTermsAndConditions(e.target.value)}
            rows={2}
            placeholder="Terms & conditions..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Internal / proposal notes..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white hover:bg-lcw-navy"
          >
            {issueImmediately ? 'Issue & Send Quotation' : 'Save Quotation Draft (No Number Consumed)'}
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        title={selected ? `${selected.quotationCode} — ${selected.title}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge status={selected.status} />
              <span className="text-xs font-bold text-lcw-navy">
                v{selected.version} &bull; Customer: {selected.customerId?.name}
              </span>
            </div>

            <div className="space-y-2 md:hidden">
              {selected.items.map((item, idx) => (
                <article
                  key={idx}
                  className="rounded-lg border border-slate-200 bg-lcw-bg/50 p-3"
                >
                  <p className="font-bold text-lcw-navy">{item.description}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="text-slate-500">Type</dt>
                      <dd className="font-semibold">{item.itemType}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Quantity</dt>
                      <dd className="font-semibold">{item.quantity} {item.unit}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Rate</dt>
                      <dd className="font-semibold">Rs. {item.unitPrice.toLocaleString('en-IN')}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Total</dt>
                      <dd className="font-semibold">Rs. {item.lineTotal.toLocaleString('en-IN')}</dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
            <div
              className="hidden max-w-full overflow-x-auto rounded-lg border border-slate-200 md:block"
              role="region"
              aria-label="Quotation line items"
              tabIndex={0}
            >
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="bg-lcw-bg text-lcw-navy">
                  <tr>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="px-3 py-2">Rate</th>
                    <th className="px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selected.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-semibold">{item.itemType}</td>
                      <td className="px-3 py-2">{item.description}</td>
                      <td className="px-3 py-2">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="px-3 py-2">
                        Rs. {item.unitPrice.toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-2 font-bold">
                        Rs. {item.lineTotal.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg bg-lcw-bg p-3 text-xs space-y-1">
              <p>Subtotal: Rs. {selected.subtotal.toLocaleString('en-IN')}</p>
              <p>
                Discount ({selected.discountPercent}%): - Rs.{' '}
                {selected.discountAmount.toLocaleString('en-IN')}
              </p>
              <p>
                GST ({selected.gstRatePercent}%): + Rs.{' '}
                {selected.gstAmount.toLocaleString('en-IN')}
              </p>
              <p className="text-sm font-bold text-lcw-navy">
                Grand Total: Rs. {selected.grandTotal.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadApiFile(
                    `/quotations/${selected._id}/pdf`,
                    `${selected.quotationCode}-v${selected.version}.pdf`,
                  ).catch((err) =>
                    setError(err instanceof Error ? err.message : 'Download failed'),
                  )
                }
                className="rounded-lg border border-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-navy"
              >
                Download PDF
              </button>

              {selected.status === QuotationStatus.DRAFT &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() => runAction(`/quotations/${selected._id}/send`, {})}
                    className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Issue & Mark Sent
                  </button>
                )}

              {selected.status === QuotationStatus.SENT &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() => runAction(`/quotations/${selected._id}/viewed`, {})}
                    className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue"
                  >
                    Mark Viewed
                  </button>
                )}

              {(selected.status === QuotationStatus.DRAFT ||
                selected.status === QuotationStatus.SENT ||
                selected.status === QuotationStatus.VIEWED) &&
                hasPermission('quotations.approve') && (
                  <>
                    <button
                      type="button"
                      onClick={() => runAction(`/quotations/${selected._id}/accept`, {})}
                      className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                    >
                      Mark Accepted
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(`/quotations/${selected._id}/approve`, {})}
                      className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-white"
                    >
                      Approve Quote
                    </button>
                  </>
                )}

              {(selected.status === QuotationStatus.APPROVED ||
                selected.status === QuotationStatus.ACCEPTED) &&
                hasPermission('projects.write') && (
                  <button
                    type="button"
                    onClick={() => handleConvertToProject(selected._id)}
                    className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Convert to Project
                  </button>
                )}

              {(selected.status === QuotationStatus.SENT ||
                selected.status === QuotationStatus.VIEWED) &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() => runAction(`/quotations/${selected._id}/expire`, {})}
                    className="rounded-lg border border-slate-400 px-3 py-1.5 text-xs font-bold text-slate-700"
                  >
                    Mark Expired
                  </button>
                )}
            </div>

            {(selected.status === QuotationStatus.DRAFT ||
              selected.status === QuotationStatus.SENT) &&
              hasPermission('quotations.approve') && (
                <div className="flex gap-2 pt-2">
                  <input
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Rejection reason (min 3 chars)..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={rejectReason.trim().length < 3}
                    onClick={() => {
                      runAction(`/quotations/${selected._id}/reject`, {
                        reason: rejectReason.trim(),
                      });
                      setRejectReason('');
                    }}
                    className="rounded-lg border border-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-navy disabled:opacity-40"
                  >
                    Reject
                  </button>
                </div>
              )}

            {selected.history && selected.history.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs font-bold uppercase text-slate-500">
                  Revision History
                </p>
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {selected.history.map((h, i) => (
                    <li key={i}>
                      <strong>{h.action}</strong> (v{h.version}) &mdash; Rs.{' '}
                      {h.grandTotal.toLocaleString('en-IN')} &bull;{' '}
                      {h.note || ''} &bull;{' '}
                      {new Date(h.recordedAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      <PdfPreviewModal
        open={Boolean(previewDoc)}
        title={previewDoc ? `Quotation Preview — ${previewDoc.quotationCode}` : ''}
        fileName={`${previewDoc?.quotationCode || 'quotation'}-v${previewDoc?.version || 1}.pdf`}
        pdfPath={previewDoc ? `/quotations/${previewDoc._id}/pdf` : undefined}
        onClose={() => setPreviewDoc(null)}
      />
    </CrmShell>
  );
}

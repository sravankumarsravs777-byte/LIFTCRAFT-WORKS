'use client';

import React, { useEffect, useState } from 'react';
import {
  BusinessDivision,
  GstSupplyType,
  QuotationItemType,
  QuotationStatus,
} from '@lcw/shared';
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
import {
  CustomerOption,
  DEFAULT_CCTV_SAFETY_FEATURES,
  DEFAULT_CCTV_SCOPE_OF_SUPPLY,
  DEFAULT_ELECTRICAL_SAFETY_FEATURES,
  DEFAULT_ELECTRICAL_SCOPE_OF_SUPPLY,
  DEFAULT_SAFETY_FEATURES,
  DEFAULT_SCOPE_OF_SUPPLY,
  ProjectOption,
  QuotationFormState,
  QuotationRecord,
  applyDivisionPresetToForm,
  buildQuotationRequestPayload,
  computeFormPricingPreview,
  createInitialQuotationFormState,
  populateFormFromQuotation,
} from '../../modules/quotation-form';

export default function QuotationsPage() {
  const { hasPermission } = useAuth();
  const quotationsTable = useServerTable<
    QuotationRecord,
    { status: string; division: string }
  >({
    endpoint: '/quotations',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '', division: '' },
  });
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const error = quotationsTable.error;
  const setError = quotationsTable.setError;
  const loadData = quotationsTable.reload;

  const [formOpen, setFormOpen] = useState(false);
  const [editingQuotationId, setEditingQuotationId] = useState<string | null>(null);
  const [form, setForm] = useState<QuotationFormState>(() =>
    createInitialQuotationFormState(),
  );
  const [activeTab, setActiveTab] = useState<
    'commercial' | 'specs' | 'cabin' | 'terms'
  >('commercial');
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<QuotationRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<QuotationRecord | null>(null);
  const [draftPreviewPayload, setDraftPreviewPayload] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const divParam = sp.get('division') as BusinessDivision | null;
    const validDiv =
      divParam && Object.values(BusinessDivision).includes(divParam)
        ? divParam
        : null;
    if (validDiv) {
      quotationsTable.setFilter('division', validDiv);
    }
    if (sp.get('new') === '1' && hasPermission('quotations.write')) {
      setForm(
        createInitialQuotationFormState('', validDiv || BusinessDivision.LIFTS_ELEVATORS),
      );
      setEditingQuotationId(null);
      setFormOpen(true);
    }
  }, [hasPermission]);

  useEffect(() => {
    Promise.all([
      fetchPaginated<CustomerOption>('/customers', { page: 1, limit: 100 }),
      fetchPaginated<ProjectOption>('/projects', { page: 1, limit: 100 }),
    ])
      .then(([cRes, pRes]) => {
        setCustomers(cRes.data);
        setProjects(pRes.data);
        if (cRes.data.length > 0) {
          setForm((prev) =>
            prev.customerId ? prev : { ...prev, customerId: cRes.data[0]._id },
          );
        }
      })
      .catch(() => {});
  }, []);

  const pricingPreview = computeFormPricingPreview(form);

  function openNewQuotationModal() {
    setEditingQuotationId(null);
    setActiveTab('commercial');
    setForm(createInitialQuotationFormState(customers[0]?._id || ''));
    setFormOpen(true);
  }

  function openEditDraftModal(doc: QuotationRecord) {
    setEditingQuotationId(doc._id);
    setActiveTab('commercial');
    setForm(populateFormFromQuotation(doc));
    setSelected(null);
    setFormOpen(true);
  }

  function handleDraftPreview() {
    setError(null);
    const payload = buildQuotationRequestPayload(form, { forPreview: true });
    setDraftPreviewPayload(payload);
  }

  function handleImageUpload(
    file: File | undefined,
    onLoad: (dataUri: string) => void,
  ) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoad(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveQuotation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = buildQuotationRequestPayload(form, {
        forPreview: false,
        isUpdate: Boolean(editingQuotationId),
      });
      if (editingQuotationId) {
        await apiFetch(`/quotations/${editingQuotationId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/quotations', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setFormOpen(false);
      setEditingQuotationId(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save quotation',
      );
    } finally {
      setSaving(false);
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

  async function handleDuplicate(id: string) {
    setError(null);
    try {
      const duplicated = await apiFetch<QuotationRecord>(
        `/quotations/${id}/duplicate`,
        { method: 'POST' },
      );
      setSelected(duplicated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duplicate failed');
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

  async function handleCreateAgreementFromQuote(q: QuotationRecord) {
    setError(null);
    try {
      await apiFetch(`/quotations/${q._id}/convert-to-agreement`, {
        method: 'POST',
      });
      setSelected(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agreement creation failed');
    }
  }

  async function handleCreateWorkOrderFromQuote(q: QuotationRecord) {
    setError(null);
    try {
      await apiFetch('/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          customerId: q.customerId?._id,
          quotationId: q._id,
          title: q.title,
          division: q.division,
          siteAddress: q.projectLocation || undefined,
          contractValue: q.grandTotal,
        }),
      });
      setSelected(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Work order creation failed');
    }
  }

  function toggleChecklistValue(
    key: 'safetyFeatures' | 'scopeOfSupply',
    item: string,
  ) {
    setForm((prev) => {
      const exists = prev[key].includes(item);
      return {
        ...prev,
        [key]: exists
          ? prev[key].filter((v) => v !== item)
          : [...prev[key], item],
      };
    });
  }

  const columns: ColumnDef<QuotationRecord>[] = [
    {
      key: 'code',
      sortKey: 'quotationCode',
      sortable: true,
      header: 'Quotation ID',
      render: (r) => (
        <button
          type="button"
          onClick={() =>
            apiFetch<QuotationRecord>(`/quotations/${r._id}`).then(setSelected)
          }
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
      sortKey: 'title',
      sortable: true,
      header: 'Proposal',
      render: (r) => (
        <div>
          <p className="font-medium text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.division.replace(/_/g, ' ')}
            {r.projectLocation ? ` • ${r.projectLocation}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'total',
      sortKey: 'grandTotal',
      sortable: true,
      header: 'Grand Total',
      render: (r) => (
        <span className="font-bold text-lcw-navy">
          Rs. {r.grandTotal.toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'status',
      sortable: true,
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
              apiFetch<QuotationRecord>(`/quotations/${r._id}`).then(setSelected)
            }
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Inspect
          </button>
          <button
            type="button"
            onClick={() => setPreviewDoc(r)}
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Preview PDF
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(
                `/quotations/${r._id}/pdf`,
                `${r.quotationCode}-v${r.version}.pdf`,
              ).catch((err) =>
                setError(
                  err instanceof Error ? err.message : 'PDF download failed',
                ),
              )
            }
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            Download
          </button>
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Quotations & Proposals"
      subtitle="Generate elevator commercial proposals, preview live A4 PDFs, manage revisions, GST & approvals"
      actions={
        hasPermission('quotations.write') && (
          <button
            type="button"
            onClick={openNewQuotationModal}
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

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No quotations found."
        {...quotationsTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={quotationsTable.search}
              onChange={quotationsTable.setSearch}
              placeholder="Search quotation code or title..."
              className="sm:max-w-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <TableFilters
                onFilterChange={quotationsTable.setFilter}
                onResetFilters={quotationsTable.resetAll}
                fields={[
                  {
                    key: 'status',
                    label: 'Status',
                    value: quotationsTable.filters.status,
                    options: Object.values(QuotationStatus).map((st) => ({
                      value: st,
                      label: st,
                    })),
                  },
                  {
                    key: 'division',
                    label: 'Division',
                    value: quotationsTable.filters.division,
                    options: Object.values(BusinessDivision).map((d) => ({
                      value: d,
                      label: d.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
              <button
                type="button"
                onClick={loadData}
                className="min-h-[38px] rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
              >
                Refresh
              </button>
            </div>
          </div>
        }
      />

      <Modal
        open={formOpen}
        title={
          editingQuotationId
            ? 'Edit Quotation Draft & Preview PDF'
            : 'Create Elevator Commercial Quotation'
        }
        onClose={() => {
          setFormOpen(false);
          setEditingQuotationId(null);
        }}
      >
        <form onSubmit={handleSaveQuotation} className="space-y-4">
          <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['commercial', '1. Customer & Offer'],
                [
                  'specs',
                  form.division === BusinessDivision.CCTV_SECURITY
                    ? '2. CCTV Technical Specs'
                    : form.division === BusinessDivision.ELECTRICAL
                      ? '2. Electrical Specs'
                      : '2. Elevator Specs',
                ],
                [
                  'cabin',
                  form.division === BusinessDivision.LIFTS_ELEVATORS
                    ? '3. Cabin & Safety'
                    : '3. Features & Scope',
                ],
                ['terms', '4. Payment, AMC & Terms'],
              ] as const
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-bold transition ${
                  activeTab === tabKey
                    ? 'bg-lcw-navy text-white shadow-sm'
                    : 'text-lcw-navy hover:bg-white/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'commercial' && (
            <div className="space-y-4">
              {!editingQuotationId && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-lcw-bg p-2.5 text-xs">
                  <label className="flex items-center gap-1.5 font-bold text-lcw-navy">
                    <input
                      type="radio"
                      checked={form.customerMode === 'existing'}
                      onChange={() =>
                        setForm((p) => ({ ...p, customerMode: 'existing' }))
                      }
                    />
                    Existing Customer
                  </label>
                  <label className="flex items-center gap-1.5 font-bold text-lcw-navy">
                    <input
                      type="radio"
                      checked={form.customerMode === 'new'}
                      onChange={() =>
                        setForm((p) => ({ ...p, customerMode: 'new' }))
                      }
                    />
                    Create New Customer Inline
                  </label>
                </div>
              )}

              {form.customerMode === 'new' && !editingQuotationId ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    required
                    value={form.newCustName}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, newCustName: e.target.value }))
                    }
                    placeholder="Customer Full Name *"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    value={form.newCustMobile}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, newCustMobile: e.target.value }))
                    }
                    placeholder="Mobile (+91 / 10-digit) *"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    value={form.newCustCompany}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        newCustCompany: e.target.value,
                      }))
                    }
                    placeholder="Company Name (optional)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    value={form.newCustEmail}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, newCustEmail: e.target.value }))
                    }
                    placeholder="Email (optional)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    value={form.newCustBillingAddress}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        newCustBillingAddress: e.target.value,
                      }))
                    }
                    placeholder="Billing Address (optional)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                  />
                  <input
                    value={form.newCustGst}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, newCustGst: e.target.value }))
                    }
                    placeholder="GSTIN (optional)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-bold text-lcw-navy">
                      Customer *
                    </label>
                    <select
                      required={!form.projectId}
                      value={form.customerId}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, customerId: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Select customer...</option>
                      {customers.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.customerCode} — {c.name}
                          {c.companyName ? ` (${c.companyName})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-lcw-navy">
                      Link Project (Optional)
                    </label>
                    <select
                      value={form.projectId}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, projectId: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Standalone Proposal</option>
                      {projects.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.projectCode} — {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Division *
                  </label>
                  <select
                    value={form.division}
                    onChange={(e) => {
                      const nextDiv = e.target.value as BusinessDivision;
                      setForm((p) =>
                        editingQuotationId
                          ? { ...p, division: nextDiv }
                          : applyDivisionPresetToForm({ ...p, title: '' }, nextDiv),
                      );
                    }}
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
                  <label className="text-xs font-bold text-lcw-navy">
                    Project Location
                  </label>
                  <input
                    value={form.projectLocation}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        projectLocation: e.target.value,
                      }))
                    }
                    placeholder="e.g., Hyderabad, Telangana"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-lcw-navy">
                  Quotation Title *
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="e.g., Supply, Installation & Commissioning of Passenger Elevator for G+3 Building"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={form.projectDescription}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      projectDescription: e.target.value,
                    }))
                  }
                  placeholder="Proposal Subtitle / Scope Summary"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  value={form.siteAddress}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, siteAddress: e.target.value }))
                  }
                  placeholder="Site Address (if different from billing)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase text-lcw-navy">
                    Commercial Line Items
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        items: [
                          ...p.items,
                          {
                            itemType: QuotationItemType.ADDITIONAL,
                            description: '',
                            hsnSac: '',
                            quantity: 1,
                            unit: 'Unit',
                            unitPrice: 0,
                            discountPercent: 0,
                          },
                        ],
                      }))
                    }
                    className="text-xs font-bold text-lcw-blue hover:underline"
                  >
                    + Add Line Item
                  </button>
                </div>
                {form.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2 border-t border-slate-100 pt-2 sm:grid-cols-12"
                  >
                    <select
                      value={item.itemType}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          items: p.items.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  itemType: e.target
                                    .value as QuotationItemType,
                                }
                              : row,
                          ),
                        }))
                      }
                      className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-2"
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
                        setForm((p) => ({
                          ...p,
                          items: p.items.map((row, i) =>
                            i === idx
                              ? { ...row, description: e.target.value }
                              : row,
                          ),
                        }))
                      }
                      placeholder="Item description *"
                      className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-4"
                    />
                    <input
                      value={item.hsnSac}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          items: p.items.map((row, i) =>
                            i === idx
                              ? { ...row, hsnSac: e.target.value }
                              : row,
                          ),
                        }))
                      }
                      placeholder="HSN/SAC"
                      className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-1"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={item.quantity}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          items: p.items.map((row, i) =>
                            i === idx
                              ? { ...row, quantity: Number(e.target.value) }
                              : row,
                          ),
                        }))
                      }
                      placeholder="Qty"
                      className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-1"
                    />
                    <input
                      value={item.unit}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          items: p.items.map((row, i) =>
                            i === idx ? { ...row, unit: e.target.value } : row,
                          ),
                        }))
                      }
                      placeholder="Unit"
                      className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-1"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={item.unitPrice}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          items: p.items.map((row, i) =>
                            i === idx
                              ? { ...row, unitPrice: Number(e.target.value) }
                              : row,
                          ),
                        }))
                      }
                      placeholder="Rate"
                      className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-2"
                    />
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            items: p.items.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-xs font-bold text-slate-500 hover:text-lcw-navy sm:col-span-1"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    GST Supply Type
                  </label>
                  <select
                    value={form.supplyType}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        supplyType: e.target.value as GstSupplyType,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value={GstSupplyType.INTRA_STATE}>
                      Intra-State (CGST + SGST)
                    </option>
                    <option value={GstSupplyType.INTER_STATE}>
                      Inter-State (IGST)
                    </option>
                    <option value={GstSupplyType.EXEMPT}>
                      Exempt (0% GST)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Discount (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={form.discountPercent}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        discountPercent: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    GST Rate (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.1"
                    disabled={form.supplyType === GstSupplyType.EXEMPT}
                    value={form.gstRatePercent}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        gstRatePercent: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Other Charges (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.otherCharges}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, otherCharges: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-lcw-bg p-3 text-xs font-semibold text-lcw-navy">
                <div>
                  Subtotal: ₹ {pricingPreview.subtotal.toLocaleString('en-IN')}{' '}
                  &bull; Discount: -₹{' '}
                  {pricingPreview.discountAmount.toLocaleString('en-IN')}{' '}
                  &bull;{' '}
                  {pricingPreview.supplyType === GstSupplyType.INTER_STATE
                    ? `IGST: ₹ ${pricingPreview.igstAmount.toLocaleString('en-IN')}`
                    : `CGST+SGST: ₹ ${pricingPreview.gstAmount.toLocaleString('en-IN')}`}{' '}
                  &bull;{' '}
                  <span className="font-bold text-lcw-blue">
                    Grand Total: ₹{' '}
                    {pricingPreview.grandTotal.toLocaleString('en-IN')}
                  </span>
                </div>
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={form.applyRoundOff}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        applyRoundOff: e.target.checked,
                      }))
                    }
                  />
                  Round off
                </label>
              </div>
            </div>
          )}

          {activeTab === 'specs' && form.division === BusinessDivision.LIFTS_ELEVATORS && (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  ['elevatorType', 'Elevator Type'],
                  ['buildingConfiguration', 'Building Config (e.g., G + 3)'],
                  ['numberOfFloors', 'Number of Floors'],
                  ['numberOfStops', 'Number of Stops'],
                  ['numberOfOpenings', 'Number of Openings'],
                  ['capacity', 'Capacity (e.g., 6 Persons / 408 kg)'],
                  ['persons', 'Persons (Numeric)'],
                  ['ratedLoad', 'Rated Load (e.g., 408 kg)'],
                  ['speed', 'Speed (e.g., 1.0 m/s)'],
                  ['driveSystem', 'Drive System'],
                  ['machineRoomType', 'Machine Room Type'],
                  ['doorType', 'Door Type'],
                  ['cabinMaterial', 'Cabin Material'],
                  ['cabinFinish', 'Cabin Finish'],
                  ['flooring', 'Flooring'],
                  ['powerSupply', 'Power Supply'],
                  ['controller', 'Controller'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="text-[11px] font-bold text-lcw-navy">
                    {label}
                  </label>
                  <input
                    value={String(form.elevatorSpecs[field] ?? '')}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        elevatorSpecs: {
                          ...p.elevatorSpecs,
                          [field]: e.target.value,
                        },
                      }))
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'specs' && form.division === BusinessDivision.CCTV_SECURITY && (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  ['systemType', 'System Type (IP CCTV / HD Analog / Hybrid)'],
                  ['cameraTechnology', 'Camera Technology'],
                  ['cameraQuantity', 'Camera Quantity'],
                  ['cameraResolution', 'Camera Resolution (MP)'],
                  ['cameraType', 'Camera Type (Dome / Bullet / PTZ)'],
                  ['cameraBrand', 'Camera Brand'],
                  ['cameraModel', 'Camera Model'],
                  ['dvrNvr', 'DVR / NVR Brand & Model'],
                  ['recordingChannels', 'Recording Channels'],
                  ['hardDisk', 'Hard Disk (Capacity / Brand)'],
                  ['poeSwitch', 'PoE Switch'],
                  ['networkCable', 'Network Cable (Cat6 / Other)'],
                  ['powerSupply', 'Power Supply'],
                  ['installationLocation', 'Installation Location (Indoor / Outdoor)'],
                  ['remoteViewing', 'Remote Viewing (Yes / No)'],
                  ['retentionRequirement', 'Retention Requirement (Days)'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="text-[11px] font-bold text-lcw-navy">
                    {label}
                  </label>
                  <input
                    value={String(form.cctvSpecs[field] ?? '')}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        cctvSpecs: {
                          ...p.cctvSpecs,
                          [field]: e.target.value,
                        },
                      }))
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'specs' && form.division === BusinessDivision.ELECTRICAL && (
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  ['workCategory', 'Work Category (New / Renovation / Maint.)'],
                  ['supplyType', 'Supply Type (Single / Three Phase)'],
                  ['supplyVoltage', 'Supply Voltage'],
                  ['connectedLoad', 'Connected Load (kW / kVA)'],
                  ['wiringType', 'Wiring Type (Concealed / Surface)'],
                  ['cableMaterial', 'Cable Material (Copper / Aluminium)'],
                  ['cableSize', 'Cable Size (mm2)'],
                  ['conduitType', 'Conduit Type (PVC / GI / Other)'],
                  ['distributionPanel', 'Distribution Panel (DB / MDP / SDP / LT)'],
                  ['mcb', 'MCB (Brand / Rating)'],
                  ['mccb', 'MCCB (Brand / Rating)'],
                  ['rccbRcbo', 'RCCB / RCBO (Brand / Rating)'],
                  ['earthingSystem', 'Earthing System'],
                  ['lighting', 'Lighting Specification'],
                  ['switchesAndSockets', 'Switches and Sockets'],
                  ['generatorConnection', 'Generator Connection (Yes / No)'],
                  ['upsInverter', 'UPS / Inverter (Yes / No)'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="text-[11px] font-bold text-lcw-navy">
                    {label}
                  </label>
                  <input
                    value={String(form.electricalSpecs[field] ?? '')}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        electricalSpecs: {
                          ...p.electricalSpecs,
                          [field]: e.target.value,
                        },
                      }))
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'cabin' && (
            <div className="space-y-4">
              {form.division === BusinessDivision.LIFTS_ELEVATORS && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-bold text-lcw-navy">
                      Hero Cabin Photo (Optional PNG/JPEG)
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) =>
                        handleImageUpload(e.target.files?.[0], (uri) =>
                          setForm((p) => ({
                            ...p,
                            cabinDesign: { ...p.cabinDesign, heroImageBase64: uri },
                          })),
                        )
                      }
                      className="mt-1 w-full text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-lcw-navy">
                      Ceiling Design
                    </label>
                    <input
                      value={form.cabinDesign.ceilingDesign || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          cabinDesign: {
                            ...p.cabinDesign,
                            ceilingDesign: e.target.value,
                          },
                        }))
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-lcw-navy">
                      Cabin Lighting
                    </label>
                    <input
                      value={form.cabinDesign.cabinLighting || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          cabinDesign: {
                            ...p.cabinDesign,
                            cabinLighting: e.target.value,
                          },
                        }))
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-lcw-navy">
                      COP & LOP Panels
                    </label>
                    <input
                      value={form.cabinDesign.copAndLop || ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          cabinDesign: {
                            ...p.cabinDesign,
                            copAndLop: e.target.value,
                          },
                        }))
                      }
                      className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-2.5">
                  <p className="mb-1.5 text-xs font-bold text-lcw-navy">
                    {form.division === BusinessDivision.CCTV_SECURITY
                      ? 'Key Surveillance Features'
                      : form.division === BusinessDivision.ELECTRICAL
                        ? 'Electrical Safety & Protection'
                        : 'Key Features & Safety'}
                  </p>
                  <div className="max-h-44 space-y-1 overflow-y-auto text-xs">
                    {(form.division === BusinessDivision.CCTV_SECURITY
                      ? DEFAULT_CCTV_SAFETY_FEATURES
                      : form.division === BusinessDivision.ELECTRICAL
                        ? DEFAULT_ELECTRICAL_SAFETY_FEATURES
                        : DEFAULT_SAFETY_FEATURES
                    ).map((feat) => (
                      <label key={feat} className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={form.safetyFeatures.includes(feat)}
                          onChange={() =>
                            toggleChecklistValue('safetyFeatures', feat)
                          }
                        />
                        <span>{feat}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 p-2.5">
                  <p className="mb-1.5 text-xs font-bold text-lcw-navy">
                    Scope of Supply
                  </p>
                  <div className="max-h-44 space-y-1 overflow-y-auto text-xs">
                    {(form.division === BusinessDivision.CCTV_SECURITY
                      ? DEFAULT_CCTV_SCOPE_OF_SUPPLY
                      : form.division === BusinessDivision.ELECTRICAL
                        ? DEFAULT_ELECTRICAL_SCOPE_OF_SUPPLY
                        : DEFAULT_SCOPE_OF_SUPPLY
                    ).map((sc) => (
                      <label key={sc} className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={form.scopeOfSupply.includes(sc)}
                          onChange={() =>
                            toggleChecklistValue('scopeOfSupply', sc)
                          }
                        />
                        <span>{sc}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-slate-200 p-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-bold text-lcw-navy">
                    Configurable Payment Milestones
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        paymentMilestones: [
                          ...p.paymentMilestones,
                          { label: 'Milestone', percentage: 0, description: '' },
                        ],
                      }))
                    }
                    className="text-xs font-bold text-lcw-blue hover:underline"
                  >
                    + Add Milestone
                  </button>
                </div>
                <div className="space-y-1.5">
                  {form.paymentMilestones.map((m, idx) => (
                    <div key={idx} className="grid gap-1.5 sm:grid-cols-12">
                      <input
                        value={m.label}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            paymentMilestones: p.paymentMilestones.map(
                              (row, i) =>
                                i === idx
                                  ? { ...row, label: e.target.value }
                                  : row,
                            ),
                          }))
                        }
                        placeholder="Stage"
                        className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-5"
                      />
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={m.percentage ?? ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            paymentMilestones: p.paymentMilestones.map(
                              (row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      percentage: Number(e.target.value),
                                    }
                                  : row,
                            ),
                          }))
                        }
                        placeholder="%"
                        className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-2"
                      />
                      <input
                        value={m.description || ''}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            paymentMilestones: p.paymentMilestones.map(
                              (row, i) =>
                                i === idx
                                  ? { ...row, description: e.target.value }
                                  : row,
                            ),
                          }))
                        }
                        placeholder="Notes"
                        className="rounded border border-slate-300 px-2 py-1 text-xs sm:col-span-4"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            paymentMilestones: p.paymentMilestones.filter(
                              (_, i) => i !== idx,
                            ),
                          }))
                        }
                        className="text-xs font-bold text-slate-500 hover:text-lcw-navy sm:col-span-1"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Warranty Period
                  </label>
                  <input
                    value={form.warranty.period || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        warranty: { ...p.warranty, period: e.target.value },
                      }))
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Annual Maintenance (Optional ₹ / yr)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.amc.annualCharges ?? ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        amc: {
                          ...p.amc,
                          annualCharges: e.target.value
                            ? Number(e.target.value)
                            : undefined,
                        },
                      }))
                    }
                    placeholder="Leave empty for quote on request"
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Estimated Delivery
                  </label>
                  <input
                    value={form.deliverySchedule.estimatedDelivery || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        deliverySchedule: {
                          ...p.deliverySchedule,
                          estimatedDelivery: e.target.value,
                        },
                      }))
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Installation Duration
                  </label>
                  <input
                    value={form.deliverySchedule.installationDuration || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        deliverySchedule: {
                          ...p.deliverySchedule,
                          installationDuration: e.target.value,
                        },
                      }))
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-bold text-lcw-navy">
                    Valid Until
                  </label>
                  <input
                    type="date"
                    value={form.validUntil}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, validUntil: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                {!editingQuotationId && (
                  <label className="mt-5 flex items-center gap-2 text-xs font-semibold text-lcw-navy">
                    <input
                      type="checkbox"
                      checked={form.issueImmediately}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          issueImmediately: e.target.checked,
                        }))
                      }
                    />
                    Issue quote (`LCW-QUO-...`) immediately (Sent)
                  </label>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-lcw-navy">
                  Terms & Conditions
                </label>
                <textarea
                  value={form.termsAndConditions}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      termsAndConditions: e.target.value,
                    }))
                  }
                  rows={3}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-lcw-navy">
                  Internal Notes (never shown in customer PDF)
                </label>
                <textarea
                  value={form.notes}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, notes: e.target.value }))
                  }
                  rows={2}
                  placeholder="Private commercial margin notes for internal team only..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={handleDraftPreview}
              className="rounded-lg border border-lcw-blue px-4 py-2 text-xs font-bold text-lcw-blue hover:bg-lcw-bg"
            >
              Preview Draft PDF
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-lcw-blue px-5 py-2 text-xs font-bold text-lcw-white hover:bg-lcw-navy disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : editingQuotationId
                  ? 'Save Draft Changes'
                  : form.issueImmediately
                    ? 'Issue & Send Quotation'
                    : 'Save Quotation Draft'}
            </button>
          </div>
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

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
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
                      <td className="px-3 py-2 font-semibold">
                        {item.itemType}
                      </td>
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

            <div className="space-y-1 rounded-lg bg-lcw-bg p-3 text-xs">
              <p>Subtotal: Rs. {selected.subtotal.toLocaleString('en-IN')}</p>
              <p>
                Discount ({selected.discountPercent}%): - Rs.{' '}
                {selected.discountAmount.toLocaleString('en-IN')}
              </p>
              {Number(selected.otherCharges || 0) > 0 && (
                <p>
                  Other Charges: + Rs.{' '}
                  {Number(selected.otherCharges).toLocaleString('en-IN')}
                </p>
              )}
              <p>
                GST ({selected.gstRatePercent}%): + Rs.{' '}
                {selected.gstAmount.toLocaleString('en-IN')}
              </p>
              {Number(selected.roundOff || 0) !== 0 && (
                <p>Round Off: Rs. {Number(selected.roundOff).toFixed(2)}</p>
              )}
              <p className="text-sm font-bold text-lcw-navy">
                Grand Total: Rs. {selected.grandTotal.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {selected.status === QuotationStatus.DRAFT &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() => openEditDraftModal(selected)}
                    className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Edit Draft
                  </button>
                )}

              {hasPermission('quotations.write') && (
                <button
                  type="button"
                  onClick={() => handleDuplicate(selected._id)}
                  className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue"
                >
                  Duplicate
                </button>
              )}

              <button
                type="button"
                onClick={() => setPreviewDoc(selected)}
                className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue"
              >
                Preview PDF
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadApiFile(
                    `/quotations/${selected._id}/pdf`,
                    `${selected.quotationCode}-v${selected.version}.pdf`,
                  ).catch((err) =>
                    setError(
                      err instanceof Error ? err.message : 'Download failed',
                    ),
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
                    onClick={() =>
                      runAction(`/quotations/${selected._id}/send`, {})
                    }
                    className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Issue & Mark Sent
                  </button>
                )}

              {selected.status === QuotationStatus.SENT &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() =>
                      runAction(`/quotations/${selected._id}/viewed`, {})
                    }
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
                      onClick={() =>
                        runAction(`/quotations/${selected._id}/accept`, {})
                      }
                      className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                    >
                      Mark Accepted
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(`/quotations/${selected._id}/approve`, {})
                      }
                      className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-white"
                    >
                      Approve Quote
                    </button>
                  </>
                )}

              {(selected.status === QuotationStatus.APPROVED ||
                selected.status === QuotationStatus.ACCEPTED) &&
                hasPermission('projects.write') && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCreateAgreementFromQuote(selected)}
                      className="rounded-lg border border-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-navy"
                    >
                      Create Agreement
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateWorkOrderFromQuote(selected)}
                      className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue"
                    >
                      Create Work Order
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConvertToProject(selected._id)}
                      className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                    >
                      Convert to Project
                    </button>
                  </>
                )}

              {(selected.status === QuotationStatus.SENT ||
                selected.status === QuotationStatus.VIEWED) &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() =>
                      runAction(`/quotations/${selected._id}/expire`, {})
                    }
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
        open={Boolean(previewDoc || draftPreviewPayload)}
        title={
          draftPreviewPayload
            ? 'Draft PDF Preview'
            : previewDoc
              ? `Quotation Preview — ${previewDoc.quotationCode}`
              : ''
        }
        fileName={
          draftPreviewPayload
            ? 'draft-quotation-preview.pdf'
            : `${previewDoc?.quotationCode || 'quotation'}-v${previewDoc?.version || 1}.pdf`
        }
        pdfPath={
          previewDoc ? `/quotations/${previewDoc._id}/pdf?inline=true` : undefined
        }
        previewPayload={draftPreviewPayload || undefined}
        previewEndpoint="/quotations/preview-pdf"
        onClose={() => {
          setPreviewDoc(null);
          setDraftPreviewPayload(null);
        }}
      />
    </CrmShell>
  );
}

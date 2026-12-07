'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AgreementStatus, AgreementType } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch, downloadApiFile } from '../../modules/api-client';

interface OptionItem {
  _id: string;
  customerCode?: string;
  projectCode?: string;
  quotationCode?: string;
  name?: string;
  title?: string;
}

interface AgreementRecord {
  _id: string;
  agreementCode: string;
  isDraft: boolean;
  agreementType: AgreementType;
  title: string;
  contractValue: number;
  status: AgreementStatus;
  startDate?: string;
  endDate?: string;
  paymentTerms?: string;
  advanceTerms?: string;
  milestoneTerms?: string;
  warrantyConditions?: string;
  amcConditions?: string;
  termsAndConditions?: string;
  customerSignatureName?: string;
  companySignatoryName?: string;
  customerId?: { _id: string; customerCode: string; name: string; companyName?: string };
  projectId?: { _id: string; projectCode: string; title: string };
  quotationId?: { _id: string; quotationCode: string };
  versions?: Array<{
    version: number;
    fileName: string;
    mimeType: string;
    note?: string;
    uploadedAt: string;
  }>;
  createdAt: string;
}

const TEMPLATES: Record<string, Partial<Record<string, string>>> = {
  ELEVATOR_INSTALLATION: {
    title: 'Elevator Supply, Installation, Testing & Commissioning Agreement',
    paymentTerms: '30% Advance, 40% Material Delivery, 20% Mechanical Erection, 10% Handover',
    advanceTerms: '30% non-refundable mobilization advance against formal receipt',
    milestoneTerms: 'Milestone billing tied to material delivery & commissioning inspection',
    warrantyConditions: '12 months comprehensive manufacturing & installation defect liability',
    amcConditions: 'Complimentary preventive servicing during warranty; optional CAMC thereafter',
  },
  AMC: {
    title: 'Annual Maintenance Contract (AMC) Service Agreement',
    paymentTerms: '100% Annual / Quarterly advance prior to service cycle',
    advanceTerms: '1st Quarter or Annual fee on contract activation',
    warrantyConditions: 'Genuine OEM spares replacement covered per tier',
    amcConditions: '12 planned preventive visits + 24x7 breakdown emergency dispatch',
  },
  CCTV_INSTALLATION: {
    title: 'CCTV Surveillance & Access Control Installation Agreement',
    paymentTerms: '40% Advance, 40% Hardware Delivery, 20% NVR Commissioning',
    warrantyConditions: '24 months OEM hardware warranty + 12 months cabling warranty',
  },
  ELECTRICAL_WORK: {
    title: 'Industrial & Commercial Electrical Panel Work Agreement',
    paymentTerms: '30% Advance, 50% Progress, 20% Testing & Safety Clearance',
    warrantyConditions: '12 months workmanship & switchgear commissioning guarantee',
  },
};

export default function AgreementsPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<AgreementRecord[]>([]);
  const [customers, setCustomers] = useState<OptionItem[]>([]);
  const [projects, setProjects] = useState<OptionItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<AgreementRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<AgreementRecord | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfNote, setPdfNote] = useState('');
  const [uploading, setUploading] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [agreementType, setAgreementType] = useState<AgreementType>(
    AgreementType.ELEVATOR_INSTALLATION,
  );
  const [title, setTitle] = useState(TEMPLATES.ELEVATOR_INSTALLATION.title || '');
  const [contractValue, setContractValue] = useState('500000');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [paymentTerms, setPaymentTerms] = useState(
    TEMPLATES.ELEVATOR_INSTALLATION.paymentTerms || '',
  );
  const [advanceTerms, setAdvanceTerms] = useState(
    TEMPLATES.ELEVATOR_INSTALLATION.advanceTerms || '',
  );
  const [milestoneTerms, setMilestoneTerms] = useState(
    TEMPLATES.ELEVATOR_INSTALLATION.milestoneTerms || '',
  );
  const [warrantyConditions, setWarrantyConditions] = useState(
    TEMPLATES.ELEVATOR_INSTALLATION.warrantyConditions || '',
  );
  const [amcConditions, setAmcConditions] = useState(
    TEMPLATES.ELEVATOR_INSTALLATION.amcConditions || '',
  );
  const [customerSignatureName, setCustomerSignatureName] = useState('');
  const [companySignatoryName, setCompanySignatoryName] = useState('Authorized Signatory - LCW');
  const [issueImmediately, setIssueImmediately] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [aRes, cRes, pRes] = await Promise.all([
        apiFetch<{ items: AgreementRecord[] }>(`/agreements?${qs.toString()}`),
        apiFetch<{ items: OptionItem[] }>('/customers?limit=100'),
        apiFetch<{ items: OptionItem[] }>('/projects?limit=100'),
      ]);
      setRows(aRes.items);
      setCustomers(cRes.items);
      setProjects(pRes.items);
      if (!customerId && cRes.items.length > 0) setCustomerId(cRes.items[0]._id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agreements');
    }
  }, [statusFilter, search, customerId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function applyTemplate(type: AgreementType) {
    setAgreementType(type);
    const tpl = TEMPLATES[type];
    if (tpl) {
      if (tpl.title) setTitle(tpl.title);
      if (tpl.paymentTerms) setPaymentTerms(tpl.paymentTerms);
      if (tpl.advanceTerms) setAdvanceTerms(tpl.advanceTerms);
      if (tpl.milestoneTerms) setMilestoneTerms(tpl.milestoneTerms);
      if (tpl.warrantyConditions) setWarrantyConditions(tpl.warrantyConditions);
      if (tpl.amcConditions) setAmcConditions(tpl.amcConditions);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/agreements', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          projectId: projectId || undefined,
          agreementType,
          title,
          templateKey: agreementType,
          contractValue: Number(contractValue) || 0,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          paymentTerms: paymentTerms || undefined,
          advanceTerms: advanceTerms || undefined,
          milestoneTerms: milestoneTerms || undefined,
          warrantyConditions: warrantyConditions || undefined,
          amcConditions: amcConditions || undefined,
          customerSignatureName: customerSignatureName || undefined,
          companySignatoryName: companySignatoryName || undefined,
          issueImmediately,
        }),
      });
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create agreement');
    }
  }

  async function handleIssue(id: string) {
    setError(null);
    try {
      const updated = await apiFetch<AgreementRecord>(`/agreements/${id}/issue`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setSelected(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue agreement');
    }
  }

  async function handleMarkSigned(id: string) {
    setError(null);
    try {
      const updated = await apiFetch<AgreementRecord>(`/agreements/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: AgreementStatus.SIGNED }),
      });
      setSelected(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  async function handleUploadPdf(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !pdfFile) return;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', pdfFile);
      if (pdfNote.trim()) form.append('note', pdfNote.trim());
      const updated = await apiFetch<AgreementRecord>(
        `/agreements/${selected._id}/upload-pdf`,
        { method: 'POST', body: form },
      );
      setSelected(updated);
      setPdfFile(null);
      setPdfNote('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setUploading(false);
    }
  }

  const columns: ColumnDef<AgreementRecord>[] = [
    {
      key: 'code',
      header: 'Agreement No.',
      render: (r) => (
        <button
          type="button"
          onClick={() => apiFetch<AgreementRecord>(`/agreements/${r._id}`).then(setSelected)}
          className="font-bold text-lcw-blue hover:underline"
        >
          {r.agreementCode}
        </button>
      ),
    },
    {
      key: 'customer',
      header: 'Customer / Project',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.customerId?.name || 'Customer'}</p>
          <p className="text-xs text-slate-500">
            {r.projectId ? `${r.projectId.projectCode} — ${r.projectId.title}` : r.agreementType.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Title',
      render: (r) => <span className="text-xs font-medium text-lcw-navy">{r.title}</span>,
    },
    {
      key: 'value',
      header: 'Contract Value',
      render: (r) => (
        <span className="font-bold text-lcw-navy">
          Rs. {(r.contractValue || 0).toLocaleString('en-IN')}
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
            onClick={() => apiFetch<AgreementRecord>(`/agreements/${r._id}`).then(setSelected)}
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
              downloadApiFile(`/agreements/${r._id}/pdf`, `${r.agreementCode}.pdf`).catch(
                (err) => setError(err instanceof Error ? err.message : 'Download failed'),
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
      title="Agreements & Contracts"
      subtitle="Create agreements manually or from templates, upload signed PDFs, track versions, and lock contract values"
      actions={
        hasPermission('projects.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white hover:bg-lcw-navy"
          >
            + New Agreement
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
          placeholder="Search agreement code or title..."
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-lcw-navy"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-lcw-navy"
        >
          <option value="">All Statuses</option>
          {Object.values(AgreementStatus).map((st) => (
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
          Refresh
        </button>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        emptyMessage="No agreements created yet."
      />

      <Modal open={createOpen} title="Create Agreement" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Agreement Template / Type</label>
              <select
                value={agreementType}
                onChange={(e) => applyTemplate(e.target.value as AgreementType)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Object.values(AgreementType).map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-lcw-navy">Contract Value (INR)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={contractValue}
                onChange={(e) => setContractValue(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Customer *</label>
              <select
                required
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
              <label className="text-xs font-bold text-lcw-navy">Linked Project (Optional)</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">None (Customer-level)</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.projectCode} — {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-lcw-navy">Agreement Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-lcw-navy">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <input
            value={paymentTerms}
            onChange={(e) => setPaymentTerms(e.target.value)}
            placeholder="Payment Terms"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={advanceTerms}
            onChange={(e) => setAdvanceTerms(e.target.value)}
            placeholder="Advance Payment Terms"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={milestoneTerms}
            onChange={(e) => setMilestoneTerms(e.target.value)}
            placeholder="Milestone Payment Terms"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            rows={2}
            value={warrantyConditions}
            onChange={(e) => setWarrantyConditions(e.target.value)}
            placeholder="Warranty & AMC Conditions"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={customerSignatureName}
              onChange={(e) => setCustomerSignatureName(e.target.value)}
              placeholder="Customer Signatory Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={companySignatoryName}
              onChange={(e) => setCompanySignatoryName(e.target.value)}
              placeholder="Company Authorized Signatory"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-lcw-navy">
            <input
              type="checkbox"
              checked={issueImmediately}
              onChange={(e) => setIssueImmediately(e.target.checked)}
            />
            Issue formal monthly agreement number (`LCW-AGR-...`) immediately (unchecked saves as Draft)
          </label>

          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-navy py-2.5 text-sm font-bold text-lcw-white hover:bg-lcw-blue"
          >
            Save Agreement
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        title={selected ? `Agreement ${selected.agreementCode}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-lcw-bg p-3">
              <div>
                <p className="text-sm font-bold text-lcw-navy">{selected.title}</p>
                <p className="text-xs text-slate-600">
                  {selected.customerId?.name} • Contract: Rs.{' '}
                  {(selected.contractValue || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="space-y-1 text-xs text-slate-700">
              {selected.paymentTerms && <p><b>Payment Terms:</b> {selected.paymentTerms}</p>}
              {selected.advanceTerms && <p><b>Advance Terms:</b> {selected.advanceTerms}</p>}
              {selected.milestoneTerms && <p><b>Milestone Terms:</b> {selected.milestoneTerms}</p>}
              {selected.warrantyConditions && (
                <p><b>Warranty:</b> {selected.warrantyConditions}</p>
              )}
              {selected.amcConditions && <p><b>AMC:</b> {selected.amcConditions}</p>}
              {selected.customerSignatureName && (
                <p><b>Customer Signatory:</b> {selected.customerSignatureName}</p>
              )}
              {selected.companySignatoryName && (
                <p><b>LCW Signatory:</b> {selected.companySignatoryName}</p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {selected.isDraft && hasPermission('projects.write') && (
                <button
                  type="button"
                  onClick={() => handleIssue(selected._id)}
                  className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                >
                  Issue Agreement No.
                </button>
              )}
              {!selected.isDraft &&
                selected.status === AgreementStatus.ACTIVE &&
                hasPermission('projects.write') && (
                  <button
                    type="button"
                    onClick={() => handleMarkSigned(selected._id)}
                    className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Mark Signed
                  </button>
                )}
              <button
                type="button"
                onClick={() =>
                  downloadApiFile(
                    `/agreements/${selected._id}/pdf`,
                    `${selected.agreementCode}.pdf`,
                  )
                }
                className="rounded-lg border border-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-navy"
              >
                Download / Print PDF
              </button>
            </div>

            {hasPermission('projects.write') && (
              <form
                onSubmit={handleUploadPdf}
                className="space-y-2 rounded-lg border border-slate-200 p-3"
              >
                <p className="text-xs font-bold text-lcw-navy">
                  Upload Signed / Supporting PDF Version
                </p>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  className="w-full text-xs"
                />
                <input
                  value={pdfNote}
                  onChange={(e) => setPdfNote(e.target.value)}
                  placeholder="Version note (e.g. Customer countersigned copy)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={!pdfFile || uploading}
                  className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white disabled:opacity-50"
                >
                  {uploading ? 'Uploading...' : 'Upload PDF Version'}
                </button>
              </form>
            )}

            {selected.versions && selected.versions.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-lcw-navy">Uploaded PDF Versions</p>
                {selected.versions.map((v) => (
                  <div
                    key={v.version}
                    className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 text-xs"
                  >
                    <span>
                      v{v.version} — {v.fileName} {v.note ? `(${v.note})` : ''}
                    </span>
                    <span className="text-slate-500">
                      {new Date(v.uploadedAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <PdfPreviewModal
        open={Boolean(previewDoc)}
        title={previewDoc ? `Agreement Preview — ${previewDoc.agreementCode}` : ''}
        fileName={`${previewDoc?.agreementCode || 'agreement'}.pdf`}
        pdfPath={previewDoc ? `/agreements/${previewDoc._id}/pdf` : undefined}
        onClose={() => setPreviewDoc(null)}
      />
    </CrmShell>
  );
}

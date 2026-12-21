'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import {
  AgreementType,
  BusinessDivision,
  DocumentCategory,
  GstSupplyType,
  InvoiceStatus,
  InvoiceType,
  PdfTemplateType,
  QuotationItemType,
  normalizePaginatedPayload,
} from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { DocumentEditorFrame, documentSectionHeading } from '../../components/DocumentPaper';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, fetchPaginated, getApiBaseUrl } from '../../modules/api-client';

interface OptionItem {
  _id: string;
  customerCode?: string;
  projectCode?: string;
  name?: string;
  title?: string;
  phone?: string;
  primaryMobile?: string;
  email?: string;
  billingAddress?: string;
  gstNumber?: string;
  division?: BusinessDivision;
}

interface DocumentVersion {
  version: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  note?: string;
}

interface DocumentRecordItem {
  _id: string;
  documentCode: string;
  category: DocumentCategory;
  title: string;
  referenceCode?: string;
  currentVersion: number;
  customerId?: { _id: string; customerCode: string; name: string };
  projectId?: { _id: string; projectCode: string; title: string };
  versions: DocumentVersion[];
  createdAt: string;
}

interface LineRow {
  itemType: QuotationItemType;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
}

interface TermsTemplates {
  quotationTerms: string[];
  agreementTerms: string[];
  invoiceTerms: string[];
  amcTerms: string[];
}

export default function DocumentsRepositoryPage() {
  const { user, loading, hasPermission } = useAuth();
  const canReadProjects = hasPermission('projects.read');
  const canReadCustomers = hasPermission('customers.read');
  const canReadDashboard = hasPermission('dashboard.read');
  const [tab, setTab] = useState<'studio' | 'repository'>('studio');

  // Repository state
  const docsTable = useServerTable<
    DocumentRecordItem,
    { category: string; customerId: string }
  >({
    endpoint: '/documents',
    enabled: tab === 'repository' && !loading && Boolean(user) && canReadProjects,
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { category: '', customerId: '' },
  });
  const rows = docsTable.rows;
  const [customers, setCustomers] = useState<OptionItem[]>([]);
  const [projects, setProjects] = useState<OptionItem[]>([]);
  const [termsTemplates, setTermsTemplates] = useState<TermsTemplates | null>(
    null,
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError || docsTable.error;
  const setError = setLocalError;
  const [notice, setNotice] = useState<string | null>(null);

  // Studio Creation state
  const [docKind, setDocKind] = useState<
    | 'QUOTATION'
    | 'MANUAL_TAX'
    | 'PROFORMA'
    | 'PROGRESS_MILESTONE'
    | 'AGREEMENT'
    | 'ADVANCE_DOCUMENT'
  >('MANUAL_TAX');
  const [custMode, setCustMode] = useState<'existing' | 'new'>('existing');
  const [studioCustomerId, setStudioCustomerId] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [newCustMobile, setNewCustMobile] = useState('');
  const [newCustGst, setNewCustGst] = useState('');
  const [studioProjectId, setStudioProjectId] = useState('');
  const [studioTitle, setStudioTitle] = useState(
    'Elevator Supply, Installation & Commissioning',
  );
  const [division, setDivision] = useState<BusinessDivision>(
    BusinessDivision.LIFTS_ELEVATORS,
  );
  const [supplyType, setSupplyType] = useState<GstSupplyType>(
    GstSupplyType.INTRA_STATE,
  );
  const [placeOfSupply, setPlaceOfSupply] = useState('Telangana (36)');
  const [gstRatePercent, setGstRatePercent] = useState('18');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [otherCharges, setOtherCharges] = useState('0');
  const [applyRoundOff, setApplyRoundOff] = useState(true);
  const [dueDate, setDueDate] = useState('');
  const [termsText, setTermsText] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineRow[]>([
    {
      itemType: QuotationItemType.SERVICE,
      description: 'Passenger Elevator Package (Supply & Installation)',
      hsnSac: '8428',
      quantity: 1,
      unit: 'Set',
      unitPrice: 420000,
      discountPercent: 0,
    },
  ]);

  const [previewPayload, setPreviewPayload] = useState<
    Record<string, unknown> | undefined
  >(undefined);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Upload repository modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selected, setSelected] = useState<DocumentRecordItem | null>(null);
  const [category, setCategory] = useState<DocumentCategory>(
    DocumentCategory.WORK_COMPLETION_CERTIFICATE,
  );
  const [title, setTitle] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionNote, setVersionNote] = useState('');
  const [busy, setBusy] = useState(false);

  const reloadDocuments = docsTable.reload;
  const loadFormOptions = useCallback(async (includeTerms: boolean) => {
    if (loading || !user || !canReadProjects) return;
    setError(null);
    try {
      const [cRes, pRes, tRes] = await Promise.all([
        canReadCustomers
          ? fetchPaginated<OptionItem>('/customers', { page: 1, limit: 100 }).catch(() => ({ data: [] as OptionItem[] }))
          : Promise.resolve({ data: [] as OptionItem[] }),
        fetchPaginated<OptionItem>('/projects', { page: 1, limit: 100 }).catch(() => ({ data: [] as OptionItem[] })),
        canReadDashboard && includeTerms
          ? apiFetch<TermsTemplates>('/settings/terms-templates').catch(() => null)
          : Promise.resolve(null),
      ]);
      setCustomers(cRes.data);
      setProjects(pRes.data);
      if (tRes) setTermsTemplates(tRes);
      if (cRes.data.length > 0) setStudioCustomerId((prev) => prev || cRes.data[0]._id);
      if (tRes?.invoiceTerms) setTermsText((prev) => prev || tRes.invoiceTerms.join('\n'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, canReadProjects, canReadCustomers, canReadDashboard, setError]);

  useEffect(() => {
    if (uploadOpen) void loadFormOptions(tab === 'studio');
  }, [uploadOpen, tab, loadFormOptions]);

  async function loadData() {
    if (tab === 'repository') reloadDocuments();
  }

  function handleKindChange(next: typeof docKind) {
    setDocKind(next);
    if (!termsTemplates) return;
    if (next === 'QUOTATION') {
      setTermsText(termsTemplates.quotationTerms.join('\n'));
    } else if (next === 'AGREEMENT') {
      setTermsText(termsTemplates.agreementTerms.join('\n'));
    } else {
      setTermsText(termsTemplates.invoiceTerms.join('\n'));
    }
  }

  function buildPreviewRequest() {
    const cust = customers.find((c) => c._id === studioCustomerId);
    const proj = projects.find((p) => p._id === studioProjectId);
    const titleMap: Record<typeof docKind, { tpl: PdfTemplateType; title: string; num: string }> = {
      QUOTATION: {
        tpl: PdfTemplateType.QUOTATION,
        title: 'COMMERCIAL QUOTATION',
        num: 'PREVIEW-QUO',
      },
      MANUAL_TAX: {
        tpl: PdfTemplateType.FINAL_INVOICE,
        title: 'TAX INVOICE',
        num: 'PREVIEW-INV',
      },
      PROFORMA: {
        tpl: PdfTemplateType.FINAL_INVOICE,
        title: 'PROFORMA INVOICE',
        num: 'PREVIEW-PFM',
      },
      PROGRESS_MILESTONE: {
        tpl: PdfTemplateType.PROGRESS_INVOICE,
        title: 'PROGRESS TAX INVOICE',
        num: 'PREVIEW-INV',
      },
      AGREEMENT: {
        tpl: PdfTemplateType.AGREEMENT,
        title: 'SERVICE AGREEMENT',
        num: 'PREVIEW-AGR',
      },
      ADVANCE_DOCUMENT: {
        tpl: PdfTemplateType.ADVANCE_DOCUMENT,
        title: 'ADVANCE RECEIPT VOUCHER',
        num: 'PREVIEW-ADV',
      },
    };
    const meta = titleMap[docKind];
    return {
      templateType: meta.tpl,
      documentTitle: meta.title,
      documentBadge: docKind.replace(/_/g, ' '),
      documentNumber: meta.num,
      issueDate: new Date().toISOString(),
      dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
      customerName:
        custMode === 'new' ? newCustName.trim() || 'New Customer' : cust?.name || 'Customer',
      customerCode: custMode === 'existing' ? cust?.customerCode : 'NEW',
      customerPhone: custMode === 'new' ? newCustMobile : cust?.primaryMobile,
      customerEmail: custMode === 'existing' ? cust?.email : undefined,
      customerAddress: custMode === 'existing' ? cust?.billingAddress : undefined,
      customerGstin: custMode === 'new' ? newCustGst : cust?.gstNumber,
      projectCode: proj?.projectCode,
      projectName: proj?.title || studioTitle,
      division,
      placeOfSupply,
      items: lines.map((l) => ({
        ...l,
        quantity: Number(l.quantity) || 1,
        unitPrice: Number(l.unitPrice) || 0,
        discountPercent: Number(l.discountPercent) || 0,
      })),
      discountPercent: Number(discountPercent) || 0,
      gstRatePercent: Number(gstRatePercent) || 0,
      supplyType,
      otherCharges: Number(otherCharges) || 0,
      applyRoundOff,
      terms: termsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
      notes: notes.trim() || undefined,
    };
  }

  async function handleSaveStudio(issueNow: boolean) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const custPayload =
        custMode === 'new'
          ? {
              newCustomer: {
                name: newCustName.trim(),
                primaryMobile: newCustMobile.trim(),
                gstNumber: newCustGst.trim() || undefined,
              },
            }
          : { customerId: studioCustomerId || undefined };

      const cleanedItems = lines.map((l) => ({
        itemType: l.itemType,
        description: l.description.trim(),
        hsnSac: l.hsnSac.trim() || undefined,
        quantity: Number(l.quantity) || 1,
        unit: l.unit.trim() || 'unit',
        unitPrice: Number(l.unitPrice) || 0,
        discountPercent: Number(l.discountPercent) || 0,
      }));

      if (docKind === 'QUOTATION') {
        const res = await apiFetch<{ quotationCode: string }>('/quotations', {
          method: 'POST',
          body: JSON.stringify({
            ...custPayload,
            projectId: studioProjectId || undefined,
            title: studioTitle,
            division,
            items: cleanedItems,
            discountPercent: Number(discountPercent) || 0,
            gstRatePercent: Number(gstRatePercent) || 0,
            supplyType,
            placeOfSupply,
            otherCharges: Number(otherCharges) || 0,
            applyRoundOff,
            termsAndConditions: termsText,
            notes: notes.trim() || undefined,
            issueImmediately: issueNow,
          }),
        });
        setNotice(`Saved Quotation ${res.quotationCode}.`);
      } else if (docKind === 'AGREEMENT') {
        const total = cleanedItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
        const res = await apiFetch<{ agreementCode: string }>('/agreements', {
          method: 'POST',
          body: JSON.stringify({
            customerId: studioCustomerId,
            projectId: studioProjectId || undefined,
            agreementType: AgreementType.PROJECT,
            title: studioTitle,
            contractValue: total,
            termsAndConditions: termsText,
            issueImmediately: issueNow,
          }),
        });
        setNotice(`Saved Agreement ${res.agreementCode}.`);
      } else if (docKind === 'ADVANCE_DOCUMENT') {
        const total = cleanedItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
        const res = await apiFetch<{ advanceCode: string }>('/finance/advances', {
          method: 'POST',
          body: JSON.stringify({
            ...custPayload,
            projectId: studioProjectId || undefined,
            title: studioTitle,
            requestedAmount: total,
            gstRatePercent: Number(gstRatePercent) || 0,
            dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
            notes: notes.trim() || undefined,
            issueImmediately: issueNow,
          }),
        });
        setNotice(`Saved Advance ${res.advanceCode}.`);
      } else {
        const res = await apiFetch<{ invoiceCode: string }>('/finance/invoices', {
          method: 'POST',
          body: JSON.stringify({
            ...custPayload,
            projectId: studioProjectId || undefined,
            invoiceType: docKind as InvoiceType,
            status: issueNow ? InvoiceStatus.ISSUED : InvoiceStatus.DRAFT,
            items: cleanedItems,
            discountPercent: Number(discountPercent) || 0,
            gstRatePercent: Number(gstRatePercent) || 0,
            supplyType,
            placeOfSupply,
            otherCharges: Number(otherCharges) || 0,
            applyRoundOff,
            dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
            paymentTerms: termsText,
            notes: notes.trim() || undefined,
          }),
        });
        setNotice(`Saved Invoice ${res.invoiceCode}.`);
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save document');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Please select a PDF or image file to upload');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('category', category);
      form.append('title', title.trim());
      if (referenceCode.trim()) form.append('referenceCode', referenceCode.trim());
      if (customerId) form.append('customerId', customerId);
      if (projectId) form.append('projectId', projectId);
      if (note.trim()) form.append('note', note.trim());

      await apiFetch('/documents', { method: 'POST', body: form });
      setUploadOpen(false);
      setTitle('');
      setReferenceCode('');
      setNote('');
      setFile(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !versionFile) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', versionFile);
      if (versionNote.trim()) form.append('note', versionNote.trim());
      const updated = await apiFetch<DocumentRecordItem>(
        `/documents/${selected._id}/versions`,
        { method: 'POST', body: form },
      );
      setSelected(updated);
      setVersionFile(null);
      setVersionNote('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Version upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function openSignedVersion(docId: string, version?: number) {
    setError(null);
    try {
      const q = version ? `?version=${version}` : '';
      const res = await apiFetch<{ signedPath: string; fileName: string }>(
        `/documents/${docId}/signed-url${q}`,
      );
      const origin = getApiBaseUrl().replace(/\/api\/v1$/, '');
      window.open(`${origin}${res.signedPath}`, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate signed URL');
    }
  }

  const columns: ColumnDef<DocumentRecordItem>[] = [
    {
      key: 'code',
      header: 'Document ID',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelected(r)}
          className="font-bold text-lcw-blue hover:underline"
        >
          {r.documentCode} (v{r.currentVersion})
        </button>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (r) => <StatusBadge status={r.category} />,
    },
    {
      key: 'title',
      header: 'Title & Reference',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">{r.referenceCode || '—'}</p>
        </div>
      ),
    },
    {
      key: 'links',
      header: 'Customer / Project',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-lcw-navy">{r.customerId?.name || '—'}</p>
          <p className="text-slate-500">
            {r.projectId ? `${r.projectId.projectCode} — ${r.projectId.title}` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => openSignedVersion(r._id)}
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Preview / Download
          </button>
          <button
            type="button"
            onClick={() => setSelected(r)}
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            Versions ({r.versions?.length || 1})
          </button>
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Business Documents & PDF Vault"
      subtitle="Create branded A4 documents or manage uploaded PDFs."
      actions={
        hasPermission('projects.write') && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white hover:bg-lcw-navy"
          >
            + Upload Supporting PDF
          </button>
        )
      }
    >
      <Link prefetch={false} href="/documents/studio" className="mb-4 inline-block rounded-md bg-lcw-blue px-4 py-2 text-sm font-bold text-white">Open Document Studio</Link>
      {error && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-lcw-blue/40 bg-lcw-blue/10 p-3 text-xs font-semibold text-lcw-navy">
          {notice}
        </div>
      )}

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setTab('studio')}
          className={`rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'studio'
              ? 'bg-lcw-navy text-white'
              : 'border border-slate-300 bg-white text-lcw-navy'
          }`}
        >
          PDF Creation Studio
        </button>
        <button
          type="button"
          onClick={() => setTab('repository')}
          className={`rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'repository'
              ? 'bg-lcw-navy text-white'
              : 'border border-slate-300 bg-white text-lcw-navy'
          }`}
        >
          Uploaded Files & Version Repository ({rows.length})
        </button>
      </div>

      {tab === 'studio' && <button type="button" onClick={() => void loadFormOptions(true)} className="mb-4 rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue">Load customer, project & terms options</button>}
      {tab === 'studio' ? (
        <DocumentEditorFrame title={buildPreviewRequest().documentTitle} division={division} subtitle="Document Details">
<div className="space-y-4">
          <h3 className={documentSectionHeading}>Document & Project Details</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Document Type *</label>
              <select
                value={docKind}
                onChange={(e) => handleKindChange(e.target.value as typeof docKind)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="MANUAL_TAX">Manual Tax Invoice</option>
                <option value="PROFORMA">Proforma Invoice</option>
                <option value="PROGRESS_MILESTONE">Progress Milestone Invoice</option>
                <option value="QUOTATION">Commercial Quotation</option>
                <option value="ADVANCE_DOCUMENT">Advance Payment Request / Voucher</option>
                <option value="AGREEMENT">Service / Project Agreement</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-lcw-navy">Division</label>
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
              <label className="text-xs font-bold text-lcw-navy">Project (Optional)</label>
              <select
                value={studioProjectId}
                onChange={(e) => setStudioProjectId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Standalone (No Project Required)</option>
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.projectCode} — {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <h3 className={documentSectionHeading}>Customer Details</h3>
          <div className="flex flex-wrap gap-4 rounded-lg bg-lcw-bg p-2.5 text-xs font-bold text-lcw-navy">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                checked={custMode === 'existing'}
                onChange={() => setCustMode('existing')}
              />
              Existing Customer
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                checked={custMode === 'new'}
                onChange={() => setCustMode('new')}
              />
              New Customer (Manual Entry)
            </label>
          </div>

          {custMode === 'new' ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="Customer Name *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={newCustMobile}
                onChange={(e) => setNewCustMobile(e.target.value)}
                placeholder="Mobile Number *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={newCustGst}
                onChange={(e) => setNewCustGst(e.target.value)}
                placeholder="Customer GSTIN (optional)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={studioCustomerId}
                onChange={(e) => setStudioCustomerId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select Customer...</option>
                {customers.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.customerCode} — {c.name}
                  </option>
                ))}
              </select>
              <input
                value={studioTitle}
                onChange={(e) => setStudioTitle(e.target.value)}
                placeholder="Document Subject / Proposal Title"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-lcw-navy">
                Line Items (with HSN/SAC & Line Discount)
              </span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      itemType: QuotationItemType.MATERIAL,
                      description: '',
                      hsnSac: '8428',
                      quantity: 1,
                      unit: 'unit',
                      unitPrice: 0,
                      discountPercent: 0,
                    },
                  ])
                }
                className="text-xs font-bold text-lcw-blue hover:underline"
              >
                + Add Line Item
              </button>
            </div>
            {lines.map((row, idx) => (
              <div key={idx} className="grid gap-2 border-t border-slate-100 pt-2 sm:grid-cols-12">
                <input
                  value={row.description}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)),
                    )
                  }
                  placeholder="Description"
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-4"
                />
                <input
                  value={row.hsnSac}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, hsnSac: e.target.value } : x)),
                    )
                  }
                  placeholder="HSN/SAC"
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-2"
                />
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={row.quantity}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) =>
                        i === idx ? { ...x, quantity: Number(e.target.value) } : x,
                      ),
                    )
                  }
                  placeholder="Qty"
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-1"
                />
                <input
                  value={row.unit}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)),
                    )
                  }
                  placeholder="Unit"
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-1"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={row.unitPrice}
                  onChange={(e) =>
                    setLines((p) =>
                      p.map((x, i) =>
                        i === idx ? { ...x, unitPrice: Number(e.target.value) } : x,
                      ),
                    )
                  }
                  placeholder="Rate"
                  className="rounded border border-slate-300 px-2 py-1.5 text-xs sm:col-span-2"
                />
                <div className="flex items-center gap-1 sm:col-span-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={row.discountPercent}
                    onChange={(e) =>
                      setLines((p) =>
                        p.map((x, i) =>
                          i === idx
                            ? { ...x, discountPercent: Number(e.target.value) }
                            : x,
                        ),
                      )
                    }
                    placeholder="Disc%"
                    className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                      className="text-xs font-bold text-red-600"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-5">
            <select
              value={supplyType}
              onChange={(e) => setSupplyType(e.target.value as GstSupplyType)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold"
            >
              <option value={GstSupplyType.INTRA_STATE}>Intra-State (CGST + SGST)</option>
              <option value={GstSupplyType.INTER_STATE}>Inter-State (IGST)</option>
              <option value={GstSupplyType.EXEMPT}>Tax Exempt (0%)</option>
            </select>
            <input
              value={placeOfSupply}
              onChange={(e) => setPlaceOfSupply(e.target.value)}
              placeholder="Place of Supply"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
            <input
              type="number"
              min="0"
              max="50"
              step="0.1"
              value={gstRatePercent}
              onChange={(e) => setGstRatePercent(e.target.value)}
              placeholder="GST %"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              value={otherCharges}
              onChange={(e) => setOtherCharges(e.target.value)}
              placeholder="Other Charges"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>

          <h3 className={documentSectionHeading}>Terms & Conditions (Summary)</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <textarea
              rows={3}
              value={termsText}
              onChange={(e) => setTermsText(e.target.value)}
              placeholder="Editable Terms & Conditions (one per line)..."
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="space-y-2">
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional Document Notes..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <label className="flex items-center gap-2 text-xs font-semibold text-lcw-navy">
                <input
                  type="checkbox"
                  checked={applyRoundOff}
                  onChange={(e) => setApplyRoundOff(e.target.checked)}
                />
                Apply automatic rupee round-off on Grand Total
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setPreviewPayload(buildPreviewRequest());
                setPreviewOpen(true);
              }}
              className="rounded-lg border border-lcw-navy px-4 py-2 text-xs font-bold text-lcw-navy hover:bg-lcw-bg"
            >
              Generate PDF
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveStudio(false)}
              className="rounded-lg border border-lcw-blue px-4 py-2 text-xs font-bold text-lcw-blue disabled:opacity-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveStudio(true)}
              className="rounded-lg bg-lcw-navy px-5 py-2 text-xs font-bold text-white hover:bg-lcw-blue disabled:opacity-50"
            >
              {busy ? 'Issuing...' : 'Issue Official Document (LCW-...)'}
            </button>
          </div>
        </div></DocumentEditorFrame>
      ) : (
        <DataTable
          columns={columns}
          rowKey={(r) => r._id}
          emptyMessage="No documents uploaded yet."
          {...docsTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={docsTable.search}
                onChange={docsTable.setSearch}
                placeholder="Search document code, title, reference..."
                className="sm:max-w-xs"
              />
              <div className="flex flex-wrap items-center gap-2">
                <TableFilters
                  onFilterChange={docsTable.setFilter}
                  onResetFilters={docsTable.resetAll}
                  fields={[
                    {
                      key: 'category',
                      label: 'Category',
                      value: docsTable.filters.category,
                      options: Object.values(DocumentCategory).map((c) => ({
                        value: c,
                        label: c.replace(/_/g, ' '),
                      })),
                    },
                    {
                      key: 'customerId',
                      label: 'Customer',
                      value: docsTable.filters.customerId,
                      options: customers.map((c) => ({
                        value: c._id,
                        label: `${c.customerCode} — ${c.name}`,
                      })),
                    },
                  ]}
                />
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="min-h-[38px] rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
                >
                  Refresh
                </button>
              </div>
            </div>
          }
        />
      )}

      <PdfPreviewModal
        open={previewOpen}
        title="A4 Corporate Document Preview"
        fileName={`${docKind.toLowerCase()}-preview.pdf`}
        previewPayload={previewPayload}
        onClose={() => setPreviewOpen(false)}
      />

      <Modal open={uploadOpen} title="Upload Document" onClose={() => setUploadOpen(false)}>
        <form onSubmit={handleUpload} className="space-y-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as DocumentCategory)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {Object.values(DocumentCategory).map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document Title (e.g. Lift Completion Certificate)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={referenceCode}
            onChange={(e) => setReferenceCode(e.target.value)}
            placeholder="Reference Document Code (optional, e.g. LCW-INV-DEC-2026-0001)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Customer (Optional)</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.customerCode} — {c.name}
                </option>
              ))}
            </select>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Project (Optional)</option>
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.projectCode} — {p.title}
                </option>
              ))}
            </select>
          </div>
          <input
            type="file"
            required
            accept="application/pdf,image/*"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full text-xs"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Version note (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-lcw-navy py-2.5 text-sm font-bold text-lcw-white hover:bg-lcw-blue disabled:opacity-50"
          >
            {busy ? 'Uploading...' : 'Upload to Repository'}
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        title={selected ? `${selected.documentCode} — Version History` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            <div className="rounded-lg bg-lcw-bg p-3 text-xs">
              <p className="font-bold text-lcw-navy">{selected.title}</p>
              <p className="text-slate-600">
                Category: {selected.category.replace(/_/g, ' ')} • Reference:{' '}
                {selected.referenceCode || 'N/A'}
              </p>
            </div>

            <div className="space-y-2">
              {selected.versions.map((v) => (
                <div
                  key={v.version}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-lcw-navy">
                      v{v.version} — {v.fileName}
                    </p>
                    <p className="text-slate-500">
                      {new Date(v.uploadedAt).toLocaleString()} {v.note ? `• ${v.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSignedVersion(selected._id, v.version)}
                    className="rounded bg-lcw-blue px-2.5 py-1 font-bold text-lcw-white"
                  >
                    Open Signed URL
                  </button>
                </div>
              ))}
            </div>

            {hasPermission('projects.write') && (
              <form
                onSubmit={handleAddVersion}
                className="space-y-2 rounded-lg border border-slate-200 p-3"
              >
                <p className="text-xs font-bold text-lcw-navy">Upload New Revision</p>
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setVersionFile(e.target.files?.[0] || null)}
                  className="w-full text-xs"
                />
                <input
                  value={versionNote}
                  onChange={(e) => setVersionNote(e.target.value)}
                  placeholder="Revision note"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={!versionFile || busy}
                  className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-white disabled:opacity-50"
                >
                  Add Version
                </button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}

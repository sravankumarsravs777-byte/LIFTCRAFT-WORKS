'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AgreementStatus, AgreementType, UserRole } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import {
  AgreementRecord,
  AgreementStatsSummary,
  formatInrClient,
  getAgreementCustomerLabel,
} from '../../components/agreements/agreement-types';
import { StatCard } from '../../components/ui/StatCard';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useToast } from '../../components/ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { apiFetch, authorizedFetch } from '../../modules/api-client';
import { normalizePaginatedPayload } from '@lcw/shared';

const DEFAULT_STATS: AgreementStatsSummary = {
  total: 0,
  draft: 0,
  sentForApproval: 0,
  active: 0,
  expiring: 0,
  completed: 0,
};

const WORKFLOW_BUTTONS: Array<{
  action: string;
  label: string;
  requiresApprovalRole?: boolean;
  tone: string;
}> = [
  {
    action: 'SUBMIT_FOR_REVIEW',
    label: 'Submit for Review',
    tone: 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100',
  },
  {
    action: 'APPROVE',
    label: 'Approve',
    requiresApprovalRole: true,
    tone: 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
  },
  {
    action: 'SEND_TO_CUSTOMER',
    label: 'Send to Customer',
    tone: 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100',
  },
  {
    action: 'REQUEST_SIGNATURE',
    label: 'Await Signature',
    tone: 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100',
  },
  {
    action: 'MARK_SIGNED',
    label: 'Mark Signed',
    tone: 'border-emerald-400 bg-emerald-600 text-white hover:bg-emerald-700',
  },
  {
    action: 'ACTIVATE',
    label: 'Activate',
    tone: 'border-lcw-blue bg-lcw-blue text-white hover:opacity-90',
  },
  {
    action: 'MARK_COMPLETED',
    label: 'Mark Completed',
    tone: 'border-slate-300 bg-slate-100 text-lcw-navy hover:bg-slate-200',
  },
  {
    action: 'ARCHIVE',
    label: 'Archive',
    tone: 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50',
  },
];

export default function AgreementsPage() {
  const router = useRouter();
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();

  const canWrite = hasPermission('projects.write') || hasPermission('agreements.write');
  const canApprove =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.MANAGER ||
    hasPermission('agreements.approve');
  const canManageTemplates =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    hasPermission('agreements.templates.manage');

  const [rows, setRows] = useState<AgreementRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [hasPreviousPage, setHasPreviousPage] = useState(false);
  const [stats, setStats] = useState<AgreementStatsSummary>(DEFAULT_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const {
    page,
    limit,
    search,
    sortBy,
    sortOrder,
    filters,
    setPage,
    setLimit,
    setSearch,
    setFilter,
    setSort,
    resetAll,
  } = usePaginatedQuery<{
    agreementType: string;
    status: string;
    dateFrom: string;
    dateTo: string;
  }>({
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { agreementType: '', status: '', dateFrom: '', dateTo: '' },
  });

  const [selectedAgreement, setSelectedAgreement] = useState<AgreementRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AgreementRecord | null>(null);
  const [pdfPreviewTarget, setPdfPreviewTarget] = useState<AgreementRecord | null>(null);
  const [workflowNote, setWorkflowNote] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadNote, setUploadNote] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const loadAgreements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set('page', String(page));
      qs.set('limit', String(limit));
      qs.set('sortBy', sortBy);
      qs.set('sortOrder', sortOrder);
      if (search.trim()) qs.set('search', search.trim());
      if (filters.agreementType) qs.set('agreementType', filters.agreementType);
      if (filters.status) qs.set('status', filters.status);
      if (filters.dateFrom) qs.set('dateFrom', filters.dateFrom);
      if (filters.dateTo) qs.set('dateTo', filters.dateTo);

      const res = await apiFetch<unknown>(`/agreements?${qs.toString()}`);
      const paginated = normalizePaginatedPayload<AgreementRecord>(res, page, limit);
      const normalized = paginated.data;
      setRows(normalized);
      setTotalRecords(paginated.totalRecords);
      setTotalPages(paginated.totalPages);
      setHasNextPage(paginated.hasNextPage);
      setHasPreviousPage(paginated.hasPreviousPage);

      const maybeStats =
        res && typeof res === 'object' && 'stats' in (res as Record<string, unknown>)
          ? (res as { stats?: AgreementStatsSummary }).stats
          : undefined;
      if (maybeStats) {
        setStats(maybeStats);
      } else {
        setStats({
          total: normalized.length,
          draft: normalized.filter((r) => r.status === AgreementStatus.DRAFT).length,
          sentForApproval: normalized.filter((r) =>
            [
              AgreementStatus.UNDER_REVIEW,
              AgreementStatus.SENT_TO_CUSTOMER,
              AgreementStatus.AWAITING_SIGNATURE,
            ].includes(r.status),
          ).length,
          active: normalized.filter((r) =>
            [AgreementStatus.ACTIVE, AgreementStatus.SIGNED].includes(r.status),
          ).length,
          expiring: 0,
          completed: normalized.filter((r) => r.status === AgreementStatus.COMPLETED)
            .length,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load agreements';
      setError(msg);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [page, limit, search, sortBy, sortOrder, filters]);

  useEffect(() => {
    loadAgreements();
  }, [loadAgreements]);

  async function handleDownloadPdf(row: AgreementRecord) {
    try {
      const res = await authorizedFetch(`/agreements/${row._id}/pdf`);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${row.agreementCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to download agreement PDF',
        'error',
      );
    }
  }

  async function handleDuplicate(row: AgreementRecord) {
    try {
      setBusyAction(true);
      const duplicated = await apiFetch<AgreementRecord>(
        `/agreements/${row._id}/duplicate`,
        { method: 'POST' },
      );
      showToast(
        `Duplicated into draft ${duplicated.agreementCode}`,
        'success',
      );
      await loadAgreements();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to duplicate agreement',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      setBusyAction(true);
      await apiFetch(`/agreements/${deleteTarget._id}`, { method: 'DELETE' });
      showToast(`Deleted ${deleteTarget.agreementCode}`, 'success');
      if (selectedAgreement?._id === deleteTarget._id) {
        setSelectedAgreement(null);
      }
      setDeleteTarget(null);
      await loadAgreements();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete agreement',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleWorkflowAction(action: string) {
    if (!selectedAgreement) return;
    try {
      setBusyAction(true);
      const updated = await apiFetch<AgreementRecord>(
        `/agreements/${selectedAgreement._id}/workflow`,
        {
          method: 'POST',
          body: JSON.stringify({
            action,
            note: workflowNote.trim() || undefined,
          }),
        },
      );
      setSelectedAgreement(updated);
      setWorkflowNote('');
      showToast(`Updated status to ${updated.status}`, 'success');
      await loadAgreements();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Workflow transition failed',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleUploadSignedScan(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAgreement || !uploadFile) return;
    try {
      setBusyAction(true);
      const form = new FormData();
      form.append('file', uploadFile);
      if (uploadNote.trim()) form.append('note', uploadNote.trim());
      const res = await authorizedFetch(
        `/agreements/${selectedAgreement._id}/upload-pdf`,
        { method: 'POST', body: form },
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.message || 'Upload failed');
      }
      const json = (await res.json()) as { data?: AgreementRecord } & AgreementRecord;
      const updated = (json?.data ?? json) as AgreementRecord;
      setSelectedAgreement(updated);
      setUploadFile(null);
      setUploadNote('');
      showToast('Uploaded signed PDF version', 'success');
      await loadAgreements();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to upload PDF scan',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  }

  function handleExportCsv() {
    if (rows.length === 0) {
      showToast('No agreements to export', 'info');
      return;
    }
    const headers = [
      'Agreement Code',
      'Type',
      'Title',
      'Customer',
      'Status',
      'Contract Value',
      'Taxable',
      'GST Total',
      'Advance',
      'Balance',
      'Start Date',
      'End Date',
    ];
    const escapeCsv = (v: unknown) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.agreementCode,
          r.agreementType,
          r.title,
          getAgreementCustomerLabel(r),
          r.status,
          r.contractValue ?? 0,
          r.taxableAmount ?? 0,
          r.totalTax ?? 0,
          r.advanceAmount ?? 0,
          r.balanceAmount ?? 0,
          r.startDate ? new Date(r.startDate).toISOString().slice(0, 10) : '',
          r.endDate ? new Date(r.endDate).toISOString().slice(0, 10) : '',
        ]
          .map(escapeCsv)
          .join(','),
      ),
    ].join('\n');

    const blob = new Blob([csvLines], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lcw-agreements-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const columns: ColumnDef<AgreementRecord>[] = useMemo(
    () => [
      {
        key: 'agreementCode',
        header: 'Agreement No.',
        render: (r) => (
          <div>
            <button
              type="button"
              onClick={() => setSelectedAgreement(r)}
              className="font-mono text-xs font-bold text-lcw-blue hover:underline"
            >
              {r.agreementCode}
            </button>
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
              {r.isDraft && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  DRAFT
                </span>
              )}
              {r.isManual && (
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                  MANUAL
                </span>
              )}
            </div>
          </div>
        ),
        sortValue: (r) => r.agreementCode,
      },
      {
        key: 'title',
        header: 'Title & Division',
        render: (r) => (
          <div className="max-w-[230px]">
            <p className="truncate font-semibold text-lcw-navy">{r.title}</p>
            <p className="text-[11px] font-medium text-slate-500">
              {String(r.agreementType).replace(/_/g, ' ')}
            </p>
          </div>
        ),
        sortValue: (r) => r.title,
      },
      {
        key: 'customer',
        header: 'Customer / Site',
        render: (r) => (
          <div className="max-w-[210px]">
            <p className="truncate font-medium text-slate-800">
              {getAgreementCustomerLabel(r)}
            </p>
            {r.installationAddress && (
              <p className="truncate text-[11px] text-slate-500">
                {r.installationAddress}
              </p>
            )}
          </div>
        ),
        sortValue: (r) => getAgreementCustomerLabel(r),
      },
      {
        key: 'contractValue',
        header: 'Contract Value',
        render: (r) => (
          <div>
            <p className="font-bold text-lcw-navy">
              {formatInrClient(r.contractValue)}
            </p>
            <p className="text-[11px] text-slate-500">
              Adv: {formatInrClient(r.advanceAmount)}
            </p>
          </div>
        ),
        sortValue: (r) => r.contractValue || 0,
      },
      {
        key: 'status',
        header: 'Status',
        render: (r) => <StatusBadge status={r.status} />,
        sortValue: (r) => r.status,
      },
      {
        key: 'updatedAt',
        header: 'Updated / Validity',
        render: (r) => (
          <div className="text-xs text-slate-600">
            <p>
              {r.updatedAt
                ? new Date(r.updatedAt).toLocaleDateString('en-IN')
                : '-'}
            </p>
            {r.endDate && (
              <p className="text-[11px] text-slate-400">
                Ends {new Date(r.endDate).toLocaleDateString('en-IN')}
              </p>
            )}
          </div>
        ),
        sortValue: (r) => r.updatedAt || '',
      },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPdfPreviewTarget(r)}
              className="rounded-md bg-lcw-navy px-2.5 py-1 text-[11px] font-bold text-white hover:bg-lcw-navy/90"
            >
              Preview
            </button>
            <button
              type="button"
              onClick={() => handleDownloadPdf(r)}
              className="rounded-md border border-lcw-blue/40 bg-lcw-light px-2.5 py-1 text-[11px] font-bold text-lcw-blue hover:bg-sky-100"
            >
              PDF
            </button>
            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => router.push(`/agreements/editor?id=${r._id}`)}
                  className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-lcw-navy hover:bg-slate-100"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleDuplicate(r)}
                  className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(r)}
                  className="rounded-md border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                >
                  Delete
                </button>
              </>
            )}
          </div>
        ),
      },
    ],
    [canWrite, busyAction, router],
  );

  return (
    <CrmShell
      title="Agreement Management"
      subtitle="CCTV, Lift & Elevator, Electrical & Manual Engineering Agreements — A4 Print-Ready PDF Engine"
    >
      {/* Top Action Strip */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-lcw-navy">
            Agreement Templates & Builder
          </h2>
          <p className="text-xs text-slate-500">
            Create structured agreements linked to CRM customers or generate standalone manual agreements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <Link prefetch={false}
                href="/agreements/editor"
                className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
              >
                + Create Agreement
              </Link>
              <Link prefetch={false}
                href="/agreements/editor?mode=manual"
                className="rounded-lg border border-lcw-navy bg-lcw-navy px-4 py-2 text-xs font-bold text-white hover:bg-lcw-navy/90"
              >
                + Manual Agreement
              </Link>
            </>
          )}
          {canManageTemplates && (
            <Link prefetch={false}
              href="/agreements/templates"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              Agreement Templates
            </Link>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* 6 KPI Summary Cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <StatCard
          label="Total Agreements"
          value={stats.total}
          hint="Non-archived"
          icon="agreements"
          accent="navy"
        />
        <StatCard
          label="Drafts"
          value={stats.draft}
          hint="In preparation"
          icon="documents"
          accent="orange"
        />
        <StatCard
          label="Sent / Approval"
          value={stats.sentForApproval}
          hint="Review & signing"
          icon="notifications"
          accent="blue"
        />
        <StatCard
          label="Active / Signed"
          value={stats.active}
          hint="In execution"
          icon="projects"
          accent="emerald"
        />
        <StatCard
          label="Expiring (30d)"
          value={stats.expiring}
          hint="Upcoming renewals"
          icon="amc"
          accent="orange"
        />
        <StatCard
          label="Completed"
          value={stats.completed}
          hint="Handed over"
          icon="reports"
          accent="blue"
        />
      </div>

      {/* Agreements Table */}
      <DataTable
          onRefresh={() => void loadAgreements()}
        rows={rows}
        columns={columns}
        rowKey={(r) => r._id}
        loading={loading}
        error={error}
        emptyMessage="No agreements matched the current filters. Create a new template-driven or manual agreement to get started."
        serverSide
        page={page}
        pageSize={limit}
        totalRecords={totalRecords}
        totalPages={totalPages}
        hasNextPage={hasNextPage}
        hasPreviousPage={hasPreviousPage}
        onPageChange={setPage}
        onPageSizeChange={setLimit}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={setSort}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={search}
              onChange={setSearch}
              placeholder="Search agreement no., title, customer..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={setFilter}
              onResetFilters={resetAll}
              fields={[
                {
                  key: 'agreementType',
                  label: 'Service Type',
                  value: filters.agreementType,
                  options: [
                    { value: AgreementType.CCTV_INSTALLATION, label: 'CCTV & Security Installation' },
                    { value: AgreementType.ELEVATOR_INSTALLATION, label: 'Lift & Elevator Installation' },
                    { value: AgreementType.ELECTRICAL_WORK, label: 'Electrical Services Installation' },
                    { value: AgreementType.AMC, label: 'AMC / Maintenance' },
                    { value: AgreementType.MANUAL, label: 'Manual Custom Agreement' },
                    { value: AgreementType.PROJECT, label: 'Turnkey Project' },
                  ],
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: filters.status,
                  options: Object.values(AgreementStatus).map((st) => ({
                    value: st,
                    label: st.replace(/_/g, ' '),
                  })),
                },
                { key: 'dateFrom', label: 'From', type: 'date', value: filters.dateFrom },
                { key: 'dateTo', label: 'To', type: 'date', value: filters.dateTo },
              ]}
            />
          </div>
        }
      />

      {/* Inspect & Workflow Modal */}
      <Modal
        open={Boolean(selectedAgreement)}
        title={
          selectedAgreement
            ? `${selectedAgreement.agreementCode} — ${selectedAgreement.title}`
            : 'Agreement Details'
        }
        onClose={() => setSelectedAgreement(null)}
      >
        {selectedAgreement && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Customer
                </p>
                <p className="font-bold text-lcw-navy">
                  {getAgreementCustomerLabel(selectedAgreement)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Current Status
                </p>
                <div className="mt-1">
                  <StatusBadge status={selectedAgreement.status} />
                </div>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Contract Total (Incl. Tax)
                </p>
                <p className="font-bold text-lcw-navy">
                  {formatInrClient(selectedAgreement.contractValue)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Signature Mode
                </p>
                <p className="font-semibold text-slate-700">
                  {selectedAgreement.customerSignatureMode || 'MANUAL_PRINT'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPdfPreviewTarget(selectedAgreement)}
                className="rounded-lg bg-lcw-navy px-3 py-1.5 font-bold text-white"
              >
                Preview A4 PDF
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf(selectedAgreement)}
                className="rounded-lg bg-lcw-blue px-3 py-1.5 font-bold text-white"
              >
                Download PDF
              </button>
              {canWrite && (
                <Link prefetch={false}
                  href={`/agreements/editor?id=${selectedAgreement._id}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-bold text-lcw-navy"
                >
                  Open Full 10-Step Editor
                </Link>
              )}
            </div>

            {canWrite && (
              <div className="rounded-lg border border-slate-200 p-3">
                <h4 className="font-bold text-lcw-navy">Status Workflow</h4>
                <input
                  type="text"
                  value={workflowNote}
                  onChange={(e) => setWorkflowNote(e.target.value)}
                  placeholder="Optional workflow / approval remark..."
                  className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-lcw-blue"
                />
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {WORKFLOW_BUTTONS.map((btn) => {
                    if (btn.requiresApprovalRole && !canApprove) return null;
                    return (
                      <button
                        key={btn.action}
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleWorkflowAction(btn.action)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${btn.tone}`}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {canWrite && (
              <form
                onSubmit={handleUploadSignedScan}
                className="rounded-lg border border-slate-200 p-3"
              >
                <h4 className="font-bold text-lcw-navy">
                  Upload Scanned Signed PDF Version
                </h4>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) =>
                      setUploadFile(e.target.files?.[0] || null)
                    }
                    className="text-xs"
                  />
                  <input
                    type="text"
                    value={uploadNote}
                    onChange={(e) => setUploadNote(e.target.value)}
                    placeholder="Version note..."
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!uploadFile || busyAction}
                  className="mt-2 rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  Upload Signed PDF
                </button>
              </form>
            )}

            {selectedAgreement.activityLogs &&
              selectedAgreement.activityLogs.length > 0 && (
                <div>
                  <h4 className="mb-1.5 font-bold text-lcw-navy">
                    Activity Timeline
                  </h4>
                  <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    {selectedAgreement.activityLogs
                      .slice()
                      .reverse()
                      .map((log, i) => (
                        <li key={i} className="flex justify-between gap-2 text-[11px]">
                          <span className="text-slate-700">{log.summary}</span>
                          <span className="shrink-0 text-slate-400">
                            {log.actorName} •{' '}
                            {new Date(log.at).toLocaleDateString('en-IN')}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Confirm Agreement Deletion"
        onClose={() => setDeleteTarget(null)}
      >
        {deleteTarget && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-700">
              Are you sure you want to permanently delete{' '}
              <span className="font-bold text-lcw-navy">
                {deleteTarget.agreementCode}
              </span>{' '}
              ({deleteTarget.title})? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={confirmDelete}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                {busyAction ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* PDF Preview Modal */}
      <PdfPreviewModal
        open={Boolean(pdfPreviewTarget)}
        title={
          pdfPreviewTarget
            ? `${pdfPreviewTarget.agreementCode} — ${pdfPreviewTarget.title}`
            : 'Agreement PDF'
        }
        fileName={
          pdfPreviewTarget ? `${pdfPreviewTarget.agreementCode}.pdf` : 'agreement.pdf'
        }
        pdfPath={
          pdfPreviewTarget
            ? `/agreements/${pdfPreviewTarget._id}/pdf?inline=true`
            : undefined
        }
        onClose={() => setPdfPreviewTarget(null)}
      />
    </CrmShell>
  );
}

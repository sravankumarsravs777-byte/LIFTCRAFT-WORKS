'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BusinessDivision, ProjectStatus } from '@lcw/shared';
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

interface ProjectRecord {
  _id: string;
  projectCode: string;
  title: string;
  division: BusinessDivision;
  status: ProjectStatus;
  progressPercent?: number;
  siteAddress?: string;
  googleMapsLink?: string;
  warrantyMonths?: number;
  handoverCertificateCode?: string;
  warrantyCertificateCode?: string;
  stages?: Array<{
    name: string;
    status: string;
    completedAt?: string;
    approvedBy?: string;
    remarks?: string;
  }>;
  completionCertCode?: string;
  customerId?: { _id: string; customerCode: string; name: string };
  documents: Array<{ name: string; storageKey: string; uploadedAt: string }>;
}

interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
}

interface ProjectFinanceSummary {
  project: ProjectRecord;
  originalContractValue: number;
  approvedAdditionalWork: number;
  discounts: number;
  taxAmount: number;
  revisedContractValue: number;
  advanceInvoiced: number;
  advanceReceived: number;
  progressInvoices: number;
  finalInvoice: number;
  totalInvoiced: number;
  totalReceived: number;
  outstandingReceivables: number;
  contractBalanceRemaining: number;
  overdueAmount: number;
}

export default function ProjectsPage() {
  const { hasPermission } = useAuth();
  const projectsTable = useServerTable<
    ProjectRecord,
    { division: string; status: string }
  >({
    endpoint: '/projects',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { division: '', status: '' },
  });
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const divParam = sp.get('division') as BusinessDivision | null;
    if (divParam && Object.values(BusinessDivision).includes(divParam)) {
      projectsTable.setFilter('division', divParam);
      setForm((f) => ({ ...f, division: divParam }));
    }
    if (sp.get('new') === '1' && hasPermission('projects.write')) {
      setCreateOpen(true);
    }
  }, [hasPermission]);
  const [selected, setSelected] = useState<ProjectRecord | null>(null);
  const [finSummary, setFinSummary] = useState<ProjectFinanceSummary | null>(null);
  const [finProject, setFinProject] = useState<ProjectRecord | null>(null);
  const [milestoneLabel, setMilestoneLabel] = useState('First Milestone Stage');
  const [milestoneAmount, setMilestoneAmount] = useState('');
  const [finalAdditional, setFinalAdditional] = useState('0');
  const [finalMode, setFinalMode] = useState<'BALANCE_ONLY' | 'CUMULATIVE_SUMMARY'>('BALANCE_ONLY');
  const [certPreview, setCertPreview] = useState<ProjectRecord | null>(null);
  const [stageTarget, setStageTarget] = useState<ProjectRecord | null>(null);
  const [transitionStatus, setTransitionStatus] = useState<ProjectStatus>(ProjectStatus.IN_PROGRESS);
  const [warrantyMonths, setWarrantyMonths] = useState('12');
  const [handoverPreview, setHandoverPreview] = useState<{
    proj: ProjectRecord;
    kind: 'HANDOVER' | 'WARRANTY';
  } | null>(null);
  const error = projectsTable.error;
  const setError = projectsTable.setError;
  const loadData = projectsTable.reload;

  const [form, setForm] = useState({
    customerId: '',
    title: '',
    division: BusinessDivision.LIFTS_ELEVATORS,
    status: ProjectStatus.PLANNED,
  });

  useEffect(() => {
    fetchPaginated<CustomerOption>('/customers', { page: 1, limit: 100 })
      .then((custRes) => {
        setCustomers(custRes.data);
        if (custRes.data[0]) {
          setForm((f) => ({ ...f, customerId: f.customerId || custRes.data[0]._id }));
        }
      })
      .catch(() => {});
  }, []);

  const [docName, setDocName] = useState('');
  const [uploading, setUploading] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/projects', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setCreateOpen(false);
      setForm((f) => ({ ...f, title: '' }));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    }
  }

  async function handleUploadDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (docName.trim()) fd.append('name', docName.trim());
      const updated = await apiFetch<ProjectRecord>(
        `/projects/${selected._id}/documents`,
        { method: 'POST', body: fd },
      );
      setSelected(updated);
      setDocName('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function openFinancialSummary(proj: ProjectRecord) {
    setError(null);
    setFinProject(proj);
    try {
      const data = await apiFetch<ProjectFinanceSummary>(`/finance/projects/${proj._id}/summary`);
      setFinSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial summary');
    }
  }

  async function handleQuickMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!finProject) return;
    setError(null);
    try {
      await apiFetch(`/finance/projects/${finProject._id}/milestone-invoice`, {
        method: 'POST',
        body: JSON.stringify({
          milestoneLabel: milestoneLabel.trim(),
          amount: Number(milestoneAmount),
        }),
      });
      setMilestoneAmount('');
      await openFinancialSummary(finProject);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Milestone invoice failed');
    }
  }

  async function handleQuickFinalInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!finProject) return;
    setError(null);
    try {
      await apiFetch(`/finance/projects/${finProject._id}/final-invoice`, {
        method: 'POST',
        body: JSON.stringify({
          approvedAdditionalWork: Number(finalAdditional) || 0,
          billingMode: finalMode,
        }),
      });
      await openFinancialSummary(finProject);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Final invoice calculation failed');
    }
  }

  async function handleTransitionStatus(
    proj: ProjectRecord,
    status: ProjectStatus,
    stageName?: string,
    stageStatus?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED',
  ) {
    setError(null);
    try {
      const updated = await apiFetch<ProjectRecord>(
        `/projects/${proj._id}/transition`,
        {
          method: 'POST',
          body: JSON.stringify({
            status,
            ...(stageName && stageStatus ? { stageName, stageStatus } : {}),
            warrantyMonths: Number(warrantyMonths) || 12,
          }),
        },
      );
      setStageTarget(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Project update failed');
    }
  }

  const columns: ColumnDef<ProjectRecord>[] = [
    {
      key: 'code',
      sortKey: 'projectCode',
      sortable: true,
      header: 'Project ID',
      render: (r) => (
        <span className="font-bold text-lcw-navy">{r.projectCode}</span>
      ),
    },
    {
      key: 'title',
      sortKey: 'title',
      sortable: true,
      header: 'Project Title',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.customerId
              ? `${r.customerId.customerCode} — ${r.customerId.name}`
              : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'division',
      sortable: true,
      header: 'Division',
      render: (r) => (
        <span className="text-xs font-semibold text-lcw-blue">
          {r.division.replace(/_/g, ' ')}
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
      key: 'docs',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openFinancialSummary(r)}
            className="rounded-md bg-lcw-navy px-3 py-1 text-xs font-semibold text-lcw-white"
          >
            Financials
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!r.completionCertCode && hasPermission('projects.write')) {
                await apiFetch(`/projects/${r._id}/completion-certificate`, {
                  method: 'POST',
                  body: JSON.stringify({ markCompleted: false }),
                }).catch(() => {});
                await loadData();
              }
              setCertPreview(r);
            }}
            className="rounded-md border border-lcw-navy px-2.5 py-1 text-xs font-semibold text-lcw-navy"
          >
            {r.completionCertCode ? 'Completion PDF' : 'Completion Cert'}
          </button>
          <button
            type="button"
            onClick={() => {
              setStageTarget(r);
              setTransitionStatus(r.status);
            }}
            className="rounded-md border border-lcw-blue px-2.5 py-1 text-xs font-semibold text-lcw-blue"
          >
            Stages & Handover
          </button>
          <button
            type="button"
            onClick={() => setSelected(r)}
            className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
          >
            Docs ({r.documents?.length || 0})
          </button>
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Project Management"
      subtitle="Customer-linked projects across Lifts, CCTV & Security, and Electrical divisions"
      actions={
        hasPermission('projects.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + Create Project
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
        {...projectsTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={projectsTable.search}
              onChange={projectsTable.setSearch}
              placeholder="Search project code or title..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={projectsTable.setFilter}
              onResetFilters={projectsTable.resetAll}
              fields={[
                {
                  key: 'division',
                  label: 'Division',
                  value: projectsTable.filters.division,
                  options: Object.values(BusinessDivision).map((d) => ({
                    value: d,
                    label: d.replace(/_/g, ' '),
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: projectsTable.filters.status,
                  options: Object.values(ProjectStatus).map((s) => ({
                    value: s,
                    label: s.replace(/_/g, ' '),
                  })),
                },
              ]}
            />
          </div>
        }
      />

      <Modal
        open={createOpen}
        title="Create Project"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-3">
          <select
            required
            value={form.customerId}
            onChange={(e) =>
              setForm((f) => ({ ...f, customerId: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select Customer</option>
            {customers.map((c) => (
              <option key={c._id} value={c._id}>
                {c.customerCode} — {c.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Project Title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={form.division}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                division: e.target.value as BusinessDivision,
              }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {Object.values(BusinessDivision).map((d) => (
              <option key={d} value={d}>
                {d.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <select
            value={form.status}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                status: e.target.value as ProjectStatus,
              }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {Object.values(ProjectStatus).map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Create Project
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        title={
          selected
            ? `${selected.projectCode} — Project Documents`
            : 'Documents'
        }
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            <ul className="space-y-2">
              {(selected.documents || []).length === 0 ? (
                <li className="text-xs text-slate-500">
                  No project documents uploaded yet.
                </li>
              ) : (
                selected.documents.map((doc, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <span className="font-semibold text-lcw-navy">
                      {doc.name}
                    </span>
                    <span className="text-slate-400">
                      {new Date(doc.uploadedAt).toLocaleDateString()}
                    </span>
                  </li>
                ))
              )}
            </ul>

            {hasPermission('projects.write') && (
              <div className="space-y-2 border-t pt-4">
                <input
                  type="text"
                  placeholder="Document Label (e.g., Shaft GAD Drawing)"
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleUploadDocument}
                  disabled={uploading}
                  className="block w-full text-xs text-slate-600"
                />
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(finProject)}
        title={finProject ? `${finProject.projectCode} — Financial Summary Dashboard` : ''}
        onClose={() => {
          setFinProject(null);
          setFinSummary(null);
        }}
      >
        {finSummary && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-lcw-bg p-2.5">
                <p className="text-slate-500">Original Contract</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {finSummary.originalContractValue.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-2.5">
                <p className="text-slate-500">Approved Addl. Work</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {finSummary.approvedAdditionalWork.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-2.5">
                <p className="text-slate-500">Revised Contract</p>
                <p className="text-sm font-bold text-lcw-blue">
                  Rs. {finSummary.revisedContractValue.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-2.5">
                <p className="text-slate-500">Discounts / Tax (GST)</p>
                <p className="font-bold text-lcw-navy">
                  -Rs. {finSummary.discounts.toLocaleString('en-IN')} / +Rs.{' '}
                  {finSummary.taxAmount.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-2.5">
                <p className="text-slate-500">Advance Invoiced / Paid</p>
                <p className="font-bold text-lcw-navy">
                  Rs. {finSummary.advanceInvoiced.toLocaleString('en-IN')} / Rs.{' '}
                  {finSummary.advanceReceived.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-2.5">
                <p className="text-slate-500">Progress / Final Invoiced</p>
                <p className="font-bold text-lcw-navy">
                  Rs. {finSummary.progressInvoices.toLocaleString('en-IN')} / Rs.{' '}
                  {finSummary.finalInvoice.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-slate-500">Total Official Invoiced</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {finSummary.totalInvoiced.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="text-slate-500">Total Actual Received</p>
                <p className="text-sm font-bold text-lcw-blue">
                  Rs. {finSummary.totalReceived.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg border border-lcw-navy/30 p-2.5">
                <p className="text-slate-500">Outstanding / Overdue</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {finSummary.contractBalanceRemaining.toLocaleString('en-IN')} (Overdue: Rs.{' '}
                  {finSummary.overdueAmount.toLocaleString('en-IN')})
                </p>
              </div>
            </div>

            {hasPermission('finance.write') && (
              <div className="grid gap-3 sm:grid-cols-2">
                <form
                  onSubmit={handleQuickMilestone}
                  className="space-y-2 rounded-lg border border-slate-200 p-3"
                >
                  <p className="font-bold text-lcw-navy">Issue Milestone Invoice</p>
                  <input
                    required
                    value={milestoneLabel}
                    onChange={(e) => setMilestoneLabel(e.target.value)}
                    placeholder="Milestone Label"
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={milestoneAmount}
                    onChange={(e) => setMilestoneAmount(e.target.value)}
                    placeholder="Amount (INR)"
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="w-full rounded bg-lcw-blue py-1.5 font-bold text-lcw-white"
                  >
                    Create Milestone Invoice
                  </button>
                </form>

                <form
                  onSubmit={handleQuickFinalInvoice}
                  className="space-y-2 rounded-lg border border-slate-200 p-3"
                >
                  <p className="font-bold text-lcw-navy">Generate Final Invoice</p>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={finalAdditional}
                    onChange={(e) => setFinalAdditional(e.target.value)}
                    placeholder="Approved Additional Work (INR)"
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <select
                    value={finalMode}
                    onChange={(e) =>
                      setFinalMode(e.target.value as 'BALANCE_ONLY' | 'CUMULATIVE_SUMMARY')
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="BALANCE_ONLY">Balance-Only Final Invoice</option>
                    <option value="CUMULATIVE_SUMMARY">Cumulative Contract Summary</option>
                  </select>
                  <button
                    type="submit"
                    className="w-full rounded bg-lcw-navy py-1.5 font-bold text-lcw-white"
                  >
                    Generate Final Settlement Invoice
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </Modal>

      <PdfPreviewModal
        open={Boolean(certPreview)}
        title={
          certPreview
            ? `Work Completion Certificate — ${certPreview.projectCode}`
            : ''
        }
        fileName={`${certPreview?.completionCertCode || certPreview?.projectCode || 'completion'}.pdf`}
        pdfPath={
          certPreview
            ? `/projects/${certPreview._id}/completion-certificate/pdf`
            : undefined
        }
        onClose={() => setCertPreview(null)}
      />

      <Modal
        open={Boolean(stageTarget)}
        title={
          stageTarget
            ? `${stageTarget.projectCode} — 8-Stage Lifecycle & Handover`
            : ''
        }
        onClose={() => setStageTarget(null)}
      >
        {stageTarget && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <div>
                <p className="font-bold text-lcw-navy">{stageTarget.title}</p>
                <p className="text-slate-600">
                  Progress: {stageTarget.progressPercent ?? 0}% • Status:{' '}
                  {stageTarget.status.replace(/_/g, ' ')}
                </p>
                {stageTarget.googleMapsLink && (
                  <a
                    href={stageTarget.googleMapsLink}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-lcw-blue underline"
                  >
                    Open Site on Google Maps
                  </a>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setHandoverPreview({ proj: stageTarget, kind: 'HANDOVER' })
                  }
                  className="rounded bg-lcw-blue px-2.5 py-1.5 font-bold text-white"
                >
                  Handover PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setHandoverPreview({ proj: stageTarget, kind: 'WARRANTY' })
                  }
                  className="rounded border border-lcw-navy px-2.5 py-1.5 font-bold text-lcw-navy"
                >
                  Warranty PDF
                </button>
              </div>
            </div>

            {hasPermission('projects.write') && (
              <div className="grid gap-2 sm:grid-cols-3">
                <select
                  value={transitionStatus}
                  onChange={(e) =>
                    setTransitionStatus(e.target.value as ProjectStatus)
                  }
                  className="rounded border border-slate-300 px-2.5 py-1.5"
                >
                  {Object.values(ProjectStatus).map((st) => (
                    <option key={st} value={st}>
                      {st.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(e.target.value)}
                  placeholder="Warranty Months"
                  className="rounded border border-slate-300 px-2.5 py-1.5"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleTransitionStatus(stageTarget, transitionStatus)
                  }
                  className="rounded bg-lcw-navy px-3 py-1.5 font-bold text-white"
                >
                  Update Project Status
                </button>
              </div>
            )}

            <div className="space-y-2">
              <p className="font-bold text-lcw-navy">Execution & Approval Stages</p>
              {(stageTarget.stages || []).map((st, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded border border-slate-200 px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-lcw-navy">{st.name}</p>
                    <p className="text-slate-500">Status: {st.status}</p>
                  </div>
                  {hasPermission('projects.write') && st.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() =>
                        handleTransitionStatus(
                          stageTarget,
                          stageTarget.status,
                          st.name,
                          'COMPLETED',
                        )
                      }
                      className="rounded bg-lcw-blue px-2.5 py-1 font-bold text-white"
                    >
                      Mark Done
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      <PdfPreviewModal
        open={Boolean(handoverPreview)}
        title={
          handoverPreview
            ? `${handoverPreview.kind} Certificate — ${handoverPreview.proj.projectCode}`
            : ''
        }
        fileName={`${handoverPreview?.proj.projectCode || 'project'}-${handoverPreview?.kind.toLowerCase() || 'cert'}.pdf`}
        pdfPath={
          handoverPreview
            ? `/projects/${handoverPreview.proj._id}/handover-pdf?kind=${handoverPreview.kind}&inline=true`
            : undefined
        }
        onClose={() => setHandoverPreview(null)}
      />
    </CrmShell>
  );
}

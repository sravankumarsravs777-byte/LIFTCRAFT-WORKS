'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BusinessDivision, JobPriority, JobStatus } from '@lcw/shared';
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

interface TechRef {
  _id: string;
  technicianCode: string;
  firstName: string;
  lastName: string;
  mobile: string;
}

interface JobRecord {
  _id: string;
  jobCode: string;
  title: string;
  description?: string;
  division: BusinessDivision;
  priority: JobPriority;
  status: JobStatus;
  serviceReportCode?: string;
  siteId?: { _id: string; siteCode: string; siteName: string };
  activeTechnicianIds: TechRef[];
}

interface AssignmentHistoryRecord {
  _id: string;
  status: string;
  assignedAt: string;
  endedAt?: string;
  reassignmentReason?: string;
  workSummary?: string;
  technicianId?: TechRef;
  assignedBy?: { fullName: string };
  reassignedBy?: { fullName: string };
}

export default function JobsPage() {
  const { hasPermission } = useAuth();
  const jobsTable = useServerTable<
    JobRecord,
    { division: string; priority: string; status: string }
  >({
    endpoint: '/jobs',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { division: '', priority: '', status: '' },
  });
  const [sites, setSites] = useState<Array<{ _id: string; siteCode: string; siteName: string }>>([]);
  const [verifiedTechs, setVerifiedTechs] = useState<TechRef[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get('new') === '1' &&
      hasPermission('jobs.write')
    ) {
      setCreateOpen(true);
    }
  }, [hasPermission]);
  const [selectedJob, setSelectedJob] = useState<JobRecord | null>(null);
  const [completionReview, setCompletionReview] = useState<{ status: string; report?: { _id: string; summary: string; customerSignOffName: string; customerSignatureJson?: string } | null } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reportPreview, setReportPreview] = useState<JobRecord | null>(null);
  const [history, setHistory] = useState<AssignmentHistoryRecord[]>([]);
  const [assignTechIds, setAssignTechIds] = useState<string[]>([]);
  const [reassignForm, setReassignForm] = useState({
    previousTechnicianId: '',
    newTechnicianId: '',
    reason: '',
    workSummary: '',
  });
  const error = jobsTable.error;
  const setError = jobsTable.setError;
  const loadData = jobsTable.reload;

  const [form, setForm] = useState({
    siteId: '',
    title: '',
    description: '',
    division: BusinessDivision.LIFTS_ELEVATORS,
    priority: JobPriority.MEDIUM,
  });

  useEffect(() => {
    if (!createOpen) return;
    fetchPaginated<{ _id: string; siteCode: string; siteName: string }>('/sites', { page: 1, limit: 100 })
      .then((res) => {
        setSites(res.data);
        if (res.data[0]) setForm((f) => ({ ...f, siteId: f.siteId || res.data[0]._id }));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load sites'));
  }, [createOpen, setError]);

  async function loadCompletionReview() {
    if (!selectedJob || reviewBusy) return;
    setReviewBusy(true);
    try { setCompletionReview(await apiFetch<NonNullable<typeof completionReview>>('/jobs/' + selectedJob._id + '/completion-review')); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load review'); }
    finally { setReviewBusy(false); }
  }
  async function decideCompletion(decision: 'APPROVED' | 'REJECTED') {
    if (!selectedJob || !completionReview?.report || reviewBusy) return;
    if (decision === 'REJECTED' && !reviewNote.trim()) { setError('Enter a rejection reason'); return; }
    setReviewBusy(true);
    try {
      await apiFetch('/jobs/' + selectedJob._id + '/completion-review', { method: 'POST', body: JSON.stringify({ reportId: completionReview.report._id, decision, note: reviewNote }) });
      setCompletionReview({ ...completionReview, status: decision });
      await loadData();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to review'); }
    finally { setReviewBusy(false); }
  }
  async function openManage(job: JobRecord) {
    setSelectedJob(job);
    setCompletionReview(null);
    setReviewNote('');
    setAssignTechIds([]);
    if (hasPermission('technicians.read')) {
      void fetchPaginated<TechRef>('/technicians', { page: 1, limit: 100, filters: { verificationStatus: 'VERIFIED', isActive: 'true' } })
        .then((res) => setVerifiedTechs(res.data))
        .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load technicians'));
    }
    setReassignForm({
      previousTechnicianId: job.activeTechnicianIds[0]?._id || '',
      newTechnicianId: '',
      reason: '',
      workSummary: '',
    });
    try {
      const hist = await apiFetch<AssignmentHistoryRecord[]>(
        `/jobs/${job._id}/assignments`,
      );
      setHistory(hist);
    } catch {
      setHistory([]);
    }
  }

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/jobs', { method: 'POST', body: JSON.stringify(form) });
      setCreateOpen(false);
      setForm((f) => ({ ...f, title: '', description: '' }));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Job creation failed');
    }
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJob || assignTechIds.length === 0) return;
    setError(null);
    try {
      await apiFetch(`/jobs/${selectedJob._id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ technicianIds: assignTechIds }),
      });
      await loadData();
      const updated = await apiFetch<JobRecord>(`/jobs/${selectedJob._id}`);
      await openManage(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed');
    }
  }

  async function handleReassign(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJob) return;
    setError(null);
    try {
      await apiFetch(`/jobs/${selectedJob._id}/reassign`, {
        method: 'POST',
        body: JSON.stringify(reassignForm),
      });
      await loadData();
      const updated = await apiFetch<JobRecord>(`/jobs/${selectedJob._id}`);
      await openManage(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reassignment failed');
    }
  }

  const columns: ColumnDef<JobRecord>[] = [
    {
      key: 'code',
      sortKey: 'jobCode',
      sortable: true,
      header: 'Job ID',
      render: (r) => <span className="font-bold text-lcw-navy">{r.jobCode}</span>,
    },
    {
      key: 'title',
      sortKey: 'title',
      sortable: true,
      header: 'Job & Site',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.siteId ? `${r.siteId.siteCode} — ${r.siteId.siteName}` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'techs',
      header: 'Assigned Technicians',
      render: (r) =>
        r.activeTechnicianIds.length === 0 ? (
          <span className="text-xs text-slate-400">Unassigned</span>
        ) : (
          <div className="space-y-0.5 text-xs">
            {r.activeTechnicianIds.map((t) => (
              <p key={t._id} className="font-semibold text-lcw-navy">
                {t.technicianCode} ({t.firstName} {t.lastName})
              </p>
            ))}
          </div>
        ),
    },
    {
      key: 'priority',
      sortable: true,
      header: 'Priority',
      render: (r) => <StatusBadge status={r.priority} />,
    },
    {
      key: 'status',
      sortable: true,
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Manage',
      render: (r) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openManage(r)}
            className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
          >
            Assign / History
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!r.serviceReportCode && hasPermission('jobs.write')) {
                await apiFetch(`/jobs/${r._id}/service-report`, {
                  method: 'POST',
                  body: JSON.stringify({}),
                }).catch(() => {});
                await loadData();
              }
              setReportPreview(r);
            }}
            className="rounded-md border border-lcw-navy px-2.5 py-1 text-xs font-semibold text-lcw-navy"
          >
            {r.serviceReportCode ? 'Report PDF' : 'Service Report'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Job Management & Assignments"
      subtitle="Create job cards, assign multiple verified technicians, and preserve reassignment history"
      actions={
        hasPermission('jobs.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + Create Job Card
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
        {...jobsTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={jobsTable.search}
              onChange={jobsTable.setSearch}
              placeholder="Search job ID or title..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={jobsTable.setFilter}
              onResetFilters={jobsTable.resetAll}
              fields={[
                {
                  key: 'division',
                  label: 'Division',
                  value: jobsTable.filters.division,
                  options: Object.values(BusinessDivision).map((d) => ({
                    value: d,
                    label: d.replace(/_/g, ' '),
                  })),
                },
                {
                  key: 'priority',
                  label: 'Priority',
                  value: jobsTable.filters.priority,
                  options: Object.values(JobPriority).map((p) => ({
                    value: p,
                    label: p,
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: jobsTable.filters.status,
                  options: Object.values(JobStatus).map((s) => ({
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
        title="Create Job Card"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateJob} className="space-y-3">
          <select
            required
            value={form.siteId}
            onChange={(e) => setForm((f) => ({ ...f, siteId: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select Site</option>
            {sites.map((s) => (
              <option key={s._id} value={s._id}>
                {s.siteCode} — {s.siteName}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Job Title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            rows={2}
            placeholder="Work Scope / Instructions"
            value={form.description}
            onChange={(e) =>
              setForm((f) => ({ ...f, description: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={form.division}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  division: e.target.value as BusinessDivision,
                }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {Object.values(BusinessDivision).map((d) => (
                <option key={d} value={d}>
                  {d.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <select
              value={form.priority}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  priority: e.target.value as JobPriority,
                }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {Object.values(JobPriority).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Create Job
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedJob)}
        title={
          selectedJob ? `${selectedJob.jobCode} — ${selectedJob.title}` : ''
        }
        onClose={() => setSelectedJob(null)}
      >
        {selectedJob && (
          <div className="space-y-6 text-xs">
            {hasPermission('jobs.assign') && <section className="space-y-2 rounded-lg border p-3">
              <h4 className="font-bold">Completion & customer sign-off</h4>
              <button type="button" disabled={reviewBusy} onClick={loadCompletionReview} className="rounded bg-lcw-blue px-3 py-2 text-white">Load review</button>
              {completionReview && <div className="space-y-2">
                <StatusBadge status={completionReview.status} />
                {completionReview.report && <>
                  <p>Customer: {completionReview.report.customerSignOffName}</p><p>{completionReview.report.summary}</p>
                  {completionReview.report.customerSignatureJson && <SignaturePreview value={completionReview.report.customerSignatureJson} />}
                </>}
                {completionReview.status === 'PENDING' && <><input className="w-full rounded border p-2" value={reviewNote} onChange={e => setReviewNote(e.target.value)} placeholder="Review note (required to reject)" />
                  <div className="flex gap-2"><button type="button" disabled={reviewBusy} onClick={() => decideCompletion('APPROVED')} className="rounded bg-green-700 px-3 py-2 text-white">Approve completion</button><button type="button" disabled={reviewBusy} onClick={() => decideCompletion('REJECTED')} className="rounded border px-3 py-2">Return for correction</button></div></>}
              </div>}
            </section>}
            {hasPermission('jobs.assign') && (
              <form onSubmit={handleAssign} className="space-y-2 rounded-lg bg-lcw-bg p-4">
                <h4 className="font-bold uppercase tracking-wider text-lcw-navy">
                  Assign Verified Technicians (Multiple Allowed)
                </h4>
                <div className="grid max-h-32 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {verifiedTechs.map((t) => (
                    <label
                      key={t._id}
                      className="flex items-center gap-2 rounded bg-lcw-white px-2.5 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={assignTechIds.includes(t._id)}
                        onChange={(e) => {
                          setAssignTechIds((prev) =>
                            e.target.checked
                              ? [...prev, t._id]
                              : prev.filter((id) => id !== t._id),
                          );
                        }}
                      />
                      <span>
                        {t.technicianCode} — {t.firstName} {t.lastName}
                      </span>
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  className="rounded bg-lcw-blue px-4 py-1.5 font-bold text-lcw-white"
                >
                  Assign Selected
                </button>
              </form>
            )}

            {hasPermission('jobs.assign') &&
              selectedJob.activeTechnicianIds.length > 0 && (
                <form
                  onSubmit={handleReassign}
                  className="space-y-2 rounded-lg border border-slate-200 p-4"
                >
                  <h4 className="font-bold uppercase tracking-wider text-lcw-navy">
                    Non-Destructive Reassignment
                  </h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      required
                      value={reassignForm.previousTechnicianId}
                      onChange={(e) =>
                        setReassignForm((f) => ({
                          ...f,
                          previousTechnicianId: e.target.value,
                        }))
                      }
                      className="rounded border border-slate-300 px-2.5 py-1.5"
                    >
                      {selectedJob.activeTechnicianIds.map((t) => (
                        <option key={t._id} value={t._id}>
                          Replace: {t.technicianCode} ({t.firstName})
                        </option>
                      ))}
                    </select>
                    <select
                      required
                      value={reassignForm.newTechnicianId}
                      onChange={(e) =>
                        setReassignForm((f) => ({
                          ...f,
                          newTechnicianId: e.target.value,
                        }))
                      }
                      className="rounded border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="">Select Replacement Technician</option>
                      {verifiedTechs.map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.technicianCode} — {t.firstName} {t.lastName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={3}
                    placeholder="Reason for reassignment (required)"
                    value={reassignForm.reason}
                    onChange={(e) =>
                      setReassignForm((f) => ({ ...f, reason: e.target.value }))
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    placeholder="Work performed summary by previous technician"
                    value={reassignForm.workSummary}
                    onChange={(e) =>
                      setReassignForm((f) => ({
                        ...f,
                        workSummary: e.target.value,
                      }))
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="rounded bg-lcw-navy px-4 py-1.5 font-bold text-lcw-white"
                  >
                    Reassign &amp; Preserve History
                  </button>
                </form>
              )}

            <div>
              <h4 className="font-bold uppercase tracking-wider text-lcw-navy">
                Assignment &amp; Reassignment History ({history.length})
              </h4>
              <ul className="mt-2 space-y-2">
                {history.map((h) => (
                  <li
                    key={h._id}
                    className="rounded border border-slate-200 p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-lcw-navy">
                        {h.technicianId
                          ? `${h.technicianId.technicianCode} — ${h.technicianId.firstName} ${h.technicianId.lastName}`
                          : 'Technician'}
                      </span>
                      <StatusBadge status={h.status} />
                    </div>
                    <p className="mt-1 text-slate-500">
                      Start: {new Date(h.assignedAt).toLocaleString()}
                      {h.endedAt
                        ? ` • Ended: ${new Date(h.endedAt).toLocaleString()}`
                        : ''}
                    </p>
                    {h.reassignmentReason && (
                      <p className="mt-1 text-lcw-navy">
                        Reason: {h.reassignmentReason}
                      </p>
                    )}
                    {h.workSummary && (
                      <p className="mt-0.5 text-slate-600">
                        Work: {h.workSummary}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>

      <PdfPreviewModal
        open={Boolean(reportPreview)}
        title={reportPreview ? `Field Service Report — ${reportPreview.jobCode}` : ''}
        fileName={`${reportPreview?.serviceReportCode || reportPreview?.jobCode || 'service-report'}.pdf`}
        pdfPath={reportPreview ? `/jobs/${reportPreview._id}/service-report/pdf` : undefined}
        onClose={() => setReportPreview(null)}
      />
    </CrmShell>
  );
}

function SignaturePreview({ value }: { value: string }) {
  try {
    const lines = JSON.parse(value) as Array<Array<{ x: number; y: number }>>;
    const points = lines.flat().filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (!points.length) return <p>Signature unavailable</p>;
    const width = Math.max(1, ...points.map(p => p.x)) + 10;
    const height = Math.max(1, ...points.map(p => p.y)) + 10;
    return <svg className="h-28 w-full rounded border bg-white" viewBox={'0 0 ' + width + ' ' + height} aria-label="Customer signature">{lines.map((line, i) => <polyline key={i} points={line.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke="#102542" strokeWidth="2" />)}</svg>;
  } catch { return <p>Signature unavailable</p>; }
}

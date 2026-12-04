'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BusinessDivision, ProjectStatus } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';

interface ProjectRecord {
  _id: string;
  projectCode: string;
  title: string;
  division: BusinessDivision;
  status: ProjectStatus;
  customerId?: { _id: string; customerCode: string; name: string };
  documents: Array<{ name: string; storageKey: string; uploadedAt: string }>;
}

interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
}

export default function ProjectsPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<ProjectRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<ProjectRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [docName, setDocName] = useState('');
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    customerId: '',
    title: '',
    division: BusinessDivision.LIFTS_ELEVATORS,
    status: ProjectStatus.PLANNED,
  });

  const loadData = useCallback(async () => {
    try {
      const [projRes, custRes] = await Promise.all([
        apiFetch<{ items: ProjectRecord[] }>('/projects'),
        apiFetch<{ items: CustomerOption[] }>('/customers?limit=100'),
      ]);
      setRows(projRes.items);
      setCustomers(custRes.items);
      if (!form.customerId && custRes.items[0]) {
        setForm((f) => ({ ...f, customerId: custRes.items[0]._id }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    }
  }, [form.customerId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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

  const columns: ColumnDef<ProjectRecord>[] = [
    {
      key: 'code',
      header: 'Project ID',
      render: (r) => (
        <span className="font-bold text-lcw-navy">{r.projectCode}</span>
      ),
    },
    {
      key: 'title',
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
      header: 'Division',
      render: (r) => (
        <span className="text-xs font-semibold text-lcw-blue">
          {r.division.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'docs',
      header: 'Docs',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelected(r)}
          className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
        >
          Docs ({r.documents?.length || 0})
        </button>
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

      <DataTable columns={columns} rows={rows} rowKey={(r) => r._id} />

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
    </CrmShell>
  );
}

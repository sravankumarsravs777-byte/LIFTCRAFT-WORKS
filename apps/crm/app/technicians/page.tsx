'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { VerificationStatus } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { ResponsiveForm } from '../../components/ui/ResponsiveForm';
import { ResponsiveToolbar } from '../../components/ui/ResponsiveToolbar';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';

interface TechnicianRecord {
  _id: string;
  technicianCode: string;
  fullName?: string;
  firstName: string;
  lastName: string;
  mobile: string;
  email?: string;
  address?: string;
  emergencyContact?: string;
  joiningDate?: string;
  department?: string;
  designation?: string;
  serviceAreas?: string[];
  reportingManagerId?: string;
  specializations?: string[];
  experienceYears?: number;
  skills?: string[];
  verificationStatus: VerificationStatus;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

interface TechnicianHistoryEntry {
  _id: string;
  action: string;
  actorRole?: string;
  createdAt?: string;
  afterState?: Record<string, unknown>;
}

type TechnicianForm = {
  fullName: string;
  mobile: string;
  email: string;
  address: string;
  emergencyContact: string;
  joiningDate: string;
  department: string;
  designation: string;
  serviceAreas: string;
  reportingManagerId: string;
};

const EMPTY_FORM: TechnicianForm = {
  fullName: '',
  mobile: '',
  email: '',
  address: '',
  emergencyContact: '',
  joiningDate: new Date().toISOString().slice(0, 10),
  department: 'Field Operations',
  designation: 'Technician',
  serviceAreas: '',
  reportingManagerId: '',
};

function technicianName(technician: TechnicianRecord): string {
  return technician.fullName || `${technician.firstName} ${technician.lastName}`;
}

function formFromTechnician(technician: TechnicianRecord): TechnicianForm {
  return {
    fullName: technicianName(technician),
    mobile: technician.mobile,
    email: technician.email || '',
    address: technician.address || '',
    emergencyContact: technician.emergencyContact || '',
    joiningDate: technician.joiningDate || new Date().toISOString().slice(0, 10),
    department: technician.department || 'Field Operations',
    designation: technician.designation || 'Technician',
    serviceAreas: (technician.serviceAreas || []).join(', '),
    reportingManagerId: technician.reportingManagerId || '',
  };
}

function buildPayload(form: TechnicianForm) {
  return {
    fullName: form.fullName.trim(),
    mobile: form.mobile.trim(),
    email: form.email.trim(),
    address: form.address.trim(),
    emergencyContact: form.emergencyContact.trim(),
    joiningDate: form.joiningDate,
    department: form.department.trim(),
    designation: form.designation.trim(),
    serviceAreas: form.serviceAreas
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
    reportingManagerId: form.reportingManagerId.trim() || undefined,
  };
}

export default function TechniciansPage() {
  const { user, loading, hasPermission } = useAuth();
  const canRead = hasPermission('technicians.read');
  const canWrite = hasPermission('technicians.write');
  const canVerify = hasPermission('technicians.verify');
  const [rows, setRows] = useState<TechnicianRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TechnicianRecord | null>(null);
  const [profileTarget, setProfileTarget] = useState<TechnicianRecord | null>(null);
  const [profileHistory, setProfileHistory] = useState<TechnicianHistoryEntry[]>([]);
  const [form, setForm] = useState<TechnicianForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (loading || !user || !canRead) return;
    setError(null);
    try {
      const response = await apiFetch<{ items: TechnicianRecord[] }>(
        '/technicians?limit=100',
      );
      setRows(Array.isArray(response.items) ? response.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load technicians');
    }
  }, [canRead, loading, user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const departments = useMemo(
    () =>
      Array.from(
        new Set(rows.map((row) => row.department).filter(Boolean)),
      ) as string[],
    [rows],
  );

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch =
        !query ||
        [
          row.technicianCode,
          technicianName(row),
          row.mobile,
          row.email,
          row.department,
          row.designation,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' ? row.isActive : !row.isActive);
      const matchesDepartment =
        departmentFilter === 'ALL' || row.department === departmentFilter;
      return matchesSearch && matchesStatus && matchesDepartment;
    });
  }, [departmentFilter, rows, search, statusFilter]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const created = await apiFetch<{
        technicianCode: string;
        setupUrl: string;
      }>('/technicians', {
        method: 'POST',
        body: JSON.stringify(buildPayload(form)),
      });
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      setNotice(
        `${created.technicianCode} created. Send the secure setup invitation to the technician.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Technician creation failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdate(event: React.FormEvent) {
    event.preventDefault();
    if (!editTarget) return;
    setError(null);
    setBusy(true);
    try {
      await apiFetch(`/technicians/${editTarget._id}`, {
        method: 'PATCH',
        body: JSON.stringify(buildPayload(form)),
      });
      setEditTarget(null);
      setNotice(`${editTarget.technicianCode} updated.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Technician update failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatus(technician: TechnicianRecord) {
    setError(null);
    setBusy(true);
    try {
      await apiFetch(`/technicians/${technician._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !technician.isActive }),
      });
      setNotice(
        `${technician.technicianCode} ${
          technician.isActive ? 'deactivated' : 'activated'
        }.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleInvitation(technician: TechnicianRecord) {
    setError(null);
    setBusy(true);
    try {
      const invitation = await apiFetch<{
        setupUrl: string;
        setupExpiresAt: string;
      }>(`/technicians/${technician._id}/setup-invitation`, {
        method: 'POST',
      });
      setNotice(
        `Setup invitation created for ${technician.technicianCode}; expires ${new Date(
          invitation.setupExpiresAt,
        ).toLocaleString()}.`,
      );
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(invitation.setupUrl);
        setNotice((current) => `${current} Link copied to clipboard.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invitation failed');
    } finally {
      setBusy(false);
    }
  }

  async function openProfile(technician: TechnicianRecord) {
    setProfileTarget(technician);
    setProfileHistory([]);
    try {
      const response = await apiFetch<{ items: TechnicianHistoryEntry[] }>(
        `/technicians/${technician._id}/history`,
      );
      setProfileHistory(response.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load status history');
    }
  }

  const columns: ColumnDef<TechnicianRecord>[] = [
    {
      key: 'technician',
      header: 'Technician',
      sortValue: technicianName,
      render: (row) => (
        <div>
          <p className="font-semibold text-lcw-navy">
            {row.technicianCode} • {technicianName(row)}
          </p>
          <p className="text-xs text-slate-500">
            {row.mobile} {row.email ? `• ${row.email}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      sortValue: (row) => row.department || '',
      render: (row) => (
        <div>
          <p className="text-xs font-semibold text-lcw-navy">{row.department || '—'}</p>
          <p className="text-xs text-slate-500">{row.designation || '—'}</p>
        </div>
      ),
    },
    {
      key: 'verification',
      header: 'KYC',
      render: (row) => <StatusBadge status={row.verificationStatus} />,
    },
    {
      key: 'status',
      header: 'Account',
      render: (row) => (
        <StatusBadge status={row.isActive ? 'ACTIVE' : 'INACTIVE'} />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openProfile(row)}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-lcw-navy"
          >
            View
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setEditTarget(row);
                setForm(formFromTechnician(row));
              }}
              className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
            >
              Edit
            </button>
          )}
          {canVerify && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleStatus(row)}
                className="rounded-md border border-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-blue disabled:opacity-50"
              >
                {row.isActive ? 'Deactivate' : 'Activate'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleInvitation(row)}
                className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-lcw-navy disabled:opacity-50"
              >
                Setup Link
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const formFields = (
    <>
      <ResponsiveForm>
        {[
          ['fullName', 'Full Name *', 'text'],
          ['mobile', 'Mobile Number *', 'tel'],
          ['email', 'Email *', 'email'],
          ['emergencyContact', 'Emergency Contact *', 'tel'],
          ['joiningDate', 'Joining Date *', 'date'],
          ['department', 'Department *', 'text'],
          ['designation', 'Designation *', 'text'],
          ['reportingManagerId', 'Reporting Manager User ID', 'text'],
        ].map(([key, label, type]) => (
          <label key={key} className="text-xs font-semibold text-lcw-navy">
            {label}
            <input
              required={label.endsWith('*')}
              type={type}
              value={form[key as keyof TechnicianForm]}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  [key]: event.target.value,
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-lcw-blue"
            />
          </label>
        ))}
      </ResponsiveForm>
      <label className="mt-3 block text-xs font-semibold text-lcw-navy">
        Address *
        <textarea
          required
          rows={3}
          value={form.address}
          onChange={(event) =>
            setForm((current) => ({ ...current, address: event.target.value }))
          }
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-lcw-blue"
        />
      </label>
      <label className="mt-3 block text-xs font-semibold text-lcw-navy">
        Service Areas (comma separated)
        <input
          value={form.serviceAreas}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              serviceAreas: event.target.value,
            }))
          }
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-lcw-blue"
        />
      </label>
    </>
  );

  return (
    <CrmShell
      title="Technician Management"
      subtitle="Create, update, activate, and invite technicians through secure account setup"
      actions={
        canWrite ? (
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_FORM);
              setCreateOpen(true);
            }}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + Add Technician
          </button>
        ) : null
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-lcw-navy">
          {notice}
        </div>
      )}

      <ResponsiveToolbar className="mb-4 tablet:grid tablet:grid-cols-3">
        <label className="text-xs font-semibold text-lcw-navy">
          Search
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, ID, mobile, email..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-lcw-navy">
          Account Status
          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as typeof statusFilter)
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-lcw-navy">
          Department
          <select
            value={departmentFilter}
            onChange={(event) => setDepartmentFilter(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
          >
            <option value="ALL">All departments</option>
            {departments.map((department) => (
              <option key={department} value={department}>
                {department}
              </option>
            ))}
          </select>
        </label>
      </ResponsiveToolbar>

      <DataTable
        columns={columns}
        rows={filteredRows}
        rowKey={(row) => row._id}
        emptyMessage="No technicians match the current filters."
      />

      <Modal open={createOpen} title="Add Technician" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate}>
          {formFields}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-lcw-navy"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white disabled:opacity-50"
            >
              Create Technician
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        title={`Edit ${editTarget?.technicianCode || 'Technician'}`}
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={handleUpdate}>
          {formFields}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-lcw-navy"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white disabled:opacity-50"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(profileTarget)}
        title={profileTarget ? technicianName(profileTarget) : 'Technician Profile'}
        onClose={() => setProfileTarget(null)}
      >
        {profileTarget && (
          <div className="grid gap-3 text-sm md:grid-cols-2">
            {[
              ['Technician ID', profileTarget.technicianCode],
              ['Mobile', profileTarget.mobile],
              ['Email', profileTarget.email || '—'],
              ['Department', profileTarget.department || '—'],
              ['Designation', profileTarget.designation || '—'],
              ['Joining Date', profileTarget.joiningDate || '—'],
              ['Emergency Contact', profileTarget.emergencyContact || '—'],
              ['Reporting Manager', profileTarget.reportingManagerId || '—'],
              ['Service Areas', (profileTarget.serviceAreas || []).join(', ') || '—'],
              ['Skills', (profileTarget.skills || []).join(', ') || '—'],
              ['Experience', profileTarget.experienceYears !== undefined ? `${profileTarget.experienceYears} years` : '—'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-lcw-bg p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <p className="mt-1 font-semibold text-lcw-navy">{value}</p>
              </div>
            ))}
            <div className="md:col-span-2 rounded-lg bg-lcw-bg p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Address
              </p>
              <p className="mt-1 font-semibold text-lcw-navy">
                {profileTarget.address || '—'}
              </p>
            </div>
            <div className="md:col-span-2">
              <p className="text-xs font-bold uppercase text-lcw-navy">
                Status History
              </p>
              {profileHistory.length ? (
                <div className="mt-2 space-y-2">
                  {profileHistory.map((entry) => (
                    <div
                      key={entry._id}
                      className="rounded-lg border border-slate-200 p-3"
                    >
                      <p className="text-xs font-semibold text-lcw-navy">
                        {entry.action.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {entry.actorRole || 'System'} •{' '}
                        {entry.createdAt
                          ? new Date(entry.createdAt).toLocaleString()
                          : 'Unknown time'}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No recorded technician history.
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}

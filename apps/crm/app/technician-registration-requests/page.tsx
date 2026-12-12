'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { ResponsiveToolbar } from '../../components/ui/ResponsiveToolbar';
import { useAuth } from '../../hooks/useAuth';
import {
  apiFetch,
  authorizedFetch,
} from '../../modules/api-client';

type RegistrationStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'NEEDS_INFORMATION';

interface RegistrationDocument {
  category: 'IDENTITY_PROOF';
  documentType: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

interface RegistrationRequest {
  _id: string;
  requestCode: string;
  fullName: string;
  mobile: string;
  email: string;
  address: string;
  emergencyContact: string;
  experienceYears: number;
  skills: string[];
  preferredDepartment: string;
  status: RegistrationStatus;
  rejectionReason?: string;
  informationRequest?: string;
  documents?: RegistrationDocument[];
  submittedAt: string;
  approvedAt?: string;
  technicianId?: string;
  technicianCode?: string;
}

const STATUS_OPTIONS: Array<'ALL' | RegistrationStatus> = [
  'ALL',
  'PENDING_APPROVAL',
  'NEEDS_INFORMATION',
  'APPROVED',
  'REJECTED',
];

export default function TechnicianRegistrationRequestsPage() {
  const { user, loading, hasPermission } = useAuth();
  const canReview = hasPermission('technicians.verify');
  const [rows, setRows] = useState<RegistrationRequest[]>([]);
  const [status, setStatus] = useState<'ALL' | RegistrationStatus>('ALL');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<RegistrationRequest | null>(null);
  const [action, setAction] = useState<
    'approve' | 'reject' | 'information' | null
  >(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (loading || !user || !canReview) return;
    setError(null);
    try {
      const response = await apiFetch<{ items: RegistrationRequest[] }>(
        '/technician-registration-requests?limit=100',
      );
      setRows(Array.isArray(response.items) ? response.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load requests');
    }
  }, [canReview, loading, user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesStatus = status === 'ALL' || row.status === status;
      const matchesSearch =
        !query ||
        [
          row.requestCode,
          row.fullName,
          row.mobile,
          row.email,
          row.preferredDepartment,
        ].some((value) => value.toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [rows, search, status]);

  const pendingCount = rows.filter(
    (row) =>
      row.status === 'PENDING_APPROVAL' ||
      row.status === 'NEEDS_INFORMATION',
  ).length;

  async function performAction() {
    if (!selected || !action) return;
    setBusy(true);
    setError(null);
    try {
      const path =
        action === 'approve'
          ? 'approve'
          : action === 'reject'
            ? 'reject'
            : 'request-information';
      const response = await apiFetch<{
        technicianCode?: string;
        setupUrl?: string;
        setupExpiresAt?: string;
      }>(
        `/technician-registration-requests/${selected._id}/${path}`,
        {
          method: 'POST',
          body:
            action === 'approve'
              ? '{}'
              : JSON.stringify({
                  [action === 'reject' ? 'reason' : 'message']: reason,
                }),
        },
      );
      setNotice(
        action === 'approve'
          ? `${selected.requestCode} approved${response.technicianCode ? ` as ${response.technicianCode}` : ''}. Secure setup invitation created.`
          : action === 'reject'
            ? `${selected.requestCode} rejected.`
            : `${selected.requestCode} marked for additional information.`,
      );
      if (action === 'approve' && response.setupUrl && navigator.clipboard) {
        await navigator.clipboard.writeText(response.setupUrl);
        setNotice((current) => `${current} Setup link copied.`);
      }
      setAction(null);
      setReason('');
      setSelected(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  async function viewDocument(request: RegistrationRequest) {
    setError(null);
    try {
      const response = await authorizedFetch(
        `/technician-registration-requests/${request._id}/document`,
      );
      if (!response.ok) throw new Error(`Unable to open document (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document access failed');
    }
  }

  const columns: ColumnDef<RegistrationRequest>[] = [
    {
      key: 'request',
      header: 'Request',
      sortValue: (row) => row.requestCode,
      render: (row) => (
        <div>
          <p className="font-semibold text-lcw-navy">{row.requestCode}</p>
          <p className="text-xs text-slate-500">
            {new Date(row.submittedAt).toLocaleString()}
          </p>
        </div>
      ),
    },
    {
      key: 'applicant',
      header: 'Applicant',
      sortValue: (row) => row.fullName,
      render: (row) => (
        <div>
          <p className="font-semibold text-lcw-navy">{row.fullName}</p>
          <p className="text-xs text-slate-500">
            {row.mobile} • {row.email}
          </p>
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => (
        <span className="text-xs font-semibold text-lcw-navy">
          {row.preferredDepartment}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelected(row)}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-lcw-navy"
          >
            View
          </button>
          {canReview &&
            (row.status === 'PENDING_APPROVAL' ||
              row.status === 'NEEDS_INFORMATION') && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(row);
                    setAction('approve');
                  }}
                  className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(row);
                    setAction('reject');
                  }}
                  className="rounded-md border border-rose-300 px-3 py-1 text-xs font-semibold text-rose-700"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(row);
                    setAction('information');
                  }}
                  className="rounded-md border border-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-blue"
                >
                  Request Info
                </button>
              </>
            )}
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Technician Registration Requests"
      subtitle="Review applicant details, validate documents, and approve or reject self-registration"
      actions={
        <div className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-lcw-white">
          Pending Approval: {pendingCount}
        </div>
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

      <ResponsiveToolbar className="mb-4 tablet:grid tablet:grid-cols-2">
        <label className="text-xs font-semibold text-lcw-navy">
          Search
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Request ID, applicant, mobile, email..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-lcw-navy">
          Status
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as typeof status)
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </label>
      </ResponsiveToolbar>

      <DataTable
        columns={columns}
        rows={filteredRows}
        rowKey={(row) => row._id}
        emptyMessage="No registration requests match the current filters."
      />

      <Modal
        open={Boolean(selected && !action)}
        title={selected?.requestCode || 'Registration Request'}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div>
            <div className="grid gap-3 text-sm md:grid-cols-2">
              {[
                ['Applicant', selected.fullName],
                ['Mobile', selected.mobile],
                ['Email', selected.email],
                ['Department', selected.preferredDepartment],
                ['Experience', `${selected.experienceYears} years`],
                ['Emergency Contact', selected.emergencyContact],
                ['Submitted', new Date(selected.submittedAt).toLocaleString()],
                ['Status', selected.status.replace(/_/g, ' ')],
                ['Skills', selected.skills.join(', ')],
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
                  {selected.address}
                </p>
              </div>
            </div>

            {selected.rejectionReason && (
              <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                Rejection reason: {selected.rejectionReason}
              </p>
            )}
            {selected.informationRequest && (
              <p className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-lcw-navy">
                Information requested: {selected.informationRequest}
              </p>
            )}

            {selected.documents?.length ? (
              <div className="mt-4">
                <p className="text-xs font-bold uppercase text-lcw-navy">
                  Private Documents
                </p>
                {selected.documents.map((document) => (
                  <button
                    key={`${document.documentType}-${document.uploadedAt}`}
                    type="button"
                    onClick={() => viewDocument(selected)}
                    className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-lcw-blue"
                  >
                    View {document.documentType} (
                    {Math.max(1, Math.round(document.sizeBytes / 1024))} KB)
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-xs text-slate-500">
                No identity document has been uploaded.
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(selected && action)}
        title={
          action === 'approve'
            ? `Approve ${selected?.requestCode || 'request'}?`
            : action === 'reject'
              ? `Reject ${selected?.requestCode || 'request'}`
              : `Request more information`
        }
        onClose={() => {
          setAction(null);
          setReason('');
        }}
      >
        {action === 'approve' ? (
          <div>
            <p className="text-sm text-slate-700">
              This creates an ACTIVE technician account and a one-time password
              setup invitation. Duplicate identity checks run again before
              approval.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAction(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-lcw-navy"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={performAction}
                className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white disabled:opacity-50"
              >
                Confirm Approval
              </button>
            </div>
          </div>
        ) : (
          <div>
            <label className="text-xs font-semibold text-lcw-navy">
              {action === 'reject' ? 'Mandatory rejection reason' : 'Information requested'}
              <textarea
                required
                minLength={10}
                rows={4}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAction(null);
                  setReason('');
                }}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-lcw-navy"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || reason.trim().length < 10}
                onClick={performAction}
                className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white disabled:opacity-50"
              >
                Confirm
              </button>
            </div>
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}

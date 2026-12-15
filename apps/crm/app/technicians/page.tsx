'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { VerificationStatus, normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, getApiBaseUrl } from '../../modules/api-client';

interface KycDocRef {
  _id: string;
  documentCategory: 'IDENTITY_PROOF' | 'ADDRESS_PROOF';
  documentType: string;
  documentContainsAddress: boolean;
  maskedDocumentNumber?: string;
  reviewStatus: string;
}

interface TechnicianRecord {
  _id: string;
  technicianCode: string;
  firstName: string;
  lastName: string;
  mobile: string;
  email?: string;
  specializations: string[];
  verificationStatus: VerificationStatus;
  verificationRemarks?: string;
  isActive: boolean;
  documents?: KycDocRef[];
}

export default function TechniciansPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const [pendingRows, setPendingRows] = useState<TechnicianRecord[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const canVerify = hasPermission('technicians.verify');
  const allTechTable = useServerTable<
    TechnicianRecord,
    { verificationStatus: string }
  >({
    endpoint: '/technicians',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { verificationStatus: '' },
  });
  const [selected, setSelected] = useState<TechnicianRecord | null>(null);
  const [remarks, setRemarks] = useState('');
  const [signedPreview, setSignedPreview] = useState<{
    url: string;
    label: string;
  } | null>(null);
  const error = allTechTable.error;
  const setError = allTechTable.setError;

  const loadPending = useCallback(async () => {
    if (!canVerify) return;
    try {
      const pendRes = await apiFetch<unknown>('/verification/pending?limit=100');
      const normalized = normalizePaginatedPayload<TechnicianRecord>(pendRes);
      setPendingRows(normalized.data);
      setPendingTotal(normalized.totalRecords);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pending technicians');
    }
  }, [canVerify, setError]);

  const loadData = useCallback(async () => {
    allTechTable.reload();
    await loadPending();
  }, [allTechTable, loadPending]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  async function handleViewKycDocument(doc: KycDocRef) {
    setError(null);
    try {
      const res = await apiFetch<{ signedUrl?: string; signedPath: string; expiresInSeconds: number }>(
        `/verification/documents/${doc._id}/signed-url`,
      );
      const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');
      setSignedPreview({
        url: res.signedUrl || `${apiOrigin}${res.signedPath}`,
        label: `${doc.documentCategory.replace(/_/g, ' ')} — ${doc.documentType} (Valid ${res.expiresInSeconds}s)`,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to fetch signed document',
      );
    }
  }

  async function handleDecision(status: VerificationStatus) {
    if (!selected) return;
    setError(null);
    try {
      await apiFetch(`/verification/${selected._id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ status, remarks: remarks.trim() || undefined }),
      });
      setSelected(null);
      setSignedPreview(null);
      setRemarks('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    }
  }

  async function handleToggleActive(tech: TechnicianRecord) {
    try {
      await apiFetch(`/technicians/${tech._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !tech.isActive }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  }

  const columns: ColumnDef<TechnicianRecord>[] = [
    {
      key: 'code',
      header: 'Technician ID',
      render: (r) => (
        <span className="font-bold text-lcw-navy">{r.technicianCode}</span>
      ),
    },
    {
      key: 'name',
      header: 'Technician',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">
            {r.firstName} {r.lastName}
          </p>
          <p className="text-xs text-slate-500">{r.mobile}</p>
        </div>
      ),
    },
    {
      key: 'verification',
      header: 'KYC Status',
      render: (r) => <StatusBadge status={r.verificationStatus} />,
    },
    {
      key: 'active',
      header: 'Active',
      render: (r) => (
        <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-2">
          {canVerify && r.documents && (
            <button
              type="button"
              onClick={() => {
                setSelected(r);
                setSignedPreview(null);
                setRemarks(r.verificationRemarks || '');
              }}
              className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
            >
              Verify KYC
            </button>
          )}
          {canVerify && r.verificationStatus === VerificationStatus.VERIFIED && (
            <button
              type="button"
              onClick={() => handleToggleActive(r)}
              className="rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-lcw-navy"
            >
              {r.isActive ? 'Deactivate' : 'Activate'}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Technician Management & KYC Verification"
      subtitle="Audit-logged identity/address verification, approval workflow, and active field status"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-4 flex gap-2">
        {canVerify && (
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              tab === 'pending'
                ? 'bg-lcw-blue text-lcw-white'
                : 'border border-slate-200 bg-lcw-white text-lcw-navy'
            }`}
          >
            Pending Verification ({pendingTotal})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('all')}
          className={`rounded-lg px-4 py-2 text-xs font-bold ${
            tab === 'all' || !canVerify
              ? 'bg-lcw-blue text-lcw-white'
              : 'border border-slate-200 bg-lcw-white text-lcw-navy'
          }`}
        >
          All Technicians ({allTechTable.totalRecords})
        </button>
      </div>

      {tab === 'all' || !canVerify ? (
        <DataTable
          columns={columns}
          rowKey={(r) => r._id}
          emptyMessage="No technicians match your filters."
          {...allTechTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={allTechTable.search}
                onChange={allTechTable.setSearch}
                placeholder="Search code, name, or mobile..."
                className="sm:max-w-xs"
              />
              <TableFilters
                onFilterChange={allTechTable.setFilter}
                onResetFilters={allTechTable.resetAll}
                fields={[
                  {
                    key: 'verificationStatus',
                    label: 'KYC Status',
                    value: allTechTable.filters.verificationStatus,
                    options: Object.values(VerificationStatus).map((vs) => ({
                      value: vs,
                      label: vs.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
            </div>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={pendingRows}
          rowKey={(r) => r._id}
          emptyMessage="No technicians in this queue."
        />
      )}

      <Modal
        open={Boolean(selected)}
        title={
          selected
            ? `Verify Technician ${selected.technicianCode} (${selected.firstName} ${selected.lastName})`
            : ''
        }
        onClose={() => {
          setSelected(null);
          setSignedPreview(null);
        }}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg bg-lcw-bg p-3 text-xs">
              <p>
                <strong>Notice:</strong> Viewing KYC documents is strictly
                audit-logged under UIDAI &amp; Indian privacy compliance.
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Submitted Verification Documents
              </h4>
              {(selected.documents || []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  No documents uploaded yet.
                </p>
              ) : (
                selected.documents!.map((doc) => (
                  <div
                    key={doc._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-lcw-navy">
                        {doc.documentCategory.replace(/_/g, ' ')} —{' '}
                        {doc.documentType}
                      </p>
                      <p className="text-slate-500">
                        {doc.maskedDocumentNumber
                          ? `ID: ${doc.maskedDocumentNumber} • `
                          : ''}
                        Address Included:{' '}
                        {doc.documentContainsAddress ? 'Yes' : 'No'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleViewKycDocument(doc)}
                      className="rounded bg-lcw-navy px-3 py-1.5 text-xs font-semibold text-lcw-white"
                    >
                      View Secure File
                    </button>
                  </div>
                ))
              )}
            </div>

            {signedPreview && (
              <div className="rounded-lg border border-lcw-blue/40 bg-lcw-bg p-3">
                <p className="mb-2 text-xs font-bold text-lcw-blue">
                  {signedPreview.label}
                </p>
                <img
                  src={signedPreview.url}
                  alt={signedPreview.label}
                  className="max-h-64 w-auto rounded border border-slate-300 bg-lcw-white"
                />
                <a
                  href={signedPreview.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs font-semibold text-lcw-blue underline"
                >
                  Open in new tab (90s signed link)
                </a>
              </div>
            )}

            <div className="space-y-2 border-t pt-3">
              <textarea
                rows={2}
                placeholder="Verification remarks or resubmission reason..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleDecision(VerificationStatus.VERIFIED)}
                  className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
                >
                  Approve &amp; Activate
                </button>
                <button
                  type="button"
                  onClick={() => handleDecision(VerificationStatus.UNDER_REVIEW)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-lcw-navy"
                >
                  Mark Under Review
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDecision(VerificationStatus.RESUBMIT_REQUIRED)
                  }
                  className="rounded-lg border border-lcw-navy px-4 py-2 text-xs font-bold text-lcw-navy"
                >
                  Request Resubmission
                </button>
                <button
                  type="button"
                  onClick={() => handleDecision(VerificationStatus.REJECTED)}
                  className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-lcw-white"
                >
                  Reject
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}

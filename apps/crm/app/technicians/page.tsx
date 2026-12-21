'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  isValidTechnicianPin,
  normalizePaginatedPayload,
  VerificationStatus,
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
import { apiFetch, getApiBaseUrl } from '../../modules/api-client';
import {
  approveTechnicianRegistrationRequest,
  canReviewRegistrationRequest,
  fetchPendingRegistrationCount,
  fetchRegistrationDocumentBlob,
  formatRegistrationDisplayName,
  REGISTRATION_QUEUE_DEFAULT_FILTER,
  REGISTRATION_STATUS_FILTER_OPTIONS,
  rejectTechnicianRegistrationRequest,
  requestTechnicianRegistrationInfo,
  resetTechnicianPin,
  updateTechnicianProfile,
  validateRegistrationDecisionNote,
  type TechnicianRegistrationRequestRecord,
} from '../../modules/technicians';

interface TechnicianDocItem {
  _id?: string;
  id?: string;
  source?: 'KYC' | 'REGISTRATION';
  category?: string;
  documentCategory?: 'IDENTITY_PROOF' | 'ADDRESS_PROOF';
  documentType: string;
  documentContainsAddress?: boolean;
  maskedDocumentNumber?: string;
  mimeType?: string;
  sizeBytes?: number;
  reviewStatus?: string;
}

interface TechnicianRecord {
  _id: string;
  technicianCode: string;
  fullName?: string;
  firstName: string;
  lastName: string;
  mobile: string;
  email?: string;
  loginPin?: string | null;
  hasProfilePhoto?: boolean;
  address?: string;
  emergencyContact?: string;
  joiningDate?: string;
  department?: string;
  designation?: string;
  serviceAreas?: string[];
  specializations: string[];
  verificationStatus: VerificationStatus;
  verificationRemarks?: string;
  isActive: boolean;
  documents?: TechnicianDocItem[];
}

export default function TechniciansPage() {
  const { user, loading: authLoading, hasPermission } = useAuth();
  const [tab, setTab] = useState<'requests' | 'pending' | 'all'>('requests');
  const [pendingRegTotal, setPendingRegTotal] = useState(0);
  const [pendingRows, setPendingRows] = useState<TechnicianRecord[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const canRead = hasPermission('technicians.read');
  const canWrite = hasPermission('technicians.write');
  const canVerify = hasPermission('technicians.verify');
  const authReady = !authLoading && Boolean(user);

  const requestsTable = useServerTable<
    TechnicianRegistrationRequestRecord,
    { status: string }
  >({
    endpoint: '/technician-registration-requests',
    enabled: authReady && canVerify,
    urlPrefix: 'reg',
    initialSortBy: 'submittedAt',
    initialSortOrder: 'desc',
    initialFilters: { status: REGISTRATION_QUEUE_DEFAULT_FILTER },
  });
  const allTechTable = useServerTable<
    TechnicianRecord,
    { verificationStatus: string }
  >({
    endpoint: '/technicians',
    enabled: authReady && canRead,
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { verificationStatus: '' },
  });

  const [visiblePins, setVisiblePins] = useState<Record<string, boolean>>({});
  const [selectedRequest, setSelectedRequest] =
    useState<TechnicianRegistrationRequestRecord | null>(null);
  const [requestNote, setRequestNote] = useState('');
  const [submittingRequestAction, setSubmittingRequestAction] = useState(false);
  const [regDocPreview, setRegDocPreview] = useState<{
    url: string;
    contentType: string;
    documentType: string;
  } | null>(null);
  const [approvalBanner, setApprovalBanner] = useState<{
    requestCode: string;
    applicantName: string;
    technicianId: string;
    technicianCode: string;
    mobile: string;
    loginPin?: string | null;
  } | null>(null);

  const [selected, setSelected] = useState<TechnicianRecord | null>(null);
  const [remarks, setRemarks] = useState('');
  const [signedPreview, setSignedPreview] = useState<{
    url: string;
    label: string;
  } | null>(null);

  const [resetTarget, setResetTarget] = useState<TechnicianRecord | null>(null);
  const [resetPinInput, setResetPinInput] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const [editTarget, setEditTarget] = useState<TechnicianRecord | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    mobile: '',
    email: '',
    address: '',
    emergencyContact: '',
    department: '',
    designation: '',
    joiningDate: '',
  });
  const [editSaving, setEditSaving] = useState(false);

  const [pdfModal, setPdfModal] = useState<{
    title: string;
    fileName: string;
    pdfPath: string;
  } | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const error =
    actionError ||
    (tab === 'requests' ? requestsTable.error : allTechTable.error);
  const setError = useCallback(
    (msg: string | null) => {
      setActionError(msg);
      allTechTable.setError(msg);
    },
    [allTechTable],
  );

  const togglePinVisibility = (id: string) => {
    setVisiblePins((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const loadPending = useCallback(async () => {
    if (!authReady || !canVerify) return;
    try {
      const [regPendingCount, pendRes] = await Promise.all([
        fetchPendingRegistrationCount(),
        apiFetch<unknown>('/verification/pending?limit=100'),
      ]);
      const normalized = normalizePaginatedPayload<TechnicianRecord>(pendRes);
      setPendingRegTotal(regPendingCount);
      setPendingRows(normalized.data);
      setPendingTotal(normalized.totalRecords);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to load pending technicians',
      );
    }
  }, [authReady, canVerify]);

  const loadData = useCallback(async () => {
    if (canVerify) requestsTable.reload();
    if (canRead) allTechTable.reload();
    await loadPending();
  }, [allTechTable, canRead, canVerify, loadPending, requestsTable]);

  useEffect(() => {
    loadPending();
  }, [loadPending]);

  useEffect(() => {
    if (
      canVerify &&
      requestsTable.filters.status === REGISTRATION_QUEUE_DEFAULT_FILTER &&
      !requestsTable.search.trim()
    ) {
      setPendingRegTotal(requestsTable.totalRecords);
    }
  }, [
    canVerify,
    requestsTable.filters.status,
    requestsTable.search,
    requestsTable.totalRecords,
  ]);

  const closeRequestModal = useCallback(() => {
    setSelectedRequest(null);
    setRequestNote('');
    setRegDocPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  async function handleViewRegistrationDocument(
    req: TechnicianRegistrationRequestRecord,
  ) {
    setError(null);
    try {
      const preview = await fetchRegistrationDocumentBlob(req._id);
      setRegDocPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          ...preview,
          documentType: req.documents?.[0]?.documentType || 'IDENTITY_PROOF',
        };
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to fetch uploaded proof',
      );
    }
  }

  async function handleApproveRegistration() {
    if (!selectedRequest || submittingRequestAction) return;
    setError(null);
    setSubmittingRequestAction(true);
    try {
      const res = await approveTechnicianRegistrationRequest(selectedRequest._id);
      if (res.technicianId && res.technicianCode) {
        setApprovalBanner({
          requestCode: selectedRequest.requestCode,
          applicantName: formatRegistrationDisplayName(selectedRequest),
          technicianId: res.technicianId,
          technicianCode: res.technicianCode,
          mobile: res.mobile || selectedRequest.mobile,
          loginPin: res.loginPin ?? selectedRequest.loginPin ?? null,
        });
      }
      closeRequestModal();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    } finally {
      setSubmittingRequestAction(false);
    }
  }

  async function handleRequestRegistrationInfo() {
    if (!selectedRequest || submittingRequestAction) return;
    const validated = validateRegistrationDecisionNote(
      requestNote,
      'request_info',
    );
    if (!validated.valid) {
      setError(validated.message);
      return;
    }
    setError(null);
    setSubmittingRequestAction(true);
    try {
      await requestTechnicianRegistrationInfo(
        selectedRequest._id,
        validated.trimmed,
      );
      closeRequestModal();
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Information request failed',
      );
    } finally {
      setSubmittingRequestAction(false);
    }
  }

  async function handleRejectRegistration() {
    if (!selectedRequest || submittingRequestAction) return;
    const validated = validateRegistrationDecisionNote(requestNote, 'reject');
    if (!validated.valid) {
      setError(validated.message);
      return;
    }
    setError(null);
    setSubmittingRequestAction(true);
    try {
      await rejectTechnicianRegistrationRequest(
        selectedRequest._id,
        validated.trimmed,
      );
      closeRequestModal();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
    } finally {
      setSubmittingRequestAction(false);
    }
  }

  async function handleViewKycDocument(doc: TechnicianDocItem) {
    const docId = doc._id || doc.id;
    if (!docId || doc.source === 'REGISTRATION') {
      setError(
        'Registration document attachments are included in the Technician PDF dossier.',
      );
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ signedPath: string; expiresInSeconds: number }>(
        `/verification/documents/${docId}/signed-url`,
      );
      const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');
      const catLabel = (doc.documentCategory || doc.category || 'IDENTITY_PROOF')
        .replace(/_/g, ' ');
      setSignedPreview({
        url: `${apiOrigin}${res.signedPath}`,
        label: `${catLabel} — ${doc.documentType} (Valid ${res.expiresInSeconds}s)`,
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

  async function handleResetPinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget || resetSubmitting) return;
    const trimmedPin = resetPinInput.trim();
    if (trimmedPin && !isValidTechnicianPin(trimmedPin)) {
      setError('Custom PIN must be exactly 6 numeric digits.');
      return;
    }
    setError(null);
    setResetSubmitting(true);
    try {
      const res = await resetTechnicianPin(resetTarget._id, trimmedPin || undefined);
      setVisiblePins((prev) => ({ ...prev, [resetTarget._id]: true }));
      setApprovalBanner({
        requestCode: res.technicianCode,
        applicantName:
          resetTarget.fullName || `${resetTarget.firstName} ${resetTarget.lastName}`,
        technicianId: res.technicianId,
        technicianCode: res.technicianCode,
        mobile: res.mobile,
        loginPin: res.loginPin,
      });
      setResetTarget(null);
      setResetPinInput('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset PIN');
    } finally {
      setResetSubmitting(false);
    }
  }

  function openEditModal(tech: TechnicianRecord) {
    setError(null);
    setEditTarget(tech);
    setEditForm({
      fullName: tech.fullName || `${tech.firstName} ${tech.lastName}`.trim(),
      mobile: tech.mobile || '',
      email: tech.email || '',
      address: tech.address || '',
      emergencyContact: tech.emergencyContact || '',
      department: tech.department || '',
      designation: tech.designation || '',
      joiningDate: tech.joiningDate || '',
    });
  }

  async function handleEditSave(openPdfAfterSave = false) {
    if (!editTarget || editSaving) return;
    setError(null);
    setEditSaving(true);
    try {
      await updateTechnicianProfile(editTarget._id, {
        fullName: editForm.fullName.trim() || undefined,
        mobile: editForm.mobile.trim() || undefined,
        email: editForm.email.trim() || undefined,
        address: editForm.address.trim() || undefined,
        emergencyContact: editForm.emergencyContact.trim() || null,
        department: editForm.department.trim() || undefined,
        designation: editForm.designation.trim() || undefined,
        joiningDate: editForm.joiningDate.trim() || undefined,
      });
      const target = editTarget;
      setEditTarget(null);
      await loadData();
      if (openPdfAfterSave) {
        setPdfModal({
          title: `Technician Dossier — ${target.technicianCode}`,
          fileName: `${target.technicianCode}-dossier.pdf`,
          pdfPath: `/technicians/${target._id}/pdf`,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update technician');
    } finally {
      setEditSaving(false);
    }
  }

  function openTechnicianPdf(tech: TechnicianRecord) {
    setPdfModal({
      title: `Technician Dossier — ${tech.technicianCode}`,
      fileName: `${tech.technicianCode}-dossier.pdf`,
      pdfPath: `/technicians/${tech._id}/pdf`,
    });
  }

  const registrationColumns: ColumnDef<TechnicianRegistrationRequestRecord>[] = [
    {
      key: 'requestCode',
      header: 'Request ID',
      sortable: true,
      sortKey: 'requestCode',
      render: (r) => (
        <div>
          <p className="font-bold text-lcw-navy">{r.requestCode}</p>
          <p className="text-[11px] text-slate-500">
            {r.submittedAt ? new Date(r.submittedAt).toLocaleDateString('en-IN') : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'fullName',
      header: 'Applicant & Login PIN',
      sortable: true,
      sortKey: 'fullName',
      render: (r) => {
        const revealed = Boolean(visiblePins[`req-${r._id}`]);
        return (
          <div>
            <p className="font-semibold text-lcw-navy">
              {formatRegistrationDisplayName(r)}
            </p>
            <p className="text-xs text-slate-600">
              Login: <span className="font-semibold">{r.mobile}</span>
              {r.email ? ` • ${r.email}` : ''}
            </p>
            <div className="mt-1 flex items-center gap-2 text-[11px]">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-lcw-navy">
                PIN: {r.loginPin ? (revealed ? r.loginPin : '••••••') : 'Not Set'}
              </span>
              {r.loginPin && (
                <button
                  type="button"
                  onClick={() => togglePinVisibility(`req-${r._id}`)}
                  className="font-semibold text-lcw-blue hover:underline"
                >
                  {revealed ? 'Hide' : 'Show'}
                </button>
              )}
              {r.documents && r.documents.length > 0 && (
                <span className="text-slate-500">
                  • {r.documents.length} doc ({r.documents[0].documentType})
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'preferredDepartment',
      header: 'Department & Experience',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-lcw-navy">
            {r.preferredDepartment}
          </p>
          <p className="text-[11px] text-slate-500">
            {r.experienceYears} yrs • {(r.skills || []).slice(0, 2).join(', ')}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Approval Status',
      sortable: true,
      sortKey: 'status',
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge status={r.status} />
          {r.informationRequest && (
            <p className="max-w-xs truncate text-[11px] text-slate-500">
              Info: {r.informationRequest}
            </p>
          )}
          {r.rejectionReason && (
            <p className="max-w-xs truncate text-[11px] text-slate-500">
              Reason: {r.rejectionReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setSelectedRequest(r);
              setRequestNote(r.informationRequest || r.rejectionReason || '');
              setRegDocPreview((prev) => {
                if (prev?.url) URL.revokeObjectURL(prev.url);
                return null;
              });
            }}
            className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
          >
            {canReviewRegistrationRequest(r.status) ? 'Review & Approve' : 'View Details'}
          </button>
          <button
            type="button"
            onClick={() =>
              setPdfModal({
                title: `Registration Dossier — ${r.requestCode}`,
                fileName: `${r.requestCode}-registration.pdf`,
                pdfPath: `/technician-registration-requests/${r._id}/pdf`,
              })
            }
            className="rounded-md border border-lcw-navy/30 bg-lcw-white px-2.5 py-1 text-xs font-bold text-lcw-navy hover:bg-lcw-bg"
          >
            PDF
          </button>
        </div>
      ),
    },
  ];

  const columns: ColumnDef<TechnicianRecord>[] = [
    {
      key: 'code',
      header: 'Technician ID',
      render: (r) => (
        <div>
          <span className="font-bold text-lcw-navy">{r.technicianCode}</span>
          {r.department && (
            <p className="text-[11px] text-slate-500">{r.department}</p>
          )}
        </div>
      ),
    },
    {
      key: 'name',
      header: 'Technician & Login',
      render: (r) => {
        const revealed = Boolean(visiblePins[r._id]);
        return (
          <div>
            <p className="font-semibold text-lcw-navy">
              {r.fullName || `${r.firstName} ${r.lastName}`}
            </p>
            <p className="text-xs text-slate-600">
              Mobile: <span className="font-semibold">{r.mobile}</span>
            </p>
            <div className="mt-1 flex items-center gap-2 text-[11px]">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-lcw-navy">
                PIN: {r.loginPin ? (revealed ? r.loginPin : '••••••') : 'Not Set'}
              </span>
              {r.loginPin && (
                <button
                  type="button"
                  onClick={() => togglePinVisibility(r._id)}
                  className="font-semibold text-lcw-blue hover:underline"
                >
                  {revealed ? 'Hide' : 'Show'}
                </button>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: 'documents',
      header: 'Docs & Photo',
      render: (r) => {
        const docs = r.documents || [];
        return (
          <div className="text-xs">
            <p className="font-semibold text-lcw-navy">
              {docs.length} Document{docs.length === 1 ? '' : 's'}
              {r.hasProfilePhoto ? ' • Photo ✓' : ''}
            </p>
            <p className="max-w-[180px] truncate text-[11px] text-slate-500">
              {docs.length > 0
                ? docs.map((d) => d.documentType).join(', ')
                : 'No docs uploaded'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'verification',
      header: 'KYC / Status',
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge status={r.verificationStatus} />
          <div>
            <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => openTechnicianPdf(r)}
            className="rounded-md bg-lcw-navy px-2.5 py-1 text-xs font-bold text-lcw-white"
            title="Preview & download full technician PDF with photo, docs, and login credentials"
          >
            PDF
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => openEditModal(r)}
              className="rounded-md border border-slate-300 bg-lcw-white px-2.5 py-1 text-xs font-semibold text-lcw-navy hover:bg-lcw-bg"
            >
              Edit
            </button>
          )}
          {canVerify && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setResetTarget(r);
                setResetPinInput('');
              }}
              className="rounded-md border border-lcw-blue/40 bg-lcw-white px-2.5 py-1 text-xs font-semibold text-lcw-blue hover:bg-lcw-bg"
            >
              Reset PIN
            </button>
          )}
          {canVerify && (
            <button
              type="button"
              onClick={() => {
                setSelected(r);
                setSignedPreview(null);
                setRemarks(r.verificationRemarks || '');
              }}
              className="rounded-md bg-lcw-blue px-2.5 py-1 text-xs font-semibold text-lcw-white"
            >
              Docs / KYC
            </button>
          )}
          {canVerify && r.verificationStatus === VerificationStatus.VERIFIED && (
            <button
              type="button"
              onClick={() => handleToggleActive(r)}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-lcw-navy"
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
      title="Technicians & Approvals"
      subtitle="Review registrations, inspect login PINs & documents, reset forgotten PINs, edit profiles, and download complete technician PDF dossiers"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      {approvalBanner && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-lcw-navy">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-bold text-emerald-900">
                Active Credentials Ready — {approvalBanner.applicantName} ({approvalBanner.technicianCode})
              </p>
              <p className="mt-1 text-emerald-800">
                Technician can sign in immediately in the LCW Technician App with:
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="rounded bg-lcw-white px-2.5 py-1 font-mono text-xs font-bold text-lcw-navy">
                  Mobile: {approvalBanner.mobile}
                </span>
                <span className="rounded bg-lcw-white px-2.5 py-1 font-mono text-xs font-bold text-lcw-navy">
                  6-Digit PIN: {approvalBanner.loginPin || 'Not Set'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPdfModal({
                      title: `Technician Dossier — ${approvalBanner.technicianCode}`,
                      fileName: `${approvalBanner.technicianCode}-dossier.pdf`,
                      pdfPath: `/technicians/${approvalBanner.technicianId}/pdf`,
                    })
                  }
                  className="rounded-md bg-lcw-navy px-3 py-1 text-xs font-bold text-lcw-white"
                >
                  Download Full PDF
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setApprovalBanner(null)}
              className="rounded px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {canVerify && (
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              tab === 'requests'
                ? 'bg-lcw-blue text-lcw-white'
                : 'border border-slate-200 bg-lcw-white text-lcw-navy'
            }`}
          >
            Registration Requests ({pendingRegTotal})
          </button>
        )}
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

      {canVerify && tab === 'requests' ? (
        <DataTable
          columns={registrationColumns}
          rowKey={(r) => r._id}
          emptyMessage="No technician registration requests match your filters."
          {...requestsTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={requestsTable.search}
                onChange={requestsTable.setSearch}
                placeholder="Search LCW-REG ID, name, mobile, email..."
                className="sm:max-w-xs"
              />
              <TableFilters
                onFilterChange={requestsTable.setFilter}
                onResetFilters={requestsTable.resetAll}
                fields={[
                  {
                    key: 'status',
                    label: 'Status',
                    value: requestsTable.filters.status,
                    allLabel: 'All Requests',
                    options: [...REGISTRATION_STATUS_FILTER_OPTIONS],
                  },
                ]}
              />
            </div>
          }
        />
      ) : tab === 'all' || !canVerify ? (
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

      {/* Registration Request Details & Approval Modal */}
      <Modal
        open={Boolean(selectedRequest)}
        title={
          selectedRequest
            ? `Registration Request ${selectedRequest.requestCode} — ${formatRegistrationDisplayName(selectedRequest)}`
            : ''
        }
        onClose={closeRequestModal}
      >
        {selectedRequest && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 rounded-lg bg-lcw-bg p-3 text-xs sm:grid-cols-2">
              <div>
                <p className="text-slate-500">Request ID</p>
                <p className="font-bold text-lcw-navy">{selectedRequest.requestCode}</p>
              </div>
              <div>
                <p className="text-slate-500">Current Status</p>
                <div className="mt-0.5">
                  <StatusBadge status={selectedRequest.status} />
                </div>
              </div>
              <div>
                <p className="text-slate-500">Login Mobile Number</p>
                <p className="font-semibold text-lcw-navy">{selectedRequest.mobile}</p>
              </div>
              <div>
                <p className="text-slate-500">Registered 6-Digit PIN</p>
                <p className="font-mono font-bold text-lcw-blue">
                  {selectedRequest.loginPin || 'Will auto-generate on approve'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Email</p>
                <p className="font-semibold text-lcw-navy">{selectedRequest.email || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500">Emergency Contact</p>
                <p className="font-semibold text-lcw-navy">
                  {selectedRequest.emergencyContact || 'Not provided'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Department &amp; Experience</p>
                <p className="font-semibold text-lcw-navy">
                  {selectedRequest.preferredDepartment} ({selectedRequest.experienceYears} yrs)
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-500">Skills</p>
                <p className="font-semibold text-lcw-navy">
                  {(selectedRequest.skills || []).join(', ') || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-500">Address</p>
                <p className="font-semibold text-lcw-navy">{selectedRequest.address}</p>
              </div>
            </div>

            {selectedRequest.documents && selectedRequest.documents.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-lcw-navy">
                      Uploaded Identity Proof — {selectedRequest.documents[0].documentType}
                    </p>
                    <p className="text-slate-500">
                      {selectedRequest.documents[0].mimeType} •{' '}
                      {Math.max(1, Math.round(selectedRequest.documents[0].sizeBytes / 1024))} KB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleViewRegistrationDocument(selectedRequest)}
                    className="rounded bg-lcw-navy px-3 py-1.5 text-xs font-semibold text-lcw-white"
                  >
                    View Proof
                  </button>
                </div>
                {regDocPreview && (
                  <div className="mt-3 rounded border border-slate-200 bg-lcw-bg p-2">
                    {regDocPreview.contentType.startsWith('image/') ? (
                      <img
                        src={regDocPreview.url}
                        alt={regDocPreview.documentType}
                        className="max-h-64 w-auto rounded bg-lcw-white"
                      />
                    ) : (
                      <a
                        href={regDocPreview.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-lcw-blue underline"
                      >
                        Open {regDocPreview.documentType} document
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() =>
                  setPdfModal({
                    title: `Registration Dossier — ${selectedRequest.requestCode}`,
                    fileName: `${selectedRequest.requestCode}-registration.pdf`,
                    pdfPath: `/technician-registration-requests/${selectedRequest._id}/pdf`,
                  })
                }
                className="rounded-lg border border-lcw-navy/30 px-3 py-1.5 text-xs font-bold text-lcw-navy"
              >
                Preview / Download Registration PDF
              </button>
            </div>

            {canReviewRegistrationRequest(selectedRequest.status) && (
              <div className="space-y-2 border-t pt-3">
                <textarea
                  rows={2}
                  placeholder="Optional remarks for approval, or mandatory note (10+ chars) for Request Info / Reject..."
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submittingRequestAction}
                    onClick={handleApproveRegistration}
                    className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white disabled:opacity-60"
                  >
                    {submittingRequestAction ? 'Approving...' : 'Approve Technician'}
                  </button>
                  <button
                    type="button"
                    disabled={submittingRequestAction}
                    onClick={handleRequestRegistrationInfo}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-lcw-navy disabled:opacity-60"
                  >
                    Request More Info
                  </button>
                  <button
                    type="button"
                    disabled={submittingRequestAction}
                    onClick={handleRejectRegistration}
                    className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-lcw-white disabled:opacity-60"
                  >
                    Reject Request
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Technician Details, Credentials & KYC Documents Modal */}
      <Modal
        open={Boolean(selected)}
        title={
          selected
            ? `Technician ${selected.technicianCode} (${selected.fullName || `${selected.firstName} ${selected.lastName}`})`
            : ''
        }
        onClose={() => {
          setSelected(null);
          setSignedPreview(null);
        }}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-2 rounded-lg bg-lcw-bg p-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-500">Login Mobile</p>
                <p className="font-bold text-lcw-navy">{selected.mobile}</p>
              </div>
              <div>
                <p className="text-slate-500">6-Digit Login PIN</p>
                <p className="font-mono font-bold text-lcw-blue">
                  {selected.loginPin || 'Not Set (Click Reset PIN)'}
                </p>
              </div>
              <div className="flex items-center sm:justify-end">
                <button
                  type="button"
                  onClick={() => openTechnicianPdf(selected)}
                  className="rounded-md bg-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-white"
                >
                  Download PDF Dossier
                </button>
              </div>
            </div>

            <div className="rounded-lg bg-lcw-bg p-3 text-xs">
              <p>
                <strong>Notice:</strong> Viewing KYC documents is strictly
                audit-logged under UIDAI &amp; Indian privacy compliance.
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Uploaded Documents ({(selected.documents || []).length})
              </h4>
              {(selected.documents || []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  No documents uploaded yet.
                </p>
              ) : (
                selected.documents!.map((doc, idx) => {
                  const cat = (
                    doc.documentCategory ||
                    doc.category ||
                    'IDENTITY_PROOF'
                  ).replace(/_/g, ' ');
                  return (
                    <div
                      key={doc._id || doc.id || idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-lcw-navy">
                          {cat} — {doc.documentType}
                        </p>
                        <p className="text-slate-500">
                          {doc.maskedDocumentNumber
                            ? `ID: ${doc.maskedDocumentNumber} • `
                            : ''}
                          {doc.source === 'REGISTRATION'
                            ? 'Uploaded at Registration'
                            : `Review: ${doc.reviewStatus || 'PENDING'}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          doc.source === 'REGISTRATION'
                            ? openTechnicianPdf(selected)
                            : handleViewKycDocument(doc)
                        }
                        className="rounded bg-lcw-navy px-3 py-1.5 text-xs font-semibold text-lcw-white"
                      >
                        {doc.source === 'REGISTRATION'
                          ? 'View in PDF'
                          : 'View Secure File'}
                      </button>
                    </div>
                  );
                })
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

      {/* Reset 6-Digit PIN Modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={
          resetTarget
            ? `Reset 6-Digit Login PIN — ${resetTarget.technicianCode}`
            : ''
        }
        onClose={() => {
          setResetTarget(null);
          setResetPinInput('');
        }}
      >
        {resetTarget && (
          <form onSubmit={handleResetPinSubmit} className="space-y-4 text-xs">
            <div className="rounded-lg bg-lcw-bg p-3">
              <p className="font-semibold text-lcw-navy">
                {resetTarget.fullName ||
                  `${resetTarget.firstName} ${resetTarget.lastName}`}
              </p>
              <p className="mt-0.5 text-slate-600">
                Registered Mobile: <strong>{resetTarget.mobile}</strong>
              </p>
              {resetTarget.loginPin && (
                <p className="mt-0.5 text-slate-600">
                  Current PIN: <strong className="font-mono">{resetTarget.loginPin}</strong>
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block font-bold text-lcw-navy">
                New 6-Digit PIN (leave blank to auto-generate)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={resetPinInput}
                onChange={(e) =>
                  setResetPinInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))
                }
                placeholder="e.g. 654321 or leave blank for auto 6-digit PIN"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => {
                  setResetTarget(null);
                  setResetPinInput('');
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-lcw-navy"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetSubmitting}
                className="rounded-lg bg-lcw-blue px-4 py-2 font-bold text-lcw-white disabled:opacity-60"
              >
                {resetSubmitting
                  ? 'Resetting...'
                  : resetPinInput.trim()
                    ? 'Set New 6-Digit PIN'
                    : 'Auto-Generate 6-Digit PIN'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Technician Profile Modal (with direct PDF generation) */}
      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Edit Technician — ${editTarget.technicianCode}` : ''}
        onClose={() => setEditTarget(null)}
      >
        {editTarget && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-lcw-navy">Full Name</label>
                <input
                  value={editForm.fullName}
                  onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-lcw-navy">Login Mobile</label>
                <input
                  value={editForm.mobile}
                  onChange={(e) => setEditForm((f) => ({ ...f, mobile: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-lcw-navy">Email</label>
                <input
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-lcw-navy">Emergency Contact</label>
                <input
                  value={editForm.emergencyContact}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, emergencyContact: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-lcw-navy">Department</label>
                <input
                  value={editForm.department}
                  onChange={(e) => setEditForm((f) => ({ ...f, department: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-lcw-navy">Designation</label>
                <input
                  value={editForm.designation}
                  onChange={(e) => setEditForm((f) => ({ ...f, designation: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-bold text-lcw-navy">Address</label>
                <textarea
                  rows={2}
                  value={editForm.address}
                  onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-lcw-navy"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => handleEditSave(false)}
                className="rounded-lg bg-lcw-blue px-4 py-2 font-bold text-lcw-white disabled:opacity-60"
              >
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => handleEditSave(true)}
                className="rounded-lg bg-lcw-navy px-4 py-2 font-bold text-lcw-white disabled:opacity-60"
              >
                Save &amp; Download PDF
              </button>
            </div>
          </div>
        )}
      </Modal>

      <PdfPreviewModal
        open={Boolean(pdfModal)}
        title={pdfModal?.title || ''}
        fileName={pdfModal?.fileName}
        pdfPath={pdfModal?.pdfPath}
        onClose={() => setPdfModal(null)}
      />
    </CrmShell>
  );
}

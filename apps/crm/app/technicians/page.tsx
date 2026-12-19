'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { TechnicianRegistrationStatus, VerificationStatus, normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { downloadTechnicianProfilePdf } from '../../modules/technician-pdf';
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
  validateRegistrationDecisionNote,
  type TechnicianRegistrationRequestRecord,
} from '../../modules/technicians';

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
  address?: string;
  emergencyContact?: string;
  department?: string;
  experienceYears?: number;
  specializations: string[];
  verificationStatus: VerificationStatus;
  verificationRemarks?: string;
  isActive: boolean;
  documents?: KycDocRef[];
}

export default function TechniciansPage() {
  const { user, loading: authLoading, hasPermission } = useAuth();
  const [tab, setTab] = useState<'requests' | 'pending' | 'all'>('requests');
  const [pendingRegTotal, setPendingRegTotal] = useState(0);
  const [pendingRows, setPendingRows] = useState<TechnicianRecord[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const canRead = hasPermission('technicians.read');
  const canVerify = hasPermission('technicians.verify');
  const canWrite = hasPermission('technicians.write');
  const [notice, setNotice] = useState('');
  const [busyPdf, setBusyPdf] = useState(false);
  const [editing, setEditing] = useState<TechnicianRecord | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editOriginalMobile, setEditOriginalMobile] = useState('');
  const authReady = !authLoading && Boolean(user);
  const requestsTable = useServerTable<
    TechnicianRegistrationRequestRecord,
    { status: string }
  >({
    endpoint: '/technician-registration-requests',
    enabled: authReady && canVerify && tab === 'requests',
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
    enabled: authReady && canRead && (tab === 'all' || !canVerify),
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { verificationStatus: '' },
  });
  const [selectedRequest, setSelectedRequest] =
    useState<TechnicianRegistrationRequestRecord | null>(null);
  const [requestNote, setRequestNote] = useState('');
  const [submittingRequestAction, setSubmittingRequestAction] = useState(false);
  const [regDocPreview, setRegDocPreview] = useState<{
    url: string;
    contentType: string;
    documentType: string;
  } | null>(null);
  const [approvalInvite, setApprovalInvite] = useState<{
    requestCode: string;
    applicantName: string;
    technicianCode: string;
    setupUrl: string;
    setupExpiresAt?: string;
    copied?: boolean;
  } | null>(null);
  const [selected, setSelected] = useState<TechnicianRecord | null>(null);
  const [remarks, setRemarks] = useState('');
  const [signedPreview, setSignedPreview] = useState<{
    url: string;
    label: string;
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

  const loadPending = useCallback(async () => {
    if (!authReady || !canVerify) return;
    try {
      const pendRes = await apiFetch<unknown>('/verification/pending?limit=100');
      const normalized = normalizePaginatedPayload<TechnicianRecord>(pendRes);
      setPendingRows(normalized.data);
      setPendingTotal(normalized.totalRecords);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to load pending technicians',
      );
    }
  }, [authReady, canVerify]);

  async function loadData() {
    if (canVerify && tab === 'requests') requestsTable.reload();
    else if (canVerify && tab === 'pending') await loadPending();
    else if (canRead) allTechTable.reload();
  }

  useEffect(() => {
    if (tab === 'pending') void loadPending();
  }, [tab, loadPending]);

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
    slot?: string,
  ) {
    setError(null);
    try {
      const preview = await fetchRegistrationDocumentBlob(req._id, slot);
      setRegDocPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          ...preview,
          documentType: (slot ? req.documents?.find(doc => doc.slot === slot)?.documentType : req.documents?.[0]?.documentType) || 'IDENTITY_PROOF',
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
      if (res.technicianCode && res.setupUrl) {
        setApprovalInvite({
          requestCode: selectedRequest.requestCode,
          applicantName: formatRegistrationDisplayName(selectedRequest),
          technicianCode: res.technicianCode,
          setupUrl: res.setupUrl,
          setupExpiresAt: res.setupExpiresAt,
          copied: false,
        });
      }
      if (res.pinReady) setNotice('Approved — technician can sign in using their registered mobile and PIN on the enrolled phone.');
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

  async function handleViewKycDocument(doc: KycDocRef) {
    setError(null);
    try {
      const res = await apiFetch<{ signedPath: string; expiresInSeconds: number }>(
        `/verification/documents/${doc._id}/signed-url`,
      );
      const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');
      setSignedPreview({
        url: `${apiOrigin}${res.signedPath}`,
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
    if (!window.confirm(tech.isActive ? 'Deactivate this technician and revoke all sessions and PIN access?' : 'Reactivate this technician? A new setup invitation is required.')) return;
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

  async function handleResetPin(tech: TechnicianRecord) {
    if (!window.confirm('Reset PIN for '+tech.technicianCode+'? Existing sessions and PIN access will be revoked.')) return;
    setError(null);
    try {
      const res = await apiFetch<{setupUrl:string;setupExpiresAt:string}>(`/technicians/${tech._id}/setup-invitation`, { method:'POST' });
      setApprovalInvite({ requestCode:'PIN reset', applicantName:tech.firstName+' '+tech.lastName, technicianCode:tech.technicianCode, ...res });
    } catch(err) { setError(err instanceof Error ? err.message : 'PIN reset failed'); }
  }
  async function getLinkedRequest(tech: TechnicianRecord) {
    return apiFetch<{request:TechnicianRegistrationRequestRecord | null;pinStatus:string}>(`/technicians/${tech._id}/registration`);
  }
  async function openLinkedDocuments(tech: TechnicianRecord) {
    setError(null);
    try {
      const {request:req,pinStatus} = await getLinkedRequest(tech);
      setNotice('Login mobile: '+tech.mobile+' • PIN: '+pinStatus+' (private)');
      if (!req) { setNotice('No linked registration photos for this technician. Use Verify KYC for older document records.'); return; }
      setSelectedRequest(req); setRequestNote('');
    } catch(err) { setError(err instanceof Error ? err.message : 'Unable to load registration documents'); }
  }
  async function exportProfile(req?: TechnicianRegistrationRequestRecord, tech?: TechnicianRecord) {
    if (busyPdf) return;
    if (!window.confirm('Download a confidential technician dossier containing personal details and available registration photos? Store it securely.')) return;
    setBusyPdf(true); setError(null);
    try {
      const dossier = tech ? await getLinkedRequest(tech) : undefined;
      const linked = dossier?.request ?? req;
      if (tech) await downloadTechnicianProfilePdf({ code:tech.technicianCode, fullName:tech.firstName+' '+tech.lastName, mobile:tech.mobile,email:tech.email,address:tech.address || linked?.address,emergencyContact:tech.emergencyContact || linked?.emergencyContact,department:tech.department || linked?.preferredDepartment,experienceYears:tech.experienceYears ?? linked?.experienceYears,status:tech.isActive?'ACTIVE':'INACTIVE',pinStatus:dossier?.pinStatus },linked);
      else if (req) await downloadTechnicianProfilePdf({code:req.requestCode,fullName:formatRegistrationDisplayName(req),mobile:req.mobile,email:req.email,address:req.address,emergencyContact:req.emergencyContact,department:req.preferredDepartment,experienceYears:req.experienceYears,status:req.status,pinStatus:req.pinRegistered?'Registered':'Activation required'},req);
      setNotice('Confidential PDF downloaded. PIN and reset tokens are excluded.');
    } catch(err){setError(err instanceof Error ? err.message : 'PDF download failed');}
    finally {setBusyPdf(false);}
  }
  async function saveProfile() {
    if (!editing || savingEdit) return;
    if (!/^[6-9]\d{9}$/.test(editing.mobile)) { setError('Enter a valid 10-digit login number.'); return; }
    const changedPhone = editing.mobile !== editOriginalMobile;
    if (changedPhone && !window.confirm('Changing the login number revokes PIN and existing sessions. Create a new Reset PIN invitation afterward. Continue?')) return;
    setSavingEdit(true);setError(null);
    try {
      await apiFetch(`/technicians/${editing._id}`,{method:'PATCH',body:JSON.stringify({fullName:(editing.firstName+' '+editing.lastName).trim(),...(changedPhone ? {mobile:editing.mobile}:{}),...(editing.email?{email:editing.email}:{}),...(editing.address?{address:editing.address}:{}),emergencyContact:editing.emergencyContact || null})});
      setEditing(null);await loadData();setNotice(changedPhone?'Login mobile updated. Use Reset PIN to activate the new number.':'Technician profile updated.');
    } catch(err){setError(err instanceof Error ? err.message : 'Update failed');}
    finally {setSavingEdit(false);}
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
      header: 'Applicant',
      sortable: true,
      sortKey: 'fullName',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">
            {formatRegistrationDisplayName(r)}
          </p>
          <p className="text-xs text-slate-500">
            {r.mobile}
            {r.email ? ` • ${r.email}` : ''}
          </p>
        </div>
      ),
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
          {canReviewRegistrationRequest(r.status) ? 'Review & Decide' : 'View Details'}
        </button>
      ),
    },
  ];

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
          {canVerify && <button type="button" onClick={()=>void openLinkedDocuments(r)} className="rounded-md border px-3 py-1 text-xs font-semibold">Photos</button>}
          {canVerify && <button type="button" disabled={busyPdf} onClick={()=>void exportProfile(undefined,r)} className="rounded-md border px-3 py-1 text-xs font-semibold">PDF</button>}
          {canWrite && <button type="button" onClick={()=>{setEditOriginalMobile(r.mobile);setEditing(r)}} className="rounded-md border px-3 py-1 text-xs font-semibold">Edit</button>}
          {canVerify && r.isActive && r.verificationStatus === VerificationStatus.VERIFIED && <button type="button" onClick={()=>void handleResetPin(r)} className="rounded-md border px-3 py-1 text-xs font-semibold">Reset PIN</button>}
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
      title="Technicians & Approvals"
      subtitle="Review self-registration requests, verify KYC documents, and manage active field technicians"
    >
      {notice && <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">{notice}<button type="button" className="ml-3 underline" onClick={()=>setNotice('')}>Dismiss</button></div>}
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      {approvalInvite && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-lcw-navy">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-bold text-emerald-900">
                {approvalInvite.requestCode === 'PIN reset' ? 'PIN reset' : 'Approved '+approvalInvite.requestCode} — {approvalInvite.applicantName} ({approvalInvite.technicianCode})
              </p>
              <p className="mt-1 text-emerald-800">
                Share this one-time invitation privately. The technician opens Activate Invite in the APK and creates their own six-digit PIN. Do not ask for their PIN.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setApprovalInvite(null)}
              className="rounded px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Dismiss
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="max-w-full break-all rounded bg-lcw-white px-2.5 py-1.5 text-[11px] text-lcw-navy">
              {approvalInvite.setupUrl}
            </code>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  void navigator.clipboard.writeText(approvalInvite.setupUrl);
                }
                setApprovalInvite((prev) =>
                  prev ? { ...prev, copied: true } : null,
                );
              }}
              className="rounded-md bg-lcw-blue px-3 py-1.5 text-xs font-semibold text-lcw-white"
            >
              {approvalInvite.copied ? 'Copied' : 'Copy Invite Link'}
            </button>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {tab === 'pending' && <button type="button" onClick={() => void loadPending()} className="rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue">Refresh pending</button>}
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

        {editing && <Modal open={Boolean(editing)} title="Edit technician profile" onClose={()=>setEditing(null)}>
        <div className="space-y-3">
          {(['firstName','lastName','email','address','emergencyContact'] as const).map(field=><label key={field} className="block text-xs font-semibold">{({firstName:'First name',lastName:'Last name',email:'Email',address:'Address',emergencyContact:'Emergency contact'})[field]}<input value={editing[field] || ''} onChange={e=>setEditing(prev=>prev ? {...prev,[field]:e.target.value}:prev)} className="mt-1 w-full rounded-md border p-2" /></label>)}
          <label className="block text-xs font-semibold">Login mobile<input inputMode="numeric" maxLength={10} value={editing.mobile} onChange={e=>setEditing(prev=>prev ? {...prev,mobile:e.target.value.replace(/\D/g,'').slice(0,10)}:prev)} className="mt-1 w-full rounded-md border p-2" /></label>
          <p className="text-xs text-slate-500">Changing login mobile requires PIN reset. PIN is private.</p>
          <button type="button" disabled={savingEdit} onClick={()=>void saveProfile()} className="rounded-md bg-lcw-blue px-4 py-2 text-white disabled:opacity-60">{savingEdit?'Saving…':'Save changes'}</button>
        </div>
      </Modal>}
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
                <p className="text-slate-500">Mobile</p>
                <p className="font-semibold text-lcw-navy">{selectedRequest.mobile}</p>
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

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-600">PIN: {selectedRequest.pinRegistered ? 'Registered (private)' : 'Activation required'}</span>
              <button type="button" disabled={busyPdf} onClick={()=>void exportProfile(selectedRequest)} className="rounded-md border px-3 py-2 text-xs font-bold">{busyPdf ? 'Preparing PDF…' : 'Download PDF'}</button>
            </div>
            {selectedRequest.documents && selectedRequest.documents.length > 0 && (
              <div className="rounded-lg border border-slate-200 p-3 text-xs">
                {selectedRequest.documents.map((doc, index) => <div key={doc.slot || index} className="flex flex-wrap items-center justify-between gap-2 border-b py-2">
                  <div><p className="font-bold text-lcw-navy">{(doc.slot || doc.category).replace(/_/g, ' ')} · {doc.documentType}</p><p className="text-slate-500">{Math.max(1, Math.round(doc.sizeBytes / 1024))} KB</p></div>
                  <button type="button" onClick={() => handleViewRegistrationDocument(selectedRequest, doc.slot)} className="rounded bg-lcw-navy px-3 py-1.5 text-xs font-semibold text-lcw-white">View photo</button>
                </div>)}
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

            {selectedRequest.status === TechnicianRegistrationStatus.APPROVED && !selectedRequest.technicianId && (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs text-slate-600">Approval started but account creation did not finish. Retry after 10 minutes to avoid duplicate accounts.</p>
                <button type="button" disabled={submittingRequestAction} onClick={handleApproveRegistration} className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white disabled:opacity-60">
                  {submittingRequestAction ? 'Processing...' : 'Retry Approval & Issue Invite'}
                </button>
              </div>
            )}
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
                    {submittingRequestAction ? 'Processing...' : selectedRequest.pinRegistered ? 'Approve' : 'Approve & Issue PIN Invite'}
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


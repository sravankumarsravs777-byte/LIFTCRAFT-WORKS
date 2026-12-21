import {
  TechnicianRegistrationStatus,
  type PaginatedResponseData,
  type PaginationQueryParams,
} from '@lcw/shared';
import { apiFetch, authorizedFetch, fetchPaginated } from './api-client';

export interface RegistrationDocumentRef {
  category: string;
  documentType: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface TechnicianRegistrationRequestRecord {
  _id: string;
  requestCode: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  mobile: string;
  email?: string;
  pinConfigured?: boolean;
  address: string;
  emergencyContact?: string;
  experienceYears: number;
  skills: string[];
  preferredDepartment: string;
  status: TechnicianRegistrationStatus;
  rejectionReason?: string;
  informationRequest?: string;
  documents?: RegistrationDocumentRef[];
  submittedAt: string;
  approvedAt?: string;
  technicianId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RegistrationApprovalResult {
  request: TechnicianRegistrationRequestRecord;
  technicianId?: string;
  technicianCode?: string;
  mobile?: string;
  pinConfigured?: boolean;
  setupUrl?: string;
  setupExpiresAt?: string;
  alreadyApproved?: boolean;
}

export interface ResetTechnicianPinResult {
  technicianId: string;
  technicianCode: string;
  mobile: string;
  pinConfigured: boolean;
  sessionsRevoked?: boolean;
}

export interface UpdateTechnicianProfileInput {
  fullName?: string;
  mobile?: string;
  email?: string;
  address?: string;
  emergencyContact?: string | null;
  joiningDate?: string;
  department?: string;
  designation?: string;
  serviceAreas?: string[];
}

export const PENDING_REGISTRATION_STATUSES = [
  TechnicianRegistrationStatus.PENDING_APPROVAL,
  TechnicianRegistrationStatus.NEEDS_INFORMATION,
] as const;

export const REGISTRATION_QUEUE_DEFAULT_FILTER =
  PENDING_REGISTRATION_STATUSES.join(',');

export const REGISTRATION_STATUS_FILTER_OPTIONS = [
  {
    value: REGISTRATION_QUEUE_DEFAULT_FILTER,
    label: 'Pending Queue',
  },
  {
    value: TechnicianRegistrationStatus.PENDING_APPROVAL,
    label: 'Pending Approval',
  },
  {
    value: TechnicianRegistrationStatus.NEEDS_INFORMATION,
    label: 'Needs Information',
  },
  {
    value: TechnicianRegistrationStatus.APPROVED,
    label: 'Approved',
  },
  {
    value: TechnicianRegistrationStatus.REJECTED,
    label: 'Rejected',
  },
] as const;

/** Returns true when a registration request can still be approved, rejected, or sent back for info. */
export function canReviewRegistrationRequest(
  status: TechnicianRegistrationStatus | string,
): boolean {
  return (
    status === TechnicianRegistrationStatus.PENDING_APPROVAL ||
    status === TechnicianRegistrationStatus.NEEDS_INFORMATION
  );
}

/** Formats applicant full name consistently even when only first/last names are present. */
export function formatRegistrationDisplayName(
  record: Pick<TechnicianRegistrationRequestRecord, 'fullName' | 'firstName' | 'lastName'>,
): string {
  const full = record.fullName?.trim();
  if (full) return full;
  return `${record.firstName || ''} ${record.lastName || ''}`.trim() || 'Applicant';
}

/** Validates mandatory admin remarks required when rejecting or requesting additional information. */
export function validateRegistrationDecisionNote(
  note: string,
  action: 'reject' | 'request_info',
): { valid: true; trimmed: string } | { valid: false; message: string } {
  const trimmed = note.trim();
  if (trimmed.length < 10 || trimmed.length > 500) {
    return {
      valid: false,
      message:
        action === 'reject'
          ? 'Enter a rejection reason (10 to 500 characters).'
          : 'Enter an information request message (10 to 500 characters).',
    };
  }
  return { valid: true, trimmed };
}

/** Fetches paginated technician self-registration requests from the Worker onboarding API. */
export async function fetchTechnicianRegistrationRequests(
  params: PaginationQueryParams = {},
): Promise<PaginatedResponseData<TechnicianRegistrationRequestRecord>> {
  return fetchPaginated<TechnicianRegistrationRequestRecord>(
    '/technician-registration-requests',
    params,
  );
}

/** Fetches count of requests currently waiting in PENDING_APPROVAL or NEEDS_INFORMATION. */
export async function fetchPendingRegistrationCount(): Promise<number> {
  const res = await fetchTechnicianRegistrationRequests({
    page: 1,
    limit: 1,
    filters: { status: REGISTRATION_QUEUE_DEFAULT_FILTER },
  });
  return res.totalRecords;
}

/** Approves a pending registration request and activates PIN-based sign-in immediately. */
export async function approveTechnicianRegistrationRequest(
  requestId: string,
): Promise<RegistrationApprovalResult> {
  return apiFetch<RegistrationApprovalResult>(
    `/technician-registration-requests/${encodeURIComponent(requestId)}/approve`,
    {
      method: 'POST',
      body: '{}',
    },
  );
}

/** Resets a technician's 6-digit login PIN (custom or auto-generated). */
export async function resetTechnicianPin(
  technicianId: string,
  pin?: string,
): Promise<ResetTechnicianPinResult> {
  return apiFetch<ResetTechnicianPinResult>(
    `/technicians/${encodeURIComponent(technicianId)}/reset-pin`,
    {
      method: 'POST',
      body: JSON.stringify(pin?.trim() ? { pin: pin.trim() } : {}),
    },
  );
}

/** Updates a technician profile from CRM. */
export async function updateTechnicianProfile(
  technicianId: string,
  payload: UpdateTechnicianProfileInput,
): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(
    `/technicians/${encodeURIComponent(technicianId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
}

/** Requests additional onboarding information from an applicant. */
export async function requestTechnicianRegistrationInfo(
  requestId: string,
  message: string,
): Promise<{ request: TechnicianRegistrationRequestRecord }> {
  return apiFetch<{ request: TechnicianRegistrationRequestRecord }>(
    `/technician-registration-requests/${encodeURIComponent(requestId)}/request-information`,
    {
      method: 'POST',
      body: JSON.stringify({ message }),
    },
  );
}

/** Rejects a technician registration request with an audit-logged reason. */
export async function rejectTechnicianRegistrationRequest(
  requestId: string,
  reason: string,
): Promise<{ request: TechnicianRegistrationRequestRecord }> {
  return apiFetch<{ request: TechnicianRegistrationRequestRecord }>(
    `/technician-registration-requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    },
  );
}

/** Fetches an applicant's private identity proof with Bearer authorization for CRM preview. */
export async function fetchRegistrationDocumentBlob(
  requestId: string,
): Promise<{ url: string; contentType: string }> {
  const res = await authorizedFetch(
    `/technician-registration-requests/${encodeURIComponent(requestId)}/document`,
  );
  if (!res.ok) {
    throw new Error(`Unable to fetch applicant document (${res.status})`);
  }
  const blob = await res.blob();
  return {
    url: URL.createObjectURL(blob),
    contentType: res.headers.get('Content-Type') || blob.type || 'application/octet-stream',
  };
}


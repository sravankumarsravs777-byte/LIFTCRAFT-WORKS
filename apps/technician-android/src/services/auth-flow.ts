import {
  isValidOptionalEmail,
  normalizeIndianMobile,
} from '@lcw/shared';
import { translate } from '../i18n';
import { mobileApiFetch } from './api-client';
import type { PickedImageFile } from './media';

export type LoginIdentifierResult =
  | { valid: true; kind: 'mobile'; normalized: string }
  | {
      valid: false;
      kind: 'empty' | 'email' | 'employee_id' | 'invalid';
      message: string;
    };

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too Short' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  color: string;
  metRules: {
    minLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    symbol: boolean;
  };
}

export interface TechnicianRegistrationRequestPayload {
  firstName: string;
  lastName: string;
  fullName: string;
  employeeReference?: string;
  mobile: string;
  email: string;
  address: string;
  emergencyContact?: string;
  experienceYears: number;
  skills: string[];
  preferredDepartment: string;
  consentAccepted: true;
}

export interface TechnicianRegistrationRequestRecord {
  _id?: string;
  id?: string;
  requestCode: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  mobile: string;
  email: string;
  preferredDepartment: string;
  status: string;
  submittedAt?: string;
  reviewNotes?: string;
  rejectionReason?: string;
  informationRequest?: string;
  pinRegistered?: boolean;
}

export interface RegistrationRequestResponse {
  request: TechnicianRegistrationRequestRecord;
  duplicate?: boolean;
  claimToken?: string;
  deviceSecret?: string;
}

export const ACCOUNT_STATUS_MESSAGES = {
  pending: 'Your account request is awaiting administrator approval.',
  approved: 'Your account is approved. You can sign in.',
  rejected: 'Your account request was not approved. Contact your administrator.',
  suspended: 'Your account is currently suspended. Contact LCW support.',
} as const;

export function formatTechnicianAccountStatusMessage(status?: string): string {
  const normalized = (status || '').trim().toUpperCase();
  if (normalized === 'REJECTED') {
    return ACCOUNT_STATUS_MESSAGES.rejected;
  }
  if (normalized === 'SUSPENDED' || normalized === 'INACTIVE') {
    return ACCOUNT_STATUS_MESSAGES.suspended;
  }
  if (
    normalized === 'APPROVED' ||
    normalized === 'VERIFIED' ||
    normalized === 'ACTIVE'
  ) {
    return ACCOUNT_STATUS_MESSAGES.approved;
  }
  return ACCOUNT_STATUS_MESSAGES.pending;
}

/**
 * Strips leading +91/whitespace when pasting a full Indian number into a 10-digit
 * field, while preserving any typed characters so validation can reject non-digits clearly.
 */
export function normalizeTypedMobileInput(raw: string): string {
  const trimmed = raw.trim();
  const withoutPrefix = trimmed.startsWith('+91')
    ? trimmed.slice(3).trim()
    : trimmed;
  return withoutPrefix.replace(/\s+/g, '');
}

/**
 * Strictly validates an Indian 10-digit mobile number starting with 6, 7, 8, or 9.
 * Accepts pasted `+91 <10 digits>` only when formatted solely with digits/spaces;
 * rejects alphabets, special characters, <10 digits, and >10 digits.
 */
export function validateIndianMobileField(
  raw: string | null | undefined,
  options: { required?: boolean; isEmergency?: boolean } = {},
):
  | { valid: true; normalized: string | undefined }
  | { valid: false; message: string } {
  const required = options.required ?? true;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';

  if (!trimmed) {
    if (!required) {
      return { valid: true, normalized: undefined };
    }
    return {
      valid: false,
      message: translate('auth.validation.invalidRequestMobile'),
    };
  }

  const candidate = normalizeTypedMobileInput(trimmed);
  if (/[A-Za-z]/.test(candidate) || /[^0-9]/.test(candidate)) {
    return {
      valid: false,
      message: options.isEmergency
        ? translate('auth.validation.invalidEmergencyMobile')
        : 'Enter digits only (10-digit Indian mobile number starting with 6, 7, 8, or 9).',
    };
  }
  if (candidate.length !== 10 || !/^[6-9]\d{9}$/.test(candidate)) {
    return {
      valid: false,
      message: options.isEmergency
        ? translate('auth.validation.invalidEmergencyMobile')
        : 'Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.',
    };
  }

  const normalized = normalizeIndianMobile(candidate);
  if (!normalized) {
    return {
      valid: false,
      message: options.isEmergency
        ? translate('auth.validation.invalidEmergencyMobile')
        : translate('auth.validation.invalidRequestMobile'),
    };
  }

  return { valid: true, normalized };
}

/**
 * Resolves login input against the deployed backend requirement
 * (`POST /api/v1/auth/technician/login` authenticates via a 10-digit Indian mobile number).
 */
export function parseLoginIdentifier(raw: string): LoginIdentifierResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      kind: 'empty',
      message: translate('auth.validation.enterMobile'),
    };
  }

  if (trimmed.includes('@')) {
    return {
      valid: false,
      kind: 'email',
      message: translate('auth.validation.emailNotEnabled'),
    };
  }

  if (/^LCW[-_A-Z0-9]+$/i.test(trimmed) || /[A-Za-z]/.test(trimmed)) {
    return {
      valid: false,
      kind: 'employee_id',
      message: translate('auth.validation.empIdNotEnabled'),
    };
  }

  const strict = validateIndianMobileField(trimmed, { required: true });
  if (strict.valid && strict.normalized) {
    return { valid: true, kind: 'mobile', normalized: strict.normalized };
  }

  return {
    valid: false,
    kind: 'invalid',
    message: translate('auth.validation.invalidMobile'),
  };
}

/** Evaluates password strength dynamically for UI feedback without blocking rules. */
export function calculatePasswordStrength(
  password: string,
  requiredMinLength = 12,
): PasswordStrengthResult {
  const metRules = {
    minLength: password.length >= requiredMinLength,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  if (password.length < 6) {
    return { score: 0, label: 'Too Short', color: '#DC2626', metRules };
  }

  const diversityCount = [
    metRules.uppercase,
    metRules.lowercase,
    metRules.number,
    metRules.symbol,
  ].filter(Boolean).length;

  if (!metRules.minLength) {
    return { score: 1, label: 'Weak', color: '#DC2626', metRules };
  }
  if (diversityCount <= 2) {
    return { score: 2, label: 'Fair', color: '#D97706', metRules };
  }
  if (diversityCount === 3) {
    return { score: 3, label: 'Good', color: '#2563EB', metRules };
  }
  return { score: 4, label: 'Strong', color: '#16A34A', metRules };
}

/** Extracts an invitation setup token whether pasted directly or as a full link. */
export function extractSetupToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = /[?&]token=([^&#]+)/i.exec(trimmed);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed;
}

/** Validates an access request payload against backend onboarding constraints. */
export function validateAccessRequestInput(input: {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email: string;
  mobile: string;
  emergencyContact?: string | null;
  address: string;
  experienceYears: string;
  skills: string[];
  preferredDepartment: string;
  consentAccepted: boolean;
}):
  | {
      valid: true;
      payload: Omit<TechnicianRegistrationRequestPayload, 'employeeReference'>;
    }
  | { valid: false; message: string } {
  let firstName = (input.firstName ?? '').trim();
  let lastName = (input.lastName ?? '').trim();

  if (input.firstName !== undefined || input.lastName !== undefined) {
    if (!firstName || firstName.length > 60) {
      return {
        valid: false,
        message: 'First Name is required (1 to 60 characters).',
      };
    }
    if (!lastName || lastName.length > 60) {
      return {
        valid: false,
        message: 'Last Name is required (1 to 60 characters).',
      };
    }
  } else {
    const legacyFull = (input.fullName ?? '').trim();
    if (legacyFull.length < 3 || legacyFull.length > 120) {
      return {
        valid: false,
        message: translate('auth.validation.fullNameRange'),
      };
    }
    const parts = legacyFull.split(/\s+/);
    firstName = parts[0] || legacyFull;
    lastName = parts.slice(1).join(' ') || legacyFull;
  }

  const fullName = `${firstName} ${lastName}`.trim();

  const email = input.email.trim().toLowerCase();
  if (!email || !isValidOptionalEmail(email)) {
    return { valid: false, message: translate('auth.validation.invalidEmail') };
  }

  const mobileCheck = validateIndianMobileField(input.mobile, { required: true });
  if (!mobileCheck.valid) {
    return { valid: false, message: mobileCheck.message };
  }
  if (!mobileCheck.normalized) {
    return {
      valid: false,
      message: translate('auth.validation.invalidRequestMobile'),
    };
  }

  const emergencyCheck = validateIndianMobileField(
    input.emergencyContact,
    { required: false, isEmergency: true },
  );
  if (!emergencyCheck.valid) {
    return { valid: false, message: emergencyCheck.message };
  }

  const address = input.address.trim();
  if (address.length < 5) {
    return {
      valid: false,
      message: translate('auth.validation.addressTooShort'),
    };
  }

  const expRaw = input.experienceYears.trim();
  if (!expRaw || !/^\d+(?:\.\d{1,2})?$/.test(expRaw)) {
    return {
      valid: false,
      message: translate('auth.validation.experienceRange'),
    };
  }
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < 0 || exp > 60) {
    return {
      valid: false,
      message: translate('auth.validation.experienceRange'),
    };
  }

  const preferredDepartment = input.preferredDepartment.trim();
  if (preferredDepartment.length < 2) {
    return { valid: false, message: 'Select your primary service department.' };
  }

  const mergedSkills = Array.from(
    new Set([preferredDepartment, ...input.skills.map((s) => s.trim()).filter(Boolean)]),
  );

  if (!input.consentAccepted) {
    return {
      valid: false,
      message: translate('auth.validation.acceptConsent'),
    };
  }

  return {
    valid: true,
    payload: {
      firstName,
      lastName,
      fullName,
      mobile: mobileCheck.normalized,
      email,
      address,
      ...(emergencyCheck.normalized
        ? { emergencyContact: emergencyCheck.normalized }
        : {}),
      experienceYears: Math.round(exp * 100) / 100,
      skills: mergedSkills,
      preferredDepartment,
      consentAccepted: true,
    },
  };
}

/** Validates invitation token + new password + confirm password before API call. */
export function validateInviteActivationInput(input: {
  rawToken: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
}):
  | { valid: true; token: string; password: string }
  | { valid: false; message: string } {
  const token = extractSetupToken(input.rawToken);
  if (token.length < 32) {
    return {
      valid: false,
      message: translate('auth.validation.missingToken'),
    };
  }

  if (input.password.length < 12 || input.password.length > 128) {
    return {
      valid: false,
      message: translate('auth.validation.passwordStrengthTooWeak'),
    };
  }

  if (input.password !== input.confirmPassword) {
    return {
      valid: false,
      message: translate('auth.validation.passwordMismatch'),
    };
  }

  if (!input.termsAccepted) {
    return {
      valid: false,
      message: translate('auth.validation.acceptConsent'),
    };
  }

  return { valid: true, token, password: input.password };
}

/** Submits a new technician access request to the Worker admin-approval workflow. */
export async function submitTechnicianRegistrationRequest(
  payload: Omit<TechnicianRegistrationRequestPayload, 'employeeReference'> & { pin?: string; confirmPin?: string },
  photos?: { identityType: string; PROFILE_PHOTO: PickedImageFile; IDENTITY_FRONT: PickedImageFile; IDENTITY_BACK: PickedImageFile },
): Promise<RegistrationRequestResponse> {
  if (photos) {
    const fd = new FormData(); fd.append('details', JSON.stringify(payload)); fd.append('identityType', photos.identityType);
    for (const slot of ['PROFILE_PHOTO','IDENTITY_FRONT','IDENTITY_BACK'] as const) {
      const file = photos[slot]; fd.append(slot, { uri: file.uri, name: file.fileName, type: file.mimeType } as unknown as Blob);
    }
    return mobileApiFetch<RegistrationRequestResponse>('/auth/technician/register', { method: 'POST', body: fd, timeoutMs: 60000 });
  }
  return mobileApiFetch<RegistrationRequestResponse>(
    '/auth/technician/register',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

/** Checks current admin approval status of a submitted technician registration request. */
export async function checkTechnicianRegistrationStatus(
  requestId: string,
  mobile: string,
  claimToken?: string,
): Promise<{ request: TechnicianRegistrationRequestRecord }> {
  return mobileApiFetch<{ request: TechnicianRegistrationRequestRecord }>(
    '/auth/technician/registration/status',
    {
      method: 'POST',
      body: JSON.stringify({ requestId, mobile, claimToken }),
    },
  );
}

/** Completes account activation using a CRM-issued 24-hour invitation setup token. */
export async function activateTechnicianPasswordInvite(
  token: string,
  password: string,
): Promise<{ setupComplete: boolean }> {
  return mobileApiFetch<{ setupComplete: boolean }>(
    '/auth/technician/setup-password',
    {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    },
  );
}

/** Requests a password reset OTP/token when the connected backend exposes the route. */
export async function requestTechnicianPasswordReset(
  mobileInput: string,
): Promise<{ supported: boolean; message: string }> {
  const mobile = normalizeIndianMobile(mobileInput.trim());
  if (!mobile) {
    throw new Error('Enter a valid 10-digit Indian mobile number.');
  }
  try {
    await mobileApiFetch<{ accepted: boolean }>('/auth/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ mobile }),
    });
    return {
      supported: true,
      message:
        'If your mobile number is registered, a password reset code has been requested.',
    };
  } catch (err) {
    const statusCode = (err as { statusCode?: number })?.statusCode;
    if (statusCode === 404 || statusCode === 405 || statusCode === 501) {
      return {
        supported: false,
        message:
          'Self-service password reset is not yet enabled on the Cloudflare Worker API (POST /api/v1/auth/password-reset/request returns 404). Contact LCW CRM Admin (+91 94404 09484) to issue an invitation token, then use Create Account → Activate Invite.',
      };
    }
    throw err;
  }
}

/** Confirms a password reset OTP/token on backends that implement `/auth/password-reset/confirm`. */
export async function confirmTechnicianPasswordReset(
  mobileInput: string,
  token: string,
  newPassword: string,
): Promise<{ reset: boolean }> {
  const mobile = normalizeIndianMobile(mobileInput.trim());
  if (!mobile) {
    throw new Error('Enter a valid 10-digit Indian mobile number.');
  }
  if (!token.trim()) {
    throw new Error('Enter the reset token or OTP.');
  }
  if (newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }
  return mobileApiFetch<{ reset: boolean }>('/auth/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({ mobile, token: token.trim(), newPassword }),
  });
}

export async function correctRegistrationPhotos(requestId: string, claimToken: string, photos: Partial<Record<'PROFILE_PHOTO'|'IDENTITY_FRONT'|'IDENTITY_BACK', PickedImageFile>>): Promise<RegistrationRequestResponse> {
  const fd = new FormData(); fd.append('requestId', requestId); fd.append('claimToken', claimToken);
  for (const slot of ['PROFILE_PHOTO','IDENTITY_FRONT','IDENTITY_BACK'] as const) {
    const file = photos[slot]; if (file) fd.append(slot, { uri: file.uri, name: file.fileName, type: file.mimeType } as unknown as Blob);
  }
  return mobileApiFetch<RegistrationRequestResponse>('/auth/technician/registration/correction', { method: 'POST', body: fd, timeoutMs: 60000 });
}


import {
  isValidOptionalEmail,
  normalizeIndianMobile,
} from '@lcw/shared';
import { translate } from '../i18n';
import { mobileApiFetch } from './api-client';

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
  fullName: string;
  mobile: string;
  email: string;
  preferredDepartment: string;
  status: string;
  submittedAt?: string;
  reviewNotes?: string;
}

export interface RegistrationRequestResponse {
  request: TechnicianRegistrationRequestRecord;
  duplicate?: boolean;
}

/**
 * Resolves login input against the deployed backend requirement
 * (`POST /api/v1/auth/technician/login` currently requires an Indian mobile number).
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

  const normalized = normalizeIndianMobile(trimmed);
  if (normalized) {
    return { valid: true, kind: 'mobile', normalized };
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
  fullName: string;
  email: string;
  mobile: string;
  emergencyContact?: string;
  address: string;
  experienceYears: string;
  skills: string[];
  preferredDepartment: string;
  consentAccepted: boolean;
}):
  | { valid: true; payload: Omit<TechnicianRegistrationRequestPayload, 'employeeReference'> }
  | { valid: false; message: string } {
  const fullName = input.fullName.trim();
  if (fullName.length < 3 || fullName.length > 120) {
    return {
      valid: false,
      message: translate('auth.validation.fullNameRange'),
    };
  }

  const email = input.email.trim().toLowerCase();
  if (!email || !isValidOptionalEmail(email)) {
    return { valid: false, message: translate('auth.validation.invalidEmail') };
  }

  const mobile = normalizeIndianMobile(input.mobile.trim());
  if (!mobile) {
    return {
      valid: false,
      message: translate('auth.validation.invalidRequestMobile'),
    };
  }

  const emergencyContactInput = input.emergencyContact?.trim() || '';
  const emergencyContact = emergencyContactInput
    ? normalizeIndianMobile(emergencyContactInput)
    : undefined;
  if (emergencyContactInput && !emergencyContact) {
    return {
      valid: false,
      message: translate('auth.validation.invalidEmergencyMobile'),
    };
  }

  const address = input.address.trim();
  if (address.length < 5) {
    return {
      valid: false,
      message: translate('auth.validation.addressTooShort'),
    };
  }

  const exp = Number.parseInt(input.experienceYears.trim() || '0', 10);
  if (Number.isNaN(exp) || exp < 0 || exp > 60) {
    return {
      valid: false,
      message: translate('auth.validation.experienceRange'),
    };
  }

  const skills = input.skills.map((s) => s.trim()).filter(Boolean);
  if (skills.length === 0) {
    return {
      valid: false,
      message: 'Select at least one service division or skill.',
    };
  }

  const preferredDepartment = input.preferredDepartment.trim();
  if (preferredDepartment.length < 2) {
    return { valid: false, message: 'Select your preferred department.' };
  }

  if (!input.consentAccepted) {
    return {
      valid: false,
      message: translate('auth.validation.acceptConsent'),
    };
  }

  return {
    valid: true,
    payload: {
      fullName,
      mobile,
      email,
      address,
      ...(emergencyContact ? { emergencyContact } : {}),
      experienceYears: exp,
      skills,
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
  payload: Omit<TechnicianRegistrationRequestPayload, 'employeeReference'>,
): Promise<RegistrationRequestResponse> {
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
): Promise<{ request: TechnicianRegistrationRequestRecord }> {
  return mobileApiFetch<{ request: TechnicianRegistrationRequestRecord }>(
    '/auth/technician/registration/status',
    {
      method: 'POST',
      body: JSON.stringify({ requestId, mobile }),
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

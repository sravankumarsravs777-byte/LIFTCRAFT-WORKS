import {
  BusinessDivision,
  IdentityDocumentType,
  isValidOptionalEmail,
  LCW_ID_PREFIXES,
  normalizeIndianMobile,
  TechnicianRegistrationStatus,
  UserRole,
  UserStatus,
  UserType,
  VerificationStatus,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { registrationDivision } from '../lib/technician-department';
import { hashPasswordPbkdf2, sha256Hex } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import {
  deleteFromSupabase,
  downloadFromSupabase,
  uploadFileToSupabase,
} from '../lib/supabase-storage';
import {
  rateLimit,
  requireAuth,
  requirePermissions,
} from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

type RegistrationStatus = TechnicianRegistrationStatus;

interface UserRecord {
  [key: string]: unknown;
  _id: unknown;
  fullName: string;
  mobile: string;
  email?: string;
  passwordHash: string;
  userType: string;
  status: string;
  roleId?: unknown;
  department?: string;
  passwordSetupTokenHash?: string;
  passwordSetupExpiresAt?: Date | string;
  refreshTokenHashes?: unknown[];
}

interface TechnicianRecord {
  [key: string]: unknown;
  _id: unknown;
  technicianCode: string;
  userId: unknown;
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
  reportingManagerId?: unknown;
  specializations?: BusinessDivision[];
  experienceYears?: number;
  skills?: string[];
  verificationStatus: string;
  isActive: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

interface RegistrationRequestRecord {
  [key: string]: unknown;
  _id: unknown;
  requestCode: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  mobile: string;
  email?: string;
  address: string;
  emergencyContact?: string;
  experienceYears: number;
  skills: string[];
  preferredDepartment: string;
  status: RegistrationStatus;
  rejectionReason?: string;
  informationRequest?: string;
  claimTokenHash?: string;
  registrationPinHash?: string;
  registrationPinDeviceHash?: string;
  pinRegistered?: boolean;
  documents?: Array<{
    category: 'IDENTITY_PROOF' | 'PROFILE_PHOTO';
    slot?: 'PROFILE_PHOTO' | 'IDENTITY_FRONT' | 'IDENTITY_BACK';
    documentType: string;
    bucket: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
    sha256Checksum: string;
    uploadedAt: Date | string;
  }>;
  submittedAt: Date | string;
  approvedBy?: unknown;
  approvedAt?: Date | string;
  technicianId?: unknown;
  userId?: unknown;
  approvalAttemptStartedAt?: Date | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

interface CreatedTechnicianAccount {
  userId: unknown;
  technicianId: unknown;
  technicianCode: string;
}

const optionalEmergencyContactSchema = z.union([z.string().trim().max(15), z.null()]).optional();

function parseOptionalIndianMobile(
  raw?: string | null,
): { ok: true; value: string | undefined } | { ok: false } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { ok: true, value: undefined };
  }
  const normalized = normalizeIndianMobile(trimmed);
  if (!normalized) {
    return { ok: false };
  }
  return { ok: true, value: normalized };
}

const registrationSchema = z
  .object({
    firstName: z.string().trim().min(1).max(60).optional(),
    lastName: z.string().trim().min(1).max(60).optional(),
    fullName: z.string().trim().min(2).max(120).optional(),
    mobile: z.string().trim().min(10).max(15),
    email: z.string().trim().email(),
    address: z.string().trim().min(5).max(500),
    emergencyContact: optionalEmergencyContactSchema,
    experienceYears: z.number().finite().min(0).max(60),
    skills: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
    preferredDepartment: z.string().trim().min(2).max(100).refine(v => Boolean(registrationDivision(v)), 'Select a valid department'),
    consentAccepted: z.literal(true),
    pin: z.string().regex(/^\d{6}$/).optional(),
    confirmPin: z.string().regex(/^\d{6}$/).optional(),
  })
  .refine(data => (!data.pin && !data.confirmPin) || (!!data.pin && data.pin === data.confirmPin), { message: "PINs must match" })
  .refine(
    (data) =>
      (Boolean(data.firstName?.trim()) && Boolean(data.lastName?.trim())) ||
      Boolean(data.fullName?.trim()),
    { message: 'First name and last name are required' },
  );

const registrationStatusSchema = z.object({
  claimToken: z.string().min(32).max(128).optional(),
  requestId: z.string().trim().min(1),
  mobile: z.string().trim().min(10).max(15),
});

const registrationDocumentSchema = z.object({
  requestId: z.string().trim().min(1),
  mobile: z.string().trim().min(10).max(15),
  documentType: z.nativeEnum(IdentityDocumentType),
});

const manualTechnicianSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  mobile: z.string().trim().min(10).max(15),
  email: z.string().trim().email(),
  address: z.string().trim().min(5).max(500),
  emergencyContact: optionalEmergencyContactSchema,
  joiningDate: z.string().trim().min(10).max(10),
  department: z.string().trim().min(2).max(100),
  designation: z.string().trim().min(2).max(100),
  serviceAreas: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  reportingManagerId: z.string().trim().optional(),
  specializations: z
    .array(z.nativeEnum(BusinessDivision))
    .min(1)
    .max(10)
    .optional(),
});

const updateTechnicianSchema = z.object({
  fullName: z.string().trim().min(3).max(120).optional(),
  mobile: z.string().trim().min(10).max(15).optional(),
  email: z.string().trim().email().optional(),
  address: z.string().trim().min(5).max(500).optional(),
  emergencyContact: optionalEmergencyContactSchema,
  joiningDate: z.string().trim().min(10).max(10).optional(),
  department: z.string().trim().min(2).max(100).optional(),
  designation: z.string().trim().min(2).max(100).optional(),
  serviceAreas: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  reportingManagerId: z.string().trim().nullable().optional(),
  specializations: z
    .array(z.nativeEnum(BusinessDivision))
    .min(1)
    .max(10)
    .optional(),
});

const rejectionSchema = z.object({
  reason: z.string().trim().min(10).max(500),
});

const informationSchema = z.object({
  message: z.string().trim().min(10).max(500),
});

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  return {
    firstName: parts.shift() || fullName,
    lastName: parts.join(' ') || fullName,
  };
}

function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    err !== null &&
    err !== undefined &&
    typeof err === 'object' &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function publicRegistrationRequest(request: RegistrationRequestRecord) {
  const {
    documents: storedDocuments,
    activeRegistrationKey: _activeRegistrationKey,
    claimTokenHash: _claimTokenHash,
    registrationPinHash: _registrationPinHash,
    registrationPinDeviceHash: _registrationPinDeviceHash,
    approvalAttemptStartedAt: _approvalAttemptStartedAt,
    ...publicFields
  } = request;
  const documents = (storedDocuments || []).map((document) => ({
    category: document.category,
    slot: document.slot,
    documentType: document.documentType,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    uploadedAt: document.uploadedAt,
  }));
  return {
    ...serializeDoc(publicFields as unknown as Record<string, unknown>),
    documents,
  };
}

async function ensureNoDuplicateIdentity(
  db: WorkerDb,
  mobile: string,
  email: string,
): Promise<boolean> {
  const existingUser = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
    $or: [{ mobile }, { email }],
  });
  const existingTechnician = await db.findOne<TechnicianRecord>(
    COLLECTIONS.TECHNICIANS,
    { $or: [{ mobile }, { email }] },
  );
  const existingRequest = await db.findOne<RegistrationRequestRecord>(
    COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
    {
      $or: [{ mobile }, { email }],
      status: {
        $in: [
          TechnicianRegistrationStatus.PENDING_APPROVAL,
          TechnicianRegistrationStatus.NEEDS_INFORMATION,
        ],
      },
    },
  );
  return Boolean(existingUser || existingTechnician || existingRequest);
}

async function createTechnicianAccount(
  db: WorkerDb,
  input: {
    firstName?: string;
    lastName?: string;
    fullName: string;
    mobile: string;
    email: string;
    address: string;
    emergencyContact?: string;
    joiningDate?: string;
    department: string;
    designation?: string;
    serviceAreas?: string[];
    reportingManagerId?: unknown;
    specializations?: BusinessDivision[];
    experienceYears?: number;
    skills?: string[];
    source: 'MANUAL' | 'REGISTRATION';
    registrationRequestId?: string;
  },
): Promise<CreatedTechnicianAccount> {
  await db.ensureTechnicianOnboardingIndexes();
  const existingUser = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
    $or: [{ mobile: input.mobile }, { email: input.email }],
  });
  const existingTechnician = await db.findOne<TechnicianRecord>(
    COLLECTIONS.TECHNICIANS,
    { $or: [{ mobile: input.mobile }, { email: input.email }] },
  );
  const role = await db.findOne<{ _id: unknown }>(COLLECTIONS.ROLES, {
    name: UserRole.TECHNICIAN,
  });
  if (!role) throw new Error('TECHNICIAN_ROLE_MISSING');

  // Resume only an account explicitly tied to this same registration and identity.
  // Never treat a mobile OR email match alone as authorization to reuse an account.
  const resumableUser = existingUser && input.source === 'REGISTRATION' &&
    Boolean(input.registrationRequestId) &&
    existingUser.registrationRequestId === input.registrationRequestId &&
    existingUser.mobile === input.mobile && existingUser.email === input.email &&
    existingUser.userType === UserType.TECHNICIAN &&
    String(existingUser.roleId) === String(role._id) &&
    existingUser.status === UserStatus.ACTIVE;
  if (existingTechnician) {
    if (resumableUser && existingTechnician.registrationRequestId === input.registrationRequestId &&
        existingTechnician.mobile === input.mobile && existingTechnician.email === input.email &&
        String(existingTechnician.userId) === String(existingUser!._id)) {
      return { userId: existingUser!._id, technicianId: existingTechnician._id, technicianCode: existingTechnician.technicianCode };
    }
    throw new Error('DUPLICATE_TECHNICIAN');
  }
  if (existingUser && !resumableUser) throw new Error('DUPLICATE_TECHNICIAN');

  // Older imported data can have codes ahead of the counter. Skip occupied
  // codes before inserting a login account; the database's unique index stays in place.
  let technicianCode = '';
  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = await db.nextCode('TECH', LCW_ID_PREFIXES.TECHNICIAN);
    if (!(await db.findOne(COLLECTIONS.TECHNICIANS, { technicianCode: candidate }))) {
      technicianCode = candidate;
      break;
    }
  }
  if (!technicianCode) throw new Error('TECHNICIAN_CODE_ALLOCATION_FAILED');

  const now = new Date();
  let userId: unknown = existingUser?._id;
  if (!resumableUser) {
    const passwordHash = await hashPasswordPbkdf2(randomSecret());
    const userInsert = await db.insertOne(COLLECTIONS.USERS, {
      fullName: input.fullName,
      mobile: input.mobile,
      email: input.email,
      passwordHash,
      userType: UserType.TECHNICIAN,
      roleId: role._id,
      department: input.department,
      status: UserStatus.ACTIVE,
      refreshTokenHashes: [],
      ...(input.registrationRequestId ? { registrationRequestId: input.registrationRequestId } : {}),
      createdAt: now,
      updatedAt: now,
    });
    userId = userInsert.insertedId;
  }

  const split = splitFullName(input.fullName);
  const firstName = input.firstName?.trim() || split.firstName;
  const lastName = input.lastName?.trim() || split.lastName;
  const technicianInsert = await db.insertOne(COLLECTIONS.TECHNICIANS, {
    technicianCode,
    userId,
    firstName,
    lastName,
    fullName: input.fullName,
    mobile: input.mobile,
    email: input.email,
    address: input.address,
    ...(input.emergencyContact ? { emergencyContact: input.emergencyContact } : {}),
    joiningDate: input.joiningDate,
    department: input.department,
    designation: input.designation,
    serviceAreas: input.serviceAreas || [],
    reportingManagerId: input.reportingManagerId,
    specializations:
      input.specializations || [BusinessDivision.LIFTS_ELEVATORS],
    experienceYears: input.experienceYears,
    skills: input.skills || [],
    verificationStatus: VerificationStatus.VERIFIED,
    verifiedAt: now,
    consentAccepted: true,
    consentAcceptedAt: now,
    consentVersion: '1.0',
    isActive: true,
    source: input.source,
    registrationRequestId: input.registrationRequestId,
    createdAt: now,
    updatedAt: now,
  });

  return {
    userId,
    technicianId: technicianInsert.insertedId,
    technicianCode,
  };
}

async function issuePasswordSetupInvitation(
  db: WorkerDb,
  env: WorkerEnv,
  userId: unknown,
  technicianId: unknown,
  reset = false,
): Promise<{ setupToken: string; setupUrl: string; expiresAt: Date }> {
  const setupToken = randomSecret();
  const setupTokenHash = await sha256Hex(setupToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await db.updateOne(
    COLLECTIONS.USERS,
    { _id: userId },
    {
      $set: {
        passwordSetupTokenHash: setupTokenHash,
        passwordSetupExpiresAt: expiresAt,
        ...(reset ? { passwordHash: await hashPasswordPbkdf2(randomSecret()), credentialMode: 'DEVICE_PIN', pinFailedAttempts: 0, refreshTokenHashes: [], sessionVersion: crypto.randomUUID() } : {}),
        updatedAt: new Date(),
      },
      ...(reset ? { $unset: { pinDeviceHash: '', resetTokenHash: '', resetTokenExpiresAt: '' } } : {}),
    },
  );

  const baseUrl =
    env.NODE_ENV === 'production'
      ? 'https://liftcraftworks.in'
      : env.WEBSITE_URL || 'http://localhost:3000';
  const setupUrl = `${baseUrl}/technician/setup-password?token=${encodeURIComponent(setupToken)}`;
  await recordAuditLog(db, {
    action: reset ? 'TECHNICIAN_PIN_RESET_INVITED' : 'TECHNICIAN_PIN_SETUP_INVITED',
    entityType: 'Technician',
    entityId: String(technicianId),
    afterState: { expiresAt: expiresAt.toISOString() },
  });
  return { setupToken, setupUrl, expiresAt };
}

export const technicianOnboardingRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

technicianOnboardingRoutes.post(
  '/auth/technician/register',
  rateLimit('auth-tech-registration', 10, 60_000),
  async (c) => {
    const isPhotoRegistration = (c.req.header('content-type') || '').includes('multipart/form-data');
    const form = isPhotoRegistration ? await c.req.parseBody().catch(() => null) : null;
    let raw: unknown;
    try { raw = isPhotoRegistration ? JSON.parse(String(form?.details || '')) : await c.req.json(); } catch { raw = null; }
    const parsed = registrationSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(c, 400, 'Complete valid registration details and matching six-digit PINs are required', 'BadRequestException');
    }
    const dto = parsed.data;
    if (dto.pin && !isPhotoRegistration) return fail(c, 400, 'PIN enrollment requires registration photos', 'BadRequestException');
    if (isPhotoRegistration && !dto.pin) return fail(c, 400, 'Create and confirm a six-digit PIN in the updated APK.', 'BadRequestException');
    const slots = ['PROFILE_PHOTO', 'IDENTITY_FRONT', 'IDENTITY_BACK'] as const;
    const identityType = form?.identityType;
    if (isPhotoRegistration && (!form || typeof identityType !== 'string' ||
      !['AADHAAR', 'VOTER_ID', 'DRIVING_LICENCE', 'PASSPORT'].includes(identityType) ||
      slots.some(slot => !(form[slot] instanceof File) || (form[slot] as File).size > 5 * 1024 * 1024))) {
      return fail(c, 400, 'Select a profile photo and front/back identity photos (max 5 MB each)', 'BadRequestException');
    }
    const splitFromFull = dto.fullName ? splitFullName(dto.fullName) : undefined;
    const firstName = (dto.firstName || splitFromFull?.firstName || '').trim();
    const lastName = (dto.lastName || splitFromFull?.lastName || '').trim();
    if (!firstName || !lastName) {
      return fail(c, 400, 'First name and last name are required', 'BadRequestException');
    }
    const fullName = `${firstName} ${lastName}`.trim();

    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      return fail(c, 400, 'Valid 10-digit Indian mobile number is required', 'BadRequestException');
    }
    const parsedEmergency = parseOptionalIndianMobile(dto.emergencyContact);
    if (!parsedEmergency.ok) {
      return fail(
        c,
        400,
        'Emergency contact must be a valid 10-digit Indian mobile number',
        'BadRequestException',
      );
    }
    const emergencyContact = parsedEmergency.value;
    if (!isValidOptionalEmail(dto.email)) {
      return fail(c, 400, 'Invalid email address', 'BadRequestException');
    }

    const email = dto.email.trim().toLowerCase();
    const experienceYears = Math.round(dto.experienceYears * 100) / 100;
    const db = new WorkerDb(c.env);
    await db.ensureTechnicianOnboardingIndexes();
    const existingRequest = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { $or: [{ mobile }, { email }] },
      { sort: { createdAt: -1 } },
    );
    if (
      existingRequest &&
      [
        TechnicianRegistrationStatus.PENDING_APPROVAL,
        TechnicianRegistrationStatus.NEEDS_INFORMATION,
      ].includes(existingRequest.status)
    ) {
      if (isPhotoRegistration || existingRequest.claimTokenHash) return fail(c, 409, 'Registration already submitted; contact LCW for status.', 'ConflictException');
      return ok(c, {
        request: publicRegistrationRequest(existingRequest),
        duplicate: true,
      }, 200);
    }
    if (await ensureNoDuplicateIdentity(db, mobile, email)) {
      return fail(c, 409, 'Mobile number or email is already registered or pending approval', 'ConflictException');
    }

    const now = new Date();
    const requestCode = await db.nextCode(
      'TECHREG',
      LCW_ID_PREFIXES.TECHNICIAN_REGISTRATION,
    );
    const claimToken = isPhotoRegistration ? randomSecret() : undefined;
    const deviceSecret = dto.pin ? randomSecret() : undefined;
    const registrationPinHash = dto.pin && deviceSecret ? await hashPasswordPbkdf2(dto.pin + ':' + deviceSecret) : undefined;
    const registrationPinDeviceHash = deviceSecret ? await sha256Hex(deviceSecret) : undefined;
    const documents: NonNullable<RegistrationRequestRecord['documents']> = [];
    let inserted;
    try {
      if (isPhotoRegistration && form) {
        for (const slot of slots) {
          const stored = await uploadFileToSupabase(c.env, form[slot] as File, { bucket: 'private', folder: `technician-registration/${requestCode}`, allowedMimes: ['image/jpeg', 'image/png', 'image/webp'] });
          documents.push({ category: slot === 'PROFILE_PHOTO' ? 'PROFILE_PHOTO' : 'IDENTITY_PROOF', slot, documentType: slot === 'PROFILE_PHOTO' ? 'PROFILE_PHOTO' : String(identityType), ...stored, uploadedAt: now });
        }
      }
      inserted = await db.insertOne(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      {
        requestCode,
        ...(claimToken ? { claimTokenHash: await sha256Hex(claimToken), documents } : {}),
        ...(registrationPinHash && registrationPinDeviceHash ? { registrationPinHash, registrationPinDeviceHash, pinRegistered: true } : {}),
        firstName,
        lastName,
        fullName,
        mobile,
        email,
        address: dto.address,
        ...(emergencyContact ? { emergencyContact } : {}),
        experienceYears,
        skills: dto.skills,
        preferredDepartment: dto.preferredDepartment,
        status: TechnicianRegistrationStatus.PENDING_APPROVAL,
        activeRegistrationKey: `${mobile}:${email}`,
        consentAccepted: true,
        consentAcceptedAt: now,
        consentVersion: '1.0',
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    );
    } catch (err) {
      await Promise.all(documents.map(doc => deleteFromSupabase(c.env, doc.bucket, doc.storageKey).catch(() => undefined)));
      throw err;
    }
    const request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: inserted.insertedId },
    );
    if (!request) throw new Error('Registration request creation failed');

    await recordAuditLog(db, {
      action: 'TECHNICIAN_REGISTRATION_SUBMITTED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: String(inserted.insertedId),
      afterState: { requestCode, mobile, status: request.status },
    });

    c.header('Cache-Control', 'no-store');
    return ok(c, { request: publicRegistrationRequest(request), ...(claimToken ? { claimToken } : {}), ...(deviceSecret ? { deviceSecret } : {}) }, 201);
  },
);

technicianOnboardingRoutes.post(
  '/auth/technician/registration/status',
  rateLimit('auth-tech-registration-status', 20, 60_000),
  async (c) => {
    const parsed = registrationStatusSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Request ID and mobile number are required', 'BadRequestException');
    }
    const requestId = toObjectId(parsed.data.requestId);
    if (!requestId) {
      return fail(c, 404, 'Registration request not found', 'NotFoundException');
    }
    const mobile = normalizeIndianMobile(parsed.data.mobile);
    if (!mobile) {
      return fail(c, 400, 'Valid mobile number is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    await db.ensureTechnicianOnboardingIndexes();
    const request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: requestId, mobile },
    );
    if (!request) {
      return fail(c, 404, 'Registration request not found', 'NotFoundException');
    }
    if (request.claimTokenHash && (!parsed.data.claimToken || await sha256Hex(parsed.data.claimToken) !== request.claimTokenHash)) return fail(c, 404, 'Registration request not found', 'NotFoundException');
    c.header('Cache-Control', 'no-store');
    return ok(c, { request: publicRegistrationRequest(request) });
  },
);

technicianOnboardingRoutes.post('/auth/technician/registration/correction', rateLimit('registration-correction', 8, 60000), async (c) => {
  const form = await c.req.parseBody();
  const id = typeof form.requestId === 'string' ? toObjectId(form.requestId) : null;
  const token = typeof form.claimToken === 'string' ? form.claimToken : '';
  if (!id || token.length < 32 || token.length > 128) return fail(c, 404, 'Request not found', 'NotFoundException');
  const db = new WorkerDb(c.env);
  const request = await db.findOne<RegistrationRequestRecord>(COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS, { _id: id, claimTokenHash: await sha256Hex(token), status: TechnicianRegistrationStatus.NEEDS_INFORMATION });
  if (!request) return fail(c, 404, 'Editable request not found', 'NotFoundException');
  const slots = (['PROFILE_PHOTO','IDENTITY_FRONT','IDENTITY_BACK'] as const).filter(slot => form[slot] instanceof File);
  if (!slots.length) return fail(c, 400, 'Select at least one corrected photo', 'BadRequestException');
  const documents: NonNullable<RegistrationRequestRecord['documents']> = [];
  let updated: RegistrationRequestRecord | null = null;
  try {
    for (const slot of slots) {
      const previous = request.documents?.find(doc => doc.slot === slot);
      if (!previous) throw new Error('Original document slot missing');
      const stored = await uploadFileToSupabase(c.env, form[slot] as File, { bucket: 'private', folder: 'technician-registration/' + request.requestCode, allowedMimes: ['image/jpeg','image/png','image/webp'] });
      documents.push({ category: previous.category, slot, documentType: previous.documentType, ...stored, uploadedAt: new Date() });
    }
    updated = await db.findOneAndUpdate<RegistrationRequestRecord>(COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS, { _id: id, status: TechnicianRegistrationStatus.NEEDS_INFORMATION, updatedAt: request.updatedAt }, { $set: { documents: [...(request.documents || []).filter(d => !documents.some(n => n.slot === d.slot)), ...documents], status: TechnicianRegistrationStatus.PENDING_APPROVAL, updatedAt: new Date() } });
    if (!updated) return fail(c, 409, 'Request changed; refresh', 'ConflictException');
  } finally {
    if (!updated) for (const d of documents) await deleteFromSupabase(c.env, d.bucket, d.storageKey).catch(() => undefined);
  }
  for (const d of request.documents || []) if (documents.some(n => n.slot === d.slot && n.storageKey !== d.storageKey)) await deleteFromSupabase(c.env, d.bucket, d.storageKey).catch(() => undefined);
  await recordAuditLog(db, { action: 'REGISTRATION_DOCUMENT_CORRECTED', entityType: 'TechnicianRegistrationRequest', entityId: String(id), afterState: { slots } });
  return ok(c, { request: publicRegistrationRequest(updated) });
});
technicianOnboardingRoutes.post(
  '/auth/technician/registration/document',
  rateLimit('auth-tech-registration-document', 10, 60_000),
  async (c) => {
    const form = await c.req.parseBody();
    const parsed = registrationDocumentSchema.safeParse({
      requestId: form.requestId,
      mobile: form.mobile,
      documentType: form.documentType,
    });
    const file = form.file;
    if (!parsed.success || !(file instanceof File)) {
      return fail(c, 400, 'Request ID, mobile, document type, and file are required', 'BadRequestException');
    }
    const requestId = toObjectId(parsed.data.requestId);
    const mobile = normalizeIndianMobile(parsed.data.mobile);
    if (!requestId || !mobile) {
      return fail(c, 400, 'Valid request ID and mobile number are required', 'BadRequestException');
    }
    const documentType = parsed.data.documentType;

    const db = new WorkerDb(c.env);
    const request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: requestId, mobile },
    );
    if (!request) {
      return fail(c, 404, 'Registration request not found', 'NotFoundException');
    }
    if (
      request.status !== TechnicianRegistrationStatus.PENDING_APPROVAL &&
      request.status !== TechnicianRegistrationStatus.NEEDS_INFORMATION
    ) {
      return fail(c, 409, 'Registration request is no longer editable', 'ConflictException');
    }

    if (request.claimTokenHash) return fail(c, 409, 'Photo registration is not editable through the legacy upload route; contact LCW.', 'ConflictException');
    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: `technician-registration/${request.requestCode}`,
      allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    });
    const document = {
      category: 'IDENTITY_PROOF' as const,
      documentType,
      ...stored,
      uploadedAt: new Date(),
    };
    const previousDoc = request.documents?.[0];
    try {
      await db.updateOne(
        COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
        { _id: requestId, mobile },
        {
          $set: {
            documents: [document],
            updatedAt: new Date(),
          },
        },
      );
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }
    if (previousDoc?.storageKey && previousDoc.storageKey !== stored.storageKey) {
      await deleteFromSupabase(
        c.env,
        previousDoc.bucket || 'private',
        previousDoc.storageKey,
      ).catch(() => undefined);
    }
    await recordAuditLog(db, {
      action: 'TECHNICIAN_REGISTRATION_DOCUMENT_UPLOADED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: String(requestId),
      afterState: {
        documentType,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
      },
    });
    return ok(c, {
      document: {
        category: document.category,
        documentType,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        uploadedAt: document.uploadedAt,
      },
    }, 201);
  },
);

// A short PIN is never accepted as a standalone password. Enrollment requires
// an approved one-time invite and creates an unguessable, device-held credential.
technicianOnboardingRoutes.post(
  '/auth/technician/setup-pin',
  rateLimit('auth-tech-pin-setup', 10, 60_000),
  async (c) => {
    const parsed = z.object({ token: z.string().trim().min(32), pin: z.string().regex(/^\d{6}$/) }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return fail(c, 400, 'A valid invitation and six-digit PIN are required', 'BadRequestException');
    const tokenHash = await sha256Hex(parsed.data.token);
    const db = new WorkerDb(c.env);
    const user = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
      passwordSetupTokenHash: tokenHash, passwordSetupExpiresAt: { $gt: new Date() },
      userType: UserType.TECHNICIAN, status: UserStatus.ACTIVE,
    });
    if (!user) return fail(c, 400, 'Setup invitation is invalid or expired', 'BadRequestException');
    const technician = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, { userId: user._id, verificationStatus: VerificationStatus.VERIFIED, isActive: true });
    if (!technician) return fail(c, 403, 'Technician approval is required', 'ForbiddenException');
    const deviceSecret = randomSecret();
    const pinDeviceHash = await sha256Hex(deviceSecret);
    const passwordHash = await hashPasswordPbkdf2(parsed.data.pin + ':' + deviceSecret);
    const updated = await db.updateOne(COLLECTIONS.USERS, {
      _id: user._id, passwordSetupTokenHash: tokenHash, passwordSetupExpiresAt: { $gt: new Date() }, status: UserStatus.ACTIVE,
    }, {
      $set: { passwordHash, pinDeviceHash, pinFailedAttempts: 0, credentialMode: 'DEVICE_PIN', refreshTokenHashes: [], sessionVersion: crypto.randomUUID(), updatedAt: new Date() },
      $unset: { passwordSetupTokenHash: '', passwordSetupExpiresAt: '', resetTokenHash: '', resetTokenExpiresAt: '' },
    });
    if (updated.matchedCount !== 1) return fail(c, 409, 'Setup invitation was already used', 'ConflictException');
    await recordAuditLog(db, { actorUserId: String(user._id), action: 'TECHNICIAN_DEVICE_PIN_ENROLLED', entityType: 'Technician', entityId: String(technician._id) });
    c.header('Cache-Control', 'no-store');
    return ok(c, { setupComplete: true, mobile: user.mobile, deviceSecret }, 201);
  },
);

// Legacy technician password enrollment is intentionally retired.
technicianOnboardingRoutes.post('/auth/technician/setup-password', rateLimit('auth-tech-password-setup', 10, 60_000), (c) =>
  fail(c, 400, 'Use the LCW Technician APK to create a six-digit PIN with your invitation.', 'BadRequestException'),
);

technicianOnboardingRoutes.post(
  '/technicians',
  requireAuth,
  requirePermissions('technicians.write'),
  async (c) => {
    const parsed = manualTechnicianSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Complete and valid technician details are required', 'BadRequestException');
    }
    const dto = parsed.data;
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      return fail(c, 400, 'Valid Indian mobile number is required', 'BadRequestException');
    }
    const parsedEmergency = parseOptionalIndianMobile(dto.emergencyContact);
    if (!parsedEmergency.ok) {
      return fail(c, 400, 'Invalid emergency contact mobile number', 'BadRequestException');
    }
    const emergencyContact = parsedEmergency.value;
    const email = dto.email.toLowerCase();
    const db = new WorkerDb(c.env);
    if (await ensureNoDuplicateIdentity(db, mobile, email)) {
      return fail(c, 409, 'Mobile number or email already exists', 'ConflictException');
    }
    const managerOid = dto.reportingManagerId
      ? toObjectId(dto.reportingManagerId)
      : null;
    if (dto.reportingManagerId && !managerOid) {
      return fail(c, 400, 'Invalid reporting manager ID', 'BadRequestException');
    }
    if (managerOid) {
      const manager = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
        _id: managerOid,
        userType: UserType.CRM_STAFF,
        status: UserStatus.ACTIVE,
      });
      if (!manager) {
        return fail(c, 400, 'Reporting manager must be an active CRM user', 'BadRequestException');
      }
    }
    try {
      const created = await createTechnicianAccount(db, {
        fullName: dto.fullName,
        mobile,
        email,
        address: dto.address,
        ...(emergencyContact ? { emergencyContact } : {}),
        joiningDate: dto.joiningDate,
        department: dto.department,
        designation: dto.designation,
        serviceAreas: dto.serviceAreas,
        reportingManagerId: managerOid,
        specializations: dto.specializations,
        source: 'MANUAL',
      });
      const actor = c.get('user')!;
      await recordAuditLog(db, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'TECHNICIAN_MANUAL_CREATED',
        entityType: 'Technician',
        entityId: String(created.technicianId),
        afterState: {
          technicianCode: created.technicianCode,
          mobile,
          department: dto.department,
          isActive: true,
        },
      });
      const invitation = await issuePasswordSetupInvitation(
        db,
        c.env,
        created.userId,
        created.technicianId,
      );
      return ok(c, {
        technicianId: String(created.technicianId),
        technicianCode: created.technicianCode,
        setupUrl: invitation.setupUrl,
        setupExpiresAt: invitation.expiresAt,
      }, 201);
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_TECHNICIAN') {
        return fail(c, 409, 'Mobile number or email already exists', 'ConflictException');
      }
      throw err;
    }
  },
);

technicianOnboardingRoutes.patch(
  '/technicians/:id',
  requireAuth,
  requirePermissions('technicians.write'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid technician ID', 'BadRequestException');
    const parsed = updateTechnicianSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return fail(c, 400, 'At least one valid technician field is required', 'BadRequestException');
    }
    const dto = parsed.data;
    const db = new WorkerDb(c.env);
    const before = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, { _id: id });
    if (!before) return fail(c, 404, 'Technician not found', 'NotFoundException');
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    const $unset: Record<string, ''> = {};
    for (const key of [
      'fullName',
      'address',
      'joiningDate',
      'department',
      'designation',
      'serviceAreas',
      'specializations',
    ] as const) {
      if (dto[key] !== undefined) $set[key] = dto[key];
    }
    if (dto.emergencyContact !== undefined) {
      const parsedEmergency = parseOptionalIndianMobile(dto.emergencyContact);
      if (!parsedEmergency.ok) {
        return fail(c, 400, 'Invalid emergency contact mobile number', 'BadRequestException');
      }
      if (parsedEmergency.value) {
        $set.emergencyContact = parsedEmergency.value;
      } else {
        $unset.emergencyContact = '';
      }
    }
    if (dto.fullName) {
      const names = splitFullName(dto.fullName);
      $set.firstName = names.firstName;
      $set.lastName = names.lastName;
      await db.updateOne(COLLECTIONS.USERS, { _id: before.userId }, {
        $set: { fullName: dto.fullName, updatedAt: new Date() },
      });
    }
    if (dto.mobile) {
      const mobile = normalizeIndianMobile(dto.mobile);
      if (!mobile) return fail(c, 400, 'Invalid mobile number', 'BadRequestException');
      const duplicate = await db.findOne<TechnicianRecord>(
        COLLECTIONS.TECHNICIANS,
        { _id: { $ne: id }, mobile },
      );
      const duplicateUser = await db.findOne<UserRecord>(
        COLLECTIONS.USERS,
        { _id: { $ne: before.userId }, mobile },
      );
      if (duplicate || duplicateUser) {
        return fail(c, 409, 'Mobile number already belongs to another technician', 'ConflictException');
      }
      $set.mobile = mobile;
      await db.updateOne(COLLECTIONS.USERS, { _id: before.userId, userType: UserType.TECHNICIAN }, {
        $set: { mobile, updatedAt: new Date(), ...(mobile !== before.mobile ? { passwordHash: await hashPasswordPbkdf2(randomSecret()), credentialMode: 'DEVICE_PIN', pinFailedAttempts: 0, refreshTokenHashes: [], sessionVersion: crypto.randomUUID() } : {}) },
        ...(mobile !== before.mobile ? { $unset: { pinDeviceHash: '', passwordSetupTokenHash: '', passwordSetupExpiresAt: '', resetTokenHash: '', resetTokenExpiresAt: '' } } : {}),
      });
    }
    if (dto.email) {
      const email = dto.email.toLowerCase();
      const duplicate = await db.findOne<TechnicianRecord>(
        COLLECTIONS.TECHNICIANS,
        { _id: { $ne: id }, email },
      );
      const duplicateUser = await db.findOne<UserRecord>(
        COLLECTIONS.USERS,
        { _id: { $ne: before.userId }, email },
      );
      if (duplicate || duplicateUser) {
        return fail(c, 409, 'Email already belongs to another technician', 'ConflictException');
      }
      $set.email = email;
      await db.updateOne(COLLECTIONS.USERS, { _id: before.userId }, {
        $set: { email, updatedAt: new Date() },
      });
    }
    if (dto.reportingManagerId !== undefined) {
      const managerOid = dto.reportingManagerId
        ? toObjectId(dto.reportingManagerId)
        : null;
      if (dto.reportingManagerId && !managerOid) {
        return fail(c, 400, 'Invalid reporting manager ID', 'BadRequestException');
      }
      if (managerOid) {
        const manager = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
          _id: managerOid,
          userType: UserType.CRM_STAFF,
          status: UserStatus.ACTIVE,
        });
        if (!manager) {
          return fail(c, 400, 'Reporting manager must be an active CRM user', 'BadRequestException');
        }
      }
      $set.reportingManagerId = managerOid;
    }
    const updated = await db.findOneAndUpdate(
      COLLECTIONS.TECHNICIANS,
      { _id: id },
      {
        $set,
        ...(Object.keys($unset).length > 0 ? { $unset } : {}),
      },
    );
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_UPDATED',
      entityType: 'Technician',
      entityId: String(id),
      beforeState: { ...before },
      afterState: { ...updated },
    });
    return ok(
      c,
      serializeDoc(
        (updated || before) as unknown as Record<string, unknown>,
      ),
    );
  },
);

technicianOnboardingRoutes.patch(
  '/technicians/:id/status',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid technician ID', 'BadRequestException');
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.isActive !== 'boolean') {
      return fail(c, 400, 'isActive is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const technician = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, { _id: id });
    if (!technician) return fail(c, 404, 'Technician not found', 'NotFoundException');
    const isActive = Boolean(body.isActive);
    if (!isActive) {
      await db.updateOne(COLLECTIONS.USERS, { _id: technician.userId }, {
        $set: { status: UserStatus.INACTIVE, refreshTokenHashes: [], sessionVersion: crypto.randomUUID(), passwordHash: await hashPasswordPbkdf2(randomSecret()), updatedAt: new Date() },
        $unset: { passwordSetupTokenHash: '', passwordSetupExpiresAt: '', resetTokenHash: '', resetTokenExpiresAt: '', pinDeviceHash: '', pinFailedAttempts: '' },
      });
      await db.updateOne(COLLECTIONS.TECHNICIANS, { _id: id }, { $set: { isActive: false, updatedAt: new Date() } });
    } else {
      await db.updateOne(COLLECTIONS.TECHNICIANS, { _id: id }, { $set: { isActive: true, updatedAt: new Date() } });
      await db.updateOne(COLLECTIONS.USERS, { _id: technician.userId }, { $set: { status: UserStatus.ACTIVE, updatedAt: new Date() } });
    }
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: isActive ? 'TECHNICIAN_ACTIVATED' : 'TECHNICIAN_DEACTIVATED',
      entityType: 'Technician',
      entityId: String(id),
      beforeState: { isActive: technician.isActive },
      afterState: { isActive },
    });
    return ok(c, { isActive });
  },
);

technicianOnboardingRoutes.post(
  '/technicians/:id/setup-invitation',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid technician ID', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const technician = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, { _id: id });
    if (!technician) return fail(c, 404, 'Technician not found', 'NotFoundException');
    if (technician.isActive === false || technician.verificationStatus !== VerificationStatus.VERIFIED) return fail(c, 409, 'Active verified technician required', 'ConflictException');
    const account = await db.findOne<UserRecord>(COLLECTIONS.USERS, { _id: technician.userId, userType: UserType.TECHNICIAN, status: UserStatus.ACTIVE });
    if (!account) return fail(c, 409, 'Active technician login not found', 'ConflictException');
    const actor = c.get('user')!;
    const invitation = await issuePasswordSetupInvitation(
      db,
      c.env,
      technician.userId,
      technician._id,
      true,
    );
    await recordAuditLog(db, { actorUserId: actor.userId, actorRole: actor.role, action: 'TECHNICIAN_PIN_RESET_REQUESTED', entityType: 'Technician', entityId: String(id) });
    c.header('Cache-Control', 'no-store');
    return ok(c, {
      setupUrl: invitation.setupUrl,
      setupExpiresAt: invitation.expiresAt,
    }, 201);
  },
);

technicianOnboardingRoutes.get('/technicians/:id/registration', requireAuth, requirePermissions('technicians.verify'), async (c) => {
  const id = toObjectId(c.req.param('id'));
  if (!id) return fail(c, 400, 'Invalid technician ID', 'BadRequestException');
  const db = new WorkerDb(c.env);
  const technician = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, { _id: id });
  if (!technician) return fail(c, 404, 'Technician not found', 'NotFoundException');
  const request = await db.findOne<RegistrationRequestRecord>(COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS, { technicianId: id, status: TechnicianRegistrationStatus.APPROVED });
  c.header('Cache-Control', 'private, no-store');
  const account = await db.findOne<UserRecord>(COLLECTIONS.USERS, { _id: technician.userId, userType: UserType.TECHNICIAN });
  const pinStatus = !account || account.status !== UserStatus.ACTIVE || !technician.isActive ? 'Inactive'
    : account.credentialMode === 'DEVICE_PIN' && account.pinDeviceHash ? 'Enrolled' : 'Activation required';
  return ok(c, { request: request ? publicRegistrationRequest(request) : null, pinStatus });
});

technicianOnboardingRoutes.get(
  '/technicians/:id/history',
  requireAuth,
  requirePermissions('technicians.read'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid technician ID', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const technician = await db.findOne<TechnicianRecord>(
      COLLECTIONS.TECHNICIANS,
      { _id: id },
    );
    if (!technician) return fail(c, 404, 'Technician not found', 'NotFoundException');
    const items = await db.find<Record<string, unknown>>(
      COLLECTIONS.AUDIT_LOGS,
      { entityId: String(id) },
      { sort: { createdAt: -1 }, limit: 100 },
    );
    return ok(c, { items: items.map(serializeDoc) });
  },
);

technicianOnboardingRoutes.get(
  '/technician-registration-requests',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const rawStatus = c.req.query('status')?.trim();
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 20,
      defaultSortBy: 'submittedAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['submittedAt', 'createdAt', 'requestCode', 'fullName', 'status'],
    });

    const filter: Record<string, unknown> = {};
    if (rawStatus) {
      const validStatuses = new Set<string>(Object.values(TechnicianRegistrationStatus));
      const statuses = rawStatus
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (statuses.some((s) => !validStatuses.has(s))) {
        return fail(c, 400, 'Invalid registration status filter', 'BadRequestException');
      }
      if (statuses.length === 1) {
        filter.status = statuses[0];
      } else if (statuses.length > 1) {
        filter.status = { $in: statuses };
      }
    }

    applySearchFilter(filter, searchRegex, [
      'requestCode',
      'fullName',
      'mobile',
      'email',
      'preferredDepartment',
    ]);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<RegistrationRequestRecord>(
        COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
        filter,
        { sort, skip, limit },
      ),
      db.count(COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS, filter),
    ]);
    return paginatedOk(c, items, total, page, limit, publicRegistrationRequest);
  },
);

technicianOnboardingRoutes.get(
  '/technician-registration-requests/:id',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid registration request ID', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: id },
    );
    if (!request) return fail(c, 404, 'Registration request not found', 'NotFoundException');
    return ok(c, { request: publicRegistrationRequest(request) });
  },
);

technicianOnboardingRoutes.get(
  '/technician-registration-requests/:id/document',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid registration request ID', 'BadRequestException');
    const db = new WorkerDb(c.env);
    const request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: id },
    );
    const slot = c.req.query('slot');
    const document = slot ? request?.documents?.find(doc => doc.slot === slot) : request?.documents?.[0];
    if (!document) return fail(c, 404, 'Document not found', 'NotFoundException');
    const object = await downloadFromSupabase(
      c.env,
      document.bucket || 'private',
      document.storageKey,
    );
    if (!object) return fail(c, 404, 'Document file not found', 'NotFoundException');
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_DOCUMENT_ACCESSED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: String(id),
      afterState: { documentType: document.documentType },
    });
    return new Response(object.body, {
      headers: {
        'Content-Type': document.mimeType,
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);

technicianOnboardingRoutes.post(
  '/technician-registration-requests/:id/approve',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid registration request ID', 'BadRequestException');
    const db = new WorkerDb(c.env);
    let request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: id },
    );
    if (!request) return fail(c, 404, 'Registration request not found', 'NotFoundException');
    if (request.status === TechnicianRegistrationStatus.APPROVED && request.technicianId) {
      return ok(c, {
        request: publicRegistrationRequest(request),
        alreadyApproved: true,
      });
    }
    if (
      request.status === TechnicianRegistrationStatus.APPROVED &&
      request.approvalAttemptStartedAt &&
      Date.now() - new Date(request.approvalAttemptStartedAt).getTime() < 10 * 60_000
    ) {
      return fail(c, 409, 'Registration approval is already in progress', 'ConflictException');
    }
    // Preflight indexes before changing the request's approval state.
    await db.ensureTechnicianOnboardingIndexes();
    if (request.status === TechnicianRegistrationStatus.APPROVED) {
      const recovered = await db.findOneAndUpdate<RegistrationRequestRecord>(
        COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
        {
          _id: id,
          status: TechnicianRegistrationStatus.APPROVED,
          technicianId: { $exists: false },
          approvalAttemptStartedAt: {
            $lte: new Date(Date.now() - 10 * 60_000),
          },
        },
        {
          $set: {
            status: TechnicianRegistrationStatus.PENDING_APPROVAL,
            activeRegistrationKey: `${request.mobile}:${request.email || ''}`,
            updatedAt: new Date(),
          },
        },
      );
      if (!recovered) {
        return fail(c, 409, 'Registration approval cannot be retried yet', 'ConflictException');
      }
      request = recovered;
    }
    if (
      request.status !== TechnicianRegistrationStatus.PENDING_APPROVAL &&
      request.status !== TechnicianRegistrationStatus.NEEDS_INFORMATION
    ) {
      return fail(c, 409, 'Registration request cannot be approved', 'ConflictException');
    }
    if (request.claimTokenHash && !['PROFILE_PHOTO','IDENTITY_FRONT','IDENTITY_BACK'].every(slot => request.documents?.some(doc => doc.slot === slot))) return fail(c, 400, 'All three registration photos are required before approval', 'BadRequestException');
    const division = registrationDivision(request.preferredDepartment);
    if (!division) return fail(c, 400, 'Registration department is invalid; request corrected information', 'BadRequestException');
    const actor = c.get('user')!;
    const lock = await db.findOneAndUpdate<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      {
        _id: id,
        status: {
          $in: [
            TechnicianRegistrationStatus.PENDING_APPROVAL,
            TechnicianRegistrationStatus.NEEDS_INFORMATION,
          ],
        },
      },
      {
        $set: {
          status: TechnicianRegistrationStatus.APPROVED,
          approvedBy: toObjectId(actor.userId),
          approvedAt: new Date(),
          approvalAttemptStartedAt: new Date(),
          updatedAt: new Date(),
        },
        $unset: { activeRegistrationKey: '' },
      },
    );
    if (!lock) return fail(c, 409, 'Registration request was already processed', 'ConflictException');

    if (await ensureNoDuplicateIdentity(db, request.mobile, request.email || '')) {
      const linkedUser = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
        mobile: request.mobile,
        email: request.email || '',
        userType: UserType.TECHNICIAN,
        registrationRequestId: String(id),
      });
      if (!linkedUser) {
        await db.updateOne(
          COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
          { _id: id },
          {
            $set: {
              status: TechnicianRegistrationStatus.PENDING_APPROVAL,
              activeRegistrationKey: `${request.mobile}:${request.email || ''}`,
              updatedAt: new Date(),
            },
          },
        );
        return fail(c, 409, 'Mobile number or email already belongs to another account', 'ConflictException');
      }
    }

    let created: CreatedTechnicianAccount;
    try {
      created = await createTechnicianAccount(db, {
        firstName: request.firstName,
        lastName: request.lastName,
        fullName: request.fullName,
        mobile: request.mobile,
        email: request.email || '',
        address: request.address,
        emergencyContact: request.emergencyContact,
        department: request.preferredDepartment,
        designation: 'Technician',
        specializations: [division],
        experienceYears: request.experienceYears,
        skills: request.skills,
        source: 'REGISTRATION',
        registrationRequestId: String(id),
      });
    } catch (err) {
      // A competing attempt can only be recovered if both the account and technician
      // were created explicitly for this registration. No cross-account linking.
      if (!isDuplicateKeyError(err) && !(err instanceof Error && err.message === 'DUPLICATE_TECHNICIAN')) throw err;
      const existing = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, {
        mobile: request.mobile,
        email: request.email || '',
        registrationRequestId: String(id),
      });
      const linkedUser = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
        mobile: request.mobile,
        email: request.email || '',
        userType: UserType.TECHNICIAN,
        registrationRequestId: String(id),
      });
      if (!existing || !linkedUser || String(existing.userId) !== String(linkedUser._id)) throw err;
      created = { userId: existing.userId, technicianId: existing._id, technicianCode: existing.technicianCode };
    }

    const pinReady = Boolean(request.registrationPinHash && request.registrationPinDeviceHash);
    const invitation = pinReady ? undefined : await issuePasswordSetupInvitation(db, c.env, created.userId, created.technicianId);
    if (pinReady) {
      const activated = await db.updateOne(COLLECTIONS.USERS, { _id: created.userId, registrationRequestId: String(id), userType: UserType.TECHNICIAN, status: UserStatus.ACTIVE }, {
        $set: { passwordHash: request.registrationPinHash, pinDeviceHash: request.registrationPinDeviceHash, pinFailedAttempts: 0, credentialMode: 'DEVICE_PIN', refreshTokenHashes: [], sessionVersion: crypto.randomUUID(), updatedAt: new Date() },
        $unset: { passwordSetupTokenHash: '', passwordSetupExpiresAt: '', resetTokenHash: '', resetTokenExpiresAt: '' },
      });
      if (activated.matchedCount !== 1) throw new Error('PIN enrollment could not be activated');
    }
    const updatedRequest = await db.findOneAndUpdate<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: id },
      {
        $set: {
          technicianId: created.technicianId,
          userId: created.userId,
          status: TechnicianRegistrationStatus.APPROVED,
          updatedAt: new Date(),
        },
        $unset: { registrationPinHash: '', registrationPinDeviceHash: '', approvalAttemptStartedAt: '' },
      },
    );
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_APPROVED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: String(id),
      afterState: {
        technicianId: String(created.technicianId),
        technicianCode: created.technicianCode,
        status: TechnicianRegistrationStatus.APPROVED,
      },
    });
    return ok(c, {
      request: publicRegistrationRequest(updatedRequest || request),
      technicianId: String(created.technicianId),
      technicianCode: created.technicianCode,
      pinReady,
      ...(invitation ? { setupUrl: invitation.setupUrl, setupExpiresAt: invitation.expiresAt } : {}),
    }, 201);
  },
);

technicianOnboardingRoutes.post(
  '/technician-registration-requests/:id/reject',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid registration request ID', 'BadRequestException');
    const parsed = rejectionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'A rejection reason is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: id },
    );
    if (!request) return fail(c, 404, 'Registration request not found', 'NotFoundException');
    if (
      request.status !== TechnicianRegistrationStatus.PENDING_APPROVAL &&
      request.status !== TechnicianRegistrationStatus.NEEDS_INFORMATION
    ) {
      return fail(c, 409, 'Registration request cannot be rejected', 'ConflictException');
    }
    const actor = c.get('user')!;
    const updated = await db.findOneAndUpdate<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      {
        _id: id,
        status: {
          $in: [
            TechnicianRegistrationStatus.PENDING_APPROVAL,
            TechnicianRegistrationStatus.NEEDS_INFORMATION,
          ],
        },
      },
      {
        $set: {
          status: TechnicianRegistrationStatus.REJECTED,
          rejectionReason: parsed.data.reason,
          rejectedBy: toObjectId(actor.userId),
          rejectedAt: new Date(),
          updatedAt: new Date(),
        },
        $unset: { activeRegistrationKey: '', registrationPinHash: '', registrationPinDeviceHash: '', pinRegistered: '' },
      },
    );
    if (!updated) return fail(c, 409, 'Registration request was already processed', 'ConflictException');
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_REJECTED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: String(id),
      afterState: {
        status: TechnicianRegistrationStatus.REJECTED,
        rejectionReason: parsed.data.reason,
      },
    });
    return ok(c, { request: publicRegistrationRequest(updated) });
  },
);

technicianOnboardingRoutes.post(
  '/technician-registration-requests/:id/request-information',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid registration request ID', 'BadRequestException');
    const parsed = informationSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'An information request message is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      {
        _id: id,
        status: TechnicianRegistrationStatus.PENDING_APPROVAL,
      },
      {
        $set: {
          status: TechnicianRegistrationStatus.NEEDS_INFORMATION,
          informationRequest: parsed.data.message,
          informationRequestedBy: toObjectId(c.get('user')!.userId),
          informationRequestedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
    if (!updated) return fail(c, 409, 'Registration request cannot be updated', 'ConflictException');
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_INFORMATION_REQUESTED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: String(id),
      afterState: { status: TechnicianRegistrationStatus.NEEDS_INFORMATION },
    });
    return ok(c, { request: publicRegistrationRequest(updated) });
  },
);


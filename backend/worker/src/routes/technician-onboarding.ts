import {
  BusinessDivision,
  IdentityDocumentType,
  isValidOptionalEmail,
  isValidTechnicianPin,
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
import {
  decryptBufferCompat,
  decryptTextCompat,
  encryptTextCompat,
  hashPasswordPbkdf2,
} from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import {
  buildTechnicianDossierPdfBytes,
  pdfBinaryResponse,
  type WorkerPdfDocumentItem,
} from '../lib/pdf';
import {
  deleteFromSupabase,
  detectMimeFromMagicBytes,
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
  source?: string;
  registrationRequestId?: string;
  profilePhotoStorageKey?: string;
  pinEncrypted?: string;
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
  pinEncrypted?: string;
  status: RegistrationStatus;
  rejectionReason?: string;
  informationRequest?: string;
  documents?: Array<{
    category: 'IDENTITY_PROOF';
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
  loginPin: string;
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
    pin: z.string().trim().regex(/^\d{6}$/, 'A valid 6-digit login PIN is required'),
    confirmPin: z.string().trim().optional(),
    address: z.string().trim().min(5).max(500),
    emergencyContact: optionalEmergencyContactSchema,
    experienceYears: z.number().finite().min(0).max(60),
    skills: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
    preferredDepartment: z.string().trim().min(2).max(100),
    consentAccepted: z.literal(true),
  })
  .refine(
    (data) =>
      (Boolean(data.firstName?.trim()) && Boolean(data.lastName?.trim())) ||
      Boolean(data.fullName?.trim()),
    { message: 'First name and last name are required' },
  )
  .refine(
    (data) => data.confirmPin === undefined || data.confirmPin === data.pin,
    { message: 'Entered 6-digit PINs do not match' },
  );

const registrationStatusSchema = z.object({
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
  pin: z.string().trim().optional(),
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

const resetPinSchema = z.object({
  pin: z.string().trim().optional(),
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

function generateSixDigitPin(): string {
  const random = crypto.getRandomValues(new Uint32Array(1))[0];
  return String(100000 + (random % 900000));
}

async function decryptPinSafe(
  pinEncrypted: unknown,
  kycSecret?: string,
): Promise<string | null> {
  if (typeof pinEncrypted !== 'string' || !pinEncrypted || !kycSecret) {
    return null;
  }
  try {
    const plain = await decryptTextCompat(pinEncrypted, kycSecret);
    return isValidTechnicianPin(plain) ? plain : null;
  } catch {
    return null;
  }
}

async function readSupabaseObjectBytes(
  env: WorkerEnv,
  bucket: string,
  storageKey: string,
  tryDecrypt = false,
): Promise<Uint8Array | undefined> {
  if (!storageKey) return undefined;
  const obj = await downloadFromSupabase(env, bucket || 'private', storageKey).catch(
    () => null,
  );
  if (!obj?.body) return undefined;
  const bytes = new Uint8Array(await new Response(obj.body).arrayBuffer());
  if (!tryDecrypt || !env.KYC_ENCRYPTION_KEY) {
    return bytes;
  }
  if (detectMimeFromMagicBytes(bytes)) {
    return bytes;
  }
  try {
    return await decryptBufferCompat(bytes, env.KYC_ENCRYPTION_KEY);
  } catch {
    return bytes;
  }
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  return {
    firstName: parts.shift() || fullName,
    lastName: parts.join(' ') || fullName,
  };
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

function publicRegistrationRequest(
  request: RegistrationRequestRecord,
  options?: { loginPin?: string | null },
) {
  const {
    documents: storedDocuments,
    activeRegistrationKey: _activeRegistrationKey,
    approvalAttemptStartedAt: _approvalAttemptStartedAt,
    pinEncrypted: _pinEncrypted,
    ...publicFields
  } = request;
  const documents = (storedDocuments || []).map((document) => ({
    category: document.category,
    documentType: document.documentType,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    uploadedAt: document.uploadedAt,
  }));
  return {
    ...serializeDoc(publicFields as unknown as Record<string, unknown>),
    ...(options && options.loginPin !== undefined
      ? { loginPin: options.loginPin }
      : {}),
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
  env: WorkerEnv,
  input: {
    firstName?: string;
    lastName?: string;
    fullName: string;
    mobile: string;
    email: string;
    pin?: string;
    pinEncrypted?: string;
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
  if (existingUser || existingTechnician) {
    throw new Error('DUPLICATE_TECHNICIAN');
  }

  const role = await db.findOne<{ _id: unknown }>(COLLECTIONS.ROLES, {
    name: UserRole.TECHNICIAN,
  });
  if (!role) throw new Error('TECHNICIAN_ROLE_MISSING');

  const now = new Date();
  const loginPin =
    input.pin && isValidTechnicianPin(input.pin)
      ? input.pin.trim()
      : generateSixDigitPin();
  const pinEncrypted =
    input.pinEncrypted ||
    (env.KYC_ENCRYPTION_KEY
      ? await encryptTextCompat(loginPin, env.KYC_ENCRYPTION_KEY)
      : undefined);
  const passwordHash = await hashPasswordPbkdf2(loginPin);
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
    createdAt: now,
    updatedAt: now,
  });

  const technicianCode = await db.nextCode(
    'TECH',
    LCW_ID_PREFIXES.TECHNICIAN,
  );
  const split = splitFullName(input.fullName);
  const firstName = input.firstName?.trim() || split.firstName;
  const lastName = input.lastName?.trim() || split.lastName;
  const technicianInsert = await db.insertOne(COLLECTIONS.TECHNICIANS, {
    technicianCode,
    userId: userInsert.insertedId,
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
    ...(pinEncrypted ? { pinEncrypted } : {}),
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
    userId: userInsert.insertedId,
    technicianId: technicianInsert.insertedId,
    technicianCode,
    loginPin,
  };
}

export const technicianOnboardingRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

technicianOnboardingRoutes.post(
  '/auth/technician/register',
  rateLimit('auth-tech-registration', 10, 60_000),
  async (c) => {
    const parsed = registrationSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Complete and valid registration details are required', 'BadRequestException');
    }
    const dto = parsed.data;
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
      return ok(c, {
        request: publicRegistrationRequest(existingRequest),
        duplicate: true,
      }, 200);
    }
    if (await ensureNoDuplicateIdentity(db, mobile, email)) {
      return fail(c, 409, 'Mobile number or email is already registered or pending approval', 'ConflictException');
    }

    const now = new Date();
    const pinEncrypted = c.env.KYC_ENCRYPTION_KEY
      ? await encryptTextCompat(dto.pin, c.env.KYC_ENCRYPTION_KEY)
      : undefined;
    const requestCode = await db.nextCode(
      'TECHREG',
      LCW_ID_PREFIXES.TECHNICIAN_REGISTRATION,
    );
    const inserted = await db.insertOne(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      {
        requestCode,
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
        ...(pinEncrypted ? { pinEncrypted } : {}),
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

    return ok(c, { request: publicRegistrationRequest(request) }, 201);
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
    return ok(c, { request: publicRegistrationRequest(request) });
  },
);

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

technicianOnboardingRoutes.post(
  '/auth/technician/setup-password',
  rateLimit('auth-tech-password-setup', 10, 60_000),
  async (c) => {
    return fail(
      c,
      400,
      'Password setup has been replaced by 6-digit PIN authentication. Sign in using your mobile number and 6-digit PIN in the Technician App.',
      'BadRequestException',
    );
  },
);

async function enrichTechniciansForCrm(
  db: WorkerDb,
  env: WorkerEnv,
  items: TechnicianRecord[],
) {
  const techIds = items.map((t) => t._id);
  const reqIds = items
    .map((t) => (t.registrationRequestId ? toObjectId(String(t.registrationRequestId)) : null))
    .filter((id): id is NonNullable<ReturnType<typeof toObjectId>> => Boolean(id));

  const [kycDocs, regReqs] = await Promise.all([
    techIds.length > 0
      ? db.find<Record<string, unknown>>(
          COLLECTIONS.VERIFICATION_DOCUMENTS,
          { technicianId: { $in: techIds } },
          { sort: { createdAt: -1 } },
        )
      : Promise.resolve([]),
    reqIds.length > 0
      ? db.find<RegistrationRequestRecord>(
          COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
          { _id: { $in: reqIds } },
        )
      : Promise.resolve([]),
  ]);

  const kycByTech = new Map<string, Array<Record<string, unknown>>>();
  for (const doc of kycDocs) {
    const key = String(doc.technicianId);
    const arr = kycByTech.get(key) || [];
    arr.push(doc);
    kycByTech.set(key, arr);
  }
  const regById = new Map<string, RegistrationRequestRecord>();
  for (const r of regReqs) {
    regById.set(String(r._id), r);
  }

  return Promise.all(
    items.map(async (tech) => {
      const loginPin = await decryptPinSafe(tech.pinEncrypted, env.KYC_ENCRYPTION_KEY);
      const { pinEncrypted: _pinEncrypted, ...rest } = tech;
      const kyc = kycByTech.get(String(tech._id)) || [];
      const reg = tech.registrationRequestId
        ? regById.get(String(tech.registrationRequestId))
        : undefined;
      const documents = [
        ...kyc.map((d) => ({
          id: String(d._id || ''),
          source: 'KYC' as const,
          category: String(d.documentCategory || 'IDENTITY_PROOF'),
          documentType: String(d.documentType || ''),
          maskedDocumentNumber: d.maskedDocumentNumber
            ? String(d.maskedDocumentNumber)
            : undefined,
          mimeType: String(d.mimeType || ''),
          sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
          reviewStatus: d.reviewStatus ? String(d.reviewStatus) : undefined,
          uploadedAt: d.createdAt || d.uploadedAt,
        })),
        ...(reg?.documents || []).map((d, idx) => ({
          id: `reg-${idx}`,
          source: 'REGISTRATION' as const,
          category: String(d.category || 'IDENTITY_PROOF'),
          documentType: String(d.documentType || ''),
          mimeType: String(d.mimeType || ''),
          sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
          reviewStatus: 'SUBMITTED_WITH_REGISTRATION',
          uploadedAt: d.uploadedAt,
        })),
      ];

      return {
        ...serializeDoc(rest as unknown as Record<string, unknown>),
        loginPin,
        hasProfilePhoto: Boolean(tech.profilePhotoStorageKey),
        documents,
      };
    }),
  );
}

technicianOnboardingRoutes.get(
  '/technicians',
  requireAuth,
  requirePermissions('technicians.read'),
  async (c) => {
    const { page, limit, skip, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 20,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });
    const verificationStatus = c.req.query('verificationStatus')?.trim();
    const isActiveRaw = c.req.query('isActive')?.trim();
    const filter: Record<string, unknown> = {};
    if (verificationStatus) filter.verificationStatus = verificationStatus;
    if (isActiveRaw === 'true') filter.isActive = true;
    if (isActiveRaw === 'false') filter.isActive = false;
    applySearchFilter(filter, searchRegex, [
      'technicianCode',
      'fullName',
      'firstName',
      'lastName',
      'mobile',
    ]);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<TechnicianRecord>(COLLECTIONS.TECHNICIANS, filter, {
        sort: { createdAt: -1 },
        skip,
        limit,
      }),
      db.count(COLLECTIONS.TECHNICIANS, filter),
    ]);

    const enriched = await enrichTechniciansForCrm(db, c.env, items);
    return paginatedOk(c, enriched, total, page, limit);
  },
);

technicianOnboardingRoutes.get(
  '/technicians/:id',
  requireAuth,
  requirePermissions('technicians.read'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 404, 'Technician not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const tech = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, {
      _id: id,
    });
    if (!tech) return fail(c, 404, 'Technician not found', 'NotFoundException');
    const [enriched] = await enrichTechniciansForCrm(db, c.env, [tech]);
    return ok(c, enriched);
  },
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
    const requestedPin = typeof dto.pin === 'string' ? dto.pin.trim() : undefined;
    if (requestedPin !== undefined && requestedPin !== '' && !isValidTechnicianPin(requestedPin)) {
      return fail(c, 400, 'Login PIN must be exactly 6 digits', 'BadRequestException');
    }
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
      const created = await createTechnicianAccount(db, c.env, {
        fullName: dto.fullName,
        mobile,
        email,
        ...(requestedPin ? { pin: requestedPin } : {}),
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
      return ok(c, {
        technicianId: String(created.technicianId),
        technicianCode: created.technicianCode,
        mobile,
        loginPin: created.loginPin,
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
      await db.updateOne(COLLECTIONS.USERS, { _id: before.userId }, {
        $set: { mobile, updatedAt: new Date() },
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
    await db.updateOne(
      COLLECTIONS.TECHNICIANS,
      { _id: id },
      { $set: { isActive, updatedAt: new Date() } },
    );
    await db.updateOne(
      COLLECTIONS.USERS,
      { _id: technician.userId },
      {
        $set: {
          status: isActive ? UserStatus.ACTIVE : UserStatus.INACTIVE,
          updatedAt: new Date(),
        },
      },
    );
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
    return fail(
      c,
      400,
      'Password setup invitations are disabled. Technicians sign in with their registered mobile number and 6-digit PIN.',
      'BadRequestException',
    );
  },
);

technicianOnboardingRoutes.post(
  '/technicians/:id/reset-pin',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 400, 'Invalid technician ID', 'BadRequestException');
    const parsed = resetPinSchema.safeParse(await c.req.json().catch(() => ({})));
    const customPin = parsed.success && parsed.data.pin ? parsed.data.pin.trim() : '';
    if (customPin && !isValidTechnicianPin(customPin)) {
      return fail(c, 400, 'PIN must be exactly 6 digits', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const technician = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, { _id: id });
    if (!technician) return fail(c, 404, 'Technician not found', 'NotFoundException');

    const newPin = customPin || generateSixDigitPin();
    const pinEncrypted = c.env.KYC_ENCRYPTION_KEY
      ? await encryptTextCompat(newPin, c.env.KYC_ENCRYPTION_KEY)
      : undefined;
    const passwordHash = await hashPasswordPbkdf2(newPin);
    const now = new Date();

    await Promise.all([
      db.updateOne(
        COLLECTIONS.TECHNICIANS,
        { _id: id },
        { $set: { ...(pinEncrypted ? { pinEncrypted } : {}), updatedAt: now } },
      ),
      db.updateOne(
        COLLECTIONS.USERS,
        { _id: technician.userId },
        {
          $set: { passwordHash, updatedAt: now },
          $unset: { passwordSetupTokenHash: '', passwordSetupExpiresAt: '' },
        },
      ),
      ...(technician.registrationRequestId && toObjectId(String(technician.registrationRequestId))
        ? [
            db.updateOne(
              COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
              { _id: toObjectId(String(technician.registrationRequestId)) },
              { $set: { ...(pinEncrypted ? { pinEncrypted } : {}), updatedAt: now } },
            ),
          ]
        : []),
    ]);

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PIN_RESET',
      entityType: 'Technician',
      entityId: String(id),
      afterState: {
        technicianCode: technician.technicianCode,
        mode: customPin ? 'CUSTOM' : 'GENERATED',
      },
    });

    return ok(c, {
      technicianId: String(technician._id),
      technicianCode: technician.technicianCode,
      mobile: technician.mobile,
      loginPin: newPin,
    }, 201);
  },
);

technicianOnboardingRoutes.get(
  '/technicians/:id/pdf',
  requireAuth,
  requirePermissions('technicians.read'),
  async (c) => {
    const id = toObjectId(c.req.param('id'));
    if (!id) return fail(c, 404, 'Technician not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const tech = await db.findOne<TechnicianRecord>(COLLECTIONS.TECHNICIANS, { _id: id });
    if (!tech) return fail(c, 404, 'Technician not found', 'NotFoundException');

    const regObjId = tech.registrationRequestId
      ? toObjectId(String(tech.registrationRequestId))
      : null;

    const [kycDocs, regReq] = await Promise.all([
      db.find<Record<string, unknown>>(
        COLLECTIONS.VERIFICATION_DOCUMENTS,
        { technicianId: tech._id },
        { sort: { createdAt: -1 } },
      ),
      regObjId
        ? db.findOne<RegistrationRequestRecord>(
            COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
            { _id: regObjId },
          )
        : Promise.resolve(null),
    ]);

    let profilePhoto: { bytes: Uint8Array; mimeType: string } | undefined;
    if (tech.profilePhotoStorageKey) {
      const photoBytes = await readSupabaseObjectBytes(
        c.env,
        'private',
        tech.profilePhotoStorageKey,
        false,
      );
      if (photoBytes) {
        profilePhoto = {
          bytes: photoBytes,
          mimeType: tech.profilePhotoStorageKey.toLowerCase().endsWith('.png')
            ? 'image/png'
            : 'image/jpeg',
        };
      }
    }

    const pdfDocs: WorkerPdfDocumentItem[] = [];
    for (const d of kycDocs) {
      const bytes = await readSupabaseObjectBytes(
        c.env,
        String(d.storageBucket || 'private'),
        String(d.storageKey || ''),
        true,
      );
      pdfDocs.push({
        source: 'KYC',
        category: String(d.documentCategory || 'IDENTITY_PROOF'),
        documentType: String(d.documentType || ''),
        maskedDocumentNumber: d.maskedDocumentNumber
          ? String(d.maskedDocumentNumber)
          : undefined,
        mimeType: String(d.mimeType || 'application/octet-stream'),
        reviewStatus: d.reviewStatus ? String(d.reviewStatus) : undefined,
        uploadedAt: d.createdAt ? new Date(String(d.createdAt)).toISOString().slice(0, 10) : undefined,
        bytes,
      });
    }

    for (const d of regReq?.documents || []) {
      const bytes = await readSupabaseObjectBytes(
        c.env,
        d.bucket || 'private',
        d.storageKey,
        false,
      );
      pdfDocs.push({
        source: 'REGISTRATION',
        category: d.category || 'IDENTITY_PROOF',
        documentType: d.documentType || '',
        mimeType: d.mimeType || 'application/octet-stream',
        reviewStatus: 'SUBMITTED_WITH_REGISTRATION',
        uploadedAt: d.uploadedAt ? new Date(String(d.uploadedAt)).toISOString().slice(0, 10) : undefined,
        bytes,
      });
    }

    const loginPin = await decryptPinSafe(tech.pinEncrypted, c.env.KYC_ENCRYPTION_KEY);
    const displayName = tech.fullName || `${tech.firstName} ${tech.lastName}`.trim();
    const pdfBytes = await buildTechnicianDossierPdfBytes({
      title: 'Technician Profile & KYC Dossier',
      subtitle: `${tech.designation || 'Technician'} | ${tech.department || 'Field Operations'}`,
      referenceCode: tech.technicianCode,
      generatedDate: new Date().toISOString().slice(0, 10),
      fullName: displayName,
      mobile: tech.mobile,
      loginPin,
      email: tech.email,
      address: tech.address,
      emergencyContact: tech.emergencyContact,
      department: tech.department,
      designation: tech.designation,
      joiningDate: tech.joiningDate,
      experienceYears: tech.experienceYears,
      skills: tech.skills,
      specializations: tech.specializations,
      serviceAreas: tech.serviceAreas,
      statusLabel: tech.isActive ? 'ACTIVE' : 'INACTIVE',
      verificationLabel: tech.verificationStatus || 'VERIFIED',
      sourceLabel: tech.source,
      profilePhoto,
      documents: pdfDocs,
    });

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_PDF_DOWNLOADED',
      entityType: 'Technician',
      entityId: String(tech._id),
      afterState: { technicianCode: tech.technicianCode, documentCount: pdfDocs.length },
    });

    return pdfBinaryResponse(c, pdfBytes, `${tech.technicianCode}-dossier.pdf`, true);
  },
);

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
    const serialized = await Promise.all(
      items.map(async (item) => {
        const loginPin = await decryptPinSafe(item.pinEncrypted, c.env.KYC_ENCRYPTION_KEY);
        return publicRegistrationRequest(item, { loginPin });
      }),
    );
    return paginatedOk(c, serialized, total, page, limit);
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
    const loginPin = await decryptPinSafe(request.pinEncrypted, c.env.KYC_ENCRYPTION_KEY);
    return ok(c, { request: publicRegistrationRequest(request, { loginPin }) });
  },
);

technicianOnboardingRoutes.get(
  '/technician-registration-requests/:id/pdf',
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

    const pdfDocs: WorkerPdfDocumentItem[] = [];
    for (const d of request.documents || []) {
      const bytes = await readSupabaseObjectBytes(
        c.env,
        d.bucket || 'private',
        d.storageKey,
        false,
      );
      pdfDocs.push({
        source: 'REGISTRATION',
        category: d.category || 'IDENTITY_PROOF',
        documentType: d.documentType || '',
        mimeType: d.mimeType || 'application/octet-stream',
        reviewStatus: request.status,
        uploadedAt: d.uploadedAt ? new Date(String(d.uploadedAt)).toISOString().slice(0, 10) : undefined,
        bytes,
      });
    }

    const loginPin = await decryptPinSafe(request.pinEncrypted, c.env.KYC_ENCRYPTION_KEY);
    const pdfBytes = await buildTechnicianDossierPdfBytes({
      title: 'Technician Registration Request Dossier',
      subtitle: `Department: ${request.preferredDepartment} | Request Status: ${request.status}`,
      referenceCode: request.requestCode,
      generatedDate: new Date().toISOString().slice(0, 10),
      fullName: request.fullName,
      mobile: request.mobile,
      loginPin,
      email: request.email,
      address: request.address,
      emergencyContact: request.emergencyContact,
      department: request.preferredDepartment,
      experienceYears: request.experienceYears,
      skills: request.skills,
      statusLabel: request.status,
      verificationLabel: request.status,
      sourceLabel: 'SELF_REGISTRATION',
      rejectionReason: request.rejectionReason,
      requestedInfoMessage: request.informationRequest,
      documents: pdfDocs,
    });

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_REGISTRATION_PDF_DOWNLOADED',
      entityType: 'TechnicianRegistrationRequest',
      entityId: String(request._id),
      afterState: { requestCode: request.requestCode, documentCount: pdfDocs.length },
    });

    return pdfBinaryResponse(c, pdfBytes, `${request.requestCode}-registration.pdf`, true);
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
    const document = request?.documents?.[0];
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
    const request = await db.findOne<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: id },
    );
    if (!request) return fail(c, 404, 'Registration request not found', 'NotFoundException');
    if (request.status === TechnicianRegistrationStatus.APPROVED && request.technicianId) {
      const existingTech = await db.findOne<TechnicianRecord>(
        COLLECTIONS.TECHNICIANS,
        { _id: request.technicianId },
      );
      const loginPin =
        (await decryptPinSafe(existingTech?.pinEncrypted, c.env.KYC_ENCRYPTION_KEY)) ||
        (await decryptPinSafe(request.pinEncrypted, c.env.KYC_ENCRYPTION_KEY));
      return ok(c, {
        request: publicRegistrationRequest(request, { loginPin }),
        alreadyApproved: true,
        technicianId: String(request.technicianId),
        technicianCode: existingTech?.technicianCode,
        mobile: request.mobile,
        loginPin,
      });
    }
    if (
      request.status === TechnicianRegistrationStatus.APPROVED &&
      request.approvalAttemptStartedAt &&
      Date.now() - new Date(request.approvalAttemptStartedAt).getTime() < 10 * 60_000
    ) {
      return fail(c, 409, 'Registration approval is already in progress', 'ConflictException');
    }
    if (request.status === TechnicianRegistrationStatus.APPROVED) {
      const recovered = await db.findOneAndUpdate<RegistrationRequestRecord>(
        COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
        {
          _id: id,
          status: TechnicianRegistrationStatus.APPROVED,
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
    }
    if (
      request.status !== TechnicianRegistrationStatus.PENDING_APPROVAL &&
      request.status !== TechnicianRegistrationStatus.NEEDS_INFORMATION
    ) {
      return fail(c, 409, 'Registration request cannot be approved', 'ConflictException');
    }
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
      const existingTechnician = await db.findOne<TechnicianRecord>(
        COLLECTIONS.TECHNICIANS,
        { $or: [{ mobile: request.mobile }, { email: request.email }] },
      );
      if (!existingTechnician) {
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

    const requestedPin = await decryptPinSafe(request.pinEncrypted, c.env.KYC_ENCRYPTION_KEY);
    const resolvedPin = requestedPin || generateSixDigitPin();
    const resolvedPinEncrypted =
      requestedPin && request.pinEncrypted
        ? request.pinEncrypted
        : c.env.KYC_ENCRYPTION_KEY
          ? await encryptTextCompat(resolvedPin, c.env.KYC_ENCRYPTION_KEY)
          : undefined;

    let created: CreatedTechnicianAccount;
    try {
      created = await createTechnicianAccount(db, c.env, {
        firstName: request.firstName,
        lastName: request.lastName,
        fullName: request.fullName,
        mobile: request.mobile,
        email: request.email || '',
        pin: resolvedPin,
        pinEncrypted: resolvedPinEncrypted,
        address: request.address,
        emergencyContact: request.emergencyContact,
        department: request.preferredDepartment,
        designation: 'Technician',
        specializations: [BusinessDivision.LIFTS_ELEVATORS],
        experienceYears: request.experienceYears,
        skills: request.skills,
        source: 'REGISTRATION',
        registrationRequestId: String(id),
      });
    } catch (err) {
      if ((err instanceof Error && err.message === 'DUPLICATE_TECHNICIAN') || isDuplicateKeyError(err)) {
        const existing = await db.findOne<TechnicianRecord>(
          COLLECTIONS.TECHNICIANS,
          { $or: [{ mobile: request.mobile }, { email: request.email }] },
        );
        if (!existing) throw err;
        let existingPin = await decryptPinSafe(existing.pinEncrypted, c.env.KYC_ENCRYPTION_KEY);
        if (!existingPin) {
          existingPin = resolvedPin;
          const passwordHash = await hashPasswordPbkdf2(existingPin);
          await Promise.all([
            db.updateOne(
              COLLECTIONS.USERS,
              { _id: existing.userId },
              { $set: { passwordHash, status: UserStatus.ACTIVE, updatedAt: new Date() } },
            ),
            db.updateOne(
              COLLECTIONS.TECHNICIANS,
              { _id: existing._id },
              {
                $set: {
                  ...(resolvedPinEncrypted ? { pinEncrypted: resolvedPinEncrypted } : {}),
                  updatedAt: new Date(),
                },
              },
            ),
          ]);
        }
        created = {
          userId: existing.userId,
          technicianId: existing._id,
          technicianCode: existing.technicianCode,
          loginPin: existingPin,
        };
      } else {
        throw err;
      }
    }

    const updatedRequest = await db.findOneAndUpdate<RegistrationRequestRecord>(
      COLLECTIONS.TECHNICIAN_REGISTRATION_REQUESTS,
      { _id: id },
      {
        $set: {
          technicianId: created.technicianId,
          userId: created.userId,
          status: TechnicianRegistrationStatus.APPROVED,
          ...(resolvedPinEncrypted ? { pinEncrypted: resolvedPinEncrypted } : {}),
          updatedAt: new Date(),
        },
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
      request: publicRegistrationRequest(updatedRequest || request, {
        loginPin: created.loginPin,
      }),
      technicianId: String(created.technicianId),
      technicianCode: created.technicianCode,
      mobile: request.mobile,
      loginPin: created.loginPin,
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
        $unset: { activeRegistrationKey: '' },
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

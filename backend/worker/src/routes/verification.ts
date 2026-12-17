import {
  AddressDocumentType,
  IdentityDocumentType,
  NotificationType,
  UPLOAD_LIMITS,
  UserStatus,
  VerificationStatus,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { signShortLivedToken } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, getJwtAccessSecret, ok } from '../lib/http';
import { notifyUser } from '../lib/notifications';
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
import { requireAuth, requirePermissions } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

interface TechnicianDoc {
  _id: unknown;
  userId: unknown;
  technicianCode: string;
  firstName: string;
  lastName: string;
  mobile: string;
  verificationStatus: VerificationStatus;
  verificationRemarks?: string;
  isActive: boolean;
  profilePhotoStorageKey?: string;
  [key: string]: unknown;
}

interface VerificationDocRecord {
  _id: unknown;
  technicianId: unknown;
  documentCategory: 'IDENTITY_PROOF' | 'ADDRESS_PROOF';
  documentType: string;
  documentContainsAddress: boolean;
  maskedDocumentNumber?: string;
  storageBucket: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  reviewStatus: string;
  createdAt: Date | string;
  [key: string]: unknown;
}

const IDENTITY_DOC_SET = new Set<string>(Object.values(IdentityDocumentType));
const ADDRESS_DOC_SET = new Set<string>(Object.values(AddressDocumentType));

const decisionSchema = z.object({
  status: z.nativeEnum(VerificationStatus),
  remarks: z.string().trim().max(500).optional(),
});

function maskDocumentNumber(num?: string): string | undefined {
  if (!num) return undefined;
  const clean = num.replace(/\s+/g, '');
  if (clean.length <= 4) return 'XXXX';
  return `${'X'.repeat(clean.length - 4)}${clean.slice(-4)}`;
}

function identityUsuallyHasAddress(docType: string): boolean {
  return (
    docType === IdentityDocumentType.AADHAAR ||
    docType === IdentityDocumentType.VOTER_ID ||
    docType === IdentityDocumentType.DRIVING_LICENCE ||
    docType === IdentityDocumentType.PASSPORT
  );
}

export const verificationRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

verificationRoutes.get('/verification/my-status', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (!actor.technicianId) {
    return fail(c, 403, 'Technician account required', 'ForbiddenException');
  }
  const techOid = toObjectId(actor.technicianId);
  if (!techOid) {
    return fail(c, 404, 'Technician not found', 'NotFoundException');
  }

  const db = new WorkerDb(c.env);
  const tech = await db.findOne<TechnicianDoc>(COLLECTIONS.TECHNICIANS, {
    _id: techOid,
  });
  if (!tech) {
    return fail(c, 404, 'Technician not found', 'NotFoundException');
  }

  const docs = await db.find<VerificationDocRecord>(
    COLLECTIONS.VERIFICATION_DOCUMENTS,
    { technicianId: techOid },
    { sort: { createdAt: -1 } },
  );

  const hasIdentityProof = docs.some((d) => d.documentCategory === 'IDENTITY_PROOF');
  const hasAddressProof = docs.some(
    (d) =>
      d.documentCategory === 'ADDRESS_PROOF' ||
      (d.documentCategory === 'IDENTITY_PROOF' && Boolean(d.documentContainsAddress)),
  );

  return ok(c, {
    technicianCode: tech.technicianCode,
    verificationStatus: tech.verificationStatus,
    verificationRemarks: tech.verificationRemarks,
    isActive: tech.isActive,
    hasProfilePhoto: Boolean(tech.profilePhotoStorageKey),
    hasIdentityProof,
    hasAddressProof,
    documents: docs.map((d) => ({
      _id: String(d._id),
      documentCategory: d.documentCategory,
      documentType: d.documentType,
      documentContainsAddress: d.documentContainsAddress,
      maskedDocumentNumber: d.maskedDocumentNumber,
      reviewStatus: d.reviewStatus,
      createdAt: d.createdAt,
    })),
  });
});

verificationRoutes.post('/verification/profile-photo', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (!actor.technicianId) {
    return fail(c, 403, 'Technician account required', 'ForbiddenException');
  }
  const techOid = toObjectId(actor.technicianId);
  if (!techOid) return fail(c, 404, 'Technician not found', 'NotFoundException');

  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File)) {
    return fail(c, 400, 'Profile photo file is required', 'BadRequestException');
  }

  const db = new WorkerDb(c.env);
  const tech = await db.findOne<TechnicianDoc>(COLLECTIONS.TECHNICIANS, {
    _id: techOid,
  });
  if (!tech) return fail(c, 404, 'Technician not found', 'NotFoundException');

  const stored = await uploadFileToSupabase(c.env, file, {
    bucket: 'private',
    folder: `kyc/${tech.technicianCode}/profile`,
    allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
  });

  const previousProfileKey =
    typeof (tech as unknown as { profilePhotoStorageKey?: string }).profilePhotoStorageKey ===
    'string'
      ? (tech as unknown as { profilePhotoStorageKey?: string }).profilePhotoStorageKey
      : undefined;

  try {
    await db.updateOne(
      COLLECTIONS.TECHNICIANS,
      { _id: techOid },
      { $set: { profilePhotoStorageKey: stored.storageKey, updatedAt: new Date() } },
    );
  } catch (err) {
    await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
    throw err;
  }

  if (previousProfileKey && previousProfileKey !== stored.storageKey) {
    await deleteFromSupabase(c.env, 'private', previousProfileKey).catch(() => undefined);
  }

  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: 'KYC_PROFILE_PHOTO_UPLOADED',
    entityType: 'Technician',
    entityId: String(techOid),
    afterState: { technicianCode: tech.technicianCode, storageKey: stored.storageKey },
  });

  return ok(c, { uploaded: true, storageKey: stored.storageKey }, 201);
});

verificationRoutes.get('/verification/profile-photo/:technicianId', requireAuth, async (c) => {
  const actor = c.get('user')!;
  const targetTechId = c.req.param('technicianId');
  const techOid = toObjectId(targetTechId);
  if (!techOid) {
    return fail(c, 404, 'Technician not found', 'NotFoundException');
  }
  const canReadTechnicians =
    actor.permissions.includes('*') ||
    actor.permissions.includes('technicians.read') ||
    actor.permissions.includes('technicians.verify');
  const isOwner = Boolean(actor.technicianId && String(actor.technicianId) === String(techOid));
  if (!canReadTechnicians && !isOwner) {
    return fail(c, 403, 'Not authorized to view this technician profile photo', 'ForbiddenException');
  }

  const db = new WorkerDb(c.env);
  const tech = await db.findOne<{ profilePhotoStorageKey?: string }>(
    COLLECTIONS.TECHNICIANS,
    { _id: techOid },
  );
  if (!tech?.profilePhotoStorageKey) {
    return fail(c, 404, 'Profile photo not found', 'NotFoundException');
  }

  const obj = await downloadFromSupabase(c.env, 'private', tech.profilePhotoStorageKey);
  if (!obj) return fail(c, 404, 'Profile photo file missing', 'NotFoundException');
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.contentType || 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

verificationRoutes.post('/verification/documents', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (!actor.technicianId) {
    return fail(c, 403, 'Technician account required', 'ForbiddenException');
  }
  const techOid = toObjectId(actor.technicianId);
  if (!techOid) return fail(c, 404, 'Technician not found', 'NotFoundException');

  const form = await c.req.parseBody();
  const file = form.file;
  const documentCategory =
    form.documentCategory === 'IDENTITY_PROOF' || form.documentCategory === 'ADDRESS_PROOF'
      ? form.documentCategory
      : null;
  const documentType = typeof form.documentType === 'string' ? form.documentType.trim() : '';

  if (
    !(file instanceof File) ||
    !documentCategory ||
    (!IDENTITY_DOC_SET.has(documentType) && !ADDRESS_DOC_SET.has(documentType))
  ) {
    return fail(
      c,
      400,
      'Valid documentCategory, documentType, and file are required',
      'BadRequestException',
    );
  }

  const db = new WorkerDb(c.env);
  const tech = await db.findOne<TechnicianDoc>(COLLECTIONS.TECHNICIANS, {
    _id: techOid,
  });
  if (!tech) return fail(c, 404, 'Technician not found', 'NotFoundException');

  const stored = await uploadFileToSupabase(c.env, file, {
    bucket: 'private',
    folder: `kyc/${tech.technicianCode}`,
    allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
  });

  const containsAddress =
    documentCategory === 'ADDRESS_PROOF'
      ? true
      : documentType === IdentityDocumentType.PAN
        ? false
        : form.documentContainsAddress === 'true' ||
          identityUsuallyHasAddress(documentType);

  const documentNumber =
    typeof form.documentNumber === 'string' ? form.documentNumber.trim() : undefined;
  const maskedDocumentNumber = maskDocumentNumber(documentNumber);
  const now = new Date();

  const docRecord = {
    technicianId: techOid,
    documentCategory,
    documentType,
    documentContainsAddress: containsAddress,
    ...(maskedDocumentNumber ? { maskedDocumentNumber } : {}),
    storageBucket: stored.bucket,
    storageKey: stored.storageKey,
    mimeType: stored.mimeType,
    sizeBytes: stored.sizeBytes,
    sha256Checksum: stored.sha256Checksum,
    reviewStatus: 'PENDING',
    createdAt: now,
    updatedAt: now,
  };

  let inserted;
  try {
    inserted = await db.insertOne(COLLECTIONS.VERIFICATION_DOCUMENTS, docRecord);
  } catch (err) {
    await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
    throw err;
  }

  if (
    tech.verificationStatus === VerificationStatus.RESUBMIT_REQUIRED ||
    tech.verificationStatus === VerificationStatus.REJECTED
  ) {
    await db.updateOne(
      COLLECTIONS.TECHNICIANS,
      { _id: techOid },
      { $set: { verificationStatus: VerificationStatus.PENDING, updatedAt: now } },
    );
  }

  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: 'KYC_DOCUMENT_UPLOADED',
    entityType: 'VerificationDocument',
    entityId: String(inserted.insertedId),
    afterState: {
      technicianCode: tech.technicianCode,
      documentCategory,
      documentType,
      documentContainsAddress: containsAddress,
    },
  });

  return ok(
    c,
    {
      id: String(inserted.insertedId),
      documentCategory,
      documentType,
      documentContainsAddress: containsAddress,
      maskedDocumentNumber,
      reviewStatus: 'PENDING',
    },
    201,
  );
});

verificationRoutes.get(
  '/verification/pending',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 20,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'technicianCode', 'firstName', 'verificationStatus'],
    });

    const explicitStatus = c.req.query('verificationStatus')?.trim();
    const filter: Record<string, unknown> = {
      verificationStatus: explicitStatus || {
        $in: [
          VerificationStatus.PENDING,
          VerificationStatus.UNDER_REVIEW,
          VerificationStatus.RESUBMIT_REQUIRED,
        ],
      },
    };
    applySearchFilter(filter, searchRegex, [
      'technicianCode',
      'firstName',
      'lastName',
      'fullName',
      'mobile',
      'email',
    ]);

    const db = new WorkerDb(c.env);
    const [techs, total] = await Promise.all([
      db.find<TechnicianDoc>(COLLECTIONS.TECHNICIANS, filter, { sort, skip, limit }),
      db.count(COLLECTIONS.TECHNICIANS, filter),
    ]);

    const techIds = techs.map((t) => t._id);
    const docs =
      techIds.length > 0
        ? await db.find<VerificationDocRecord>(COLLECTIONS.VERIFICATION_DOCUMENTS, {
            technicianId: { $in: techIds },
          })
        : [];

    const docsByTech = new Map<string, Record<string, unknown>[]>();
    for (const d of docs) {
      const key = String(d.technicianId);
      const list = docsByTech.get(key) || [];
      list.push({
        _id: String(d._id),
        documentCategory: d.documentCategory,
        documentType: d.documentType,
        documentContainsAddress: d.documentContainsAddress,
        maskedDocumentNumber: d.maskedDocumentNumber,
        reviewStatus: d.reviewStatus,
        createdAt: d.createdAt,
      });
      docsByTech.set(key, list);
    }

    return paginatedOk(c, techs, total, page, limit, (tech) => ({
      ...serializeDoc(tech),
      documents: docsByTech.get(String(tech._id)) || [],
    }));
  },
);

verificationRoutes.get(
  '/verification/documents/:docId/signed-url',
  requireAuth,
  async (c) => {
    const actor = c.get('user')!;
    const docId = c.req.param('docId');
    const oid = toObjectId(docId);
    if (!oid) {
      return fail(c, 404, 'Verification document not found', 'NotFoundException');
    }

    const db = new WorkerDb(c.env);
    const doc = await db.findOne<VerificationDocRecord>(
      COLLECTIONS.VERIFICATION_DOCUMENTS,
      { _id: oid },
    );
    if (!doc) {
      return fail(c, 404, 'Verification document not found', 'NotFoundException');
    }

    const canVerify =
      actor.permissions.includes('*') || actor.permissions.includes('technicians.verify');
    const isOwner = Boolean(
      actor.technicianId && String(doc.technicianId) === String(actor.technicianId),
    );
    if (!canVerify && !isOwner) {
      return fail(
        c,
        403,
        'You are not authorized to access another technician’s KYC document.',
        'ForbiddenException',
      );
    }

    const ttlSeconds = 90;
    const token = await signShortLivedToken(
      {
        bucket: doc.storageBucket || 'private',
        storageKey: doc.storageKey,
        mimeType: doc.mimeType,
      },
      getJwtAccessSecret(c.env),
      ttlSeconds,
    );

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'KYC_DOCUMENT_ACCESSED',
      entityType: 'VerificationDocument',
      entityId: String(doc._id),
      afterState: {
        technicianId: String(doc.technicianId),
        documentType: doc.documentType,
      },
    });

    return ok(c, {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: ttlSeconds,
    });
  },
);

verificationRoutes.post(
  '/verification/:technicianId/decision',
  requireAuth,
  requirePermissions('technicians.verify'),
  async (c) => {
    const technicianId = c.req.param('technicianId');
    const techOid = toObjectId(technicianId);
    if (!techOid) {
      return fail(c, 404, 'Technician not found', 'NotFoundException');
    }

    const parsed = decisionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return fail(c, 400, 'Valid verification status is required', 'BadRequestException');
    }
    const dto = parsed.data;

    const db = new WorkerDb(c.env);
    const tech = await db.findOne<TechnicianDoc>(COLLECTIONS.TECHNICIANS, {
      _id: techOid,
    });
    if (!tech) {
      return fail(c, 404, 'Technician not found', 'NotFoundException');
    }

    const actor = c.get('user')!;
    const now = new Date();
    const isVerified = dto.status === VerificationStatus.VERIFIED;

    const updated = await db.findOneAndUpdate<TechnicianDoc>(
      COLLECTIONS.TECHNICIANS,
      { _id: techOid },
      {
        $set: {
          verificationStatus: dto.status,
          ...(dto.remarks !== undefined ? { verificationRemarks: dto.remarks } : {}),
          verifiedBy: toObjectId(actor.userId),
          verifiedAt: now,
          isActive: isVerified,
          updatedAt: now,
        },
      },
    );

    const nextUserStatus = isVerified
      ? UserStatus.ACTIVE
      : dto.status === VerificationStatus.REJECTED
        ? UserStatus.INACTIVE
        : UserStatus.PENDING_VERIFICATION;

    await db.updateOne(
      COLLECTIONS.USERS,
      { _id: tech.userId },
      { $set: { status: nextUserStatus, updatedAt: now } },
    );

    await db.updateMany(
      COLLECTIONS.VERIFICATION_DOCUMENTS,
      { technicianId: techOid },
      { $set: { reviewStatus: isVerified ? 'APPROVED' : dto.status, updatedAt: now } },
    );

    await notifyUser(db, {
      recipientUserId: tech.userId,
      type: NotificationType.VERIFICATION_STATUS,
      title: `Verification ${dto.status.replace(/_/g, ' ')}`,
      message: dto.remarks || `Your KYC status is now ${dto.status}.`,
      entityType: 'Technician',
      entityId: String(techOid),
    });

    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'TECHNICIAN_VERIFICATION_DECIDED',
      entityType: 'Technician',
      entityId: String(techOid),
      beforeState: {
        verificationStatus: tech.verificationStatus,
        isActive: tech.isActive,
      },
      afterState: {
        verificationStatus: dto.status,
        isActive: isVerified,
        remarks: dto.remarks,
      },
    });

    return ok(c, serializeDoc((updated || tech) as Record<string, unknown>), 201);
  },
);

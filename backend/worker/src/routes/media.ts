import { LCW_ID_PREFIXES, MediaFolder, UPLOAD_LIMITS } from '@lcw/shared';
import { Hono } from 'hono';
import { recordAuditLog } from '../lib/audit';
import {
  deleteFromSupabase,
  downloadFromSupabase,
  isPrivateBucketName,
  sanitizeStorageKey,
  uploadFileToSupabase,
} from '../lib/supabase-storage';
import { signShortLivedToken, verifyShortLivedToken } from '../lib/crypto';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, getJwtAccessSecret, ok } from '../lib/http';
import {
  applySearchFilter,
  paginatedOk,
  parseWorkerPagination,
} from '../lib/pagination';
import {
  rateLimit,
  requireAuth,
  requirePermissions,
  requireVerifiedTechnician,
} from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

export const mediaRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

mediaRoutes.post(
  '/public/uploads/enquiry-image',
  rateLimit('public-enquiry-upload', 10, 60_000),
  async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'Image file is required', 'BadRequestException');
    }

    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: 'enquiries',
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
    });

    return ok(c, stored, 201);
  },
);

mediaRoutes.get('/public/media/:id/file', async (c) => {
  const id = c.req.param('id');
  const oid = toObjectId(id);
  if (!oid) return fail(c, 404, 'Media asset not found', 'NotFoundException');

  const db = new WorkerDb(c.env);
  const asset = await db.findOne<{
    bucket?: string;
    storageKey: string;
    mimeType: string;
  }>(COLLECTIONS.MEDIA_ASSETS, { _id: oid });
  if (!asset) return fail(c, 404, 'Media asset not found', 'NotFoundException');

  const bucketName = asset.bucket || 'lcw-public-media';
  if (isPrivateBucketName(c.env, bucketName)) {
    return fail(c, 404, 'Media asset not public', 'NotFoundException');
  }

  const object = await downloadFromSupabase(c.env, bucketName, asset.storageKey);
  if (!object) {
    return fail(c, 404, 'Stored file not found in storage', 'NotFoundException');
  }

  const headers = new Headers();
  headers.set('Content-Type', asset.mimeType || object.contentType || 'application/octet-stream');
  headers.set('Cache-Control', 'public, max-age=3600');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(object.body, { status: 200, headers });
});

mediaRoutes.get(
  '/media',
  requireAuth,
  requirePermissions('media.read'),
  async (c) => {
    const folder = c.req.query('folder');
    const mimeGroup = c.req.query('mimeGroup');
    const { page, limit, skip, sort, searchRegex } = parseWorkerPagination(c, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'updatedAt', 'title', 'mediaCode', 'fileSizeBytes'],
    });

    const filter: Record<string, unknown> = {};
    if (folder) filter.folder = folder;
    if (mimeGroup === 'image') filter.mimeType = { $regex: '^image/' };
    else if (mimeGroup === 'video') filter.mimeType = { $regex: '^video/' };
    else if (mimeGroup === 'pdf') filter.mimeType = 'application/pdf';

    applySearchFilter(filter, searchRegex, ['title', 'mediaCode', 'altText', 'tags']);

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.MEDIA_ASSETS, filter, {
        sort,
        skip,
        limit,
      }),
      db.count(COLLECTIONS.MEDIA_ASSETS, filter),
    ]);

    return paginatedOk(c, items, total, page, limit, (item) => ({
      ...serializeDoc(item),
      publicUrl: `/api/v1/public/media/${String(item._id)}/file`,
    }));
  },
);

mediaRoutes.post(
  '/media/upload',
  requireAuth,
  requirePermissions('media.write'),
  async (c) => {
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'File upload is required', 'BadRequestException');
    }

    const actor = c.get('user')!;
    const rawFolder = typeof form.folder === 'string' ? form.folder : MediaFolder.GENERAL;
    const folder = Object.values(MediaFolder).includes(rawFolder as MediaFolder)
      ? (rawFolder as MediaFolder)
      : MediaFolder.GENERAL;
    const rejectDuplicate = form.rejectDuplicate === 'true';

    const folderSlug = folder.toLowerCase().replace(/_/g, '-');
    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'public',
      folder: `cms/${folderSlug}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_CMS_MEDIA_MIME_TYPES,
    });

    const db = new WorkerDb(c.env);
    let inserted;
    let existingDuplicate: { mediaCode: string; title: string } | null = null;
    try {
      existingDuplicate = await db.findOne<{
        mediaCode: string;
        title: string;
      }>(COLLECTIONS.MEDIA_ASSETS, { sha256Checksum: stored.sha256Checksum });

      if (existingDuplicate && rejectDuplicate) {
        await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
        return fail(
          c,
          409,
          `Duplicate media detected matching ${existingDuplicate.mediaCode} (${existingDuplicate.title})`,
          'ConflictException',
        );
      }

      const mediaCode = await db.nextCode('MED', LCW_ID_PREFIXES.MEDIA);
      let focalPoint: { x: number; y: number } | undefined;
      if (typeof form.focalPoint === 'string' && form.focalPoint.trim()) {
        try {
          focalPoint = JSON.parse(form.focalPoint) as { x: number; y: number };
        } catch {
          focalPoint = undefined;
        }
      }

      const rawTags = typeof form.tags === 'string' ? form.tags : '';
      const tags = rawTags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const now = new Date();
      const assetDoc = {
        mediaCode,
        folder,
        title: (typeof form.title === 'string' && form.title.trim()) || file.name || mediaCode,
        originalName: file.name || mediaCode,
        altText: typeof form.altText === 'string' ? form.altText.trim() : '',
        caption: typeof form.caption === 'string' ? form.caption.trim() : '',
        credit: typeof form.credit === 'string' ? form.credit.trim() : '',
        cropPreset: typeof form.cropPreset === 'string' ? form.cropPreset.trim() : undefined,
        focalPoint,
        tags,
        bucket: stored.bucket,
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        width: typeof form.width === 'string' && form.width ? Number(form.width) : undefined,
        height: typeof form.height === 'string' && form.height ? Number(form.height) : undefined,
        durationSeconds:
          typeof form.durationSeconds === 'string' && form.durationSeconds
            ? Number(form.durationSeconds)
            : undefined,
        uploadedBy: toObjectId(actor.userId),
        createdAt: now,
        updatedAt: now,
      };

      inserted = await db.insertOne(COLLECTIONS.MEDIA_ASSETS, assetDoc);
      await recordAuditLog(db, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'MEDIA_ASSET_UPLOADED',
        entityType: 'MediaAsset',
        entityId: String(inserted.insertedId),
        afterState: {
          mediaCode,
          folder,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
        },
      });

      return ok(
        c,
        {
          asset: serializeDoc({ _id: inserted.insertedId, ...assetDoc }),
          publicUrl: `/api/v1/public/media/${String(inserted.insertedId)}/file`,
          directPublicUrl: stored.publicUrl,
          duplicateDetected: existingDuplicate
            ? {
                mediaCode: existingDuplicate.mediaCode,
                title: existingDuplicate.title,
              }
            : null,
        },
        201,
      );
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }
  },
);

mediaRoutes.patch(
  '/media/:id',
  requireAuth,
  requirePermissions('media.write'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 400, 'Invalid media asset ID');

    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    for (const key of ['title', 'altText', 'caption', 'credit', 'cropPreset', 'folder']) {
      if (typeof body[key] === 'string') {
        $set[key] = (body[key] as string).trim();
      }
    }
    if (body.focalPoint && typeof body.focalPoint === 'object') {
      $set.focalPoint = body.focalPoint;
    }
    if (Array.isArray(body.tags)) {
      $set.tags = body.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
    }

    const db = new WorkerDb(c.env);
    const updated = await db.findOneAndUpdate(
      COLLECTIONS.MEDIA_ASSETS,
      { _id: oid },
      { $set },
    );
    if (!updated) return fail(c, 404, 'Media asset not found');

    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MEDIA_ASSET_UPDATED',
      entityType: 'MediaAsset',
      entityId: id,
    });

    return ok(c, serializeDoc(updated));
  },
);

mediaRoutes.delete(
  '/media/:id',
  requireAuth,
  requirePermissions('media.delete'),
  async (c) => {
    const id = c.req.param('id');
    const oid = toObjectId(id);
    if (!oid) return fail(c, 400, 'Invalid media asset ID');

    const db = new WorkerDb(c.env);
    const asset = await db.findOne<{
      bucket?: string;
      storageKey: string;
      mediaCode?: string;
    }>(COLLECTIONS.MEDIA_ASSETS, { _id: oid });
    if (!asset) return fail(c, 404, 'Media asset not found');

    const bucketName = asset.bucket || 'lcw-public-media';
    if (isPrivateBucketName(c.env, bucketName)) {
      return fail(c, 404, 'Media asset not found', 'NotFoundException');
    }
    await deleteFromSupabase(c.env, bucketName, asset.storageKey);

    await db.deleteOne(COLLECTIONS.MEDIA_ASSETS, { _id: oid });
    const actor = c.get('user')!;
    await recordAuditLog(db, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MEDIA_ASSET_DELETED',
      entityType: 'MediaAsset',
      entityId: id,
      afterState: { mediaCode: asset.mediaCode },
    });

    return ok(c, { deleted: true, id });
  },
);

mediaRoutes.post(
  '/mobile/uploads/media',
  requireAuth,
  requireVerifiedTechnician(),
  async (c) => {
    const body = await c.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) {
      return fail(c, 400, 'Media file is required', 'BadRequestException');
    }

    const actor = c.get('user')!;
    const stored = await uploadFileToSupabase(c.env, file, {
      bucket: 'private',
      folder: `mobile/${actor.technicianCode || actor.technicianId}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
    });

    const db = new WorkerDb(c.env);
    try {
      await recordAuditLog(db, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'MOBILE_MEDIA_UPLOADED',
        entityType: 'MediaUpload',
        entityId: stored.storageKey,
        afterState: {
          bucket: stored.bucket,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
        },
      });
    } catch (err) {
      await deleteFromSupabase(c.env, stored.bucket, stored.storageKey).catch(() => undefined);
      throw err;
    }

    return ok(c, stored, 201);
  },
);

mediaRoutes.get('/mobile/uploads/signed-url', requireAuth, async (c) => {
  const actor = c.get('user')!;
  const rawKey = c.req.query('storageKey') || '';
  const storageKey = sanitizeStorageKey(rawKey);
  if (!storageKey.startsWith('mobile/')) {
    return fail(c, 400, 'Invalid mobile media storageKey', 'BadRequestException');
  }

  const canReadAllJobs =
    actor.permissions.includes('*') || actor.permissions.includes('jobs.read');
  const ownByCode =
    actor.technicianCode && storageKey.startsWith(`mobile/${actor.technicianCode}/`);
  const ownById =
    actor.technicianId && storageKey.startsWith(`mobile/${actor.technicianId}/`);

  if (!canReadAllJobs && !ownByCode && !ownById) {
    return fail(
      c,
      403,
      'You are not authorized to access another technician’s field media.',
      'ForbiddenException',
    );
  }

  const mimeType =
    storageKey.endsWith('.pdf')
      ? 'application/pdf'
      : storageKey.endsWith('.png')
        ? 'image/png'
        : storageKey.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';

  const token = await signShortLivedToken(
    { bucket: 'private', storageKey, mimeType },
    getJwtAccessSecret(c.env),
    90,
  );
  return ok(c, {
    signedPath: `/api/v1/uploads/signed/${token}`,
    expiresInSeconds: 90,
  });
});

mediaRoutes.get('/uploads/signed/:token', async (c) => {
  const token = c.req.param('token');
  const payload = await verifyShortLivedToken<{
    bucket?: string;
    storageKey?: string;
    mimeType?: string;
  }>(token, getJwtAccessSecret(c.env));

  if (!payload?.bucket || !payload?.storageKey) {
    return fail(c, 401, 'Signed URL expired or invalid', 'UnauthorizedException');
  }

  const object = await downloadFromSupabase(c.env, payload.bucket, payload.storageKey);
  if (!object) {
    return fail(c, 404, 'File not found in storage', 'NotFoundException');
  }

  const headers = new Headers();
  headers.set('Content-Type', payload.mimeType || object.contentType || 'application/octet-stream');
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Content-Disposition', 'inline');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(object.body, { status: 200, headers });
});

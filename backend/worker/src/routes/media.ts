import { LCW_ID_PREFIXES, MediaFolder, UPLOAD_LIMITS } from '@lcw/shared';
import { Hono } from 'hono';
import { recordAuditLog } from '../lib/audit';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import { resolveR2Bucket, storeFileInR2 } from '../lib/r2-storage';
import { rateLimit, requireAuth, requirePermissions } from '../middleware/auth';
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

    const stored = await storeFileInR2(c.env, file, {
      bucket: 'lcw-public-website',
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

  const bucketName = asset.bucket || 'lcw-public-website';
  if (bucketName !== 'lcw-public-website') {
    return fail(c, 404, 'Media asset not public', 'NotFoundException');
  }

  const bucket = resolveR2Bucket(c.env, bucketName);
  const object = await bucket.get(asset.storageKey);
  if (!object) {
    return fail(c, 404, 'Stored file not found in R2', 'NotFoundException');
  }

  const headers = new Headers();
  headers.set('Content-Type', asset.mimeType || 'application/octet-stream');
  headers.set('Cache-Control', 'public, max-age=3600');
  return new Response(object.body, { status: 200, headers });
});

mediaRoutes.get(
  '/media',
  requireAuth,
  requirePermissions('media.read'),
  async (c) => {
    const folder = c.req.query('folder');
    const mimeGroup = c.req.query('mimeGroup');
    const search = c.req.query('search')?.trim();
    const page = Math.max(1, Number(c.req.query('page') || 1));
    const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 36)));

    const filter: Record<string, unknown> = {};
    if (folder) filter.folder = folder;
    if (mimeGroup === 'image') filter.mimeType = { $regex: '^image/' };
    else if (mimeGroup === 'video') filter.mimeType = { $regex: '^video/' };
    else if (mimeGroup === 'pdf') filter.mimeType = 'application/pdf';

    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { mediaCode: { $regex: search, $options: 'i' } },
        { altText: { $regex: search, $options: 'i' } },
        { tags: { $regex: search, $options: 'i' } },
      ];
    }

    const db = new WorkerDb(c.env);
    const [items, total] = await Promise.all([
      db.find<Record<string, unknown>>(COLLECTIONS.MEDIA_ASSETS, filter, {
        sort: { createdAt: -1 },
        skip: (page - 1) * limit,
        limit,
      }),
      db.count(COLLECTIONS.MEDIA_ASSETS, filter),
    ]);

    return ok(c, {
      items: items.map((item) => ({
        ...serializeDoc(item),
        publicUrl: `/api/v1/public/media/${String(item._id)}/file`,
      })),
      total,
      page,
      limit,
    });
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
    const stored = await storeFileInR2(c.env, file, {
      bucket: 'lcw-public-website',
      folder: `cms/${folderSlug}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_CMS_MEDIA_MIME_TYPES,
    });

    const db = new WorkerDb(c.env);
    const existingDuplicate = await db.findOne<{
      mediaCode: string;
      title: string;
    }>(COLLECTIONS.MEDIA_ASSETS, { sha256Checksum: stored.sha256Checksum });

    if (existingDuplicate && rejectDuplicate) {
      const bucket = resolveR2Bucket(c.env, stored.bucket);
      await bucket.delete(stored.storageKey);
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

    const inserted = await db.insertOne(COLLECTIONS.MEDIA_ASSETS, assetDoc);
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
        duplicateDetected: existingDuplicate
          ? {
              mediaCode: existingDuplicate.mediaCode,
              title: existingDuplicate.title,
            }
          : null,
      },
      201,
    );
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

    const bucketName = asset.bucket || 'lcw-public-website';
    if (bucketName === 'lcw-private-kyc') {
      return fail(c, 404, 'Media asset not found', 'NotFoundException');
    }
    const bucket = resolveR2Bucket(c.env, bucketName);
    await bucket.delete(asset.storageKey);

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

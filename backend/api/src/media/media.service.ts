import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  LCW_ID_PREFIXES,
  MediaFolder,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import * as crypto from 'crypto';
import { Connection, FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { CounterService } from '../database/counter.service';
import { StorageBucket, UploadsService } from '../uploads/uploads.service';
import { MediaAsset, MediaAssetDocument } from './media-asset.schema';

@Injectable()
export class MediaService {
  constructor(
    @InjectModel(MediaAsset.name)
    private readonly mediaModel: Model<MediaAssetDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly uploadsService: UploadsService,
    private readonly counterService: CounterService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async uploadAsset(
    file: Express.Multer.File,
    dto: {
      folder?: MediaFolder;
      title?: string;
      altText?: string;
      caption?: string;
      credit?: string;
      cropPreset?: string;
      focalPoint?: { x: number; y: number };
      tags?: string[];
      width?: number;
      height?: number;
      durationSeconds?: number;
      rejectDuplicate?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('File upload is required');
    }

    const folder = dto.folder || MediaFolder.GENERAL;
    const sha256 = crypto
      .createHash('sha256')
      .update(file.buffer)
      .digest('hex');

    const existingDuplicate = await this.mediaModel
      .findOne({ sha256Checksum: sha256 })
      .select('mediaCode title storageKey')
      .lean();

    if (existingDuplicate && dto.rejectDuplicate) {
      throw new ConflictException(
        `Duplicate media detected matching ${existingDuplicate.mediaCode} (${existingDuplicate.title})`,
      );
    }

    const folderSlug = folder.toLowerCase().replace(/_/g, '-');
    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-public-website',
      folder: `cms/${folderSlug}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_CMS_MEDIA_MIME_TYPES,
      encrypt: false,
    });

    const mediaCode = await this.counterService.nextCode(
      'MED',
      LCW_ID_PREFIXES.MEDIA,
    );

    let created;
    try {
      created = await this.mediaModel.create({
        mediaCode,
        folder,
        title: (dto.title || file.originalname || mediaCode).trim(),
        originalName: file.originalname || mediaCode,
        altText: (dto.altText || '').trim(),
        caption: (dto.caption || '').trim(),
        credit: (dto.credit || '').trim(),
        cropPreset: dto.cropPreset?.trim(),
        focalPoint: dto.focalPoint,
        tags: (dto.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean),
        bucket: stored.bucket,
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        width: dto.width,
        height: dto.height,
        durationSeconds: dto.durationSeconds,
        uploadedBy: new Types.ObjectId(actor.userId),
      });
    } catch (err) {
      await this.uploadsService.deleteFile(stored.bucket, stored.storageKey);
      throw err;
    }

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MEDIA_ASSET_UPLOADED',
      entityType: 'MediaAsset',
      entityId: created._id.toString(),
      afterState: {
        mediaCode,
        folder,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
      },
    });

    return {
      asset: created.toObject(),
      publicUrl: `/api/v1/public/media/${created._id.toString()}/file`,
      duplicateDetected: existingDuplicate
        ? {
            mediaCode: existingDuplicate.mediaCode,
            title: existingDuplicate.title,
          }
        : null,
    };
  }

  async listAssets(query: {
    folder?: MediaFolder;
    mimeGroup?: 'image' | 'video' | 'pdf';
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<{
    items: Array<Record<string, unknown>>;
    total: number;
    page: number;
    limit: number;
  }> {
    const filter: FilterQuery<MediaAssetDocument> = {};
    if (query.folder) filter.folder = query.folder;
    if (query.mimeGroup === 'image') {
      filter.mimeType = { $regex: /^image\// };
    } else if (query.mimeGroup === 'video') {
      filter.mimeType = { $regex: /^video\// };
    } else if (query.mimeGroup === 'pdf') {
      filter.mimeType = 'application/pdf';
    }
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { title: rx },
        { originalName: rx },
        { altText: rx },
        { tags: rx },
        { mediaCode: rx },
      ];
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 24));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.mediaModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('uploadedBy', 'fullName')
        .lean(),
      this.mediaModel.countDocuments(filter),
    ]);

    return {
      items: items.map((item) => ({
        ...(item as unknown as Record<string, unknown>),
        publicUrl: `/api/v1/public/media/${item._id.toString()}/file`,
      })),
      total,
      page,
      limit,
    };
  }

  async updateAsset(
    id: string,
    dto: {
      title?: string;
      altText?: string;
      caption?: string;
      credit?: string;
      cropPreset?: string;
      focalPoint?: { x: number; y: number };
      folder?: MediaFolder;
      tags?: string[];
    },
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Media asset not found');
    }
    const existing = await this.mediaModel.findById(id);
    if (!existing) {
      throw new NotFoundException('Media asset not found');
    }
    if (dto.title !== undefined) existing.title = dto.title.trim();
    if (dto.altText !== undefined) existing.altText = dto.altText.trim();
    if (dto.caption !== undefined) existing.caption = dto.caption.trim();
    if (dto.credit !== undefined) existing.credit = dto.credit.trim();
    if (dto.cropPreset !== undefined) existing.cropPreset = dto.cropPreset.trim();
    if (dto.focalPoint !== undefined) existing.focalPoint = dto.focalPoint;
    if (dto.folder !== undefined) existing.folder = dto.folder;
    if (dto.tags !== undefined) {
      existing.tags = dto.tags.map((t) => t.trim().toLowerCase()).filter(Boolean);
    }
    await existing.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MEDIA_ASSET_UPDATED',
      entityType: 'MediaAsset',
      entityId: id,
      afterState: { title: existing.title, folder: existing.folder },
    });

    return {
      ...existing.toObject(),
      publicUrl: `/api/v1/public/media/${existing._id.toString()}/file`,
    };
  }

  async deleteAsset(
    id: string,
    actor: AuthenticatedUser,
    referenceChecker?: (assetId: string) => Promise<string | null>,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Media asset not found');
    }
    const existing = await this.mediaModel.findById(id);
    if (!existing) {
      throw new NotFoundException('Media asset not found');
    }

    if (referenceChecker) {
      const refReason = await referenceChecker(id);
      if (refReason) {
        throw new ConflictException(
          `Cannot delete media asset while referenced by ${refReason}`,
        );
      }
    } else if (this.connection.db) {
      const oid = new Types.ObjectId(id);
      const urlFragment = `/public/media/${id}/file`;
      const [inPortfolio, inTestimonial, inBlog, inAuthor] = await Promise.all([
        this.connection.db.collection('portfolio_projects').findOne({
          $or: [
            { coverImageId: oid },
            { coverImageUrl: { $regex: urlFragment } },
            { 'galleryItems.mediaId': oid },
            { 'videoItems.mediaId': oid },
          ],
        }),
        this.connection.db.collection('testimonials').findOne({
          $or: [{ videoMediaId: oid }, { thumbnailMediaId: oid }],
        }),
        this.connection.db.collection('blog_posts').findOne({
          $or: [{ coverMediaId: oid }, { inlineMediaIds: oid }],
        }),
        this.connection.db.collection('blog_authors').findOne({ avatarMediaId: oid }),
      ]);
      if (inPortfolio) {
        throw new ConflictException('Cannot delete media asset referenced by Portfolio');
      }
      if (inTestimonial) {
        throw new ConflictException('Cannot delete media asset referenced by Testimonial');
      }
      if (inBlog) {
        throw new ConflictException('Cannot delete media asset referenced by Blog');
      }
      if (inAuthor) {
        throw new ConflictException('Cannot delete media asset referenced by Blog Author');
      }
    }

    if (this.uploadsService.isPrivateBucket(existing.bucket)) {
      throw new NotFoundException('Media asset not found');
    }
    await this.uploadsService.deleteFile(
      existing.bucket as StorageBucket,
      existing.storageKey,
    );
    await existing.deleteOne();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MEDIA_ASSET_DELETED',
      entityType: 'MediaAsset',
      entityId: id,
      beforeState: { mediaCode: existing.mediaCode, title: existing.title },
    });

    return { deleted: true, id };
  }

  async getPublicFile(id: string): Promise<{ buffer: Buffer; mimeType: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Media asset not found');
    }
    const asset = await this.mediaModel.findById(id).lean();
    if (!asset) {
      throw new NotFoundException('Media asset not found');
    }
    if (this.uploadsService.isPrivateBucket(asset.bucket)) {
      throw new NotFoundException('Media asset not public');
    }
    const buffer = await this.uploadsService.readFileBuffer(
      asset.bucket as StorageBucket,
      asset.storageKey,
      false,
    );
    return { buffer, mimeType: asset.mimeType };
  }
}

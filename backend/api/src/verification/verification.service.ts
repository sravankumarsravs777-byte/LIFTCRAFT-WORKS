import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  IdentityDocumentType,
  identityDocUsuallyHasAddress,
  maskDocumentNumber,
  NotificationType,
  UPLOAD_LIMITS,
  UserRole,
  UserStatus,
  VerificationStatus,
} from '@lcw/shared';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { EncryptionService } from '../common/crypto/encryption.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';
import { StorageBucket, UploadsService } from '../uploads/uploads.service';
import { User, UserDocument } from '../users/schemas/user.schema';
import {
  VerificationDocument,
  VerificationDocumentDoc,
} from './verification-document.schema';

@Injectable()
export class VerificationService implements OnModuleInit, OnModuleDestroy {
  private retentionTimer?: NodeJS.Timeout;

  constructor(
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    @InjectModel(VerificationDocument.name)
    private readonly docModel: Model<VerificationDocumentDoc>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly uploadsService: UploadsService,
    private readonly encryptionService: EncryptionService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit() {
    // Run every 6 hours to purge rejected KYC files whose 90-day retention expired
    this.retentionTimer = setInterval(() => {
      void this.purgeExpiredRejectedDocuments().catch(() => undefined);
    }, 6 * 60 * 60 * 1000);
    this.retentionTimer.unref();
  }

  onModuleDestroy() {
    if (this.retentionTimer) {
      clearInterval(this.retentionTimer);
      this.retentionTimer = undefined;
    }
  }

  async purgeExpiredRejectedDocuments(now = new Date()): Promise<{
    deletedCount: number;
    skippedProtectedCount: number;
  }> {
    const candidates = await this.docModel
      .find({
        reviewStatus: 'REJECTED',
        legalHold: { $ne: true },
        retentionExpiresAt: { $lte: now },
      })
      .lean();

    let deletedCount = 0;
    let skippedProtectedCount = 0;

    for (const doc of candidates) {
      if (doc.reviewStatus !== 'REJECTED' || doc.legalHold) {
        skippedProtectedCount += 1;
        continue;
      }

      const tech = await this.technicianModel
        .findById(doc.technicianId)
        .select('verificationStatus')
        .lean();
      if (tech?.verificationStatus === VerificationStatus.VERIFIED) {
        skippedProtectedCount += 1;
        continue;
      }

      await this.uploadsService.deleteFile(
        doc.storageBucket as StorageBucket,
        doc.storageKey,
      );
      await this.docModel.deleteOne({ _id: doc._id });

      await this.auditLogsService.log({
        action: 'KYC_DOCUMENT_RETENTION_PURGED',
        entityType: 'VerificationDocument',
        entityId: doc._id.toString(),
        afterState: {
          documentCategory: doc.documentCategory,
          documentType: doc.documentType,
          retentionExpiresAt: doc.retentionExpiresAt?.toISOString(),
        },
      });
      deletedCount += 1;
    }

    return { deletedCount, skippedProtectedCount };
  }

  async uploadProfilePhoto(
    technicianId: string,
    file: Express.Multer.File,
  ) {
    const tech = await this.technicianModel.findById(technicianId);
    if (!tech) throw new NotFoundException('Technician not found');

    const prevPhotoKey = tech.profilePhotoStorageKey;
    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-private-documents',
      folder: `technicians/${tech.technicianCode}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
      encrypt: false,
    });

    tech.profilePhotoStorageKey = stored.storageKey;
    try {
      await tech.save();
    } catch (error) {
      await this.uploadsService
        .deleteFile(stored.bucket, stored.storageKey)
        .catch(() => undefined);
      throw error;
    }

    if (prevPhotoKey && prevPhotoKey !== stored.storageKey) {
      await this.uploadsService
        .deleteFile('lcw-private-documents', prevPhotoKey)
        .catch(() => undefined);
    }

    return {
      technicianCode: tech.technicianCode,
      profilePhotoStorageKey: stored.storageKey,
    };
  }

  async uploadDocument(
    technicianId: string,
    file: Express.Multer.File,
    dto: {
      documentCategory: 'IDENTITY_PROOF' | 'ADDRESS_PROOF';
      documentType: string;
      documentContainsAddress?: boolean;
      documentNumber?: string;
    },
  ) {
    const tech = await this.technicianModel.findById(technicianId);
    if (!tech) throw new NotFoundException('Technician not found');

    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-private-documents',
      folder: `kyc/${tech.technicianCode}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_KYC_MIME_TYPES,
      encrypt: true,
    });

    const containsAddress =
      dto.documentCategory === 'ADDRESS_PROOF'
        ? true
        : dto.documentType === IdentityDocumentType.PAN
          ? false
          : Boolean(
              dto.documentContainsAddress ??
                identityDocUsuallyHasAddress(
                  dto.documentType as IdentityDocumentType,
                ),
            );

    const masked = dto.documentNumber
      ? maskDocumentNumber(dto.documentNumber)
      : undefined;
    const encryptedMetadata = dto.documentNumber
      ? this.encryptionService.encryptText(
          JSON.stringify({
            masked,
            documentType: dto.documentType,
            uploadedAt: new Date().toISOString(),
          }),
        )
      : undefined;

    let doc: VerificationDocumentDoc;
    try {
      doc = await this.docModel.create({
        technicianId: tech._id,
        documentCategory: dto.documentCategory,
        documentType: dto.documentType,
        documentContainsAddress: containsAddress,
        maskedDocumentNumber: masked,
        encryptedMetadata,
        storageBucket: stored.bucket,
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        reviewStatus: 'PENDING',
      });

      if (
        tech.verificationStatus === VerificationStatus.RESUBMIT_REQUIRED ||
        tech.verificationStatus === VerificationStatus.REJECTED
      ) {
        tech.verificationStatus = VerificationStatus.PENDING;
        await tech.save();
      }
    } catch (error) {
      await this.uploadsService
        .deleteFile(stored.bucket, stored.storageKey)
        .catch(() => undefined);
      throw error;
    }

    await this.auditLogsService.log({
      actorUserId: tech.userId.toString(),
      actorRole: 'TECHNICIAN',
      action: 'KYC_DOCUMENT_UPLOADED',
      entityType: 'VerificationDocument',
      entityId: doc._id.toString(),
      afterState: {
        technicianCode: tech.technicianCode,
        documentCategory: doc.documentCategory,
        documentType: doc.documentType,
        documentContainsAddress: doc.documentContainsAddress,
      },
    });

    return {
      id: doc._id,
      documentCategory: doc.documentCategory,
      documentType: doc.documentType,
      documentContainsAddress: doc.documentContainsAddress,
      maskedDocumentNumber: doc.maskedDocumentNumber,
      reviewStatus: doc.reviewStatus,
    };
  }

  async getMyVerificationStatus(technicianId: string) {
    const tech = await this.technicianModel.findById(technicianId).lean();
    if (!tech) throw new NotFoundException('Technician not found');

    const docs = await this.docModel
      .find({ technicianId: tech._id })
      .select(
        'documentCategory documentType documentContainsAddress maskedDocumentNumber reviewStatus rejectionReason createdAt',
      )
      .lean();

    const hasIdentity = docs.some((d) => d.documentCategory === 'IDENTITY_PROOF');
    const hasAddress = docs.some(
      (d) =>
        d.documentCategory === 'ADDRESS_PROOF' ||
        (d.documentCategory === 'IDENTITY_PROOF' && d.documentContainsAddress),
    );

    return {
      technicianCode: tech.technicianCode,
      verificationStatus: tech.verificationStatus,
      verificationRemarks: tech.verificationRemarks,
      isActive: tech.isActive,
      hasProfilePhoto: Boolean(tech.profilePhotoStorageKey),
      hasIdentityProof: hasIdentity,
      hasAddressProof: hasAddress,
      documents: docs,
    };
  }

  async listPendingApplications(): Promise<Array<Record<string, unknown>>> {
    const techs = await this.technicianModel
      .find({
        verificationStatus: {
          $in: [
            VerificationStatus.PENDING,
            VerificationStatus.UNDER_REVIEW,
            VerificationStatus.RESUBMIT_REQUIRED,
          ],
        },
      })
      .sort({ createdAt: -1 })
      .lean();

    const techIds = techs.map((t) => t._id);
    const docs = await this.docModel
      .find({ technicianId: { $in: techIds } })
      .select(
        'technicianId documentCategory documentType documentContainsAddress maskedDocumentNumber reviewStatus createdAt',
      )
      .lean();

    return techs.map((t) => ({
      ...t,
      documents: docs.filter(
        (d) => d.technicianId.toString() === t._id.toString(),
      ),
    }));
  }

  async getSignedDocumentUrl(
    docId: string,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    if (!Types.ObjectId.isValid(docId)) {
      throw new NotFoundException('Verification document not found');
    }
    const doc = await this.docModel.findById(docId).lean();
    if (!doc) throw new NotFoundException('Verification document not found');

    const canVerify =
      actor.role === UserRole.SUPER_ADMIN ||
      actor.permissions.includes('*') ||
      actor.permissions.includes('technicians.verify');
    const isOwner = Boolean(
      actor.technicianId && actor.technicianId === doc.technicianId.toString(),
    );
    if (!canVerify && !isOwner) {
      throw new ForbiddenException(
        'You are not authorized to access this verification document',
      );
    }

    const token = this.uploadsService.createSignedDownloadToken({
      bucket: doc.storageBucket as StorageBucket,
      storageKey: doc.storageKey,
      mimeType: doc.mimeType,
      encrypted: true,
      ttlSeconds: 90,
    });

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'KYC_DOCUMENT_ACCESSED',
      entityType: 'VerificationDocument',
      entityId: doc._id.toString(),
      ipAddress,
      afterState: {
        technicianId: doc.technicianId.toString(),
        documentType: doc.documentType,
      },
    });

    return {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 90,
    };
  }

  async getSignedProfilePhotoUrl(
    technicianId: string,
    actor: AuthenticatedUser,
  ) {
    if (!Types.ObjectId.isValid(technicianId)) {
      throw new NotFoundException('Technician not found');
    }
    const canRead =
      actor.role === UserRole.SUPER_ADMIN ||
      actor.permissions.includes('*') ||
      actor.permissions.includes('technicians.read') ||
      actor.permissions.includes('technicians.verify');
    const isSelf = Boolean(actor.technicianId && actor.technicianId === technicianId);
    if (!canRead && !isSelf) {
      throw new ForbiddenException(
        'You are not authorized to view this profile photo',
      );
    }

    const tech = await this.technicianModel.findById(technicianId).lean();
    if (!tech) throw new NotFoundException('Technician not found');
    if (!tech.profilePhotoStorageKey) {
      throw new NotFoundException('Technician profile photo not found');
    }

    const lower = tech.profilePhotoStorageKey.toLowerCase();
    const mimeType = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';

    const token = this.uploadsService.createSignedDownloadToken({
      bucket: 'lcw-private-documents',
      storageKey: tech.profilePhotoStorageKey,
      mimeType,
      encrypted: false,
      ttlSeconds: 120,
    });

    return {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 120,
    };
  }

  async decideVerification(
    technicianId: string,
    dto: {
      status: VerificationStatus;
      remarks?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(technicianId)) {
      throw new NotFoundException('Technician not found');
    }
    const tech = await this.technicianModel.findById(technicianId);
    if (!tech) throw new NotFoundException('Technician not found');

    if (dto.status === VerificationStatus.VERIFIED) {
      if (!tech.profilePhotoStorageKey) {
        throw new BadRequestException(
          'Cannot verify technician without a profile photo',
        );
      }
      const docs = await this.docModel.find({ technicianId: tech._id }).lean();
      const hasIdentity = docs.some(
        (d) => d.documentCategory === 'IDENTITY_PROOF',
      );
      const hasAddress = docs.some(
        (d) =>
          d.documentCategory === 'ADDRESS_PROOF' ||
          (d.documentCategory === 'IDENTITY_PROOF' && d.documentContainsAddress),
      );
      if (!hasIdentity || !hasAddress) {
        throw new BadRequestException(
          'Cannot verify technician until both Identity Proof and valid Address Proof are submitted',
        );
      }
    }

    const beforeState = {
      verificationStatus: tech.verificationStatus,
      isActive: tech.isActive,
    };

    tech.verificationStatus = dto.status;
    tech.verificationRemarks = dto.remarks;
    tech.verifiedBy = new Types.ObjectId(actorId);
    tech.verifiedAt = new Date();
    tech.isActive = dto.status === VerificationStatus.VERIFIED;
    await tech.save();

    await this.userModel.updateOne(
      { _id: tech.userId },
      {
        $set: {
          status:
            dto.status === VerificationStatus.VERIFIED
              ? UserStatus.ACTIVE
              : UserStatus.PENDING_VERIFICATION,
        },
      },
    );

    if (dto.status === VerificationStatus.VERIFIED) {
      await this.docModel.updateMany(
        { technicianId: tech._id, reviewStatus: { $in: ['PENDING', 'RESUBMIT_REQUIRED'] } },
        {
          $set: {
            reviewStatus: 'APPROVED',
            reviewedBy: new Types.ObjectId(actorId),
            reviewedAt: new Date(),
          },
          $unset: { retentionExpiresAt: '' },
        },
      );
    } else if (
      dto.status === VerificationStatus.REJECTED ||
      dto.status === VerificationStatus.RESUBMIT_REQUIRED
    ) {
      const retentionExpiresAt = new Date(
        Date.now() + UPLOAD_LIMITS.KYC_RETENTION_DAYS_REJECTED * 86400 * 1000,
      );
      await this.docModel.updateMany(
        { technicianId: tech._id },
        {
          $set: {
            reviewStatus:
              dto.status === VerificationStatus.REJECTED
                ? 'REJECTED'
                : 'RESUBMIT_REQUIRED',
            reviewedBy: new Types.ObjectId(actorId),
            reviewedAt: new Date(),
            rejectionReason: dto.remarks,
            ...(dto.status === VerificationStatus.REJECTED
              ? { retentionExpiresAt }
              : {}),
          },
        },
      );
    }

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'TECHNICIAN_VERIFICATION_DECISION',
      entityType: 'Technician',
      entityId: tech._id.toString(),
      beforeState,
      afterState: {
        verificationStatus: tech.verificationStatus,
        isActive: tech.isActive,
        remarks: dto.remarks,
      },
    });

    await this.notificationsService.notifyUser({
      recipientUserId: tech.userId.toString(),
      type: NotificationType.VERIFICATION_STATUS,
      title: `Verification ${dto.status}`,
      message:
        dto.remarks || `Your verification status is now ${dto.status}.`,
      entityType: 'Technician',
      entityId: tech._id.toString(),
    });

    return tech;
  }
}

import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { UPLOAD_LIMITS, UserRole } from '@lcw/shared';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
  RequireVerifiedTechnician,
} from '../common/decorators/auth.decorators';
import { UploadsService } from './uploads.service';

@ApiTags('Uploads & Media')
@Controller()
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Public()
  @Post('public/uploads/enquiry-image')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  async uploadEnquiryImage(@UploadedFile() file: Express.Multer.File) {
    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-private-documents',
      folder: 'enquiries',
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
      encrypt: false,
    });
    return {
      bucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
    };
  }

  @ApiBearerAuth()
  @RequireVerifiedTechnician()
  @Post('mobile/uploads/media')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  async uploadOperationalMedia(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const stored = await this.uploadsService.storeFile(file, {
      bucket: 'lcw-operations-media',
      folder: `mobile/${user.technicianCode || user.technicianId || 'unknown'}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
      encrypt: false,
    });
    return {
      bucket: stored.bucket,
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
    };
  }

  @ApiBearerAuth()
  @Get('mobile/uploads/signed-url')
  getMobileMediaSignedUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Query('storageKey') rawKey?: string,
  ) {
    const storageKey = (rawKey || '').trim().replace(/^\/+/, '');
    if (
      !storageKey ||
      storageKey.includes('..') ||
      storageKey.includes('\\') ||
      (!storageKey.startsWith('mobile/') && !storageKey.startsWith('field/'))
    ) {
      throw new BadRequestException('Invalid mobile media storageKey');
    }

    const canReadAllJobs =
      user.role === UserRole.SUPER_ADMIN ||
      user.permissions.includes('*') ||
      user.permissions.includes('jobs.read');
    const ownPrefixes = [
      user.technicianCode ? `mobile/${user.technicianCode}/` : null,
      user.technicianId ? `mobile/${user.technicianId}/` : null,
      user.technicianCode ? `field/${user.technicianCode}/` : null,
    ].filter((v): v is string => Boolean(v));
    const isOwner = ownPrefixes.some((prefix) => storageKey.startsWith(prefix));

    if (!canReadAllJobs && !isOwner) {
      throw new ForbiddenException(
        'You are not authorized to access another technician’s field media.',
      );
    }

    const mimeType = storageKey.endsWith('.pdf')
      ? 'application/pdf'
      : storageKey.endsWith('.png')
        ? 'image/png'
        : storageKey.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';

    const token = this.uploadsService.createSignedDownloadToken({
      bucket: 'lcw-operations-media',
      storageKey,
      mimeType,
      encrypted: false,
      ttlSeconds: 90,
    });
    return {
      signedPath: `/api/v1/uploads/signed/${token}`,
      expiresInSeconds: 90,
    };
  }

  @Public()
  @Get('uploads/signed/:token')
  async downloadSigned(@Param('token') token: string, @Res() res: Response) {
    const { buffer, mimeType } =
      await this.uploadsService.readBySignedToken(token);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }
}

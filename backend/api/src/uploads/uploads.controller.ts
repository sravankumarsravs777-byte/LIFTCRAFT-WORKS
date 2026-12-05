import {
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { UPLOAD_LIMITS } from '@lcw/shared';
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
      bucket: 'lcw-public-website',
      folder: 'enquiries',
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
      encrypt: false,
    });
    return {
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
      folder: `field/${user.technicianCode || 'unknown'}`,
      allowedMimes: UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES,
      encrypt: false,
    });
    return {
      storageKey: stored.storageKey,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
    };
  }

  @Public()
  @Get('uploads/signed/:token')
  async downloadSigned(@Param('token') token: string, @Res() res: Response) {
    const { buffer, mimeType } =
      await this.uploadsService.readBySignedToken(token);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}

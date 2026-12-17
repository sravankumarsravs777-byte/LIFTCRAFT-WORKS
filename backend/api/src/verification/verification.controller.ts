import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  AddressDocumentType,
  IdentityDocumentType,
  UPLOAD_LIMITS,
  VerificationStatus,
} from '@lcw/shared';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
} from 'class-validator';
import { Request } from 'express';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { VerificationService } from './verification.service';

class UploadKycDocDto {
  @IsIn(['IDENTITY_PROOF', 'ADDRESS_PROOF'])
  documentCategory: 'IDENTITY_PROOF' | 'ADDRESS_PROOF';

  @IsEnum([
    ...new Set([
      ...Object.values(IdentityDocumentType),
      ...Object.values(AddressDocumentType),
    ]),
  ])
  documentType: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  documentContainsAddress?: boolean;

  @IsOptional()
  @IsString()
  documentNumber?: string;
}

class VerificationDecisionDto {
  @IsEnum(VerificationStatus)
  status: VerificationStatus;

  @IsOptional()
  @IsString()
  remarks?: string;
}

@ApiTags('Technician Verification (KYC)')
@ApiBearerAuth()
@Controller('verification')
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  @Post('profile-photo')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  uploadProfilePhoto(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!user.technicianId) {
      throw new ForbiddenException('Technician account required');
    }
    return this.verificationService.uploadProfilePhoto(user.technicianId, file);
  }

  @Post('documents')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_PDF_BYTES },
    }),
  )
  uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadKycDocDto,
  ) {
    if (!user.technicianId) {
      throw new ForbiddenException('Technician account required');
    }
    return this.verificationService.uploadDocument(user.technicianId, file, dto);
  }

  @Get('my-status')
  getMyStatus(@CurrentUser() user: AuthenticatedUser) {
    if (!user.technicianId) {
      throw new ForbiddenException('Technician account required');
    }
    return this.verificationService.getMyVerificationStatus(user.technicianId);
  }

  @Get('pending')
  @RequirePermissions('technicians.verify')
  listPending(): Promise<Array<Record<string, unknown>>> {
    return this.verificationService.listPendingApplications();
  }

  @Get('documents/:docId/signed-url')
  getSignedUrl(
    @Param('docId') docId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.verificationService.getSignedDocumentUrl(
      docId,
      user,
      req.ip,
    );
  }

  @Get('profile-photo/:technicianId')
  getProfilePhotoSignedUrl(
    @Param('technicianId') technicianId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.verificationService.getSignedProfilePhotoUrl(
      technicianId,
      user,
    );
  }

  @Post(':technicianId/decision')
  @RequirePermissions('technicians.verify')
  decide(
    @Param('technicianId') technicianId: string,
    @Body() dto: VerificationDecisionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.verificationService.decideVerification(
      technicianId,
      dto,
      user.userId,
      user.role,
    );
  }
}

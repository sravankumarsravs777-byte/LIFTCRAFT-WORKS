import {
  Body,
  Controller,
  Delete,
  Get,
  Put,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { UPLOAD_LIMITS } from '@lcw/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import {
  DocumentPaymentVisibility,
  SettingsService,
} from './settings.service';

class UpdatePaymentSettingsDto {
  @IsOptional()
  @IsString()
  upiId?: string;

  @IsOptional()
  @IsBoolean()
  showUpiIdOnPdf?: boolean;

  @IsOptional()
  @IsBoolean()
  showUpiQrOnPdf?: boolean;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsString()
  accountHolderName?: string;

  @IsOptional()
  @IsString()
  accountNumber?: string;

  @IsOptional()
  @IsString()
  ifscCode?: string;

  @IsOptional()
  @IsString()
  branchName?: string;

  @IsOptional()
  @IsBoolean()
  showBankDetailsOnPdf?: boolean;

  @IsOptional()
  @IsString()
  paymentInstructions?: string;

  @IsOptional()
  @IsBoolean()
  showPaymentInstructionsOnPdf?: boolean;

  @IsOptional()
  @IsObject()
  documentVisibility?: Record<string, DocumentPaymentVisibility>;

  @IsOptional()
  @IsString()
  companyGstin?: string;

  @IsOptional()
  @IsString()
  companyAddress?: string;

  @IsOptional()
  @IsString()
  companyState?: string;

  @IsOptional()
  @IsString()
  companyStateCode?: string;

  @IsOptional()
  @IsString()
  authorizedSignatoryName?: string;

  @IsOptional()
  @IsString()
  preparedByDefault?: string;

  @IsOptional()
  @IsString()
  checkedByDefault?: string;

  @IsOptional()
  @IsArray()
  @Type(() => String)
  quotationTerms?: string[];

  @IsOptional()
  @IsArray()
  @Type(() => String)
  agreementTerms?: string[];

  @IsOptional()
  @IsArray()
  @Type(() => String)
  invoiceTerms?: string[];

  @IsOptional()
  @IsArray()
  @Type(() => String)
  amcTerms?: string[];
}

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('terms-templates')
  @RequirePermissions('dashboard.read')
  getTermsTemplates() {
    return this.settingsService.getTermsTemplates();
  }

  @Get('payment')
  @RequirePermissions('settings.payment.manage')
  getPaymentSettings() {
    return this.settingsService.getPaymentSettings();
  }

  @Put('payment')
  @RequirePermissions('settings.payment.manage')
  updatePaymentSettings(
    @Body() dto: UpdatePaymentSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settingsService.updatePaymentSettings(
      dto,
      user.userId,
      user.role,
    );
  }

  @Post('payment/upi-qr')
  @RequirePermissions('settings.payment.manage')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  uploadUpiQr(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settingsService.uploadImageAsset(
      'upi-qr',
      file,
      user.userId,
      user.role,
    );
  }

  @Delete('payment/upi-qr')
  @RequirePermissions('settings.payment.manage')
  removeUpiQr(@CurrentUser() user: AuthenticatedUser) {
    return this.settingsService.removeImageAsset(
      'upi-qr',
      user.userId,
      user.role,
    );
  }

  @Get('payment/upi-qr-image')
  @RequirePermissions('settings.payment.manage')
  async getUpiQrImage(@Res() res: Response) {
    const { buffer, mimeType } = await this.settingsService.getAssetBuffer('upi-qr');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('payment/signature')
  @RequirePermissions('settings.payment.manage')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  uploadSignature(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settingsService.uploadImageAsset(
      'signature',
      file,
      user.userId,
      user.role,
    );
  }

  @Delete('payment/signature')
  @RequirePermissions('settings.payment.manage')
  removeSignature(@CurrentUser() user: AuthenticatedUser) {
    return this.settingsService.removeImageAsset(
      'signature',
      user.userId,
      user.role,
    );
  }

  @Get('payment/signature-image')
  @RequirePermissions('settings.payment.manage')
  async getSignatureImage(@Res() res: Response) {
    const { buffer, mimeType } =
      await this.settingsService.getAssetBuffer('signature');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('payment/seal')
  @RequirePermissions('settings.payment.manage')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  uploadSeal(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.settingsService.uploadImageAsset(
      'seal',
      file,
      user.userId,
      user.role,
    );
  }

  @Delete('payment/seal')
  @RequirePermissions('settings.payment.manage')
  removeSeal(@CurrentUser() user: AuthenticatedUser) {
    return this.settingsService.removeImageAsset(
      'seal',
      user.userId,
      user.role,
    );
  }

  @Get('payment/seal-image')
  @RequirePermissions('settings.payment.manage')
  async getSealImage(@Res() res: Response) {
    const { buffer, mimeType } = await this.settingsService.getAssetBuffer('seal');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}

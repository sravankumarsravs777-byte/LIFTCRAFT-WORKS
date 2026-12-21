import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  BusinessDivision,
  IdentityDocumentType,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
} from '../common/decorators/auth.decorators';
import { TechniciansService } from '../technicians/technicians.service';
import { AuthService } from './auth.service';

class CrmLoginDto {
  @IsString()
  identifier: string;

  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  mfaCode?: string;
}

class VerifyCrmMfaDto {
  @IsString()
  mfaChallengeToken: string;

  @IsString()
  code: string;
}

class MfaCodeDto {
  @IsString()
  code: string;
}

class DisableMfaDto {
  @IsString()
  currentPassword: string;

  @IsString()
  code: string;
}

class TechnicianLoginDto {
  @IsString()
  mobile: string;

  @IsOptional()
  @IsString()
  pin?: string;

  @IsOptional()
  @IsString()
  password?: string;

  @IsOptional()
  @IsString()
  deviceId?: string;
}

class RegisterTechnicianDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @IsString()
  mobile: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  pin?: string;

  @IsOptional()
  @IsString()
  confirmPin?: string;

  @IsOptional()
  @IsString()
  password?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  emergencyContact?: string | null;

  @IsOptional()
  @IsNumber()
  experienceYears?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skills?: string[];

  @IsOptional()
  @IsString()
  preferredDepartment?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(BusinessDivision, { each: true })
  specializations?: BusinessDivision[];

  @IsBoolean()
  consentAccepted: boolean;
}

class RegistrationStatusDto {
  @IsString()
  @MinLength(1)
  requestId: string;

  @IsString()
  @MinLength(10)
  @MaxLength(15)
  mobile: string;
}

class RegistrationDocumentDto {
  @IsString()
  @MinLength(1)
  requestId: string;

  @IsString()
  @MinLength(10)
  @MaxLength(15)
  mobile: string;

  @IsEnum(IdentityDocumentType)
  documentType: IdentityDocumentType;
}

class SetupTechnicianPasswordDto {
  @IsString()
  @MinLength(32)
  token: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password: string;
}

class RefreshDto {
  @IsString()
  refreshToken: string;
}

class LogoutDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

class SuperAdminCredentialsRecoveryDto {
  @IsMongoId()
  userId: string;

  @IsString()
  @MinLength(8)
  newPassword: string;
}

class SuperAdminMobileUpdateDto {
  @IsString()
  currentPassword: string;

  @IsString()
  newMobile: string;
}

class PasswordResetRequestDto {
  @IsString()
  mobile: string;
}

class PasswordResetConfirmDto {
  @IsString()
  mobile: string;

  @IsString()
  token: string;

  @IsString()
  @MinLength(8)
  newPassword: string;
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly techniciansService: TechniciansService,
  ) {}

  @Public()
  @Post('crm/login')
  crmLogin(@Body() dto: CrmLoginDto) {
    return this.authService.crmLogin(dto);
  }

  @Public()
  @Post('crm/mfa-verify')
  verifyCrmMfa(@Body() dto: VerifyCrmMfaDto) {
    return this.authService.verifyCrmMfaChallenge(dto);
  }

  @ApiBearerAuth()
  @Post('mfa/setup')
  setupMfa(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.setupMfa(user);
  }

  @ApiBearerAuth()
  @Post('mfa/enable')
  enableMfa(@CurrentUser() user: AuthenticatedUser, @Body() dto: MfaCodeDto) {
    return this.authService.enableMfa(user, dto.code);
  }

  @ApiBearerAuth()
  @Post('mfa/disable')
  disableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DisableMfaDto,
  ) {
    return this.authService.disableMfa(user, dto);
  }

  @Public()
  @Post('technician/register')
  registerTechnician(@Body() dto: RegisterTechnicianDto) {
    return this.authService.registerTechnician(dto);
  }

  @Public()
  @Post('technician/registration/status')
  @HttpCode(HttpStatus.OK)
  checkRegistrationStatus(@Body() dto: RegistrationStatusDto) {
    return this.techniciansService.checkRegistrationStatus(dto);
  }

  @Public()
  @Post('technician/registration/document')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_PDF_BYTES },
    }),
  )
  uploadRegistrationDocument(
    @Body() dto: RegistrationDocumentDto,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.techniciansService.uploadRegistrationDocument(dto, file);
  }

  @Public()
  @Post('technician/setup-password')
  setupTechnicianPassword(@Body() dto: SetupTechnicianPasswordDto) {
    return this.techniciansService.setupTechnicianPassword(dto);
  }

  @Public()
  @Post('technician/login')
  technicianLogin(@Body() dto: TechnicianLoginDto) {
    return this.authService.technicianLogin(dto);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Post('logout')
  logout(@CurrentUser() user: AuthenticatedUser, @Body() dto: LogoutDto) {
    return this.authService.logout(user.userId, dto.refreshToken);
  }

  @ApiBearerAuth()
  @Post('super-admin/credentials/recover')
  recoverSuperAdminCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SuperAdminCredentialsRecoveryDto,
  ) {
    return this.authService.recoverSuperAdminCredentials(user, dto);
  }

  @ApiBearerAuth()
  @Post('super-admin/mobile')
  updateSuperAdminMobile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SuperAdminMobileUpdateDto,
  ) {
    return this.authService.updateSuperAdminMobile(user, dto);
  }

  @Public()
  @Post('password-reset/request')
  requestReset(@Body() dto: PasswordResetRequestDto) {
    return this.authService.requestPasswordReset(dto.mobile);
  }

  @Public()
  @Post('password-reset/confirm')
  confirmReset(@Body() dto: PasswordResetConfirmDto) {
    return this.authService.confirmPasswordReset(dto);
  }

  @ApiBearerAuth()
  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }
}

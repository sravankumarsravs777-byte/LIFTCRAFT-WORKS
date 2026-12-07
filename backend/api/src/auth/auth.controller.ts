import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BusinessDivision } from '@lcw/shared';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
} from '../common/decorators/auth.decorators';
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

  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  deviceId?: string;
}

class RegisterTechnicianDto {
  @IsString()
  @MinLength(2)
  firstName: string;

  @IsString()
  @MinLength(1)
  lastName: string;

  @IsString()
  mobile: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsOptional()
  @IsArray()
  @IsEnum(BusinessDivision, { each: true })
  specializations?: BusinessDivision[];

  @IsBoolean()
  consentAccepted: boolean;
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
  constructor(private readonly authService: AuthService) {}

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

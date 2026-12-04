import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BusinessDivision } from '@lcw/shared';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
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

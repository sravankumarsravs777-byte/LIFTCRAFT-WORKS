import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BusinessDivision, VerificationStatus } from '@lcw/shared';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { TechniciansService } from './technicians.service';

class UpdateTechStatusDto {
  @IsBoolean()
  isActive: boolean;
}

class CreateManualTechnicianDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  fullName: string;

  @IsString()
  @MinLength(10)
  @MaxLength(15)
  mobile: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  address: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  emergencyContact?: string | null;

  @IsString()
  @MinLength(10)
  @MaxLength(10)
  joiningDate: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  department: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  designation: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serviceAreas?: string[];

  @IsOptional()
  @IsString()
  reportingManagerId?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(BusinessDivision, { each: true })
  specializations?: BusinessDivision[];

  @IsOptional()
  @IsString()
  pin?: string;
}

class ResetTechnicianPinDto {
  @IsOptional()
  @IsString()
  pin?: string;
}

class UpdateTechnicianDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(15)
  mobile?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  emergencyContact?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(10)
  joiningDate?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  department?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  designation?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serviceAreas?: string[];

  @IsOptional()
  @IsString()
  reportingManagerId?: string | null;

  @IsOptional()
  @IsArray()
  @IsEnum(BusinessDivision, { each: true })
  specializations?: BusinessDivision[];
}

class RejectRegistrationDto {
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason: string;
}

class RequestRegistrationInfoDto {
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  message: string;
}

@ApiTags('Technicians')
@ApiBearerAuth()
@Controller()
export class TechniciansController {
  constructor(private readonly techniciansService: TechniciansService) {}

  @Get('technicians')
  @RequirePermissions('technicians.read')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('verificationStatus') verificationStatus?: VerificationStatus,
    @Query('isActive') isActive?: string,
    @Query('search') search?: string,
  ) {
    return this.techniciansService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      verificationStatus,
      isActive:
        isActive === 'true' ? true : isActive === 'false' ? false : undefined,
      search,
    });
  }

  @Post('technicians')
  @RequirePermissions('technicians.write')
  createManual(
    @Body() dto: CreateManualTechnicianDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.createManualTechnician(dto, user);
  }

  @Get('technicians/:id')
  @RequirePermissions('technicians.read')
  findOne(@Param('id') id: string) {
    return this.techniciansService.findById(id);
  }

  @Patch('technicians/:id')
  @RequirePermissions('technicians.write')
  updateProfile(
    @Param('id') id: string,
    @Body() dto: UpdateTechnicianDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.updateProfile(id, dto, user);
  }

  @Patch('technicians/:id/status')
  @RequirePermissions('technicians.verify')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateTechStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.updateActiveStatus(
      id,
      dto.isActive,
      user.userId,
      user.role,
    );
  }

  @Post('technicians/:id/setup-invitation')
  @RequirePermissions('technicians.verify')
  issueSetupInvitation(@Param('id') id: string) {
    return this.techniciansService.issueSetupInvitation(id);
  }

  @Post('technicians/:id/reset-pin')
  @RequirePermissions('technicians.verify')
  resetTechnicianPin(
    @Param('id') id: string,
    @Body() dto: ResetTechnicianPinDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.resetTechnicianPin(id, dto, user);
  }

  @Get('technicians/:id/pdf')
  @RequirePermissions('technicians.read')
  async downloadTechnicianPdf(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } =
      await this.techniciansService.generateTechnicianPdf(id, user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${filename}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Get('technicians/:id/history')
  @RequirePermissions('technicians.read')
  getHistory(@Param('id') id: string) {
    return this.techniciansService.getHistory(id);
  }

  @Get('technician-registration-requests')
  @RequirePermissions('technicians.verify')
  listRegistrationRequests(@Query() query: Record<string, unknown>) {
    return this.techniciansService.listRegistrationRequests(query);
  }

  @Get('technician-registration-requests/:id')
  @RequirePermissions('technicians.verify')
  getRegistrationRequest(@Param('id') id: string) {
    return this.techniciansService.getRegistrationRequest(id);
  }

  @Get('technician-registration-requests/:id/pdf')
  @RequirePermissions('technicians.verify')
  async downloadRegistrationRequestPdf(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { buffer, filename } =
      await this.techniciansService.generateRegistrationRequestPdf(id, user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${filename}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Get('technician-registration-requests/:id/document')
  @RequirePermissions('technicians.verify')
  async downloadRegistrationDocument(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { buffer, mimeType } =
      await this.techniciansService.getRegistrationDocumentBuffer(id, user);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Post('technician-registration-requests/:id/approve')
  @RequirePermissions('technicians.verify')
  approveRegistration(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.approveRegistrationRequest(id, user);
  }

  @Post('technician-registration-requests/:id/reject')
  @RequirePermissions('technicians.verify')
  rejectRegistration(
    @Param('id') id: string,
    @Body() dto: RejectRegistrationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.rejectRegistrationRequest(
      id,
      dto.reason,
      user,
    );
  }

  @Post('technician-registration-requests/:id/request-information')
  @RequirePermissions('technicians.verify')
  requestRegistrationInfo(
    @Param('id') id: string,
    @Body() dto: RequestRegistrationInfoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.requestRegistrationInfo(
      id,
      dto.message,
      user,
    );
  }
}

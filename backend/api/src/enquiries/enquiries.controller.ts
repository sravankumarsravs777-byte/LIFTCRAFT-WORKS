import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { EnquirySource, LeadStatus, ServiceCategory } from '@lcw/shared';
import {
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Request } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { EnquiriesService } from './enquiries.service';

class SubmitPublicEnquiryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  customerName: string;

  @IsString()
  mobile: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsEnum(ServiceCategory)
  serviceCategory: ServiceCategory;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  location: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  projectDescription: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attachmentKeys?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  sourcePage?: string;

  @IsOptional()
  @IsString()
  websiteHoneypot?: string;
}

class CreateManualEnquiryDto extends SubmitPublicEnquiryDto {
  @IsOptional()
  @IsIn([EnquirySource.MANUAL_CRM, EnquirySource.PHONE, EnquirySource.WHATSAPP])
  source?: EnquirySource;
}

class AssignEnquiryDto {
  @IsMongoId()
  assignedTo: string;
}

class UpdateLeadStatusDto {
  @IsEnum(LeadStatus)
  leadStatus: LeadStatus;
}

class AddFollowUpDto {
  @IsString()
  @MinLength(2)
  note: string;

  @IsOptional()
  @IsDateString()
  nextFollowUpAt?: string;
}

@ApiTags('Enquiries')
@Controller()
export class EnquiriesController {
  constructor(private readonly enquiriesService: EnquiriesService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('public/enquiries')
  submitPublic(@Body() dto: SubmitPublicEnquiryDto, @Req() req: Request) {
    return this.enquiriesService.submitPublicEnquiry(dto, req.ip);
  }

  @ApiBearerAuth()
  @Get('enquiries')
  @RequirePermissions('enquiries.read')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('leadStatus') leadStatus?: LeadStatus,
    @Query('source') source?: EnquirySource,
    @Query('assignedTo') assignedTo?: string,
    @Query('followUpDue') followUpDue?: string,
    @Query('search') search?: string,
  ) {
    return this.enquiriesService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      leadStatus,
      source,
      assignedTo,
      followUpDue: followUpDue === 'true',
      search,
    });
  }

  @ApiBearerAuth()
  @Post('enquiries')
  @RequirePermissions('enquiries.write')
  createManual(
    @Body() dto: CreateManualEnquiryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.enquiriesService.createManualEnquiry(
      dto,
      user.userId,
      user.role,
    );
  }

  @ApiBearerAuth()
  @Patch('enquiries/:id/assign')
  @RequirePermissions('enquiries.write')
  assign(
    @Param('id') id: string,
    @Body() dto: AssignEnquiryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.enquiriesService.assignEnquiry(
      id,
      dto.assignedTo,
      user.userId,
      user.role,
    );
  }

  @ApiBearerAuth()
  @Patch('enquiries/:id/status')
  @RequirePermissions('enquiries.write')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateLeadStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.enquiriesService.updateStatus(
      id,
      dto.leadStatus,
      user.userId,
      user.role,
    );
  }

  @ApiBearerAuth()
  @Post('enquiries/:id/follow-ups')
  @RequirePermissions('enquiries.write')
  addFollowUp(
    @Param('id') id: string,
    @Body() dto: AddFollowUpDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.enquiriesService.addFollowUp(id, dto, user.userId);
  }

  @ApiBearerAuth()
  @Post('enquiries/:id/convert')
  @RequirePermissions('customers.write')
  convert(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.enquiriesService.convertToCustomer(id, user.userId, user.role);
  }
}

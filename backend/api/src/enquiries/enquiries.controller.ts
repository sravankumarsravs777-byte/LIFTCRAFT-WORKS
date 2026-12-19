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
import {
  EnquirySource,
  LeadPriority,
  LeadStatus,
  ServiceCategory,
} from '@lcw/shared';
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

class BaseEnquiryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  customerName: string;

  @IsString()
  @MaxLength(40)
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
  @MaxLength(300)
  websitePage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  landingPage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  enquiryForm?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  referrer?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  utmSource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  utmMedium?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  utmCampaign?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  utmContent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  utmTerm?: string;

  @IsOptional()
  @IsString()
  websiteHoneypot?: string;
}

class SubmitPublicEnquiryDto extends BaseEnquiryDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  projectDescription?: string;
}

class CreateManualEnquiryDto extends BaseEnquiryDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  projectDescription: string;

  @IsOptional()
  @IsEnum(EnquirySource)
  source?: EnquirySource;

  @IsOptional()
  @IsEnum(LeadPriority)
  priority?: LeadPriority;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  campaignName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  nextFollowUpDate?: string;

  @IsOptional()
  @IsMongoId()
  assignedTo?: string;
}

class ResolveDuplicateDto {
  @IsIn(['DISMISS_DUPLICATE', 'LINK_EXISTING'])
  resolution: 'DISMISS_DUPLICATE' | 'LINK_EXISTING';

  @IsOptional()
  @IsMongoId()
  linkedCustomerId?: string;
}

class ImportCsvLeadsDto {
  @IsEnum(EnquirySource)
  source: EnquirySource;

  @IsArray()
  rows: Array<{
    customerName: string;
    mobile?: string;
    email?: string;
    location?: string;
    serviceCategory?: ServiceCategory;
    projectDescription?: string;
    campaignName?: string;
    externalLeadId?: string;
  }>;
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
  @IsDateString({ strict: true })
  nextFollowUpDate?: string;

  @IsOptional()
  @IsDateString({ strict: true })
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
  @Get('enquiries/stats')
  @RequirePermissions('enquiries.read')
  getStats() {
    return this.enquiriesService.getStats();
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
    @Query('needsDuplicateReview') needsDuplicateReview?: string,
    @Query('campaign') campaign?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
    @Query('priority') priority?: LeadPriority,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    return this.enquiriesService.findAll({
      page,
      limit,
      leadStatus,
      source,
      assignedTo,
      followUpDue: followUpDue === 'true',
      needsDuplicateReview: needsDuplicateReview === 'true',
      campaign,
      dateFrom,
      dateTo,
      search,
      priority,
      sortBy,
      sortOrder,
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
  @Post('enquiries/import-csv')
  @RequirePermissions('enquiries.write')
  importCsv(
    @Body() dto: ImportCsvLeadsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.enquiriesService.importCsvLeads(
      dto.rows,
      dto.source,
      user.userId,
      user.role,
    );
  }

  @ApiBearerAuth()
  @Post('enquiries/:id/resolve-duplicate')
  @RequirePermissions('enquiries.write')
  resolveDuplicate(
    @Param('id') id: string,
    @Body() dto: ResolveDuplicateDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.enquiriesService.resolveDuplicate(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @ApiBearerAuth()
  @Post('enquiries/:id/convert')
  @RequirePermissions('customers.write')
  convert(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.enquiriesService.convertToCustomer(id, user.userId, user.role);
  }

  @ApiBearerAuth()
  @Get('enquiries/:id/attachments/signed-url')
  @RequirePermissions('enquiries.read')
  getAttachmentSignedUrl(
    @Param('id') id: string,
    @Query('storageKey') storageKey?: string,
  ) {
    return this.enquiriesService.getAttachmentSignedUrl(id, storageKey);
  }
}

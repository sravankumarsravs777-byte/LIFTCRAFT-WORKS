import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  BusinessDivision,
  GstSupplyType,
  QuotationItemType,
  QuotationStatus,
  ServiceCategory,
} from '@lcw/shared';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { QuotationsService } from './quotations.service';

class QuotationItemDto {
  @IsOptional()
  @IsEnum(QuotationItemType)
  itemType?: QuotationItemType;

  @IsString()
  @MinLength(2)
  description: string;

  @IsOptional()
  @IsString()
  hsnSac?: string;

  @IsNumber()
  @Min(0.01)
  quantity: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;
}

class InlineCustomerDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsString()
  companyName?: string;

  @IsOptional()
  @IsString()
  primaryMobile?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  billingAddress?: string;

  @IsOptional()
  @IsString()
  siteAddress?: string;

  @IsOptional()
  @IsString()
  gstNumber?: string;
}

class PreviewQuotationPdfDto {
  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InlineCustomerDto)
  newCustomer?: InlineCustomerDto;

  @IsOptional()
  @IsString()
  projectId?: string;

  @IsOptional()
  @IsString()
  quotationCode?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  version?: number;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsOptional()
  @IsString()
  projectLocation?: string;

  @IsOptional()
  @IsString()
  siteAddress?: string;

  @IsOptional()
  @IsEnum(BusinessDivision)
  division?: BusinessDivision;

  @IsOptional()
  @IsEnum(ServiceCategory)
  serviceCategory?: ServiceCategory;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items: QuotationItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsString()
  termsAndConditions?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsObject()
  elevatorSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  elevatorUnits?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  cctvSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  electricalSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  cabinDesign?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  safetyFeatures?: string[];

  @IsOptional()
  @IsArray()
  scopeOfSupply?: Array<Record<string, unknown> | string>;

  @IsOptional()
  @IsArray()
  paymentMilestones?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  warranty?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  amc?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  deliverySchedule?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  signatory?: Record<string, unknown>;
}

class CreateQuotationDto {
  @IsOptional()
  @IsMongoId()
  customerId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InlineCustomerDto)
  newCustomer?: InlineCustomerDto;

  @IsOptional()
  @IsMongoId()
  enquiryId?: string;

  @IsOptional()
  @IsMongoId()
  projectId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  title?: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsOptional()
  @IsString()
  projectLocation?: string;

  @IsOptional()
  @IsString()
  siteAddress?: string;

  @IsOptional()
  @IsEnum(BusinessDivision)
  division?: BusinessDivision;

  @IsOptional()
  @IsEnum(ServiceCategory)
  serviceCategory?: ServiceCategory;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items: QuotationItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsString()
  termsAndConditions?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsObject()
  elevatorSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  elevatorUnits?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  cctvSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  electricalSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  cabinDesign?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  safetyFeatures?: string[];

  @IsOptional()
  @IsArray()
  scopeOfSupply?: Array<Record<string, unknown> | string>;

  @IsOptional()
  @IsArray()
  paymentMilestones?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  warranty?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  amc?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  deliverySchedule?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  signatory?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  issueImmediately?: boolean;

  @IsOptional()
  @IsDateString()
  issueDate?: string;
}

class UpdateQuotationDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  title?: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsOptional()
  @IsString()
  projectLocation?: string;

  @IsOptional()
  @IsString()
  siteAddress?: string;

  @IsOptional()
  @IsEnum(BusinessDivision)
  division?: BusinessDivision;

  @IsOptional()
  @IsEnum(ServiceCategory)
  serviceCategory?: ServiceCategory;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items?: QuotationItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsString()
  termsAndConditions?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsObject()
  elevatorSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  elevatorUnits?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  cctvSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  electricalSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  cabinDesign?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  safetyFeatures?: string[];

  @IsOptional()
  @IsArray()
  scopeOfSupply?: Array<Record<string, unknown> | string>;

  @IsOptional()
  @IsArray()
  paymentMilestones?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  warranty?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  amc?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  deliverySchedule?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  signatory?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  revisionNote?: string;
}

class SendQuotationDto {
  @IsOptional()
  @IsDateString()
  issueDate?: string;
}

class ApproveQuotationDto {
  @IsOptional()
  @IsString()
  note?: string;
}

class RejectQuotationDto {
  @IsString()
  @MinLength(3)
  reason: string;
}

@ApiTags('Quotations')
@ApiBearerAuth()
@Controller('quotations')
export class QuotationsController {
  constructor(private readonly quotationsService: QuotationsService) {}

  @Get()
  @RequirePermissions('quotations.read')
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: QuotationStatus,
    @Query('customerId') customerId?: string,
    @Query('projectId') projectId?: string,
    @Query('division') division?: BusinessDivision,
    @Query('search') search?: string,
  ) {
    return this.quotationsService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      status,
      customerId,
      projectId,
      division,
      search,
    }, user);
  }

  @Post('preview-pdf')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('quotations.read')
  async previewDraftPdf(
    @Body() dto: PreviewQuotationPdfDto,
    @Res() res: Response,
  ) {
    const { filename, buffer } =
      await this.quotationsService.previewDraftPdfBuffer(dto);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Get(':id')
  @RequirePermissions('quotations.read')
  findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.quotationsService.findById(id, user);
  }

  @Get(':id/pdf')
  @RequirePermissions('quotations.read')
  async downloadPdf(
    @Param('id') id: string,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ) {
    const { filename, buffer } =
      await this.quotationsService.generatePdfBuffer(id);
    const disposition = inline === 'true' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${filename}"`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Post()
  @RequirePermissions('quotations.write')
  create(
    @Body() dto: CreateQuotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.create(dto, user.userId, user.role);
  }

  @Post(':id/duplicate')
  @RequirePermissions('quotations.write')
  duplicate(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.duplicate(id, user.userId, user.role);
  }

  @Patch(':id')
  @RequirePermissions('quotations.write')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateQuotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.update(id, dto, user.userId, user.role);
  }

  @Post(':id/send')
  @RequirePermissions('quotations.write')
  send(
    @Param('id') id: string,
    @Body() dto: SendQuotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.send(id, dto?.issueDate, user.userId, user.role);
  }

  @Post(':id/viewed')
  @RequirePermissions('quotations.write')
  markViewed(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.quotationsService.markViewed(id, user.userId, user.role);
  }

  @Post(':id/accept')
  @RequirePermissions('quotations.approve')
  accept(
    @Param('id') id: string,
    @Body() dto: ApproveQuotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.approve(
      id,
      dto?.note,
      user.userId,
      user.role,
      QuotationStatus.ACCEPTED,
    );
  }

  @Post(':id/approve')
  @RequirePermissions('quotations.approve')
  approve(
    @Param('id') id: string,
    @Body() dto: ApproveQuotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.approve(
      id,
      dto?.note,
      user.userId,
      user.role,
      QuotationStatus.APPROVED,
    );
  }

  @Post(':id/reject')
  @RequirePermissions('quotations.approve')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectQuotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.reject(id, dto.reason, user.userId, user.role);
  }

  @Post(':id/expire')
  @RequirePermissions('quotations.write')
  expire(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.quotationsService.expire(id, user.userId, user.role);
  }

  @Post(':id/convert-to-project')
  @RequirePermissions('quotations.write', 'projects.write')
  convertToProject(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.quotationsService.convertToProject(id, user.userId, user.role);
  }
}

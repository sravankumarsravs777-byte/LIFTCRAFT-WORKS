import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AmcFrequency, AmcStatus, BusinessDivision } from '@lcw/shared';
import { Response } from 'express';
import {
  IsDateString,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { AmcService } from './amc.service';

class CreateAmcContractDto {
  @IsMongoId()
  customerId: string;

  @IsMongoId()
  siteId: string;

  @IsOptional()
  @IsMongoId()
  projectId?: string;

  @IsString()
  @MinLength(2)
  title: string;

  @IsEnum(BusinessDivision)
  division: BusinessDivision;

  @IsOptional()
  @IsEnum(AmcFrequency)
  frequency?: AmcFrequency;

  @IsOptional()
  @IsNumber()
  @Min(1)
  visitsPerYear?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contractValue?: number;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsOptional()
  @IsDateString()
  nextServiceDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class RenewAmcDto {
  @IsDateString()
  newEndDate: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  renewalValue?: number;

  @IsOptional()
  @IsString()
  renewalPeriodLabel?: string;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('AMC & Preventive Maintenance')
@ApiBearerAuth()
@Controller('amc')
export class AmcController {
  constructor(private readonly amcService: AmcService) {}

  @Get()
  @RequirePermissions('projects.read')
  findAll(
    @Query('status') status?: AmcStatus,
    @Query('division') division?: BusinessDivision,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    return this.amcService.findAll({
      status,
      division,
      search,
      page,
      limit,
      sortBy,
      sortOrder,
    });
  }

  @Get('expiring')
  @RequirePermissions('reports.read')
  findExpiring(@Query('days') days?: string) {
    return this.amcService.findExpiring(days ? Number(days) : 30);
  }

  @Post()
  @RequirePermissions('projects.write')
  create(
    @Body() dto: CreateAmcContractDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.amcService.create(dto, user.userId, user.role);
  }

  @Post(':id/generate-job')
  @RequirePermissions('jobs.write')
  generateJob(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.amcService.generatePreventiveJob(id, user.userId, user.role);
  }

  @Get(':id/pdf')
  @RequirePermissions('projects.read')
  async downloadAmcPdf(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } = await this.amcService.generateAmcPdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post(':id/renew')
  @RequirePermissions('projects.write')
  renew(
    @Param('id') id: string,
    @Body() dto: RenewAmcDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.amcService.renewContract(id, dto, user.userId, user.role);
  }

  @Get(':id/renewal-pdf')
  @RequirePermissions('projects.read')
  async downloadRenewalPdf(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } =
      await this.amcService.generateRenewalPdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}

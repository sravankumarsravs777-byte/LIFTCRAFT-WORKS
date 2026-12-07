import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BusinessDivision, JobPriority, JobStatus, JobType } from '@lcw/shared';
import { Response } from 'express';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { JobsService } from './jobs.service';

class ChecklistItemDto {
  @IsString()
  itemId: string;

  @IsString()
  label: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

class CreateJobDto {
  @IsString()
  siteId: string;

  @IsString()
  @MinLength(2)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(BusinessDivision)
  division: BusinessDivision;

  @IsOptional()
  @IsEnum(JobPriority)
  priority?: JobPriority;

  @IsOptional()
  @IsEnum(JobType)
  jobType?: JobType;

  @IsOptional()
  @IsDateString()
  scheduledDate?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChecklistItemDto)
  checklistTemplate?: ChecklistItemDto[];
}

class AssignTechniciansDto {
  @IsArray()
  @IsString({ each: true })
  technicianIds: string[];
}

class ReassignTechnicianDto {
  @IsString()
  previousTechnicianId: string;

  @IsString()
  newTechnicianId: string;

  @IsString()
  @MinLength(3)
  reason: string;

  @IsOptional()
  @IsString()
  workSummary?: string;
}

class IssueServiceReportDto {
  @IsOptional()
  @IsString()
  findings?: string;

  @IsOptional()
  @IsString()
  customerSignoffName?: string;

  @IsOptional()
  @IsDateString()
  issueDate?: string;
}

@ApiTags('Jobs & Assignments')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get()
  @RequirePermissions('jobs.read')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('siteId') siteId?: string,
    @Query('status') status?: JobStatus,
    @Query('priority') priority?: JobPriority,
  ) {
    return this.jobsService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      siteId,
      status,
      priority,
    });
  }

  @Get(':id')
  @RequirePermissions('jobs.read')
  findOne(@Param('id') id: string) {
    return this.jobsService.findById(id);
  }

  @Post()
  @RequirePermissions('jobs.write')
  create(@Body() dto: CreateJobDto, @CurrentUser() user: AuthenticatedUser) {
    return this.jobsService.create(dto, user.userId, user.role);
  }

  @Post(':id/assign')
  @RequirePermissions('jobs.assign')
  assign(
    @Param('id') id: string,
    @Body() dto: AssignTechniciansDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.jobsService.assignTechnicians(
      id,
      dto.technicianIds,
      user.userId,
      user.role,
    );
  }

  @Post(':id/reassign')
  @RequirePermissions('jobs.assign')
  reassign(
    @Param('id') id: string,
    @Body() dto: ReassignTechnicianDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.jobsService.reassignTechnician(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @Get(':id/assignments')
  @RequirePermissions('jobs.read')
  history(@Param('id') id: string) {
    return this.jobsService.getAssignmentHistory(id);
  }

  @Post(':id/service-report')
  @RequirePermissions('jobs.write')
  issueServiceReport(
    @Param('id') id: string,
    @Body() dto: IssueServiceReportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.jobsService.issueServiceReport(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @Get(':id/service-report/pdf')
  @RequirePermissions('jobs.read')
  async downloadServiceReportPdf(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } =
      await this.jobsService.generateServiceReportPdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}

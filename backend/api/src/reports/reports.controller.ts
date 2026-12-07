import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ProgressStatus } from '@lcw/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
  RequireVerifiedTechnician,
} from '../common/decorators/auth.decorators';
import { ReportsService } from './reports.service';

class ProgressPhotoDto {
  @IsString()
  storageKey: string;

  @IsIn(['SITE', 'BEFORE', 'AFTER'])
  tag: 'SITE' | 'BEFORE' | 'AFTER';
}

class GpsSnapshotDto {
  @IsNumber()
  lat: number;

  @IsNumber()
  lng: number;

  @IsOptional()
  @IsNumber()
  accuracyMeters?: number;

  @IsOptional()
  @IsDateString()
  capturedAt?: string;
}

class SubmitProgressDto {
  @IsOptional()
  @IsString()
  operationId?: string;

  @IsString()
  jobId: string;

  @IsEnum(ProgressStatus)
  progressStatus: ProgressStatus;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProgressPhotoDto)
  photoKeys?: ProgressPhotoDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => GpsSnapshotDto)
  gpsSnapshot?: GpsSnapshotDto;

  @IsOptional()
  @IsDateString()
  recordedAt?: string;
}

class ChecklistResponseDto {
  @IsString()
  itemId: string;

  @IsString()
  label: string;

  @IsBoolean()
  passed: boolean;

  @IsOptional()
  @IsString()
  remarks?: string;
}

class SubmitReportDto {
  @IsOptional()
  @IsString()
  operationId?: string;

  @IsString()
  jobId: string;

  @IsIn([
    'PROGRESS_REPORT',
    'MAINTENANCE_CHECKLIST',
    'COMPLETION_REPORT',
    'ADDITIONAL_WORK_REQUEST',
  ])
  reportType:
    | 'PROGRESS_REPORT'
    | 'MAINTENANCE_CHECKLIST'
    | 'COMPLETION_REPORT'
    | 'ADDITIONAL_WORK_REQUEST';

  @IsString()
  summary: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ChecklistResponseDto)
  checklistResponses?: ChecklistResponseDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  photoKeys?: string[];

  @IsOptional()
  @IsString()
  customerSignOffName?: string;

  @IsOptional()
  @IsString()
  customerSignOffMobile?: string;

  @IsOptional()
  @IsString()
  customerSignatureNote?: string;

  @IsOptional()
  @IsDateString()
  submittedAt?: string;
}

class RespondAssignmentDto {
  @IsIn(['ACCEPT', 'REJECT'])
  decision: 'ACCEPT' | 'REJECT';

  @IsOptional()
  @IsString()
  reason?: string;
}

@ApiTags('Dashboard, Reports & Mobile Field Work')
@ApiBearerAuth()
@Controller()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard/summary')
  @RequirePermissions('dashboard.read')
  getDashboardSummary() {
    return this.reportsService.getDashboardSummary();
  }

  @Get('sites/:siteId/timeline')
  @RequirePermissions('sites.read')
  getSiteTimeline(@Param('siteId') siteId: string) {
    return this.reportsService.getSiteTimeline(siteId);
  }

  @Get('reports/sites')
  @RequirePermissions('reports.read')
  getSiteReports(@Query('siteId') siteId?: string) {
    return this.reportsService.getSiteReportsList(siteId);
  }

  @Get('reports/projects/:projectId/progress')
  @RequirePermissions('reports.read')
  getProjectProgress(@Param('projectId') projectId: string) {
    return this.reportsService.getProjectProgressReport(projectId);
  }

  @Get('reports/technicians')
  @RequirePermissions('reports.read')
  getTechnicianReports() {
    return this.reportsService.getTechnicianSummaryReport();
  }

  @Get('reports/jobs')
  @RequirePermissions('reports.read')
  getJobReports() {
    return this.reportsService.getJobSummaryReport();
  }

  @Get('reports/materials')
  @RequirePermissions('reports.read')
  getMaterialReports() {
    return this.reportsService.getMaterialSummaryReport();
  }

  @Get('reports/amc-expiry')
  @RequirePermissions('reports.read')
  getAmcExpiryReports(@Query('days') days?: string) {
    return this.reportsService.getAmcExpiryReport(days ? Number(days) : 30);
  }

  @Get('mobile/dashboard')
  @RequireVerifiedTechnician()
  getMobileDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.reportsService.getMobileDashboard(user.technicianId!);
  }

  @Get('mobile/jobs')
  @RequireVerifiedTechnician()
  getMobileJobs(@CurrentUser() user: AuthenticatedUser) {
    return this.reportsService.getMobileJobs(user.technicianId!);
  }

  @Get('mobile/jobs/:jobId')
  @RequireVerifiedTechnician()
  getMobileJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param('jobId') jobId: string,
  ) {
    return this.reportsService.getMobileJobById(user.technicianId!, jobId);
  }

  @Post('mobile/jobs/:jobId/respond')
  @RequireVerifiedTechnician()
  respondToAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('jobId') jobId: string,
    @Body() dto: RespondAssignmentDto,
  ) {
    return this.reportsService.respondToAssignment(
      user.technicianId!,
      user.userId,
      jobId,
      dto,
    );
  }

  @Post('mobile/progress')
  @RequireVerifiedTechnician()
  submitMobileProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitProgressDto,
  ) {
    return this.reportsService.recordMobileProgress(user.technicianId!, dto);
  }

  @Post('mobile/reports')
  @RequireVerifiedTechnician()
  submitMobileReport(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitReportDto,
  ) {
    return this.reportsService.submitMobileReport(user.technicianId!, dto);
  }
}

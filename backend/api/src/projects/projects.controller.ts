import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { BusinessDivision, ProjectStatus, UPLOAD_LIMITS } from '@lcw/shared';
import { Response } from 'express';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { ProjectsService } from './projects.service';

class MilestoneDto {
  @IsString()
  @MinLength(2)
  title: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsBoolean()
  completed?: boolean;
}

class CreateProjectDto {
  @IsString()
  customerId: string;

  @IsString()
  @MinLength(2)
  title: string;

  @IsEnum(BusinessDivision)
  division: BusinessDivision;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budget?: number;

  @IsOptional()
  @IsMongoId()
  projectManagerId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MilestoneDto)
  milestones?: MilestoneDto[];

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  targetEndDate?: string;
}

class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  title?: string;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budget?: number;

  @IsOptional()
  @IsMongoId()
  projectManagerId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MilestoneDto)
  milestones?: MilestoneDto[];

  @IsOptional()
  @IsDateString()
  targetEndDate?: string;

  @IsOptional()
  @IsString()
  completionSummary?: string;
}

class IssueCompletionCertDto {
  @IsOptional()
  @IsString()
  completionSummary?: string;

  @IsOptional()
  @IsString()
  customerSignoffName?: string;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsBoolean()
  markCompleted?: boolean;
}

@ApiTags('Projects')
@ApiBearerAuth()
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @RequirePermissions('projects.read')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('customerId') customerId?: string,
    @Query('status') status?: ProjectStatus,
    @Query('search') search?: string,
  ) {
    return this.projectsService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      customerId,
      status,
      search,
    });
  }

  @Get(':id')
  @RequirePermissions('projects.read')
  findOne(@Param('id') id: string) {
    return this.projectsService.findById(id);
  }

  @Get(':id/completion-report')
  @RequirePermissions('projects.read')
  getCompletionReport(@Param('id') id: string) {
    return this.projectsService.getCompletionReport(id);
  }

  @Post(':id/completion-certificate')
  @RequirePermissions('projects.write')
  issueCompletionCertificate(
    @Param('id') id: string,
    @Body() dto: IssueCompletionCertDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.projectsService.issueCompletionCertificate(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @Get(':id/completion-certificate/pdf')
  @RequirePermissions('projects.read')
  async downloadCompletionCertificatePdf(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { filename, buffer } =
      await this.projectsService.generateCompletionCertificatePdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post()
  @RequirePermissions('projects.write')
  create(
    @Body() dto: CreateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.projectsService.create(dto, user.userId, user.role);
  }

  @Patch(':id')
  @RequirePermissions('projects.write')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.projectsService.update(id, dto, user.userId, user.role);
  }

  @Post(':id/documents')
  @RequirePermissions('projects.write')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_PDF_BYTES },
    }),
  )
  uploadDoc(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('name') name: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.projectsService.attachDocument(id, file, name, user.userId);
  }

  @Get(':id/documents/signed-url')
  @RequirePermissions('projects.read')
  getDocSignedUrl(
    @Param('id') id: string,
    @Query('storageKey') storageKey?: string,
  ) {
    return this.projectsService.getDocumentSignedUrl(id, storageKey);
  }
}

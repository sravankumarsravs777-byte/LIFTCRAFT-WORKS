import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { BusinessDivision, ProjectStatus, UPLOAD_LIMITS } from '@lcw/shared';
import { IsDateString, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { ProjectsService } from './projects.service';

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
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  targetEndDate?: string;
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

  @Post()
  @RequirePermissions('projects.write')
  create(
    @Body() dto: CreateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.projectsService.create(dto, user.userId, user.role);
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
}

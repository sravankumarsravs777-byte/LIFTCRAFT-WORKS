import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SiteStatus } from '@lcw/shared';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { SitesService } from './sites.service';

class CoordinatesDto {
  @IsNumber()
  lat: number;

  @IsNumber()
  lng: number;
}

class CreateSiteDto {
  @IsString()
  siteName: string;

  @IsString()
  registeredAddress: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CoordinatesDto)
  registeredCoordinates?: CoordinatesDto;

  @IsOptional()
  @IsString()
  contactPersonName?: string;

  @IsOptional()
  @IsString()
  contactPersonMobile?: string;
}

class UpdateSiteDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  progressPercent?: number;

  @IsOptional()
  @IsEnum(SiteStatus)
  status?: SiteStatus;
}

@ApiTags('Sites')
@ApiBearerAuth()
@Controller()
export class SitesController {
  constructor(private readonly sitesService: SitesService) {}

  @Get('sites')
  @RequirePermissions('sites.read')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('projectId') projectId?: string,
    @Query('status') status?: SiteStatus,
  ) {
    return this.sitesService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      projectId,
      status,
    });
  }

  @Get('sites/:id')
  @RequirePermissions('sites.read')
  findOne(@Param('id') id: string) {
    return this.sitesService.findById(id);
  }

  @Post('projects/:projectId/sites')
  @RequirePermissions('sites.write')
  create(
    @Param('projectId') projectId: string,
    @Body() dto: CreateSiteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sitesService.create(projectId, dto, user.userId, user.role);
  }

  @Patch('sites/:id')
  @RequirePermissions('sites.write')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSiteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.sitesService.updateProgress(id, dto, user.userId, user.role);
  }
}

import {
  Body,
  Controller,
  Delete,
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
import { MediaFolder, UPLOAD_LIMITS } from '@lcw/shared';
import { IsArray, IsBoolean, IsEnum, IsNumber, IsObject, IsOptional, IsString } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { MediaService } from './media.service';

class UploadMediaDto {
  @IsOptional()
  @IsEnum(MediaFolder)
  folder?: MediaFolder;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  altText?: string;

  @IsOptional()
  @IsString()
  caption?: string;

  @IsOptional()
  @IsString()
  credit?: string;

  @IsOptional()
  @IsString()
  cropPreset?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return undefined;
      }
    }
    return value;
  })
  @IsObject()
  focalPoint?: { x: number; y: number };

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value.split(',').map((s) => s.trim()).filter(Boolean)
      : Array.isArray(value)
        ? value
        : [],
  )
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  width?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  height?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  durationSeconds?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  rejectDuplicate?: boolean;
}

class UpdateMediaDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  altText?: string;

  @IsOptional()
  @IsString()
  caption?: string;

  @IsOptional()
  @IsString()
  credit?: string;

  @IsOptional()
  @IsString()
  cropPreset?: string;

  @IsOptional()
  @IsObject()
  focalPoint?: { x: number; y: number };

  @IsOptional()
  @IsEnum(MediaFolder)
  folder?: MediaFolder;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

@ApiTags('Media Library')
@Controller()
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @ApiBearerAuth()
  @RequirePermissions('media.read')
  @Get('media')
  listAssets(
    @Query('folder') folder?: MediaFolder,
    @Query('mimeGroup') mimeGroup?: 'image' | 'video' | 'pdf',
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ): Promise<{
    items: Array<Record<string, unknown>>;
    total: number;
    page: number;
    limit: number;
  }> {
    return this.mediaService.listAssets({
      folder,
      mimeGroup,
      search,
      page,
      limit,
    });
  }

  @ApiBearerAuth()
  @RequirePermissions('media.write')
  @Post('media/upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_VIDEO_BYTES },
    }),
  )
  uploadAsset(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadMediaDto,
  ) {
    return this.mediaService.uploadAsset(file, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('media.write')
  @Patch('media/:id')
  updateAsset(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateMediaDto,
  ) {
    return this.mediaService.updateAsset(id, dto, user);
  }

  @ApiBearerAuth()
  @RequirePermissions('media.delete')
  @Delete('media/:id')
  deleteAsset(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.mediaService.deleteAsset(id, user);
  }

  @Public()
  @Get('public/media/:id/file')
  async servePublicFile(@Param('id') id: string, @Res() res: Response) {
    const { buffer, mimeType } = await this.mediaService.getPublicFile(id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buffer);
  }
}

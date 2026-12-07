import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SyncOperationInput } from '@lcw/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsObject,
  IsString,
  ValidateNested,
} from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequireVerifiedTechnician,
} from '../common/decorators/auth.decorators';
import { SyncService } from './sync.service';

class SyncOpDto implements SyncOperationInput {
  @IsString()
  operationId: string;

  @IsIn([
    'JOB_RESPONSE',
    'GPS_CHECKIN',
    'GPS_CHECKOUT',
    'GPS_FAILURE',
    'SITE_PROGRESS',
    'SITE_REPORT',
    'MATERIAL_REQUEST',
    'MATERIAL_RECEIPT',
    'MATERIAL_USAGE',
  ])
  entityType: SyncOperationInput['entityType'];

  @IsDateString()
  deviceTimestamp: string;

  @IsObject()
  payload: Record<string, unknown>;
}

class SyncPushDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncOpDto)
  operations: SyncOpDto[];
}

@ApiTags('Offline Synchronization')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Post('push')
  @RequireVerifiedTechnician()
  push(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SyncPushDto,
  ) {
    return this.syncService.pushOperations(
      user.technicianId!,
      user.userId,
      dto.operations,
    );
  }

  @Get('pull')
  @RequireVerifiedTechnician()
  pull(
    @CurrentUser() user: AuthenticatedUser,
    @Query('since') since?: string,
  ) {
    return this.syncService.pullDelta(user.technicianId!, user.userId, since);
  }
}

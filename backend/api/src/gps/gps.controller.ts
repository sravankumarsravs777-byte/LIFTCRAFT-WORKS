import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsNumber, IsOptional, IsString } from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
  RequireVerifiedTechnician,
} from '../common/decorators/auth.decorators';
import { GpsService } from './gps.service';

class GpsCoordinatesPayloadDto {
  @IsOptional()
  @IsString()
  operationId?: string;

  @IsString()
  jobId: string;

  @IsNumber()
  latitude: number;

  @IsNumber()
  longitude: number;

  @IsOptional()
  @IsNumber()
  accuracyMeters?: number;

  @IsOptional()
  @IsDateString()
  capturedAt?: string;
}

class GpsFailurePayloadDto {
  @IsOptional()
  @IsString()
  operationId?: string;

  @IsString()
  jobId: string;

  @IsString()
  failureReason: string;

  @IsOptional()
  @IsDateString()
  capturedAt?: string;
}

@ApiTags('GPS Check-in / Check-out')
@ApiBearerAuth()
@Controller()
export class GpsController {
  constructor(private readonly gpsService: GpsService) {}

  @Post('mobile/gps/checkin')
  @RequireVerifiedTechnician()
  checkIn(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GpsCoordinatesPayloadDto,
  ) {
    return this.gpsService.recordEvent(user.technicianId!, {
      ...dto,
      eventType: 'CHECK_IN',
    });
  }

  @Post('mobile/gps/checkout')
  @RequireVerifiedTechnician()
  checkOut(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GpsCoordinatesPayloadDto,
  ) {
    return this.gpsService.recordEvent(user.technicianId!, {
      ...dto,
      eventType: 'CHECK_OUT',
    });
  }

  @Post('mobile/gps/failure')
  @RequireVerifiedTechnician()
  reportFailure(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GpsFailurePayloadDto,
  ) {
    return this.gpsService.recordEvent(user.technicianId!, {
      ...dto,
      eventType: 'GPS_FAILURE_REPORT',
    });
  }

  @Get('sites/:siteId/gps')
  @RequirePermissions('sites.read')
  listBySite(@Param('siteId') siteId: string) {
    return this.gpsService.listBySite(siteId);
  }
}

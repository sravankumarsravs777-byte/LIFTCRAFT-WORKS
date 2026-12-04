import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { VerificationStatus } from '@lcw/shared';
import { IsBoolean } from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { TechniciansService } from './technicians.service';

class UpdateTechStatusDto {
  @IsBoolean()
  isActive: boolean;
}

@ApiTags('Technicians')
@ApiBearerAuth()
@Controller('technicians')
export class TechniciansController {
  constructor(private readonly techniciansService: TechniciansService) {}

  @Get()
  @RequirePermissions('technicians.read')
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('verificationStatus') verificationStatus?: VerificationStatus,
    @Query('isActive') isActive?: string,
    @Query('search') search?: string,
  ) {
    return this.techniciansService.findAll({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      verificationStatus,
      isActive:
        isActive === 'true' ? true : isActive === 'false' ? false : undefined,
      search,
    });
  }

  @Get(':id')
  @RequirePermissions('technicians.read')
  findOne(@Param('id') id: string) {
    return this.techniciansService.findById(id);
  }

  @Patch(':id/status')
  @RequirePermissions('technicians.verify')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateTechStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.techniciansService.updateActiveStatus(
      id,
      dto.isActive,
      user.userId,
      user.role,
    );
  }
}

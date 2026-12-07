import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  MaterialRequestStatus,
  MaterialStockReportStatus,
} from '@lcw/shared';
import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
  RequireVerifiedTechnician,
} from '../common/decorators/auth.decorators';
import { MaterialsService } from './materials.service';

class CreateMaterialDto {
  @IsString()
  sku: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsString()
  unit: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  initialStock?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  reorderLevel?: number;
}

class RestockMaterialDto {
  @IsNumber()
  @Min(0.01)
  quantity: number;

  @IsOptional()
  @IsString()
  vendorName?: string;

  @IsOptional()
  @IsString()
  invoiceReference?: string;

  @IsOptional()
  @IsString()
  remarks?: string;
}

class CreateMaterialRequestDto {
  @IsOptional()
  @IsString()
  operationId?: string;

  @IsString()
  jobId: string;

  @IsOptional()
  @IsString()
  materialId?: string;

  @IsString()
  materialName: string;

  @IsString()
  unit: string;

  @IsNumber()
  @Min(0.01)
  requestedQty: number;

  @IsOptional()
  @IsEnum(MaterialStockReportStatus)
  stockStatusReported?: MaterialStockReportStatus;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  photoKey?: string;
}

class ApproveMaterialDto {
  @IsNumber()
  @Min(0.01)
  approvedQty: number;
}

class RejectMaterialDto {
  @IsString()
  reason: string;
}

class DispatchMaterialDto {
  @IsNumber()
  @Min(0.01)
  dispatchedQty: number;

  @IsOptional()
  @IsString()
  materialId?: string;
}

class ReceiveMaterialDto {
  @IsNumber()
  @Min(0.01)
  receivedQty: number;
}

class UsageMaterialDto {
  @IsNumber()
  @Min(0.01)
  usedQty: number;
}

@ApiTags('Materials & Inventory')
@ApiBearerAuth()
@Controller()
export class MaterialsController {
  constructor(private readonly materialsService: MaterialsService) {}

  @Get('materials')
  @RequirePermissions('materials.read')
  listCatalog(@Query('search') search?: string) {
    return this.materialsService.listMaterials(search);
  }

  @Get('materials/low-stock')
  @RequirePermissions('materials.read')
  listLowStock() {
    return this.materialsService.listLowStock();
  }

  @Post('materials')
  @RequirePermissions('materials.approve')
  createMaterial(
    @Body() dto: CreateMaterialDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.createMaterial(dto, user.userId, user.role);
  }

  @Post('materials/:id/restock')
  @RequirePermissions('materials.approve')
  restockMaterial(
    @Param('id') id: string,
    @Body() dto: RestockMaterialDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.restockMaterial(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @Get('material-requests')
  @RequirePermissions('materials.read')
  listRequests(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('siteId') siteId?: string,
    @Query('workflowStatus') workflowStatus?: MaterialRequestStatus,
  ) {
    return this.materialsService.listRequests({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      siteId,
      workflowStatus,
    });
  }

  @Post('material-requests')
  @RequireVerifiedTechnician()
  createRequest(
    @Body() dto: CreateMaterialRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.createRequest(dto, {
      userId: user.userId,
      technicianId: user.technicianId,
    });
  }

  @Post('material-requests/:id/approve')
  @RequirePermissions('materials.approve')
  approve(
    @Param('id') id: string,
    @Body() dto: ApproveMaterialDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.approveRequest(
      id,
      dto.approvedQty,
      user.userId,
      user.role,
    );
  }

  @Post('material-requests/:id/reject')
  @RequirePermissions('materials.approve')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectMaterialDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.rejectRequest(
      id,
      dto.reason,
      user.userId,
      user.role,
    );
  }

  @Post('material-requests/:id/dispatch')
  @RequirePermissions('materials.approve')
  dispatch(
    @Param('id') id: string,
    @Body() dto: DispatchMaterialDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.dispatchRequest(
      id,
      dto.dispatchedQty,
      dto.materialId,
      user.userId,
      user.role,
    );
  }

  @Post('material-requests/:id/receive')
  @RequireVerifiedTechnician()
  receive(
    @Param('id') id: string,
    @Body() dto: ReceiveMaterialDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.confirmReceipt(id, dto.receivedQty, {
      userId: user.userId,
      technicianId: user.technicianId,
    });
  }

  @Post('material-requests/:id/usage')
  @RequireVerifiedTechnician()
  logUsage(
    @Param('id') id: string,
    @Body() dto: UsageMaterialDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.materialsService.logUsage(id, dto.usedQty, {
      userId: user.userId,
      technicianId: user.technicianId,
    });
  }

  @Get('inventory/transactions')
  @RequirePermissions('materials.read')
  listTransactions(
    @Query('projectId') projectId?: string,
    @Query('siteId') siteId?: string,
    @Query('materialId') materialId?: string,
  ) {
    return this.materialsService.listInventoryTransactions({
      projectId,
      siteId,
      materialId,
    });
  }
}

import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { InventoryTransactionType } from '@lcw/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { ProcurementService } from './procurement.service';

@Controller()
export class ProcurementController {
  constructor(private readonly service: ProcurementService) {}

  @Get('suppliers')
  @RequirePermissions('materials.read')
  listSuppliers(@Query() query: Record<string, string | undefined>) {
    return this.service.listSuppliers(query);
  }

  @Post('suppliers')
  @RequirePermissions('materials.write')
  createSupplier(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.createSupplier(user, body);
  }

  @Get('purchase-orders')
  @RequirePermissions('materials.read')
  listPurchaseOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.service.listPurchaseOrders(user, query);
  }

  @Post('purchase-orders')
  @RequirePermissions('materials.write')
  createPurchaseOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.createPurchaseOrder(user, body);
  }

  @Get('mrns')
  @RequirePermissions('materials.read')
  listMrns(@Query() query: Record<string, string | undefined>) {
    return this.service.listMrns(query);
  }

  @Post('mrns')
  @RequirePermissions('materials.write')
  createMrn(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.createMrn(user, body);
  }

  @Post('materials/:id/issue')
  @RequirePermissions('materials.write')
  issueMaterial(@Param('id') id: string, @Body('quantity') quantity: number) {
    return this.service.adjustStock(id, -Math.abs(Number(quantity || 0)), InventoryTransactionType.ISSUE);
  }

  @Post('materials/:id/return')
  @RequirePermissions('materials.write')
  returnMaterial(@Param('id') id: string, @Body('quantity') quantity: number) {
    return this.service.adjustStock(id, Math.abs(Number(quantity || 0)), InventoryTransactionType.RETURN);
  }

  @Post('materials/:id/damaged')
  @RequirePermissions('materials.write')
  damagedMaterial(@Param('id') id: string, @Body('quantity') quantity: number) {
    return this.service.adjustStock(id, -Math.abs(Number(quantity || 0)), InventoryTransactionType.DAMAGED);
  }

  @Post('materials/:id/adjust')
  @RequirePermissions('materials.approve')
  adjustMaterial(
    @Param('id') id: string,
    @Body('quantityDelta') quantityDelta: number,
  ) {
    return this.service.adjustStock(id, Number(quantityDelta || 0), InventoryTransactionType.ADJUSTMENT);
  }

  @Get('stock-transfers')
  @RequirePermissions('materials.read')
  listTransfers(@Query() query: Record<string, string | undefined>) {
    return this.service.listTransfers(query);
  }

  @Post('stock-transfers')
  @RequirePermissions('materials.write')
  createTransfer(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.createTransfer(user, body);
  }
}

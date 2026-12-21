import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Material, MaterialSchema } from '../materials/schemas/material.schema';
import { ProcurementController } from './procurement.controller';
import { ProcurementService } from './procurement.service';
import {
  MaterialReceiptNote,
  MaterialReceiptNoteSchema,
} from './schemas/mrn.schema';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from './schemas/purchase-order.schema';
import {
  StockTransfer,
  StockTransferSchema,
} from './schemas/stock-transfer.schema';
import { Supplier, SupplierSchema } from './schemas/supplier.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Supplier.name, schema: SupplierSchema },
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
      { name: MaterialReceiptNote.name, schema: MaterialReceiptNoteSchema },
      { name: StockTransfer.name, schema: StockTransferSchema },
      { name: Material.name, schema: MaterialSchema },
    ]),
  ],
  controllers: [ProcurementController],
  providers: [ProcurementService],
  exports: [ProcurementService],
})
export class ProcurementModule {}

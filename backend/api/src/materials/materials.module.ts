import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  InventoryTransaction,
  InventoryTransactionSchema,
} from '../inventory/inventory-transaction.schema';
import { Job, JobSchema } from '../jobs/job.schema';
import { MaterialsController } from './materials.controller';
import { MaterialsService } from './materials.service';
import { Material, MaterialSchema } from './schemas/material.schema';
import {
  MaterialRequest,
  MaterialRequestSchema,
} from './schemas/material-request.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Material.name, schema: MaterialSchema },
      { name: MaterialRequest.name, schema: MaterialRequestSchema },
      { name: InventoryTransaction.name, schema: InventoryTransactionSchema },
      { name: Job.name, schema: JobSchema },
    ]),
  ],
  controllers: [MaterialsController],
  providers: [MaterialsService],
  exports: [MaterialsService, MongooseModule],
})
export class MaterialsModule {}

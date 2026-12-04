import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { GpsModule } from '../gps/gps.module';
import { Job, JobSchema } from '../jobs/job.schema';
import { MaterialsModule } from '../materials/materials.module';
import {
  MaterialRequest,
  MaterialRequestSchema,
} from '../materials/schemas/material-request.schema';
import { ReportsModule } from '../reports/reports.module';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Job.name, schema: JobSchema },
      { name: MaterialRequest.name, schema: MaterialRequestSchema },
    ]),
    GpsModule,
    ReportsModule,
    MaterialsModule,
  ],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}

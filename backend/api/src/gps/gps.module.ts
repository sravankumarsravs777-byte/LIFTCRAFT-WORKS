import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Job, JobSchema } from '../jobs/job.schema';
import { GpsCheckin, GpsCheckinSchema } from './gps-checkin.schema';
import { GpsController } from './gps.controller';
import { GpsService } from './gps.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GpsCheckin.name, schema: GpsCheckinSchema },
      { name: Job.name, schema: JobSchema },
    ]),
  ],
  controllers: [GpsController],
  providers: [GpsService],
  exports: [GpsService, MongooseModule],
})
export class GpsModule {}

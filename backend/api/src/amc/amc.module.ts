import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { Job, JobSchema } from '../jobs/job.schema';
import { Site, SiteSchema } from '../sites/site.schema';
import { AmcContract, AmcContractSchema } from './amc-contract.schema';
import { AmcController } from './amc.controller';
import { AmcService } from './amc.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AmcContract.name, schema: AmcContractSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Site.name, schema: SiteSchema },
      { name: Job.name, schema: JobSchema },
    ]),
  ],
  controllers: [AmcController],
  providers: [AmcService],
  exports: [AmcService, MongooseModule],
})
export class AmcModule {}

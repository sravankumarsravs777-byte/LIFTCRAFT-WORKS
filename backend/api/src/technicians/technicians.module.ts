import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  TechnicianRegistrationRequest,
  TechnicianRegistrationRequestSchema,
} from './technician-registration-request.schema';
import { Technician, TechnicianSchema } from './technician.schema';
import { TechniciansController } from './technicians.controller';
import { TechniciansService } from './technicians.service';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Technician.name, schema: TechnicianSchema },
      {
        name: TechnicianRegistrationRequest.name,
        schema: TechnicianRegistrationRequestSchema,
      },
    ]),
  ],
  controllers: [TechniciansController],
  providers: [TechniciansService],
  exports: [TechniciansService, MongooseModule],
})
export class TechniciansModule {}

import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Project, ProjectSchema } from '../projects/project.schema';
import { SettingsModule } from '../settings/settings.module';
import {
  Technician,
  TechnicianSchema,
} from '../technicians/technician.schema';
import {
  TechnicianPayment,
  TechnicianPaymentSchema,
} from './technician-payment.schema';
import { TechnicianPaymentsController } from './technician-payments.controller';
import { TechnicianPaymentsService } from './technician-payments.service';

@Module({
  imports: [
    SettingsModule,
    MongooseModule.forFeature([
      { name: TechnicianPayment.name, schema: TechnicianPaymentSchema },
      { name: Technician.name, schema: TechnicianSchema },
      { name: Project.name, schema: ProjectSchema },
    ]),
  ],
  controllers: [TechnicianPaymentsController],
  providers: [TechnicianPaymentsService],
  exports: [TechnicianPaymentsService],
})
export class TechnicianPaymentsModule {}

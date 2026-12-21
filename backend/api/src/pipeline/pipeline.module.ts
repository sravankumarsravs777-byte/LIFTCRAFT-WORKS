import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { Project, ProjectSchema } from '../projects/project.schema';
import { Quotation, QuotationSchema } from '../quotations/quotation.schema';
import { PipelineController } from './pipeline.controller';
import { PipelineService } from './pipeline.service';
import { SiteSurvey, SiteSurveySchema } from './schemas/site-survey.schema';
import { WorkOrder, WorkOrderSchema } from './schemas/work-order.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SiteSurvey.name, schema: SiteSurveySchema },
      { name: WorkOrder.name, schema: WorkOrderSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Quotation.name, schema: QuotationSchema },
      { name: Project.name, schema: ProjectSchema },
    ]),
  ],
  controllers: [PipelineController],
  providers: [PipelineService],
  exports: [PipelineService],
})
export class PipelineModule {}

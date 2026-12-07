import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { Enquiry, EnquirySchema } from '../enquiries/enquiry.schema';
import { Project, ProjectSchema } from '../projects/project.schema';
import { Quotation, QuotationSchema } from './quotation.schema';
import { QuotationsController } from './quotations.controller';
import { QuotationsService } from './quotations.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Quotation.name, schema: QuotationSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Enquiry.name, schema: EnquirySchema },
      { name: Project.name, schema: ProjectSchema },
    ]),
  ],
  controllers: [QuotationsController],
  providers: [QuotationsService],
  exports: [QuotationsService, MongooseModule],
})
export class QuotationsModule {}

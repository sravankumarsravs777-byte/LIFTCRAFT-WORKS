import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Invoice, InvoiceSchema } from '../finance/schemas/invoice.schema';
import { Payment, PaymentSchema } from '../finance/schemas/payment.schema';
import { Job, JobSchema } from '../jobs/job.schema';
import { Project, ProjectSchema } from '../projects/project.schema';
import { Quotation, QuotationSchema } from '../quotations/quotation.schema';
import { Customer, CustomerSchema } from './customer.schema';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Customer.name, schema: CustomerSchema },
      { name: Project.name, schema: ProjectSchema },
      { name: Quotation.name, schema: QuotationSchema },
      { name: Invoice.name, schema: InvoiceSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Job.name, schema: JobSchema },
    ]),
  ],
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService, MongooseModule],
})
export class CustomersModule {}

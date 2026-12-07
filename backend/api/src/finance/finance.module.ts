import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Agreement, AgreementSchema } from '../agreements/agreement.schema';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { Project, ProjectSchema } from '../projects/project.schema';
import {
  Quotation,
  QuotationSchema,
} from '../quotations/quotation.schema';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { Advance, AdvanceSchema } from './schemas/advance.schema';
import { Expense, ExpenseSchema } from './schemas/expense.schema';
import { Invoice, InvoiceSchema } from './schemas/invoice.schema';
import { Payment, PaymentSchema } from './schemas/payment.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Invoice.name, schema: InvoiceSchema },
      { name: Advance.name, schema: AdvanceSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Expense.name, schema: ExpenseSchema },
      { name: Agreement.name, schema: AgreementSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Project.name, schema: ProjectSchema },
      { name: Quotation.name, schema: QuotationSchema },
    ]),
  ],
  controllers: [FinanceController],
  providers: [FinanceService],
  exports: [FinanceService, MongooseModule],
})
export class FinanceModule {}

import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { Project, ProjectSchema } from '../projects/project.schema';
import {
  Quotation,
  QuotationSchema,
} from '../quotations/quotation.schema';
import { Agreement, AgreementSchema } from './agreement.schema';
import { AgreementsController } from './agreements.controller';
import { AgreementsService } from './agreements.service';
import {
  DocumentRecord,
  DocumentRecordSchema,
} from './document-record.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Agreement.name, schema: AgreementSchema },
      { name: DocumentRecord.name, schema: DocumentRecordSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Project.name, schema: ProjectSchema },
      { name: Quotation.name, schema: QuotationSchema },
    ]),
  ],
  controllers: [AgreementsController],
  providers: [AgreementsService],
  exports: [AgreementsService, MongooseModule],
})
export class AgreementsModule {}

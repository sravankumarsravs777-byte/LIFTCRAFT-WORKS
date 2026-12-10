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

import {
  AgreementTemplate,
  AgreementTemplateSchema,
  AgreementTemplateVersion,
  AgreementTemplateVersionSchema,
} from './schemas/agreement-template.schema';
import { AgreementPdfService } from './agreement-pdf.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Agreement.name, schema: AgreementSchema },
      { name: AgreementTemplate.name, schema: AgreementTemplateSchema },
      {
        name: AgreementTemplateVersion.name,
        schema: AgreementTemplateVersionSchema,
      },
      { name: DocumentRecord.name, schema: DocumentRecordSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Project.name, schema: ProjectSchema },
      { name: Quotation.name, schema: QuotationSchema },
    ]),
  ],
  controllers: [AgreementsController],
  providers: [AgreementsService, AgreementPdfService],
  exports: [AgreementsService, AgreementPdfService, MongooseModule],
})
export class AgreementsModule {}

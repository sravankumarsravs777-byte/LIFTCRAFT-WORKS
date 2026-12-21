import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { Project, ProjectSchema } from '../projects/project.schema';
import { SettingsModule } from '../settings/settings.module';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import {
  DocumentTemplate,
  DocumentTemplateSchema,
} from './schemas/document-template.schema';
import {
  StudioDocument,
  StudioDocumentSchema,
} from './schemas/studio-document.schema';

@Module({
  imports: [
    SettingsModule,
    MongooseModule.forFeature([
      { name: DocumentTemplate.name, schema: DocumentTemplateSchema },
      { name: StudioDocument.name, schema: StudioDocumentSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Project.name, schema: ProjectSchema },
    ]),
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}

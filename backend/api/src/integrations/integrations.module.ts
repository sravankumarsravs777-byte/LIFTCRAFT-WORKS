import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EnquiriesModule } from '../enquiries/enquiries.module';
import { Enquiry, EnquirySchema } from '../enquiries/enquiry.schema';
import {
  IntegrationConfig,
  IntegrationConfigSchema,
  LeadMessage,
  LeadMessageSchema,
  WebhookEventLog,
  WebhookEventLogSchema,
} from './integration.schema';
import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';

@Module({
  imports: [
    EnquiriesModule,
    MongooseModule.forFeature([
      { name: IntegrationConfig.name, schema: IntegrationConfigSchema },
      { name: WebhookEventLog.name, schema: WebhookEventLogSchema },
      { name: LeadMessage.name, schema: LeadMessageSchema },
      { name: Enquiry.name, schema: EnquirySchema },
    ]),
  ],
  controllers: [IntegrationsController],
  providers: [IntegrationsService],
  exports: [IntegrationsService],
})
export class IntegrationsModule {}

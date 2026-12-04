import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  VerificationDocument,
  VerificationDocumentSchema,
} from './verification-document.schema';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: VerificationDocument.name, schema: VerificationDocumentSchema },
    ]),
  ],
  controllers: [VerificationController],
  providers: [VerificationService],
  exports: [VerificationService, MongooseModule],
})
export class VerificationModule {}

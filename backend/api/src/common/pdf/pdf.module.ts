import { Global, Module } from '@nestjs/common';
import { LcwPdfService } from './lcw-pdf.service';

@Global()
@Module({
  providers: [LcwPdfService],
  exports: [LcwPdfService],
})
export class PdfModule {}

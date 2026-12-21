import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { BusinessDivision, PdfTemplateType } from '@lcw/shared';
import type { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/auth.decorators';
import { DocumentsService } from './documents.service';

@Controller('document-studio')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get('catalog')
  getCatalog(
    @CurrentUser() user: AuthenticatedUser,
    @Query('group') group?: string,
  ) {
    return this.documentsService.getCatalog(user, group);
  }

  @Get('templates')
  listTemplates(
    @CurrentUser() user: AuthenticatedUser,
    @Query('templateType') templateType?: PdfTemplateType,
    @Query('division') division?: BusinessDivision,
  ) {
    return this.documentsService.listTemplates(user, templateType, division);
  }

  @Put('templates/:key')
  upsertTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.documentsService.upsertTemplate(user, body);
  }

  @Get('documents')
  listDocuments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.documentsService.listDocuments(user, query);
  }

  @Get('documents/:id')
  getDocument(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.documentsService.getDocument(user, id);
  }

  @Post('documents')
  createDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.documentsService.createDocument(user, body);
  }

  @Patch('documents/:id')
  updateDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.documentsService.updateDraft(user, id, body);
  }

  @Post('documents/:id/duplicate')
  duplicate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.documentsService.duplicateDocument(user, id);
  }

  @Post('documents/:id/revise')
  revise(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.documentsService.reviseDocument(user, id);
  }

  @Post('documents/:id/approve')
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.documentsService.approveDocument(user, id);
  }

  @Post('documents/:id/cancel')
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('reason') reason: string,
  ) {
    return this.documentsService.cancelDocument(user, id, reason);
  }

  @Post('documents/:id/share-log')
  logShare(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { channel: string; recipient?: string },
  ) {
    return this.documentsService.logShare(user, id, body.channel, body.recipient);
  }

  @Post('preview-pdf')
  async previewPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ) {
    const buffer = await this.documentsService.previewPdfBuffer(user, body);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="document-preview.pdf"',
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  }

  @Get('documents/:id/pdf')
  async downloadPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('inline') inline: string,
    @Res() res: Response,
  ) {
    const buffer = await this.documentsService.generatePdfBuffer(user, id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${inline === 'true' ? 'inline' : 'attachment'}; filename="document-${id}.pdf"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  }
}

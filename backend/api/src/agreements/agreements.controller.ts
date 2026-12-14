import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  AgreementStatus,
  AgreementType,
  DocumentCategory,
  GstSupplyType,
  PdfTemplateType,
  QuotationItemType,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { computeDocumentPricing } from '../common/finance/pricing.util';
import { LcwPdfService } from '../common/pdf/lcw-pdf.service';
import { AgreementsService } from './agreements.service';

class CreateAgreementDto {
  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsObject()
  createCustomer?: {
    name: string;
    companyName?: string;
    primaryMobile: string;
    email?: string;
    billingAddress?: string;
    gstNumber?: string;
  };

  @IsOptional()
  @IsObject()
  manualCustomer?: {
    name: string;
    companyName?: string;
    mobile?: string;
    email?: string;
    gstNumber?: string;
    billingAddress?: string;
    installationAddress?: string;
  };

  @IsOptional()
  @IsBoolean()
  isManual?: boolean;

  @IsOptional()
  @IsString()
  projectId?: string;

  @IsOptional()
  @IsString()
  quotationId?: string;

  @IsEnum(AgreementType)
  agreementType: AgreementType;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  templateKey?: string;

  @IsOptional()
  @IsDateString()
  agreementDate?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsString()
  installationAddress?: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsOptional()
  @IsString()
  scopeOfWork?: string;

  @IsOptional()
  @IsString()
  warrantyPeriod?: string;

  @IsOptional()
  @IsString()
  specialNotes?: string;

  @IsOptional()
  @IsArray()
  items?: Array<{
    description: string;
    specification?: string;
    hsnSac?: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    discountPercent?: number;
    gstPercent?: number;
  }>;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsBoolean()
  taxInclusive?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contractValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  advanceAmount?: number;

  @IsOptional()
  @IsArray()
  paymentSchedule?: Array<{
    label: string;
    percentage?: number;
    amount?: number;
    dueDate?: string;
    status?: 'PENDING' | 'PAID';
    notes?: string;
  }>;

  @IsOptional()
  @IsObject()
  cctvSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  liftSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  electricalSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  templateSnapshot?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  advanceTerms?: string;

  @IsOptional()
  @IsString()
  milestoneTerms?: string;

  @IsOptional()
  @IsString()
  warrantyConditions?: string;

  @IsOptional()
  @IsString()
  amcConditions?: string;

  @IsOptional()
  @IsString()
  termsAndConditions?: string;

  @IsOptional()
  @IsString()
  customerSignatureName?: string;

  @IsOptional()
  @IsString()
  customerDesignation?: string;

  @IsOptional()
  @IsString()
  customerSignatureMode?: 'MANUAL_PRINT' | 'IMAGE_UPLOAD' | 'VERIFIED_DIGITAL';

  @IsOptional()
  @IsString()
  companySignatoryName?: string;

  @IsOptional()
  @IsString()
  companyDesignation?: string;

  @IsOptional()
  @IsEnum(AgreementStatus)
  status?: AgreementStatus;

  @IsOptional()
  @IsBoolean()
  issueImmediately?: boolean;

  @IsOptional()
  @IsDateString()
  issueDate?: string;
}

class UpdateAgreementDto {
  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsObject()
  manualCustomer?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  clearLinkedCustomer?: boolean;

  @IsOptional()
  @IsString()
  projectId?: string;

  @IsOptional()
  @IsString()
  quotationId?: string;

  @IsOptional()
  @IsEnum(AgreementType)
  agreementType?: AgreementType;

  @IsOptional()
  @IsString()
  templateKey?: string;

  @IsOptional()
  @IsBoolean()
  isManual?: boolean;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsDateString()
  agreementDate?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsString()
  installationAddress?: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsOptional()
  @IsString()
  scopeOfWork?: string;

  @IsOptional()
  @IsString()
  warrantyPeriod?: string;

  @IsOptional()
  @IsString()
  specialNotes?: string;

  @IsOptional()
  @IsArray()
  items?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsBoolean()
  taxInclusive?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contractValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  advanceAmount?: number;

  @IsOptional()
  @IsArray()
  paymentSchedule?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  cctvSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  liftSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  electricalSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  templateSnapshot?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  advanceTerms?: string;

  @IsOptional()
  @IsString()
  milestoneTerms?: string;

  @IsOptional()
  @IsString()
  warrantyConditions?: string;

  @IsOptional()
  @IsString()
  amcConditions?: string;

  @IsOptional()
  @IsString()
  termsAndConditions?: string;

  @IsOptional()
  @IsString()
  customerSignatureName?: string;

  @IsOptional()
  @IsString()
  customerDesignation?: string;

  @IsOptional()
  @IsString()
  customerSignatureMode?: 'MANUAL_PRINT' | 'IMAGE_UPLOAD';

  @IsOptional()
  @IsString()
  companySignatoryName?: string;

  @IsOptional()
  @IsString()
  companyDesignation?: string;

  @IsOptional()
  @IsEnum(AgreementStatus)
  status?: AgreementStatus;
}

class UpdateTemplateDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  subtitle?: string;

  @IsOptional()
  @IsString()
  defaultPaymentTerms?: string;

  @IsOptional()
  @IsString()
  defaultWarrantyConditions?: string;

  @IsOptional()
  @IsString()
  defaultAmcConditions?: string;

  @IsOptional()
  @IsString()
  footerText?: string;

  @IsOptional()
  @IsObject()
  companyDetailsOverride?: {
    companyName?: string;
    tagline?: string;
    phone?: string;
    email?: string;
    website?: string;
    address?: string;
    gstin?: string;
  };

  @IsOptional()
  @IsArray()
  sections?: Array<{
    key: string;
    order: number;
    title: string;
    enabled: boolean;
    clauses: string[];
  }>;

  @IsOptional()
  @IsString()
  changeNote?: string;
}

class WorkflowTransitionDto {
  @IsString()
  action: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  customerSignatureName?: string;

  @IsOptional()
  @IsString()
  companySignatoryName?: string;
}

class PreviewAgreementPdfDto {
  @IsOptional()
  @IsString()
  agreementCode?: string;

  @IsOptional()
  @IsBoolean()
  isDraft?: boolean;

  @IsOptional()
  @IsBoolean()
  isManual?: boolean;

  @IsOptional()
  @IsEnum(AgreementType)
  agreementType?: AgreementType;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  templateKey?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsObject()
  createCustomer?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  manualCustomer?: Record<string, unknown>;

  @IsOptional()
  @IsDateString()
  agreementDate?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsString()
  installationAddress?: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsOptional()
  @IsString()
  scopeOfWork?: string;

  @IsOptional()
  @IsString()
  warrantyPeriod?: string;

  @IsOptional()
  @IsString()
  specialNotes?: string;

  @IsOptional()
  @IsArray()
  items?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsBoolean()
  taxInclusive?: boolean;

  @IsOptional()
  @IsNumber()
  contractValue?: number;

  @IsOptional()
  @IsNumber()
  advanceAmount?: number;

  @IsOptional()
  @IsArray()
  paymentSchedule?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  cctvSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  liftSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  electricalSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  templateSnapshot?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  advanceTerms?: string;

  @IsOptional()
  @IsString()
  milestoneTerms?: string;

  @IsOptional()
  @IsString()
  warrantyConditions?: string;

  @IsOptional()
  @IsString()
  amcConditions?: string;

  @IsOptional()
  @IsString()
  termsAndConditions?: string;

  @IsOptional()
  @IsString()
  customerSignatureName?: string;

  @IsOptional()
  @IsString()
  customerDesignation?: string;

  @IsOptional()
  @IsString()
  customerSignatureMode?: 'MANUAL_PRINT' | 'IMAGE_UPLOAD';

  @IsOptional()
  @IsString()
  companySignatoryName?: string;

  @IsOptional()
  @IsString()
  companyDesignation?: string;

  @IsOptional()
  @IsString()
  status?: string;
}

class IssueAgreementDto {
  @IsOptional()
  @IsDateString()
  issueDate?: string;
}

class UploadDocumentMetaDto {
  @IsEnum(DocumentCategory)
  category: DocumentCategory;

  @IsString()
  @MinLength(2)
  title: string;

  @IsOptional()
  @IsString()
  referenceCode?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  projectId?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

class PreviewPdfDto {
  @IsEnum(PdfTemplateType)
  templateType: PdfTemplateType;

  @IsString()
  documentTitle: string;

  @IsOptional()
  @IsString()
  documentBadge?: string;

  @IsString()
  documentNumber: string;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerCompany?: string;

  @IsOptional()
  @IsString()
  customerCode?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  customerEmail?: string;

  @IsOptional()
  @IsString()
  customerAddress?: string;

  @IsOptional()
  @IsString()
  customerGstin?: string;

  @IsOptional()
  @IsString()
  projectCode?: string;

  @IsOptional()
  @IsString()
  projectName?: string;

  @IsOptional()
  @IsString()
  projectLocation?: string;

  @IsOptional()
  @IsString()
  division?: string;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsArray()
  items?: Array<{
    itemType?: QuotationItemType;
    description: string;
    hsnSac?: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    discountPercent?: number;
  }>;

  @IsOptional()
  @IsNumber()
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsNumber()
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsArray()
  terms?: string[];

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('Agreements & Documents')
@ApiBearerAuth()
@Controller()
export class AgreementsController {
  constructor(
    private readonly agreementsService: AgreementsService,
    private readonly lcwPdfService: LcwPdfService,
  ) {}

  // ───────────────────────────────────────────────────────────────
  // AGREEMENT TEMPLATES (STATIC ROUTES MUST COME BEFORE :id)
  // ───────────────────────────────────────────────────────────────

  @Get('agreements/templates')
  @RequirePermissions('projects.read')
  listTemplates() {
    return this.agreementsService.listTemplates();
  }

  @Get('agreements/templates/:key')
  @RequirePermissions('projects.read')
  getTemplate(@Param('key') key: string) {
    return this.agreementsService.getTemplateByKeyOrId(key);
  }

  @Patch('agreements/templates/:id')
  @RequirePermissions('agreements.templates.manage')
  updateTemplate(
    @Param('id') id: string,
    @Body() dto: UpdateTemplateDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.updateTemplate(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @Get('agreements/templates/:id/versions')
  @RequirePermissions('projects.read')
  listTemplateVersions(@Param('id') id: string) {
    return this.agreementsService.listTemplateVersions(id);
  }

  @Post('agreements/templates/:id/logo')
  @RequirePermissions('agreements.templates.manage')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  uploadTemplateLogo(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.uploadTemplateLogo(
      id,
      file,
      user.userId,
      user.role,
    );
  }

  @Get('agreements/templates/:id/logo-image')
  @RequirePermissions('projects.read')
  async getTemplateLogoImage(@Param('id') id: string, @Res() res: Response) {
    const { buffer, mimeType } =
      await this.agreementsService.getTemplateLogoBuffer(id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('agreements/preview-pdf')
  @RequirePermissions('projects.read')
  async previewAgreementPdf(
    @Body() dto: PreviewAgreementPdfDto,
    @Res() res: Response,
  ) {
    const buffer = await this.agreementsService.renderPreviewAgreementPdf(dto);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${dto.agreementCode || 'agreement-preview'}.pdf"`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  // ───────────────────────────────────────────────────────────────
  // AGREEMENTS CRUD & WORKFLOW
  // ───────────────────────────────────────────────────────────────

  @Get('agreements')
  @RequirePermissions('projects.read')
  listAgreements(
    @Query('customerId') customerId?: string,
    @Query('projectId') projectId?: string,
    @Query('agreementType') agreementType?: AgreementType,
    @Query('status') status?: AgreementStatus,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('includeArchived') includeArchived?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    return this.agreementsService.listAgreements({
      customerId,
      projectId,
      agreementType,
      status,
      search,
      dateFrom,
      dateTo,
      includeArchived,
      page,
      limit,
      sortBy,
      sortOrder,
    });
  }

  @Get('agreements/:id')
  @RequirePermissions('projects.read')
  findAgreement(@Param('id') id: string) {
    return this.agreementsService.findAgreementById(id);
  }

  @Get('agreements/:id/pdf')
  @RequirePermissions('projects.read')
  async downloadAgreementPdf(
    @Param('id') id: string,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ) {
    const { filename, buffer } =
      await this.agreementsService.generateAgreementPdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${inline === 'true' ? 'inline' : 'attachment'}; filename="${filename}"`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('agreements')
  @RequirePermissions('projects.write')
  createAgreement(
    @Body() dto: CreateAgreementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.createAgreement(
      dto,
      user.userId,
      user.role,
      user.fullName,
    );
  }

  @Patch('agreements/:id')
  @RequirePermissions('projects.write')
  updateAgreement(
    @Param('id') id: string,
    @Body() dto: UpdateAgreementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.updateAgreement(
      id,
      dto,
      user.userId,
      user.role,
      user.fullName,
    );
  }

  @Delete('agreements/:id')
  @RequirePermissions('projects.write')
  deleteAgreement(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.deleteAgreement(id, user.userId, user.role);
  }

  @Post('agreements/:id/duplicate')
  @RequirePermissions('projects.write')
  duplicateAgreement(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.duplicateAgreement(
      id,
      user.userId,
      user.role,
      user.fullName,
    );
  }

  @Post('agreements/:id/workflow')
  @RequirePermissions('projects.write')
  transitionWorkflow(
    @Param('id') id: string,
    @Body() dto: WorkflowTransitionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.transitionWorkflow(
      id,
      dto,
      user.userId,
      user.role,
      user.fullName,
    );
  }

  @Post('agreements/:id/issue')
  @RequirePermissions('projects.write')
  issueAgreement(
    @Param('id') id: string,
    @Body() dto: IssueAgreementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.issueAgreement(
      id,
      dto?.issueDate,
      user.userId,
      user.role,
    );
  }

  @Post('agreements/:id/customer-signature')
  @RequirePermissions('projects.write')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_IMAGE_BYTES },
    }),
  )
  uploadCustomerSignature(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('customerSignatureName') customerSignatureName: string | undefined,
    @Body('customerDesignation') customerDesignation: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.uploadCustomerSignature(
      id,
      file,
      { customerSignatureName, customerDesignation },
      user.userId,
      user.role,
      user.fullName,
    );
  }

  @Get('agreements/:id/customer-signature-image')
  @RequirePermissions('projects.read')
  async getCustomerSignatureImage(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { buffer, mimeType } =
      await this.agreementsService.getCustomerSignatureBuffer(id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('agreements/:id/upload-pdf')
  @RequirePermissions('projects.write')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_PDF_BYTES },
    }),
  )
  uploadAgreementPdf(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('note') note: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.uploadAgreementPdf(
      id,
      file,
      note,
      user.userId,
      user.role,
    );
  }

  // ───────────────────────────────────────────────────────────────
  // GENERAL DOCUMENT REPOSITORY (PRESERVED)
  // ───────────────────────────────────────────────────────────────

  @Get('documents')
  @RequirePermissions('projects.read')
  listDocuments(
    @Query('customerId') customerId?: string,
    @Query('projectId') projectId?: string,
    @Query('category') category?: DocumentCategory,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    return this.agreementsService.listDocuments({
      customerId,
      projectId,
      category,
      search,
      page,
      limit,
      sortBy,
      sortOrder,
    });
  }

  @Post('documents')
  @RequirePermissions('projects.write')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_PDF_BYTES },
    }),
  )
  uploadDocument(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadDocumentMetaDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.uploadDocument(
      dto,
      file,
      user.userId,
      user.role,
    );
  }

  @Post('documents/:id/versions')
  @RequirePermissions('projects.write')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: UPLOAD_LIMITS.MAX_PDF_BYTES },
    }),
  )
  addDocumentVersion(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('note') note: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.addDocumentVersion(
      id,
      file,
      note,
      user.userId,
      user.role,
    );
  }

  @Get('documents/:id/signed-url')
  @RequirePermissions('projects.read')
  getSignedUrl(
    @Param('id') id: string,
    @Query('version') version?: string,
  ) {
    return this.agreementsService.getSignedDownloadUrlForDocument(
      id,
      version ? Number(version) : undefined,
    );
  }

  @Post('documents/preview-pdf')
  @RequirePermissions('dashboard.read')
  async previewPdf(@Body() dto: PreviewPdfDto, @Res() res: Response) {
    const pricing =
      dto.items && dto.items.length > 0
        ? computeDocumentPricing({
            items: dto.items,
            discountPercent: dto.discountPercent,
            gstRatePercent: dto.gstRatePercent,
            supplyType: dto.supplyType,
            otherCharges: dto.otherCharges,
            applyRoundOff: dto.applyRoundOff,
          })
        : null;

    const buffer = await this.lcwPdfService.generateDocumentPdf({
      templateType: dto.templateType,
      documentTitle: dto.documentTitle,
      documentBadge: dto.documentBadge,
      documentNumber: dto.documentNumber,
      issueDate: dto.issueDate || new Date(),
      dueDate: dto.dueDate,
      validUntil: dto.validUntil,
      customer: {
        name: dto.customerName || 'Customer',
        companyName: dto.customerCompany,
        customerCode: dto.customerCode,
        phone: dto.customerPhone,
        email: dto.customerEmail,
        billingAddress: dto.customerAddress,
        gstin: dto.customerGstin,
      },
      project:
        dto.projectName || dto.projectCode
          ? {
              projectCode: dto.projectCode,
              projectName: dto.projectName,
              projectLocation: dto.projectLocation,
              division: dto.division,
              placeOfSupply: dto.placeOfSupply,
            }
          : undefined,
      items: pricing?.items,
      financialSummary: pricing
        ? {
            subtotal: pricing.subtotal,
            discountPercent: pricing.discountPercent,
            discountAmount: pricing.discountAmount,
            taxableValue: pricing.taxableAmount,
            supplyType: pricing.supplyType,
            gstRatePercent: pricing.gstRatePercent,
            cgstAmount: pricing.cgstAmount,
            sgstAmount: pricing.sgstAmount,
            igstAmount: pricing.igstAmount,
            otherCharges: pricing.otherCharges,
            roundOff: pricing.roundOff,
            grandTotal: pricing.grandTotal,
          }
        : undefined,
      terms: dto.terms,
      notes: dto.notes,
      showCustomerSignature:
        dto.templateType === PdfTemplateType.QUOTATION ||
        dto.templateType === PdfTemplateType.AGREEMENT,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${dto.documentNumber}-preview.pdf"`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}

import {
  Body,
  Controller,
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
  IsMongoId,
  IsNumber,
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
  @IsMongoId()
  customerId: string;

  @IsOptional()
  @IsMongoId()
  projectId?: string;

  @IsOptional()
  @IsMongoId()
  quotationId?: string;

  @IsEnum(AgreementType)
  agreementType: AgreementType;

  @IsOptional()
  @IsString()
  @MinLength(2)
  title?: string;

  @IsOptional()
  @IsString()
  templateKey?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contractValue?: number;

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
  companySignatoryName?: string;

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
  title?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  contractValue?: number;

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
  companySignatoryName?: string;

  @IsOptional()
  @IsEnum(AgreementStatus)
  status?: AgreementStatus;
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

  @Get('agreements')
  @RequirePermissions('projects.read')
  listAgreements(
    @Query('customerId') customerId?: string,
    @Query('projectId') projectId?: string,
    @Query('status') status?: AgreementStatus,
    @Query('search') search?: string,
  ) {
    return this.agreementsService.listAgreements({
      customerId,
      projectId,
      status,
      search,
    });
  }

  @Get('agreements/:id')
  @RequirePermissions('projects.read')
  findAgreement(@Param('id') id: string) {
    return this.agreementsService.findAgreementById(id);
  }

  @Get('agreements/:id/pdf')
  @RequirePermissions('projects.read')
  async downloadAgreementPdf(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } =
      await this.agreementsService.generateAgreementPdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('agreements')
  @RequirePermissions('projects.write')
  createAgreement(
    @Body() dto: CreateAgreementDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.agreementsService.createAgreement(dto, user.userId, user.role);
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

  @Get('documents')
  @RequirePermissions('projects.read')
  listDocuments(
    @Query('customerId') customerId?: string,
    @Query('projectId') projectId?: string,
    @Query('category') category?: DocumentCategory,
    @Query('search') search?: string,
  ) {
    return this.agreementsService.listDocuments({
      customerId,
      projectId,
      category,
      search,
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

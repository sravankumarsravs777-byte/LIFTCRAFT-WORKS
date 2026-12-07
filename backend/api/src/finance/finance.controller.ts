import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AdvanceStatus,
  AdvanceTaxTreatment,
  ExpenseCategory,
  GstSupplyType,
  InvoiceStatus,
  InvoiceType,
  PaymentMethod,
  QuotationItemType,
} from '@lcw/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { FinanceService } from './finance.service';

class InlineFinanceCustomerDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsString()
  companyName?: string;

  @IsString()
  @MinLength(10)
  primaryMobile: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  billingAddress?: string;

  @IsOptional()
  @IsString()
  gstNumber?: string;
}

class InvoiceItemDto {
  @IsOptional()
  @IsEnum(QuotationItemType)
  itemType?: QuotationItemType;

  @IsString()
  @MinLength(2)
  description: string;

  @IsOptional()
  @IsString()
  hsnSac?: string;

  @IsNumber()
  @Min(0.01)
  quantity: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;
}

class CreateInvoiceDto {
  @IsOptional()
  @IsMongoId()
  customerId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InlineFinanceCustomerDto)
  newCustomer?: InlineFinanceCustomerDto;

  @IsOptional()
  @IsMongoId()
  projectId?: string;

  @IsOptional()
  @IsMongoId()
  quotationId?: string;

  @IsOptional()
  @IsMongoId()
  agreementId?: string;

  @IsOptional()
  @IsEnum(InvoiceType)
  invoiceType?: InvoiceType;

  @IsOptional()
  @IsIn(['STANDARD', 'BALANCE_ONLY', 'CUMULATIVE_SUMMARY'])
  billingMode?: 'STANDARD' | 'BALANCE_ONLY' | 'CUMULATIVE_SUMMARY';

  @IsOptional()
  @IsString()
  milestoneLabel?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  milestonePercent?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items?: InvoiceItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsIn([InvoiceStatus.DRAFT, InvoiceStatus.ISSUED])
  status?: InvoiceStatus.DRAFT | InvoiceStatus.ISSUED;

  @IsOptional()
  @IsString()
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class UpdateInvoiceDraftDto {
  @IsOptional()
  @IsEnum(InvoiceType)
  invoiceType?: InvoiceType;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items?: InvoiceItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class IssueDateDto {
  @IsOptional()
  @IsDateString()
  issueDate?: string;
}

class CancelDocDto {
  @IsString()
  @MinLength(3)
  reason: string;
}

class CreateAdjustmentNoteDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items: InvoiceItemDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class CreateAdvanceDto {
  @IsOptional()
  @IsMongoId()
  customerId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => InlineFinanceCustomerDto)
  newCustomer?: InlineFinanceCustomerDto;

  @IsOptional()
  @IsMongoId()
  projectId?: string;

  @IsOptional()
  @IsMongoId()
  agreementId?: string;

  @IsOptional()
  @IsMongoId()
  quotationId?: string;

  @IsString()
  @MinLength(2)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  agreedContractValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  advancePercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  requestedAmount?: number;

  @IsOptional()
  @IsEnum(AdvanceTaxTreatment)
  taxTreatment?: AdvanceTaxTreatment;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  requestDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  issueImmediately?: boolean;
}

class UpdateAdvanceDraftDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  requestedAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  advancePercent?: number;

  @IsOptional()
  @IsEnum(AdvanceTaxTreatment)
  taxTreatment?: AdvanceTaxTreatment;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class CreateMilestoneInvoiceDto {
  @IsString()
  @MinLength(2)
  milestoneLabel: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  milestonePercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  agreedContractValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsBoolean()
  issueImmediately?: boolean;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class CreateFinalInvoiceDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  originalContractValue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  approvedAdditionalWork?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discountAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  gstRatePercent?: number;

  @IsOptional()
  @IsEnum(GstSupplyType)
  supplyType?: GstSupplyType;

  @IsOptional()
  @IsString()
  placeOfSupply?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherCharges?: number;

  @IsOptional()
  @IsBoolean()
  applyRoundOff?: boolean;

  @IsOptional()
  @IsIn(['BALANCE_ONLY', 'CUMULATIVE_SUMMARY'])
  billingMode?: 'BALANCE_ONLY' | 'CUMULATIVE_SUMMARY';

  @IsOptional()
  @IsBoolean()
  issueImmediately?: boolean;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class RecordPaymentDto {
  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsOptional()
  @IsString()
  customMethodLabel?: string;

  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class RecordRefundDto {
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @IsString()
  @MinLength(3)
  refundReason: string;

  @IsOptional()
  @IsDateString()
  paidAt?: string;
}

class CreateExpenseDto {
  @IsString()
  @MinLength(2)
  title: string;

  @IsEnum(ExpenseCategory)
  category: ExpenseCategory;

  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsMongoId()
  projectId?: string;

  @IsOptional()
  @IsString()
  vendorName?: string;

  @IsOptional()
  @IsDateString()
  incurredAt?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiTags('Finance')
@ApiBearerAuth()
@Controller('finance')
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Get('summary')
  @RequirePermissions('finance.read')
  getSummary() {
    return this.financeService.getSummaryAndMonthlyAnalytics();
  }

  @Get('gst-report')
  @RequirePermissions('finance.read')
  getGstReport() {
    return this.financeService.getGstReport();
  }

  @Get('projects/:projectId/summary')
  @RequirePermissions('finance.read')
  getProjectSummary(@Param('projectId') projectId: string) {
    return this.financeService.getProjectFinancialSummary(projectId);
  }

  @Post('projects/:projectId/milestone-invoice')
  @RequirePermissions('finance.write')
  createMilestoneInvoice(
    @Param('projectId') projectId: string,
    @Body() dto: CreateMilestoneInvoiceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.createProjectMilestoneInvoice(
      projectId,
      dto,
      user.userId,
      user.role,
    );
  }

  @Post('projects/:projectId/final-invoice')
  @RequirePermissions('finance.write')
  createFinalInvoice(
    @Param('projectId') projectId: string,
    @Body() dto: CreateFinalInvoiceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.createProjectFinalInvoice(
      projectId,
      dto,
      user.userId,
      user.role,
    );
  }

  @Get('customers/:customerId/statement')
  @RequirePermissions('finance.read')
  getCustomerStatement(@Param('customerId') customerId: string) {
    return this.financeService.getCustomerStatement(customerId);
  }

  // Advances
  @Get('advances')
  @RequirePermissions('finance.read')
  listAdvances(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: AdvanceStatus,
    @Query('customerId') customerId?: string,
    @Query('projectId') projectId?: string,
    @Query('search') search?: string,
  ) {
    return this.financeService.listAdvances({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      status,
      customerId,
      projectId,
      search,
    });
  }

  @Get('advances/:id')
  @RequirePermissions('finance.read')
  findAdvance(@Param('id') id: string) {
    return this.financeService.findAdvanceById(id);
  }

  @Get('advances/:id/pdf')
  @RequirePermissions('finance.read')
  async downloadAdvancePdf(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } =
      await this.financeService.generateAdvancePdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('advances')
  @RequirePermissions('finance.write')
  createAdvance(
    @Body() dto: CreateAdvanceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.createAdvance(dto, user.userId, user.role);
  }

  @Patch('advances/:id')
  @RequirePermissions('finance.write')
  updateAdvanceDraft(
    @Param('id') id: string,
    @Body() dto: UpdateAdvanceDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.updateAdvanceDraft(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @Post('advances/:id/issue')
  @RequirePermissions('finance.write')
  issueAdvance(
    @Param('id') id: string,
    @Body() dto: IssueDateDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.issueAdvance(
      id,
      dto.issueDate,
      user.userId,
      user.role,
    );
  }

  @Post('advances/:id/cancel')
  @RequirePermissions('finance.write')
  cancelAdvance(
    @Param('id') id: string,
    @Body() dto: CancelDocDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.cancelAdvance(
      id,
      dto.reason,
      user.userId,
      user.role,
    );
  }

  @Post('advances/:id/payments')
  @RequirePermissions('finance.write')
  recordAdvancePayment(
    @Param('id') id: string,
    @Body() dto: RecordPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.recordAdvancePayment(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  // Invoices
  @Get('invoices')
  @RequirePermissions('finance.read')
  listInvoices(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: InvoiceStatus,
    @Query('invoiceType') invoiceType?: InvoiceType,
    @Query('customerId') customerId?: string,
    @Query('projectId') projectId?: string,
    @Query('search') search?: string,
  ) {
    return this.financeService.listInvoices({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      status,
      invoiceType,
      customerId,
      projectId,
      search,
    });
  }

  @Get('invoices/:id')
  @RequirePermissions('finance.read')
  findInvoice(@Param('id') id: string) {
    return this.financeService.findInvoiceById(id);
  }

  @Get('invoices/:id/pdf')
  @RequirePermissions('finance.read')
  async downloadInvoicePdf(@Param('id') id: string, @Res() res: Response) {
    const { filename, buffer } =
      await this.financeService.generateInvoicePdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('invoices')
  @RequirePermissions('finance.write')
  createInvoice(
    @Body() dto: CreateInvoiceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.createInvoice(dto, user.userId, user.role);
  }

  @Patch('invoices/:id')
  @RequirePermissions('finance.write')
  updateInvoiceDraft(
    @Param('id') id: string,
    @Body() dto: UpdateInvoiceDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.updateInvoiceDraft(
      id,
      dto,
      user.userId,
      user.role,
    );
  }

  @Post('invoices/:id/issue')
  @RequirePermissions('finance.write')
  issueInvoice(
    @Param('id') id: string,
    @Body() dto: IssueDateDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.issueInvoice(
      id,
      dto.issueDate,
      user.userId,
      user.role,
    );
  }

  @Post('invoices/:id/cancel')
  @RequirePermissions('finance.write')
  cancelInvoice(
    @Param('id') id: string,
    @Body() dto: CancelDocDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.cancelInvoice(
      id,
      dto.reason,
      user.userId,
      user.role,
    );
  }

  @Post('invoices/:id/credit-note')
  @RequirePermissions('finance.write')
  createCreditNote(
    @Param('id') id: string,
    @Body() dto: CreateAdjustmentNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.createAdjustmentNote(
      id,
      InvoiceType.CREDIT_NOTE,
      dto,
      user.userId,
      user.role,
    );
  }

  @Post('invoices/:id/debit-note')
  @RequirePermissions('finance.write')
  createDebitNote(
    @Param('id') id: string,
    @Body() dto: CreateAdjustmentNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.createAdjustmentNote(
      id,
      InvoiceType.DEBIT_NOTE,
      dto,
      user.userId,
      user.role,
    );
  }

  // Payments & Receipts
  @Get('payments')
  @RequirePermissions('finance.read')
  listPayments(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('invoiceId') invoiceId?: string,
    @Query('advanceId') advanceId?: string,
    @Query('customerId') customerId?: string,
  ) {
    return this.financeService.listPayments({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      invoiceId,
      advanceId,
      customerId,
    });
  }

  @Get('payments/:id/pdf')
  @RequirePermissions('finance.read')
  async downloadPaymentReceiptPdf(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { filename, buffer } =
      await this.financeService.generatePaymentReceiptPdfBuffer(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Post('invoices/:id/payments')
  @RequirePermissions('finance.write')
  recordPayment(
    @Param('id') id: string,
    @Body() dto: RecordPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.recordPayment(id, dto, user.userId, user.role);
  }

  @Post('payments/:id/refund')
  @RequirePermissions('finance.write')
  recordRefund(
    @Param('id') id: string,
    @Body() dto: RecordRefundDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.recordRefund(id, dto, user.userId, user.role);
  }

  // Expenses
  @Get('expenses')
  @RequirePermissions('finance.read')
  listExpenses(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('category') category?: ExpenseCategory,
  ) {
    return this.financeService.listExpenses({
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      category,
    });
  }

  @Post('expenses')
  @RequirePermissions('finance.write')
  createExpense(
    @Body() dto: CreateExpenseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.createExpense(dto, user.userId, user.role);
  }
}

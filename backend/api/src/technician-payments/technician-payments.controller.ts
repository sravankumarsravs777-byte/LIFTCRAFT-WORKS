import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PaymentMethod } from '@lcw/shared';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
  RequireVerifiedTechnician,
} from '../common/decorators/auth.decorators';
import { TechnicianPaymentsService } from './technician-payments.service';

@Controller()
export class TechnicianPaymentsController {
  constructor(private readonly service: TechnicianPaymentsService) {}

  @Get('finance/technician-payments')
  @RequirePermissions('finance.read')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.service.list(user, query);
  }

  @Post('finance/technician-payments')
  @RequirePermissions('finance.write')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.create(user, body);
  }

  @Post('finance/technician-payments/:id/supervisor-approve')
  @RequirePermissions('projects.write')
  supervisorApprove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.service.supervisorApprove(user, id);
  }

  @Post('finance/technician-payments/:id/finance-approve')
  @RequirePermissions('finance.write')
  financeApprove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.service.financeApprove(user, id);
  }

  @Post('finance/technician-payments/:id/mark-paid')
  @RequirePermissions('finance.write')
  markPaid(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body()
    body: {
      paidAmount: number;
      paymentMethod?: PaymentMethod;
      transactionRef: string;
      paidAt?: string;
    },
  ) {
    return this.service.markPaid(user, id, body);
  }

  @Get('finance/technician-payments/:id/slip-pdf')
  @RequirePermissions('finance.read')
  async downloadSlip(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const buffer = await this.service.generateSlipPdf(id, false);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="tech-slip-${id}.pdf"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  }

  @Get('finance/technician-payments/:id/voucher-pdf')
  @RequirePermissions('finance.read')
  async downloadVoucher(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const buffer = await this.service.generateSlipPdf(id, true);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="tech-voucher-${id}.pdf"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  }

  @Get('mobile/payment-slips')
  @RequireVerifiedTechnician()
  async listMobileSlips(@CurrentUser() user: AuthenticatedUser) {
    const items = await this.service.listSelfSlips(user);
    return { items };
  }

  @Get('mobile/payment-slips/:id/pdf')
  @RequireVerifiedTechnician()
  async downloadMobileSlipPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const buffer = await this.service.generateSlipPdf(
      id,
      false,
      user.technicianId,
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="payment-slip-${id}.pdf"`,
      'Cache-Control': 'private, no-store',
    });
    res.send(buffer);
  }
}

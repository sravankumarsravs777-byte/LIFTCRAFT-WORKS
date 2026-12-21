import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { PipelineService } from './pipeline.service';

@Controller()
export class PipelineController {
  constructor(private readonly pipeline: PipelineService) {}

  @Get('site-surveys')
  @RequirePermissions('projects.read')
  listSiteSurveys(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.pipeline.listSiteSurveys(user, query);
  }

  @Post('site-surveys')
  @RequirePermissions('projects.write')
  createSiteSurvey(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.pipeline.createSiteSurvey(user, body);
  }

  @Post('site-surveys/:id/approve')
  @RequirePermissions('projects.write')
  approveSiteSurvey(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.pipeline.approveSiteSurvey(user, id);
  }

  @Post('site-surveys/:id/convert-to-quotation')
  @RequirePermissions('quotations.write')
  convertSurvey(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.pipeline.convertSurveyToQuotation(user, id);
  }

  @Get('work-orders')
  @RequirePermissions('projects.read')
  listWorkOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.pipeline.listWorkOrders(user, query);
  }

  @Post('work-orders')
  @RequirePermissions('projects.write')
  createWorkOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: Record<string, unknown>,
  ) {
    return this.pipeline.createWorkOrder(user, body);
  }

  @Post('work-orders/:id/convert-to-project')
  @RequirePermissions('projects.write')
  convertWorkOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.pipeline.convertWorkOrderToProject(user, id);
  }
}

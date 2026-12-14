import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  RawBodyRequest,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IntegrationChannel } from '@lcw/shared';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Request, Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
  RequirePermissions,
} from '../common/decorators/auth.decorators';
import { IntegrationsService } from './integrations.service';

class UpdateIntegrationDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  connectedAccount?: string;
}

class OfficialReplyDto {
  @IsIn([IntegrationChannel.WHATSAPP_BUSINESS, IntegrationChannel.INSTAGRAM])
  channel: IntegrationChannel.WHATSAPP_BUSINESS | IntegrationChannel.INSTAGRAM;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  templateName?: string;
}

@ApiTags('Integrations & Webhooks')
@Controller()
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  @Public()
  @Get('webhooks/meta')
  verifyMeta(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') verifyToken: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ) {
    const plainChallenge = this.integrationsService.verifyMetaWebhook(
      mode,
      verifyToken,
      challenge,
    );
    return res.status(200).type('text/plain').send(plainChallenge);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Post('webhooks/meta')
  receiveMeta(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    const raw =
      req.rawBody ||
      (typeof payload === 'object' ? Buffer.from(JSON.stringify(payload)) : undefined);
    return this.integrationsService.processMetaWebhook(raw, signature, payload);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Post('webhooks/google-ads')
  receiveGoogleAds(@Body() payload: Record<string, unknown>) {
    return this.integrationsService.processGoogleAdsWebhook(payload);
  }

  @ApiBearerAuth()
  @Get('integrations')
  listIntegrations(@CurrentUser() user: AuthenticatedUser) {
    return this.integrationsService.listIntegrations(user.role);
  }

  @ApiBearerAuth()
  @Patch('integrations/:channel')
  updateIntegration(
    @Param('channel') channel: IntegrationChannel,
    @Body() dto: UpdateIntegrationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.integrationsService.updateIntegration(
      channel,
      dto,
      user.userId,
      user.role,
    );
  }

  @ApiBearerAuth()
  @Post('integrations/:channel/test')
  testIntegration(
    @Param('channel') channel: IntegrationChannel,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.integrationsService.testIntegrationConnection(
      channel,
      user.userId,
      user.role,
    );
  }

  @ApiBearerAuth()
  @Get('integrations/webhook-events')
  listWebhookEvents(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
  ) {
    return this.integrationsService.listWebhookEvents(
      user.role,
      limit ? Number(limit) : 50,
    );
  }

  @ApiBearerAuth()
  @Post('integrations/webhook-events/:id/retry')
  retryWebhookEvent(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.integrationsService.retryWebhookEvent(id, user.userId, user.role);
  }

  @ApiBearerAuth()
  @Get('enquiries/:id/messages')
  @RequirePermissions('enquiries.read')
  getMessages(@Param('id') id: string) {
    return this.integrationsService.getLeadMessages(id);
  }

  @ApiBearerAuth()
  @Post('enquiries/:id/messages/reply')
  @RequirePermissions('enquiries.write')
  sendReply(
    @Param('id') id: string,
    @Body() dto: OfficialReplyDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.integrationsService.sendOfficialReply(
      id,
      dto,
      user.userId,
      user.role,
    );
  }
}

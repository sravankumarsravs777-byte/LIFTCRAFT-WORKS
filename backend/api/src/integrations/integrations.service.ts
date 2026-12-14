import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  EnquirySource,
  IntegrationChannel,
  IntegrationConnectionStatus,
  LeadMessageDirection,
  LeadPriority,
  ServiceCategory,
  UserRole,
  WebhookEventStatus,
} from '@lcw/shared';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { getAppConfig } from '../config/env.config';
import { EnquiriesService } from '../enquiries/enquiries.service';
import { Enquiry, EnquiryDocument } from '../enquiries/enquiry.schema';
import {
  IntegrationConfig,
  IntegrationConfigDocument,
  LeadMessage,
  LeadMessageDocument,
  WebhookEventLog,
  WebhookEventLogDocument,
} from './integration.schema';

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeEventPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const clone = { ...(raw as Record<string, unknown>) };
  if ('google_key' in clone) clone.google_key = '[REDACTED]';
  if ('access_token' in clone) clone.access_token = '[REDACTED]';
  return clone;
}

@Injectable()
export class IntegrationsService {
  constructor(
    @InjectModel(IntegrationConfig.name)
    private readonly configModel: Model<IntegrationConfigDocument>,
    @InjectModel(WebhookEventLog.name)
    private readonly webhookLogModel: Model<WebhookEventLogDocument>,
    @InjectModel(LeadMessage.name)
    private readonly messageModel: Model<LeadMessageDocument>,
    @InjectModel(Enquiry.name)
    private readonly enquiryModel: Model<EnquiryDocument>,
    private readonly enquiriesService: EnquiriesService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private assertSuperAdmin(role: string) {
    if (role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Only Super Admin can view or configure Lead Source Integrations.',
      );
    }
  }

  private async upsertChannelStatus(
    channel: IntegrationChannel,
    patch: Partial<IntegrationConfig>,
  ) {
    await this.configModel.updateOne(
      { channel },
      { $set: { channel, ...patch } },
      { upsert: true },
    );
  }

  verifyMetaWebhook(mode?: string, verifyToken?: string, challenge?: string): string {
    const cfg = getAppConfig().integrations;
    if (!cfg?.metaWebhookVerifyToken) {
      throw new ServiceUnavailableException(
        'META_WEBHOOK_VERIFY_TOKEN is not configured.',
      );
    }
    if (
      mode !== 'subscribe' ||
      !verifyToken ||
      !timingSafeEqualStr(verifyToken, cfg.metaWebhookVerifyToken)
    ) {
      throw new ForbiddenException('Invalid Meta webhook verify token.');
    }
    return challenge || '';
  }

  verifyMetaSignature(rawBody: Buffer | undefined, signatureHeader?: string): void {
    const appSecret = getAppConfig().integrations?.metaAppSecret;
    if (!appSecret) {
      throw new ServiceUnavailableException('META_APP_SECRET is not configured.');
    }
    if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
      throw new UnauthorizedException('Missing or malformed Meta webhook signature.');
    }
    const expected = `sha256=${crypto
      .createHmac('sha256', appSecret)
      .update(rawBody)
      .digest('hex')}`;
    if (!timingSafeEqualStr(signatureHeader, expected)) {
      throw new UnauthorizedException('Invalid Meta webhook signature.');
    }
  }

  private async isChannelEnabled(channel: IntegrationChannel): Promise<boolean> {
    const cfg = await this.configModel.findOne({ channel }).lean();
    return cfg ? cfg.enabled !== false : true;
  }

  async processMetaWebhook(
    rawBody: Buffer | undefined,
    signatureHeader: string | undefined,
    payload: Record<string, unknown>,
  ) {
    this.verifyMetaSignature(rawBody, signatureHeader);

    const objectType = String(payload?.object || '');
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];
    const results: Array<{ channel: string; eventId?: string; status: string }> = [];

    for (const rawEntry of entries) {
      const entry = rawEntry as Record<string, unknown>;

      // 1. WhatsApp & Leadgen Changes
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const rawChange of changes) {
        const change = rawChange as Record<string, unknown>;
        const field = String(change?.field || '');
        const value = (change?.value || {}) as Record<string, unknown>;

        if (field === 'messages' || objectType === 'whatsapp_business_account') {
          const waRes = await this.handleWhatsAppMessagesChange(value);
          results.push(...waRes);
        } else if (field === 'leadgen') {
          const lgRes = await this.handleMetaLeadgenChange(value);
          results.push(lgRes);
        }
      }

      // 2. Instagram Messaging DMs
      const messaging = Array.isArray(entry?.messaging) ? entry.messaging : [];
      if (objectType === 'instagram' || messaging.length > 0) {
        for (const rawMsg of messaging) {
          const igRes = await this.handleInstagramDmEvent(
            rawMsg as Record<string, unknown>,
          );
          if (igRes) results.push(igRes);
        }
      }
    }

    return { received: true, processed: results.length, results };
  }

  private async handleWhatsAppMessagesChange(value: Record<string, unknown>) {
    const channel = IntegrationChannel.WHATSAPP_BUSINESS;
    if (!(await this.isChannelEnabled(channel))) {
      return [{ channel, status: 'DISABLED' }];
    }

    const contacts = Array.isArray(value.contacts)
      ? (value.contacts as Array<Record<string, unknown>>)
      : [];
    const messages = Array.isArray(value.messages)
      ? (value.messages as Array<Record<string, unknown>>)
      : [];
    const out: Array<{ channel: string; eventId?: string; status: string }> = [];

    for (const msg of messages) {
      const msgId = String(msg.id || '').trim();
      const fromPhone = String(msg.from || '').trim();
      if (!msgId || !fromPhone) continue;

      const idempotencyKey = `WHATSAPP:${msgId}`;
      const existingLog = await this.webhookLogModel
        .findOne({ idempotencyKey })
        .lean();
      if (existingLog) {
        out.push({ channel, eventId: msgId, status: 'DUPLICATE' });
        continue;
      }

      const logDoc = await this.webhookLogModel.create({
        channel,
        eventType: 'WHATSAPP_MESSAGE',
        idempotencyKey,
        externalEventId: msgId,
        signatureVerified: true,
        status: WebhookEventStatus.RECEIVED,
        sanitizedPayload: { from: fromPhone, msgId, type: msg.type },
        receivedAt: new Date(),
      });

      try {
        const contact = contacts.find((c) => String(c.wa_id || '') === fromPhone);
        const profile = (contact?.profile || {}) as Record<string, unknown>;
        const senderName = String(profile.name || `WhatsApp User ${fromPhone}`);
        const textBody = String(
          (msg.text as Record<string, unknown> | undefined)?.body ||
            (msg.button as Record<string, unknown> | undefined)?.text ||
            `[${String(msg.type || 'message')} received]`,
        );

        const conversationId = `WA:${fromPhone}`;
        let enquiry = await this.enquiryModel
          .findOne({ conversationId })
          .sort({ createdAt: -1 });

        let enquiryId: Types.ObjectId;
        if (!enquiry) {
          const ingested = await this.enquiriesService.ingestExternalLead({
            source: EnquirySource.WHATSAPP,
            sourcePlatform: 'WHATSAPP_BUSINESS',
            customerName: senderName,
            mobile: fromPhone,
            serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
            location: 'WhatsApp Enquiry',
            projectDescription: textBody,
            externalLeadId: fromPhone,
            externalMessageId: msgId,
            conversationId,
            receivedAt: new Date(),
          });
          enquiryId = new Types.ObjectId(String(ingested.enquiry._id));
        } else {
          enquiryId = enquiry._id;
        }

        const msgTs = msg.timestamp
          ? new Date(Number(msg.timestamp) * 1000)
          : new Date();
        const windowExpiresAt = new Date(msgTs.getTime() + 24 * 3600 * 1000);

        await this.messageModel.updateOne(
          { externalMessageId: msgId },
          {
            $setOnInsert: {
              enquiryId,
              channel: IntegrationChannel.WHATSAPP_BUSINESS,
              direction: LeadMessageDirection.INBOUND,
              externalMessageId: msgId,
              conversationId,
              senderHandle: fromPhone,
              body: textBody,
              messageType: String(msg.type || 'text'),
              deliveryStatus: 'RECEIVED',
              windowExpiresAt,
            },
          },
          { upsert: true },
        );

        logDoc.status = WebhookEventStatus.PROCESSED;
        logDoc.enquiryId = enquiryId;
        logDoc.processedAt = new Date();
        await logDoc.save();

        await this.upsertChannelStatus(channel, {
          status: IntegrationConnectionStatus.CONNECTED,
          lastWebhookReceivedAt: new Date(),
          lastSuccessfulSyncAt: new Date(),
          lastError: undefined,
          reconnectRequired: false,
        });

        out.push({ channel, eventId: msgId, status: 'PROCESSED' });
      } catch (err) {
        logDoc.status = WebhookEventStatus.FAILED;
        logDoc.retryCount = (logDoc.retryCount || 0) + 1;
        logDoc.lastError = err instanceof Error ? err.message : 'Processing failed';
        await logDoc.save();
        await this.upsertChannelStatus(channel, {
          status: IntegrationConnectionStatus.ERROR,
          lastWebhookReceivedAt: new Date(),
          lastError: logDoc.lastError,
        });
        out.push({ channel, eventId: msgId, status: 'FAILED' });
      }
    }

    return out;
  }

  private async handleInstagramDmEvent(event: Record<string, unknown>) {
    const message = (event.message || {}) as Record<string, unknown>;
    if (!message || message.is_echo) return null;

    const sender = (event.sender || {}) as Record<string, unknown>;
    const senderId = String(sender.id || '').trim();
    const mid = String(message.mid || '').trim();
    if (!senderId || !mid) return null;

    const channel = IntegrationChannel.INSTAGRAM;
    if (!(await this.isChannelEnabled(channel))) {
      return { channel, eventId: mid, status: 'DISABLED' };
    }

    const idempotencyKey = `INSTAGRAM_DM:${mid}`;
    const existingLog = await this.webhookLogModel.findOne({ idempotencyKey }).lean();
    if (existingLog) {
      return { channel, eventId: mid, status: 'DUPLICATE' };
    }

    const logDoc = await this.webhookLogModel.create({
      channel,
      eventType: 'INSTAGRAM_DM',
      idempotencyKey,
      externalEventId: mid,
      signatureVerified: true,
      status: WebhookEventStatus.RECEIVED,
      sanitizedPayload: { senderId, mid },
      receivedAt: new Date(),
    });

    try {
      const textBody = String(message.text || '[Instagram attachment received]');
      const conversationId = `IG:${senderId}`;
      let enquiry = await this.enquiryModel
        .findOne({ conversationId })
        .sort({ createdAt: -1 });

      let enquiryId: Types.ObjectId;
      if (!enquiry) {
        const ingested = await this.enquiriesService.ingestExternalLead({
          source: EnquirySource.INSTAGRAM_DM,
          sourcePlatform: 'INSTAGRAM',
          customerName: `Instagram User (${senderId.slice(-6)})`,
          serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
          location: 'Instagram Direct Message',
          projectDescription: textBody,
          externalLeadId: senderId,
          externalMessageId: mid,
          conversationId,
          receivedAt: new Date(),
        });
        enquiryId = new Types.ObjectId(String(ingested.enquiry._id));
      } else {
        enquiryId = enquiry._id;
      }

      const ts = event.timestamp ? new Date(Number(event.timestamp)) : new Date();
      const windowExpiresAt = new Date(ts.getTime() + 24 * 3600 * 1000);

      await this.messageModel.updateOne(
        { externalMessageId: mid },
        {
          $setOnInsert: {
            enquiryId,
            channel: IntegrationChannel.INSTAGRAM,
            direction: LeadMessageDirection.INBOUND,
            externalMessageId: mid,
            conversationId,
            senderHandle: senderId,
            body: textBody,
            messageType: 'text',
            deliveryStatus: 'RECEIVED',
            windowExpiresAt,
          },
        },
        { upsert: true },
      );

      logDoc.status = WebhookEventStatus.PROCESSED;
      logDoc.enquiryId = enquiryId;
      logDoc.processedAt = new Date();
      await logDoc.save();

      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.CONNECTED,
        lastWebhookReceivedAt: new Date(),
        lastSuccessfulSyncAt: new Date(),
        lastError: undefined,
        reconnectRequired: false,
      });

      return { channel, eventId: mid, status: 'PROCESSED' };
    } catch (err) {
      logDoc.status = WebhookEventStatus.FAILED;
      logDoc.retryCount = (logDoc.retryCount || 0) + 1;
      logDoc.lastError = err instanceof Error ? err.message : 'Processing failed';
      await logDoc.save();
      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.ERROR,
        lastWebhookReceivedAt: new Date(),
        lastError: logDoc.lastError,
      });
      return { channel, eventId: mid, status: 'FAILED' };
    }
  }

  private async handleMetaLeadgenChange(value: Record<string, unknown>) {
    const channel = IntegrationChannel.FACEBOOK_LEAD_ADS;
    const leadgenId = String(value.leadgen_id || '').trim();
    if (!leadgenId) {
      return { channel, status: 'IGNORED_NO_ID' };
    }

    const idempotencyKey = `META_LEADGEN:${leadgenId}`;
    const existingLog = await this.webhookLogModel.findOne({ idempotencyKey }).lean();
    if (existingLog) {
      return { channel, eventId: leadgenId, status: 'DUPLICATE' };
    }

    const logDoc = await this.webhookLogModel.create({
      channel,
      eventType: 'META_LEADGEN',
      idempotencyKey,
      externalEventId: leadgenId,
      signatureVerified: true,
      status: WebhookEventStatus.RECEIVED,
      sanitizedPayload: {
        leadgenId,
        formId: value.form_id,
        adId: value.ad_id,
        pageId: value.page_id,
      },
      receivedAt: new Date(),
    });

    try {
      const result = await this.fetchAndIngestMetaLead(leadgenId, value);
      logDoc.status = result.duplicate
        ? WebhookEventStatus.DUPLICATE
        : WebhookEventStatus.PROCESSED;
      logDoc.enquiryId = new Types.ObjectId(String(result.enquiry._id));
      logDoc.processedAt = new Date();
      await logDoc.save();

      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.CONNECTED,
        lastWebhookReceivedAt: new Date(),
        lastSuccessfulSyncAt: new Date(),
        lastError: undefined,
        reconnectRequired: false,
      });

      return { channel, eventId: leadgenId, status: logDoc.status };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Meta Graph error';
      const isTokenExpired =
        msg.includes('TOKEN_EXPIRED') || msg.includes('190') || msg.includes('401');

      logDoc.status = WebhookEventStatus.FAILED;
      logDoc.retryCount = (logDoc.retryCount || 0) + 1;
      logDoc.lastError = msg;
      await logDoc.save();

      await this.upsertChannelStatus(channel, {
        status: isTokenExpired
          ? IntegrationConnectionStatus.TOKEN_EXPIRED
          : IntegrationConnectionStatus.ERROR,
        lastWebhookReceivedAt: new Date(),
        lastError: msg,
        reconnectRequired: isTokenExpired,
      });

      return { channel, eventId: leadgenId, status: 'FAILED' };
    }
  }

  private async fetchAndIngestMetaLead(
    leadgenId: string,
    webhookValue: Record<string, unknown>,
  ) {
    const pageToken = getAppConfig().integrations?.metaPageAccessToken;
    if (!pageToken) {
      throw new Error('META_PAGE_ACCESS_TOKEN is not configured');
    }

    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(
      leadgenId,
    )}?fields=id,created_time,field_data,ad_id,ad_name,campaign_id,campaign_name,form_id,platform`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${pageToken}` },
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok || data.error) {
      const errObj = (data.error || {}) as Record<string, unknown>;
      const code = errObj.code;
      if (res.status === 401 || code === 190) {
        throw new Error(
          `TOKEN_EXPIRED: Meta Graph API error 190 (${String(
            errObj.message || 'Access token expired',
          )})`,
        );
      }
      throw new Error(
        `Meta Graph API error (${res.status}): ${String(
          errObj.message || 'Failed to retrieve lead details',
        )}`,
      );
    }

    const fields = new Map<string, string>();
    const rawFields = Array.isArray(data.field_data)
      ? (data.field_data as Array<{ name?: string; values?: string[] }>)
      : [];
    for (const f of rawFields) {
      if (f.name && Array.isArray(f.values) && f.values[0]) {
        fields.set(f.name.toLowerCase(), String(f.values[0]));
      }
    }

    const customerName =
      fields.get('full_name') ||
      [fields.get('first_name'), fields.get('last_name')]
        .filter(Boolean)
        .join(' ') ||
      'Meta Ad Lead';
    const platformRaw = String(data.platform || '').toLowerCase();
    const isIgAd = platformRaw === 'ig' || platformRaw === 'instagram';

    return this.enquiriesService.ingestExternalLead({
      source: isIgAd
        ? EnquirySource.INSTAGRAM_LEAD_AD
        : EnquirySource.FACEBOOK_LEAD_AD,
      sourcePlatform: isIgAd ? 'INSTAGRAM_LEAD_ADS' : 'FACEBOOK_LEAD_ADS',
      customerName,
      mobile: fields.get('phone_number') || fields.get('mobile'),
      email: fields.get('email'),
      location: fields.get('city') || fields.get('location') || 'Meta Lead Form',
      projectDescription:
        fields.get('comments') ||
        fields.get('service') ||
        'Submitted via Meta Lead Ad Form',
      campaignId: (data.campaign_id as string | undefined) || undefined,
      campaignName: (data.campaign_name as string | undefined) || undefined,
      adId:
        (data.ad_id as string | undefined) ||
        (webhookValue.ad_id ? String(webhookValue.ad_id) : undefined),
      adName: (data.ad_name as string | undefined) || undefined,
      formId:
        (data.form_id as string | undefined) ||
        (webhookValue.form_id ? String(webhookValue.form_id) : undefined),
      externalLeadId: leadgenId,
      idempotencyKey: `META_LEADGEN:${leadgenId}`,
      receivedAt: data.created_time ? new Date(String(data.created_time)) : new Date(),
    });
  }

  async processGoogleAdsWebhook(payload: Record<string, unknown>) {
    const channel = IntegrationChannel.GOOGLE_ADS;
    const expectedKey = getAppConfig().integrations?.googleAdsWebhookKey;
    if (!expectedKey) {
      throw new ServiceUnavailableException(
        'GOOGLE_ADS_WEBHOOK_KEY is not configured.',
      );
    }

    const providedKey = typeof payload?.google_key === 'string' ? payload.google_key : '';
    if (!providedKey || !timingSafeEqualStr(providedKey, expectedKey)) {
      throw new UnauthorizedException('Invalid Google Ads webhook key.');
    }

    if (!(await this.isChannelEnabled(channel))) {
      return { received: true, status: 'DISABLED' };
    }

    const leadId = String(payload?.lead_id || '').trim();
    if (!leadId) {
      throw new BadRequestException('Google Ads payload requires lead_id.');
    }

    const idempotencyKey = `GOOGLE_ADS:${leadId}`;
    const existingLog = await this.webhookLogModel.findOne({ idempotencyKey }).lean();
    if (existingLog) {
      return { received: true, duplicate: true, leadId };
    }

    const logDoc = await this.webhookLogModel.create({
      channel,
      eventType: 'GOOGLE_ADS_LEAD_FORM',
      idempotencyKey,
      externalEventId: leadId,
      signatureVerified: true,
      status: WebhookEventStatus.RECEIVED,
      sanitizedPayload: sanitizeEventPayload(payload),
      receivedAt: new Date(),
    });

    try {
      const cols = Array.isArray(payload.user_column_data)
        ? (payload.user_column_data as Array<Record<string, unknown>>)
        : [];
      const colMap = new Map<string, string>();
      for (const col of cols) {
        const colId = String(col.column_id || col.column_name || '').toUpperCase();
        const val = String(col.string_value || '').trim();
        if (colId && val) colMap.set(colId, val);
      }

      const customerName =
        colMap.get('FULL_NAME') ||
        [colMap.get('FIRST_NAME'), colMap.get('LAST_NAME')]
          .filter(Boolean)
          .join(' ') ||
        'Google Ads Lead';

      const ingested = await this.enquiriesService.ingestExternalLead({
        source: EnquirySource.GOOGLE_ADS,
        sourcePlatform: 'GOOGLE_ADS',
        customerName,
        mobile: colMap.get('PHONE_NUMBER') || colMap.get('MOBILE'),
        email: colMap.get('EMAIL'),
        location:
          colMap.get('CITY') || colMap.get('POSTAL_CODE') || 'Google Ads Lead Form',
        projectDescription:
          colMap.get('COMMENTS') ||
          colMap.get('COMPANY_NAME') ||
          'Submitted via Google Ads Lead Form Asset',
        priority: LeadPriority.HIGH,
        campaignId: payload.campaign_id ? String(payload.campaign_id) : undefined,
        adId: payload.adgroup_id ? String(payload.adgroup_id) : undefined,
        formId: payload.form_id ? String(payload.form_id) : undefined,
        externalLeadId: leadId,
        idempotencyKey,
      });

      logDoc.status = ingested.duplicate
        ? WebhookEventStatus.DUPLICATE
        : WebhookEventStatus.PROCESSED;
      logDoc.enquiryId = new Types.ObjectId(String(ingested.enquiry._id));
      logDoc.processedAt = new Date();
      await logDoc.save();

      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.CONNECTED,
        lastWebhookReceivedAt: new Date(),
        lastSuccessfulSyncAt: new Date(),
        lastError: undefined,
        reconnectRequired: false,
      });

      return {
        received: true,
        duplicate: ingested.duplicate,
        enquiryCode: ingested.enquiry.enquiryCode,
      };
    } catch (err) {
      logDoc.status = WebhookEventStatus.FAILED;
      logDoc.retryCount = (logDoc.retryCount || 0) + 1;
      logDoc.lastError = err instanceof Error ? err.message : 'Google Ads parse failed';
      await logDoc.save();

      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.ERROR,
        lastWebhookReceivedAt: new Date(),
        lastError: logDoc.lastError,
      });
      throw err;
    }
  }

  async listIntegrations(actorRole: string) {
    this.assertSuperAdmin(actorRole);

    const cfg = getAppConfig().integrations!;
    const dbRows = await this.configModel.find().lean();
    const rowByChannel = new Map(dbRows.map((r) => [r.channel, r]));

    const buildCard = (
      channel: IntegrationChannel,
      configured: boolean,
      defaultAccount: string,
      webhookUrl?: string,
    ) => {
      const saved = rowByChannel.get(channel);
      let status = saved?.status || IntegrationConnectionStatus.NOT_CONFIGURED;
      if (saved && !saved.enabled) {
        status = IntegrationConnectionStatus.DISABLED;
      } else if (!configured && channel !== IntegrationChannel.WEBSITE && channel !== IntegrationChannel.MANUAL) {
        status = IntegrationConnectionStatus.NOT_CONFIGURED;
      } else if (
        configured &&
        status === IntegrationConnectionStatus.NOT_CONFIGURED
      ) {
        status = IntegrationConnectionStatus.CONNECTED;
      }

      return {
        channel,
        enabled: saved?.enabled ?? true,
        configured,
        status,
        connectedAccount: saved?.connectedAccount || (configured ? defaultAccount : 'Not connected'),
        webhookUrl,
        lastSuccessfulSyncAt: saved?.lastSuccessfulSyncAt || null,
        lastWebhookReceivedAt: saved?.lastWebhookReceivedAt || null,
        lastError: saved?.lastError || null,
        reconnectRequired: Boolean(saved?.reconnectRequired),
      };
    };

    const apiBase = cfg.publicApiBaseUrl;

    return [
      buildCard(
        IntegrationChannel.WEBSITE,
        true,
        'https://liftcraftworks.in/public/enquiries',
        `${apiBase}/public/enquiries`,
      ),
      buildCard(
        IntegrationChannel.WHATSAPP_BUSINESS,
        Boolean(cfg.whatsappCloudApiToken && cfg.whatsappPhoneNumberId && cfg.metaAppSecret),
        cfg.whatsappPhoneNumberId ? `Phone ID: ${cfg.whatsappPhoneNumberId}` : 'Not connected',
        `${apiBase}/webhooks/meta`,
      ),
      buildCard(
        IntegrationChannel.INSTAGRAM,
        Boolean(cfg.instagramAccessToken && cfg.metaAppSecret),
        cfg.instagramAccountId ? `IG Account: ${cfg.instagramAccountId}` : 'Not connected',
        `${apiBase}/webhooks/meta`,
      ),
      buildCard(
        IntegrationChannel.FACEBOOK_LEAD_ADS,
        Boolean(cfg.metaPageAccessToken && cfg.metaAppSecret),
        cfg.metaPageId ? `Page ID: ${cfg.metaPageId}` : 'Not connected',
        `${apiBase}/webhooks/meta`,
      ),
      buildCard(
        IntegrationChannel.GOOGLE_ADS,
        Boolean(cfg.googleAdsWebhookKey),
        cfg.googleAdsWebhookKey ? 'Webhook Key Configured' : 'Not connected',
        `${apiBase}/webhooks/google-ads`,
      ),
      buildCard(IntegrationChannel.MANUAL, true, 'CRM Manual & CSV Importer'),
    ];
  }

  async updateIntegration(
    channel: IntegrationChannel,
    dto: { enabled?: boolean; connectedAccount?: string },
    actorId: string,
    actorRole: string,
  ) {
    this.assertSuperAdmin(actorRole);

    const updated = await this.configModel.findOneAndUpdate(
      { channel },
      {
        $set: {
          channel,
          ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
          ...(dto.connectedAccount !== undefined
            ? { connectedAccount: dto.connectedAccount.trim() }
            : {}),
          updatedBy: new Types.ObjectId(actorId),
        },
      },
      { upsert: true, new: true },
    );

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'INTEGRATION_CONFIG_UPDATED',
      entityType: 'IntegrationConfig',
      entityId: channel,
      afterState: dto,
    });

    return updated;
  }

  async testIntegrationConnection(
    channel: IntegrationChannel,
    actorId: string,
    actorRole: string,
  ) {
    this.assertSuperAdmin(actorRole);
    const cfg = getAppConfig().integrations!;

    if (channel === IntegrationChannel.WEBSITE || channel === IntegrationChannel.MANUAL) {
      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.CONNECTED,
        lastSuccessfulSyncAt: new Date(),
        lastError: undefined,
      });
      return { ok: true, channel, message: 'Internal pipeline active and healthy.' };
    }

    if (channel === IntegrationChannel.GOOGLE_ADS) {
      if (!cfg.googleAdsWebhookKey) {
        return {
          ok: false,
          channel,
          message: 'GOOGLE_ADS_WEBHOOK_KEY backend secret is not configured.',
        };
      }
      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.CONNECTED,
        lastSuccessfulSyncAt: new Date(),
        lastError: undefined,
      });
      return {
        ok: true,
        channel,
        message: 'Google Ads webhook endpoint and secret validation ready.',
      };
    }

    let token: string | undefined;
    let probeUrl: string | undefined;
    if (channel === IntegrationChannel.WHATSAPP_BUSINESS) {
      token = cfg.whatsappCloudApiToken;
      if (cfg.whatsappPhoneNumberId) {
        probeUrl = `https://graph.facebook.com/v21.0/${cfg.whatsappPhoneNumberId}?fields=display_phone_number,verified_name`;
      }
    } else if (channel === IntegrationChannel.INSTAGRAM) {
      token = cfg.instagramAccessToken;
      probeUrl = 'https://graph.facebook.com/v21.0/me?fields=id,username';
    } else if (channel === IntegrationChannel.FACEBOOK_LEAD_ADS) {
      token = cfg.metaPageAccessToken;
      probeUrl = 'https://graph.facebook.com/v21.0/me?fields=id,name';
    }

    if (!token || !probeUrl) {
      return {
        ok: false,
        channel,
        message: `Required backend secret for ${channel} is missing.`,
      };
    }

    try {
      const res = await fetch(probeUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || json.error) {
        const msg = String(
          (json.error as Record<string, unknown> | undefined)?.message ||
            `Graph API HTTP ${res.status}`,
        );
        const expired = res.status === 401 || msg.includes('190');
        await this.upsertChannelStatus(channel, {
          status: expired
            ? IntegrationConnectionStatus.TOKEN_EXPIRED
            : IntegrationConnectionStatus.ERROR,
          lastError: msg,
          reconnectRequired: expired,
        });
        return { ok: false, channel, message: msg };
      }

      const label = String(
        json.display_phone_number || json.name || json.username || 'Connected',
      );
      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.CONNECTED,
        connectedAccount: label,
        lastSuccessfulSyncAt: new Date(),
        lastError: undefined,
        reconnectRequired: false,
      });

      await this.auditLogsService.log({
        actorUserId: actorId,
        actorRole,
        action: 'INTEGRATION_CONNECTION_TESTED',
        entityType: 'IntegrationConfig',
        entityId: channel,
        afterState: { ok: true, connectedAccount: label },
      });

      return { ok: true, channel, message: `Connected cleanly (${label}).` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      await this.upsertChannelStatus(channel, {
        status: IntegrationConnectionStatus.ERROR,
        lastError: msg,
      });
      return { ok: false, channel, message: msg };
    }
  }

  async listWebhookEvents(actorRole: string, limit = 50) {
    this.assertSuperAdmin(actorRole);
    return this.webhookLogModel
      .find()
      .sort({ receivedAt: -1 })
      .limit(Math.min(100, Math.max(1, limit)))
      .lean();
  }

  async retryWebhookEvent(id: string, actorId: string, actorRole: string) {
    this.assertSuperAdmin(actorRole);
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Webhook event not found');
    }
    const eventDoc = await this.webhookLogModel.findById(id);
    if (!eventDoc) throw new NotFoundException('Webhook event not found');

    if (eventDoc.retryCount >= 3) {
      eventDoc.status = WebhookEventStatus.DEAD_LETTER;
      await eventDoc.save();
      return { retried: false, status: WebhookEventStatus.DEAD_LETTER };
    }

    eventDoc.retryCount = (eventDoc.retryCount || 0) + 1;
    try {
      if (
        eventDoc.channel === IntegrationChannel.FACEBOOK_LEAD_ADS &&
        eventDoc.externalEventId
      ) {
        const res = await this.fetchAndIngestMetaLead(
          eventDoc.externalEventId,
          eventDoc.sanitizedPayload || {},
        );
        eventDoc.status = WebhookEventStatus.PROCESSED;
        eventDoc.enquiryId = new Types.ObjectId(String(res.enquiry._id));
        eventDoc.lastError = undefined;
        eventDoc.processedAt = new Date();
      } else {
        throw new BadRequestException(
          'Automated replay applies to failed Meta Lead Ads fetches.',
        );
      }
      await eventDoc.save();
      await this.auditLogsService.log({
        actorUserId: actorId,
        actorRole,
        action: 'WEBHOOK_EVENT_RETRIED',
        entityType: 'WebhookEventLog',
        entityId: id,
        afterState: { status: eventDoc.status, retryCount: eventDoc.retryCount },
      });
      return { retried: true, status: eventDoc.status };
    } catch (err) {
      eventDoc.lastError = err instanceof Error ? err.message : 'Retry failed';
      eventDoc.status =
        eventDoc.retryCount >= 3
          ? WebhookEventStatus.DEAD_LETTER
          : WebhookEventStatus.FAILED;
      await eventDoc.save();
      return {
        retried: false,
        status: eventDoc.status,
        error: eventDoc.lastError,
      };
    }
  }

  async getLeadMessages(enquiryId: string) {
    if (!Types.ObjectId.isValid(enquiryId)) {
      throw new NotFoundException('Enquiry not found');
    }
    return this.messageModel
      .find({ enquiryId: new Types.ObjectId(enquiryId) })
      .sort({ createdAt: 1 })
      .lean();
  }

  async sendOfficialReply(
    enquiryId: string,
    dto: {
      channel: IntegrationChannel.WHATSAPP_BUSINESS | IntegrationChannel.INSTAGRAM;
      body: string;
      templateName?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(enquiryId)) {
      throw new NotFoundException('Enquiry not found');
    }
    const enq = await this.enquiryModel.findById(enquiryId);
    if (!enq) throw new NotFoundException('Enquiry not found');
    if (enq.optedOut) {
      throw new BadRequestException(
        'Customer has opted out of marketing/messaging.',
      );
    }

    const latestInbound = await this.messageModel
      .findOne({
        enquiryId: enq._id,
        channel: dto.channel,
        direction: LeadMessageDirection.INBOUND,
      })
      .sort({ createdAt: -1 })
      .lean();

    const insideWindow =
      Boolean(latestInbound?.windowExpiresAt) &&
      new Date(latestInbound!.windowExpiresAt!) > new Date();

    const cfg = getAppConfig().integrations!;

    if (dto.channel === IntegrationChannel.WHATSAPP_BUSINESS) {
      if (!cfg.whatsappCloudApiToken || !cfg.whatsappPhoneNumberId) {
        throw new ServiceUnavailableException(
          'WhatsApp Business Cloud API credentials are not configured.',
        );
      }
      if (!enq.mobile) {
        throw new BadRequestException('Customer mobile number is required.');
      }
      if (!insideWindow && !dto.templateName?.trim()) {
        throw new BadRequestException(
          'Outside WhatsApp 24-hour customer care window: an approved WhatsApp message templateName is required.',
        );
      }

      const recipient = enq.mobile.startsWith('91')
        ? enq.mobile
        : `91${enq.mobile}`;
      const payload = dto.templateName?.trim()
        ? {
            messaging_product: 'whatsapp',
            to: recipient,
            type: 'template',
            template: {
              name: dto.templateName.trim(),
              language: { code: 'en' },
            },
          }
        : {
            messaging_product: 'whatsapp',
            to: recipient,
            type: 'text',
            text: { body: dto.body.trim() },
          };

      const res = await fetch(
        `https://graph.facebook.com/v21.0/${cfg.whatsappPhoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.whatsappCloudApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || data.error) {
        throw new BadRequestException(
          String(
            (data.error as Record<string, unknown> | undefined)?.message ||
              `WhatsApp API failed (${res.status})`,
          ),
        );
      }

      const extId = Array.isArray(data.messages)
        ? String((data.messages[0] as { id?: string })?.id || '')
        : undefined;

      const saved = await this.messageModel.create({
        enquiryId: enq._id,
        channel: IntegrationChannel.WHATSAPP_BUSINESS,
        direction: LeadMessageDirection.OUTBOUND,
        externalMessageId: extId || undefined,
        conversationId: enq.conversationId || `WA:${enq.mobile}`,
        body: dto.body.trim(),
        messageType: dto.templateName ? 'template' : 'text',
        templateName: dto.templateName?.trim() || undefined,
        deliveryStatus: 'SENT',
        sentByUserId: new Types.ObjectId(actorId),
      });

      await this.auditLogsService.log({
        actorUserId: actorId,
        actorRole,
        action: 'WHATSAPP_REPLY_SENT',
        entityType: 'Enquiry',
        entityId: enq._id.toString(),
      });
      return saved;
    }

    // Instagram Official Messaging API
    if (!cfg.instagramAccessToken) {
      throw new ServiceUnavailableException(
        'INSTAGRAM_ACCESS_TOKEN is not configured.',
      );
    }
    if (!insideWindow) {
      throw new BadRequestException(
        'Outside Instagram 24-hour messaging window after customer DM.',
      );
    }
    const recipientIgId =
      latestInbound?.senderHandle ||
      enq.externalLeadId ||
      enq.conversationId?.replace(/^IG:/, '');
    if (!recipientIgId) {
      throw new BadRequestException('Instagram sender ID not available on lead.');
    }

    const res = await fetch('https://graph.facebook.com/v21.0/me/messages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.instagramAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        recipient: { id: recipientIgId },
        message: { text: dto.body.trim() },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || data.error) {
      throw new BadRequestException(
        String(
          (data.error as Record<string, unknown> | undefined)?.message ||
            `Instagram Messaging API failed (${res.status})`,
        ),
      );
    }

    const saved = await this.messageModel.create({
      enquiryId: enq._id,
      channel: IntegrationChannel.INSTAGRAM,
      direction: LeadMessageDirection.OUTBOUND,
      externalMessageId: data.message_id ? String(data.message_id) : undefined,
      conversationId: enq.conversationId || `IG:${recipientIgId}`,
      body: dto.body.trim(),
      messageType: 'text',
      deliveryStatus: 'SENT',
      sentByUserId: new Types.ObjectId(actorId),
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'INSTAGRAM_REPLY_SENT',
      entityType: 'Enquiry',
      entityId: enq._id.toString(),
    });
    return saved;
  }
}

import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  EnquirySource,
  IntegrationChannel,
  IntegrationConnectionStatus,
  LeadMessageDirection,
  UserRole,
  WebhookEventStatus,
} from '@lcw/shared';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { IntegrationsService } from './integrations.service';

describe('IntegrationsService omnichannel webhooks, idempotency, security & messaging', () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://localhost:27017/lcw_test',
      META_APP_SECRET: 'meta-test-secret-0123456789',
      META_WEBHOOK_VERIFY_TOKEN: 'meta-verify-token-xyz',
      META_PAGE_ACCESS_TOKEN: 'meta-page-token-test',
      WHATSAPP_CLOUD_API_TOKEN: 'wa-cloud-token-test',
      WHATSAPP_PHONE_NUMBER_ID: '100200300400',
      INSTAGRAM_ACCESS_TOKEN: 'ig-token-test',
      GOOGLE_ADS_WEBHOOK_KEY: 'google-ads-secret-key-999',
    };
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  function createHarness() {
    const configStore = new Map<string, Record<string, unknown>>();
    const webhookLogs: Array<Record<string, unknown>> = [];
    const messagesStore: Array<Record<string, unknown>> = [];
    const enquiriesStore: Array<Record<string, unknown>> = [];

    const configModel = {
      findOne: jest.fn(({ channel }: { channel: string }) => ({
        lean: async () => configStore.get(channel) || null,
      })),
      find: jest.fn(() => ({
        lean: async () => Array.from(configStore.values()),
      })),
      updateOne: jest.fn(
        async (
          { channel }: { channel: string },
          update: { $set: Record<string, unknown> },
        ) => {
          const prev = configStore.get(channel) || { channel, enabled: true };
          configStore.set(channel, { ...prev, ...update.$set });
        },
      ),
      findOneAndUpdate: jest.fn(
        async (
          { channel }: { channel: string },
          update: { $set: Record<string, unknown> },
        ) => {
          const prev = configStore.get(channel) || { channel, enabled: true };
          const next = { ...prev, ...update.$set };
          configStore.set(channel, next);
          return next;
        },
      ),
    } as any;

    const webhookLogModel = {
      findOne: jest.fn(({ idempotencyKey }: { idempotencyKey: string }) => ({
        lean: async () =>
          webhookLogs.find((w) => w.idempotencyKey === idempotencyKey) || null,
      })),
      findById: jest.fn(async (id: string) =>
        webhookLogs.find((w) => String(w._id) === id) || null,
      ),
      find: jest.fn(() => ({
        sort: () => ({
          limit: () => ({
            lean: async () => [...webhookLogs].reverse(),
          }),
        }),
      })),
      create: jest.fn(async (doc: Record<string, unknown>) => {
        const entry: Record<string, unknown> = {
          _id: new Types.ObjectId(),
          retryCount: 0,
          ...doc,
          save: jest.fn(async function saveSelf(this: Record<string, unknown>) {
            return this;
          }),
        };
        webhookLogs.push(entry);
        return entry;
      }),
    } as any;

    const messageModel = {
      updateOne: jest.fn(
        async (
          filter: { externalMessageId: string },
          update: { $setOnInsert: Record<string, unknown> },
        ) => {
          const exists = messagesStore.find(
            (m) => m.externalMessageId === filter.externalMessageId,
          );
          if (!exists) {
            messagesStore.push({
              _id: new Types.ObjectId(),
              createdAt: new Date(),
              ...update.$setOnInsert,
            });
          }
        },
      ),
      create: jest.fn(async (doc: Record<string, unknown>) => {
        const entry = { _id: new Types.ObjectId(), createdAt: new Date(), ...doc };
        messagesStore.push(entry);
        return entry;
      }),
      find: jest.fn(({ enquiryId }: { enquiryId: Types.ObjectId }) => ({
        sort: () => ({
          lean: async () =>
            messagesStore.filter(
              (m) => String(m.enquiryId) === String(enquiryId),
            ),
        }),
      })),
      findOne: jest.fn((query: Record<string, unknown>) => ({
        sort: () => ({
          lean: async () => {
            const matched = messagesStore
              .filter(
                (m) =>
                  String(m.enquiryId) === String(query.enquiryId) &&
                  m.channel === query.channel &&
                  m.direction === query.direction,
              )
              .reverse();
            return matched[0] || null;
          },
        }),
      })),
    } as any;

    const enquiryModel = {
      findOne: jest.fn(({ conversationId }: { conversationId: string }) => ({
        sort: async () =>
          enquiriesStore.find((e) => e.conversationId === conversationId) || null,
      })),
      findById: jest.fn(async (id: string) =>
        enquiriesStore.find((e) => String(e._id) === id) || null,
      ),
    } as any;

    const enquiriesService = {
      ingestExternalLead: jest.fn(async (input: Record<string, unknown>) => {
        if (input.idempotencyKey) {
          const dup = enquiriesStore.find(
            (e) => e.idempotencyKey === input.idempotencyKey,
          );
          if (dup) return { enquiry: dup, created: false, duplicate: true };
        }
        const doc = {
          _id: new Types.ObjectId(),
          enquiryCode: `ENQ-2026-${String(enquiriesStore.length + 1).padStart(4, '0')}`,
          ...input,
        };
        enquiriesStore.push(doc);
        return { enquiry: doc, created: true, duplicate: false };
      }),
    } as any;

    const auditLogsService = { log: jest.fn(async () => undefined) } as any;

    const service = new IntegrationsService(
      configModel,
      webhookLogModel,
      messageModel,
      enquiryModel,
      enquiriesService,
      auditLogsService,
    );

    return {
      service,
      configStore,
      webhookLogs,
      messagesStore,
      enquiriesStore,
      enquiriesService,
    };
  }

  function signMetaPayload(payload: unknown): { raw: Buffer; sig: string } {
    const raw = Buffer.from(JSON.stringify(payload));
    const sig = `sha256=${crypto
      .createHmac('sha256', process.env.META_APP_SECRET!)
      .update(raw)
      .digest('hex')}`;
    return { raw, sig };
  }

  it('verifies Meta GET challenge token and rejects wrong verify token', () => {
    const { service } = createHarness();
    expect(
      service.verifyMetaWebhook('subscribe', 'meta-verify-token-xyz', '123456'),
    ).toBe('123456');
    expect(() =>
      service.verifyMetaWebhook('subscribe', 'wrong-token', '123456'),
    ).toThrow(ForbiddenException);
  });

  it('rejects invalid Meta X-Hub-Signature-256 HMAC and processes WhatsApp + idempotent duplicates', async () => {
    const { service, enquiriesStore, messagesStore } = createHarness();
    const waPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                contacts: [{ wa_id: '919876543210', profile: { name: 'Ramesh' } }],
                messages: [
                  {
                    id: 'wamid.HBgMOTE5ODc2NTQzMjEwFQIA',
                    from: '919876543210',
                    type: 'text',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    text: { body: 'Need G+4 passenger elevator quote' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const { raw, sig } = signMetaPayload(waPayload);

    await expect(
      service.processMetaWebhook(raw, 'sha256=deadbeef', waPayload),
    ).rejects.toThrow(UnauthorizedException);

    const first = await service.processMetaWebhook(raw, sig, waPayload);
    expect(first.processed).toBe(1);
    expect(first.results[0].status).toBe('PROCESSED');
    expect(enquiriesStore).toHaveLength(1);
    expect(enquiriesStore[0].source).toBe(EnquirySource.WHATSAPP);
    expect(messagesStore).toHaveLength(1);

    // Duplicate delivery must not create another enquiry or message
    const dup = await service.processMetaWebhook(raw, sig, waPayload);
    expect(dup.results[0].status).toBe('DUPLICATE');
    expect(enquiriesStore).toHaveLength(1);
    expect(messagesStore).toHaveLength(1);
  });

  it('enforces WhatsApp 24-hour customer care window and sends official Cloud API reply', async () => {
    const { service, enquiriesStore, messagesStore } = createHarness();
    const enquiryId = new Types.ObjectId();
    enquiriesStore.push({
      _id: enquiryId,
      enquiryCode: 'ENQ-2026-0099',
      mobile: '9876543210',
      source: EnquirySource.WHATSAPP,
      conversationId: 'WA:919876543210',
    });

    // Expired window without template -> blocked cleanly
    messagesStore.push({
      _id: new Types.ObjectId(),
      enquiryId,
      channel: IntegrationChannel.WHATSAPP_BUSINESS,
      direction: LeadMessageDirection.INBOUND,
      windowExpiresAt: new Date(Date.now() - 60_000),
      createdAt: new Date(Date.now() - 86_400_000),
    });

    await expect(
      service.sendOfficialReply(
        String(enquiryId),
        {
          channel: IntegrationChannel.WHATSAPP_BUSINESS,
          body: 'Hello following up',
        },
        new Types.ObjectId().toString(),
        UserRole.MANAGER,
      ),
    ).rejects.toThrow(BadRequestException);

    // Inside window -> sends via official Graph API
    messagesStore.push({
      _id: new Types.ObjectId(),
      enquiryId,
      channel: IntegrationChannel.WHATSAPP_BUSINESS,
      direction: LeadMessageDirection.INBOUND,
      windowExpiresAt: new Date(Date.now() + 3600_000),
      createdAt: new Date(),
    });

    (globalThis as any).fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ messages: [{ id: 'wamid.outbound.1' }] }),
    });

    const sent = await service.sendOfficialReply(
      String(enquiryId),
      {
        channel: IntegrationChannel.WHATSAPP_BUSINESS,
        body: 'Our engineer will call you shortly.',
      },
      new Types.ObjectId().toString(),
      UserRole.MANAGER,
    );
    expect(sent.direction).toBe(LeadMessageDirection.OUTBOUND);
    expect(sent.externalMessageId).toBe('wamid.outbound.1');
  });

  it('processes Instagram DM webhooks and skips echo events', async () => {
    const { service, enquiriesStore, messagesStore } = createHarness();
    const igPayload = {
      object: 'instagram',
      entry: [
        {
          messaging: [
            {
              sender: { id: 'ig-user-881122' },
              timestamp: Date.now(),
              message: { mid: 'ig-mid-01', text: 'Home lift price in Jubilee Hills?' },
            },
          ],
        },
      ],
    };
    const { raw, sig } = signMetaPayload(igPayload);
    const res = await service.processMetaWebhook(raw, sig, igPayload);
    expect(res.results[0].status).toBe('PROCESSED');
    expect(enquiriesStore[0].source).toBe(EnquirySource.INSTAGRAM_DM);
    expect(messagesStore[0].channel).toBe(IntegrationChannel.INSTAGRAM);
  });

  it('retrieves Meta Lead Ads via Graph API, flags token expiry, and retries into dead-letter queue', async () => {
    const { service, webhookLogs, configStore, enquiriesStore } = createHarness();
    const leadgenPayload = {
      object: 'page',
      entry: [
        {
          changes: [
            {
              field: 'leadgen',
              value: {
                leadgen_id: 'leadgen-778899',
                form_id: 'form-11',
                ad_id: 'ad-22',
                page_id: 'page-33',
              },
            },
          ],
        },
      ],
    };
    const { raw, sig } = signMetaPayload(leadgenPayload);

    // Simulate expired Meta OAuth token (code 190)
    (globalThis as any).fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: { code: 190, message: 'Session has expired' } }),
    });

    const failed = await service.processMetaWebhook(raw, sig, leadgenPayload);
    expect(failed.results[0].status).toBe('FAILED');
    expect(configStore.get(IntegrationChannel.FACEBOOK_LEAD_ADS)?.status).toBe(
      IntegrationConnectionStatus.TOKEN_EXPIRED,
    );
    expect(
      configStore.get(IntegrationChannel.FACEBOOK_LEAD_ADS)?.reconnectRequired,
    ).toBe(true);

    // Retry succeeds when Graph returns lead details
    (globalThis as any).fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'leadgen-778899',
        platform: 'fb',
        campaign_id: 'cmp-501',
        campaign_name: 'Hyderabad Home Elevators',
        form_id: 'form-11',
        field_data: [
          { name: 'full_name', values: ['Anil Reddy'] },
          { name: 'phone_number', values: ['+919876500112'] },
          { name: 'email', values: ['anil@example.com'] },
          { name: 'city', values: ['Hyderabad'] },
        ],
      }),
    });

    const retried = await service.retryWebhookEvent(
      String(webhookLogs[0]._id),
      new Types.ObjectId().toString(),
      UserRole.SUPER_ADMIN,
    );
    expect(retried.retried).toBe(true);
    expect(retried.status).toBe(WebhookEventStatus.PROCESSED);
    expect(enquiriesStore[0].source).toBe(EnquirySource.FACEBOOK_LEAD_AD);
    expect(enquiriesStore[0].campaignName).toBe('Hyderabad Home Elevators');
  });

  it('validates Google Ads google_key, redacts secret from logs, and enforces idempotency', async () => {
    const { service, enquiriesStore, webhookLogs } = createHarness();
    await expect(
      service.processGoogleAdsWebhook({
        google_key: 'wrong-key',
        lead_id: 'glead-1',
      }),
    ).rejects.toThrow(UnauthorizedException);

    const payload = {
      google_key: 'google-ads-secret-key-999',
      lead_id: 'glead-2026-001',
      campaign_id: 99123,
      form_id: 4455,
      user_column_data: [
        { column_id: 'FULL_NAME', string_value: 'Kiran Verma' },
        { column_id: 'PHONE_NUMBER', string_value: '9876543219' },
        { column_id: 'EMAIL', string_value: 'kiran@example.com' },
        { column_id: 'CITY', string_value: 'Secunderabad' },
      ],
    };

    const okRes = await service.processGoogleAdsWebhook(payload);
    expect(okRes.received).toBe(true);
    expect(okRes.duplicate).toBe(false);
    expect(enquiriesStore).toHaveLength(1);
    expect(enquiriesStore[0].source).toBe(EnquirySource.GOOGLE_ADS);
    expect(
      (webhookLogs[0].sanitizedPayload as Record<string, unknown>).google_key,
    ).toBe('[REDACTED]');

    // Duplicate delivery returns HTTP 200 shape without creating a second lead
    const dupRes = await service.processGoogleAdsWebhook(payload);
    expect(dupRes.duplicate).toBe(true);
    expect(enquiriesStore).toHaveLength(1);
  });

  it('restricts integration settings to SUPER_ADMIN and never leaks secrets', async () => {
    const { service } = createHarness();
    await expect(service.listIntegrations(UserRole.MANAGER)).rejects.toThrow(
      ForbiddenException,
    );

    const cards = await service.listIntegrations(UserRole.SUPER_ADMIN);
    expect(cards).toHaveLength(6);
    const serialized = JSON.stringify(cards);
    expect(serialized).not.toContain('google-ads-secret-key-999');
    expect(serialized).not.toContain('meta-test-secret-0123456789');
    expect(serialized).not.toContain('wa-cloud-token-test');
  });
});

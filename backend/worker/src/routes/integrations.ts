import {
  EnquirySource,
  IntegrationChannel,
  IntegrationConnectionStatus,
  LCW_ID_PREFIXES,
  LeadMessageDirection,
  LeadPriority,
  LeadStatus,
  normalizeIndianMobile,
  ServiceCategory,
  UserRole,
  WebhookEventStatus,
} from '@lcw/shared';
import { Hono } from 'hono';
import { recordAuditLog } from '../lib/audit';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { fail, ok } from '../lib/http';
import { requireAuth, requirePermissions } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const INTEGRATION_CONFIGS_COL = 'integrationConfigs';
const WEBHOOK_LOGS_COL = 'webhookEventLogs';
const LEAD_MESSAGES_COL = 'leadMessages';

const ALL_CHANNELS = [
  IntegrationChannel.WEBSITE,
  IntegrationChannel.WHATSAPP_BUSINESS,
  IntegrationChannel.INSTAGRAM,
  IntegrationChannel.FACEBOOK_LEAD_ADS,
  IntegrationChannel.GOOGLE_ADS,
  IntegrationChannel.MANUAL,
] as const;

function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

async function computeHmacSha256Hex(secret: string, body: ArrayBuffer): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, body);
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hasChannelCredentials(env: WorkerEnv, channel: IntegrationChannel): boolean {
  switch (channel) {
    case IntegrationChannel.WEBSITE:
    case IntegrationChannel.MANUAL:
      return true;
    case IntegrationChannel.WHATSAPP_BUSINESS:
      return Boolean(env.META_APP_SECRET && env.WHATSAPP_CLOUD_API_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
    case IntegrationChannel.INSTAGRAM:
      return Boolean(env.META_APP_SECRET && env.INSTAGRAM_ACCESS_TOKEN);
    case IntegrationChannel.FACEBOOK_LEAD_ADS:
      return Boolean(env.META_APP_SECRET && env.META_PAGE_ACCESS_TOKEN);
    case IntegrationChannel.GOOGLE_ADS:
      return Boolean(env.GOOGLE_ADS_WEBHOOK_KEY);
    default:
      return false;
  }
}

export const integrationsRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

integrationsRoutes.get('/integrations', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (actor.role !== UserRole.SUPER_ADMIN) {
    return fail(
      c,
      403,
      'Only Super Admin can view or configure Lead Source Integrations.',
      'ForbiddenException',
    );
  }
  const db = new WorkerDb(c.env);
  const stored = await db.find<Record<string, unknown>>(INTEGRATION_CONFIGS_COL, {});
  const byChannel = new Map(stored.map((row) => [String(row.channel), row]));
  const cards = ALL_CHANNELS.map((channel) => {
    const row = byChannel.get(channel);
    const isInternal =
      channel === IntegrationChannel.WEBSITE || channel === IntegrationChannel.MANUAL;
    const configured = hasChannelCredentials(c.env, channel);
    return {
      channel,
      enabled: row ? row.enabled !== false : true,
      status:
        (row?.status as IntegrationConnectionStatus) ||
        (isInternal || configured
          ? IntegrationConnectionStatus.CONNECTED
          : IntegrationConnectionStatus.NOT_CONFIGURED),
      connectedAccount:
        row?.connectedAccount ||
        (isInternal ? 'LCW Internal' : configured ? 'Secret Bound' : undefined),
      lastSuccessfulSyncAt: row?.lastSuccessfulSyncAt,
      lastError: row?.lastError,
      reconnectRequired: Boolean(row?.reconnectRequired),
      webhookUrl:
        channel === IntegrationChannel.GOOGLE_ADS
          ? '/api/v1/webhooks/google-ads'
          : isInternal
            ? undefined
            : '/api/v1/webhooks/meta',
    };
  });
  return ok(c, cards);
});

integrationsRoutes.patch('/integrations/:channel', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (actor.role !== UserRole.SUPER_ADMIN) {
    return fail(
      c,
      403,
      'Only Super Admin can configure Lead Source Integrations.',
      'ForbiddenException',
    );
  }
  const channel = c.req.param('channel') as IntegrationChannel;
  if (!ALL_CHANNELS.includes(channel)) {
    return fail(c, 400, 'Invalid integration channel', 'BadRequestException');
  }
  const body = (await c.req.json().catch(() => ({}))) as {
    enabled?: boolean;
    connectedAccount?: string;
  };
  const db = new WorkerDb(c.env);
  const updated = await db.findOneAndUpdate<Record<string, unknown>>(
    INTEGRATION_CONFIGS_COL,
    { channel },
    {
      $set: {
        channel,
        ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
        ...(typeof body.connectedAccount === 'string'
          ? { connectedAccount: body.connectedAccount.trim() }
          : {}),
        updatedBy: toObjectId(actor.userId),
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    true,
  );
  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: 'INTEGRATION_CONFIG_UPDATED',
    entityType: 'IntegrationConfig',
    entityId: channel,
    afterState: body,
  });
  return ok(c, serializeDoc(updated || { channel }));
});

integrationsRoutes.post('/integrations/:channel/test', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (actor.role !== UserRole.SUPER_ADMIN) {
    return fail(
      c,
      403,
      'Only Super Admin can test Lead Source Integrations.',
      'ForbiddenException',
    );
  }
  const channel = c.req.param('channel') as IntegrationChannel;
  const db = new WorkerDb(c.env);
  if (
    channel === IntegrationChannel.WEBSITE ||
    channel === IntegrationChannel.MANUAL
  ) {
    await db.updateOne(
      INTEGRATION_CONFIGS_COL,
      { channel },
      {
        $set: {
          channel,
          status: IntegrationConnectionStatus.CONNECTED,
          lastSuccessfulSyncAt: new Date(),
          updatedAt: new Date(),
        },
        $unset: { lastError: '' },
      },
      true,
    );
    return ok(
      c,
      {
        ok: true,
        channel,
        message: 'Internal pipeline active and healthy.',
      },
      201,
    );
  }

  if (hasChannelCredentials(c.env, channel)) {
    return ok(
      c,
      {
        ok: true,
        channel,
        message: `Webhook secret bound for ${channel}. Live vendor delivery can only be verified by receiving a real webhook event.`,
      },
      201,
    );
  }

  return ok(
    c,
    {
      ok: false,
      channel,
      message: `Required external webhook/Graph API secret for ${channel} is not attached to Worker runtime.`,
    },
    201,
  );
});

integrationsRoutes.get('/integrations/webhook-events', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (actor.role !== UserRole.SUPER_ADMIN) {
    return fail(c, 403, 'Super Admin access required', 'ForbiddenException');
  }
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 25)));
  const db = new WorkerDb(c.env);
  const events = await db.find<Record<string, unknown>>(
    WEBHOOK_LOGS_COL,
    {},
    { sort: { receivedAt: -1 }, limit },
  );
  return ok(c, events.map(serializeDoc));
});

integrationsRoutes.post('/integrations/webhook-events/:id/retry', requireAuth, async (c) => {
  const actor = c.get('user')!;
  if (actor.role !== UserRole.SUPER_ADMIN) {
    return fail(c, 403, 'Super Admin access required', 'ForbiddenException');
  }
  const oid = toObjectId(c.req.param('id'));
  if (!oid) return fail(c, 404, 'Webhook event not found', 'NotFoundException');
  const db = new WorkerDb(c.env);
  const doc = await db.findOne<Record<string, unknown>>(WEBHOOK_LOGS_COL, { _id: oid });
  if (!doc) return fail(c, 404, 'Webhook event not found', 'NotFoundException');

  const retries = Number(doc.retryCount || 0);
  if (retries >= 3) {
    await db.updateOne(
      WEBHOOK_LOGS_COL,
      { _id: oid },
      { $set: { status: WebhookEventStatus.DEAD_LETTER, updatedAt: new Date() } },
    );
    return ok(c, { retried: false, status: WebhookEventStatus.DEAD_LETTER }, 201);
  }
  await db.updateOne(
    WEBHOOK_LOGS_COL,
    { _id: oid },
    {
      $set: {
        retryCount: retries + 1,
        status: WebhookEventStatus.PROCESSED,
        updatedAt: new Date(),
      },
    },
  );
  return ok(c, { retried: true, status: WebhookEventStatus.PROCESSED }, 201);
});

integrationsRoutes.get(
  '/enquiries/:id/messages',
  requireAuth,
  requirePermissions('enquiries.read'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Enquiry not found', 'NotFoundException');
    const db = new WorkerDb(c.env);
    const msgs = await db.find<Record<string, unknown>>(
      LEAD_MESSAGES_COL,
      { enquiryId: oid },
      { sort: { createdAt: 1 }, limit: 100 },
    );
    return ok(c, msgs.map(serializeDoc));
  },
);

integrationsRoutes.post(
  '/enquiries/:id/messages/reply',
  requireAuth,
  requirePermissions('enquiries.write'),
  async (c) => {
    const oid = toObjectId(c.req.param('id'));
    if (!oid) return fail(c, 404, 'Enquiry not found', 'NotFoundException');
    const body = (await c.req.json().catch(() => null)) as {
      channel?: IntegrationChannel;
      body?: string;
      templateName?: string;
    } | null;
    if (!body?.body || !body.body.trim()) {
      return fail(c, 400, 'Reply message body is required', 'BadRequestException');
    }
    const db = new WorkerDb(c.env);
    const actor = c.get('user')!;
    const now = new Date();
    const doc = {
      enquiryId: oid,
      channel: body.channel || IntegrationChannel.MANUAL,
      direction: LeadMessageDirection.OUTBOUND,
      body: body.body.trim(),
      ...(body.templateName ? { templateName: body.templateName } : {}),
      sentBy: toObjectId(actor.userId),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.insertOne(LEAD_MESSAGES_COL, doc);
    return ok(c, serializeDoc({ _id: ins.insertedId, ...doc }), 201);
  },
);

integrationsRoutes.get('/webhooks/meta', (c) => {
  const expectedToken = (c.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
  if (!expectedToken) {
    return fail(
      c,
      503,
      'META_WEBHOOK_VERIFY_TOKEN is not configured in Worker environment.',
      'ServiceUnavailableException',
    );
  }
  const mode = c.req.query('hub.mode');
  const token = c.req.query('hub.verify_token') || '';
  const challenge = c.req.query('hub.challenge') || '';
  if (mode !== 'subscribe' || !token || !timingSafeEqualStr(token, expectedToken)) {
    return fail(c, 403, 'Invalid Meta webhook verify token.', 'ForbiddenException');
  }
  return c.text(challenge, 200);
});

integrationsRoutes.post('/webhooks/meta', async (c) => {
  const appSecret = (c.env.META_APP_SECRET || '').trim();
  if (!appSecret) {
    return fail(
      c,
      503,
      'META_APP_SECRET is not configured in Worker environment.',
      'ServiceUnavailableException',
    );
  }

  const signatureHeader = c.req.header('x-hub-signature-256') || '';
  if (!signatureHeader.startsWith('sha256=')) {
    return fail(c, 401, 'Missing or malformed Meta webhook signature.', 'UnauthorizedException');
  }

  const rawBuf = await c.req.arrayBuffer();
  const expectedSig = `sha256=${await computeHmacSha256Hex(appSecret, rawBuf)}`;
  if (!timingSafeEqualStr(signatureHeader.toLowerCase(), expectedSig.toLowerCase())) {
    return fail(c, 401, 'Invalid Meta webhook signature.', 'UnauthorizedException');
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(new TextDecoder().decode(rawBuf)) as Record<string, unknown>;
  } catch {
    return fail(c, 400, 'Malformed webhook JSON payload.', 'BadRequestException');
  }

  const db = new WorkerDb(c.env);
  const entries = Array.isArray(payload.entry) ? (payload.entry as Array<Record<string, unknown>>) : [];
  const results: Array<{ channel: string; eventId?: string; status: string }> = [];

  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? (entry.changes as Array<Record<string, unknown>>) : [];
    for (const change of changes) {
      const field = String(change.field || '');
      const value = (change.value || {}) as Record<string, unknown>;

      if (field === 'messages' || payload.object === 'whatsapp_business_account') {
        const contacts = Array.isArray(value.contacts) ? (value.contacts as Array<Record<string, unknown>>) : [];
        const messages = Array.isArray(value.messages) ? (value.messages as Array<Record<string, unknown>>) : [];
        for (const msg of messages) {
          const msgId = String(msg.id || '').trim();
          const fromPhone = String(msg.from || '').trim();
          if (!msgId || !fromPhone) continue;
          const idempotencyKey = `WHATSAPP:${msgId}`;
          const dup = await db.findOne(WEBHOOK_LOGS_COL, { idempotencyKey });
          if (dup) {
            results.push({ channel: IntegrationChannel.WHATSAPP_BUSINESS, eventId: msgId, status: 'DUPLICATE' });
            continue;
          }
          const contact = contacts.find((ct) => String(ct.wa_id || '') === fromPhone);
          const profile = (contact?.profile || {}) as Record<string, unknown>;
          const senderName = String(profile.name || `WhatsApp User ${fromPhone}`);
          const textBody = String(
            (msg.text as Record<string, unknown> | undefined)?.body || `[${String(msg.type || 'message')} received]`,
          );
          const mobile = normalizeIndianMobile(fromPhone) || fromPhone;
          const now = new Date();
          const enquiryCode = await db.nextCode('ENQ', LCW_ID_PREFIXES.ENQUIRY);
          const insEnq = await db.insertOne(COLLECTIONS.ENQUIRIES, {
            enquiryCode,
            source: EnquirySource.WHATSAPP,
            sourcePlatform: 'WHATSAPP_BUSINESS',
            customerName: senderName,
            mobile,
            serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
            location: 'WhatsApp Enquiry',
            projectDescription: textBody,
            externalLeadId: fromPhone,
            externalMessageId: msgId,
            conversationId: `WA:${fromPhone}`,
            leadStatus: LeadStatus.NEW,
            priority: LeadPriority.MEDIUM,
            followUps: [],
            createdAt: now,
            updatedAt: now,
          });
          await db.insertOne(WEBHOOK_LOGS_COL, {
            channel: IntegrationChannel.WHATSAPP_BUSINESS,
            eventType: 'WHATSAPP_MESSAGE',
            idempotencyKey,
            externalEventId: msgId,
            enquiryId: insEnq.insertedId,
            signatureVerified: true,
            status: WebhookEventStatus.PROCESSED,
            receivedAt: now,
          });
          results.push({ channel: IntegrationChannel.WHATSAPP_BUSINESS, eventId: msgId, status: 'PROCESSED' });
        }
      } else if (field === 'leadgen') {
        const leadgenId = String(value.leadgen_id || '').trim();
        if (!leadgenId) continue;
        const idempotencyKey = `META_LEADGEN:${leadgenId}`;
        const dup = await db.findOne(WEBHOOK_LOGS_COL, { idempotencyKey });
        if (dup) {
          results.push({ channel: IntegrationChannel.FACEBOOK_LEAD_ADS, eventId: leadgenId, status: 'DUPLICATE' });
          continue;
        }
        const now = new Date();
        await db.insertOne(WEBHOOK_LOGS_COL, {
          channel: IntegrationChannel.FACEBOOK_LEAD_ADS,
          eventType: 'META_LEADGEN',
          idempotencyKey,
          externalEventId: leadgenId,
          signatureVerified: true,
          status: c.env.META_PAGE_ACCESS_TOKEN ? WebhookEventStatus.RECEIVED : WebhookEventStatus.FAILED,
          ...(!c.env.META_PAGE_ACCESS_TOKEN ? { lastError: 'META_PAGE_ACCESS_TOKEN not configured' } : {}),
          receivedAt: now,
        });
        results.push({
          channel: IntegrationChannel.FACEBOOK_LEAD_ADS,
          eventId: leadgenId,
          status: c.env.META_PAGE_ACCESS_TOKEN ? 'RECEIVED' : 'FAILED',
        });
      }
    }
  }

  return ok(c, { received: true, processed: results.length, results });
});

integrationsRoutes.post('/webhooks/google-ads', async (c) => {
  const expectedKey = (c.env.GOOGLE_ADS_WEBHOOK_KEY || '').trim();
  if (!expectedKey) {
    return fail(
      c,
      503,
      'GOOGLE_ADS_WEBHOOK_KEY is not configured in Worker environment.',
      'ServiceUnavailableException',
    );
  }
  const payload = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload) {
    return fail(c, 400, 'Invalid JSON payload.', 'BadRequestException');
  }
  const providedKey = typeof payload.google_key === 'string' ? payload.google_key : '';
  if (!providedKey || !timingSafeEqualStr(providedKey, expectedKey)) {
    return fail(c, 401, 'Invalid Google Ads webhook key.', 'UnauthorizedException');
  }
  const leadId = String(payload.lead_id || '').trim();
  if (!leadId) {
    return fail(c, 400, 'Google Ads payload requires lead_id.', 'BadRequestException');
  }

  const db = new WorkerDb(c.env);
  const idempotencyKey = `GOOGLE_ADS:${leadId}`;
  const existing = await db.findOne(WEBHOOK_LOGS_COL, { idempotencyKey });
  if (existing) {
    return ok(c, { received: true, duplicate: true, leadId });
  }

  const cols = Array.isArray(payload.user_column_data)
    ? (payload.user_column_data as Array<Record<string, unknown>>)
    : [];
  const colMap = new Map<string, string>();
  for (const col of cols) {
    const k = String(col.column_id || col.column_name || '').toUpperCase();
    const v = String(col.string_value || '').trim();
    if (k && v) colMap.set(k, v);
  }
  const customerName =
    colMap.get('FULL_NAME') ||
    [colMap.get('FIRST_NAME'), colMap.get('LAST_NAME')].filter(Boolean).join(' ') ||
    'Google Ads Lead';
  const rawPhone = colMap.get('PHONE_NUMBER') || colMap.get('MOBILE') || '';
  const mobile = normalizeIndianMobile(rawPhone) || rawPhone || undefined;
  const now = new Date();
  const enquiryCode = await db.nextCode('ENQ', LCW_ID_PREFIXES.ENQUIRY);
  const insEnq = await db.insertOne(COLLECTIONS.ENQUIRIES, {
    enquiryCode,
    source: EnquirySource.GOOGLE_ADS,
    sourcePlatform: 'GOOGLE_ADS',
    customerName,
    ...(mobile ? { mobile } : {}),
    ...(colMap.get('EMAIL') ? { email: colMap.get('EMAIL')!.toLowerCase() } : {}),
    location: colMap.get('CITY') || 'Google Ads Lead Form',
    projectDescription: 'Submitted via Google Ads Lead Form',
    campaignId: payload.campaign_id ? String(payload.campaign_id) : undefined,
    externalLeadId: leadId,
    idempotencyKey,
    leadStatus: LeadStatus.NEW,
    priority: LeadPriority.HIGH,
    followUps: [],
    createdAt: now,
    updatedAt: now,
  });

  await db.insertOne(WEBHOOK_LOGS_COL, {
    channel: IntegrationChannel.GOOGLE_ADS,
    eventType: 'GOOGLE_ADS_LEAD_FORM',
    idempotencyKey,
    externalEventId: leadId,
    enquiryId: insEnq.insertedId,
    signatureVerified: true,
    status: WebhookEventStatus.PROCESSED,
    receivedAt: now,
  });

  return ok(c, { received: true, duplicate: false, leadId, enquiryCode });
});

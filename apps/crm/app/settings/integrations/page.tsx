'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  IntegrationChannel,
  IntegrationConnectionStatus,
  WebhookEventStatus,
} from '@lcw/shared';
import { CrmShell } from '../../../components/CrmShell';
import { StatusBadge } from '../../../components/StatusBadge';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch } from '../../../modules/api-client';

interface IntegrationCardItem {
  channel: IntegrationChannel;
  enabled: boolean;
  configured: boolean;
  status: IntegrationConnectionStatus;
  connectedAccount: string;
  webhookUrl?: string;
  lastSuccessfulSyncAt?: string | null;
  lastWebhookReceivedAt?: string | null;
  lastError?: string | null;
  reconnectRequired: boolean;
}

interface WebhookEventRow {
  _id: string;
  channel: IntegrationChannel;
  eventType: string;
  externalEventId?: string;
  signatureVerified: boolean;
  status: WebhookEventStatus;
  retryCount: number;
  lastError?: string;
  receivedAt: string;
}

const CHANNEL_TITLES: Record<IntegrationChannel, string> = {
  [IntegrationChannel.WEBSITE]: '1. Website Enquiry Integration',
  [IntegrationChannel.WHATSAPP_BUSINESS]: '2. WhatsApp Business Cloud API',
  [IntegrationChannel.INSTAGRAM]: '3. Instagram Messaging API',
  [IntegrationChannel.FACEBOOK_LEAD_ADS]: '4. Facebook & Instagram Lead Ads',
  [IntegrationChannel.GOOGLE_ADS]: '5. Google Ads Lead Form Webhook',
  [IntegrationChannel.MANUAL]: '6. Manual & CSV Lead Configuration',
};

export default function LeadSourceIntegrationsPage() {
  const { showToast } = useToast();
  const [cards, setCards] = useState<IntegrationCardItem[]>([]);
  const [events, setEvents] = useState<WebhookEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingChannel, setTestingChannel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const intRes = await apiFetch<IntegrationCardItem[]>('/integrations');
      setCards(Array.isArray(intRes) ? intRes : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load integrations.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function loadEvents() {
    try {
      const result = await apiFetch<WebhookEventRow[]>('/integrations/webhook-events?limit=25');
      setEvents(Array.isArray(result) ? result : []);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to load webhook events'); }
  }

  async function handleToggle(card: IntegrationCardItem) {
    try {
      await apiFetch(`/integrations/${card.channel}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !card.enabled }),
      });
      showToast(
        `${card.channel} ${card.enabled ? 'disabled' : 'enabled'}`,
        'success',
      );
      await loadData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not update channel',
        'error',
      );
    }
  }

  async function handleTest(channel: IntegrationChannel) {
    setTestingChannel(channel);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/integrations/${channel}/test`,
        { method: 'POST', body: '{}' },
      );
      showToast(res.message, res.ok ? 'success' : 'error');
      await loadData();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Connection test failed',
        'error',
      );
    } finally {
      setTestingChannel(null);
    }
  }

  async function handleRetryEvent(eventId: string) {
    try {
      const res = await apiFetch<{ retried: boolean; status: string; error?: string }>(
        `/integrations/webhook-events/${eventId}/retry`,
        { method: 'POST', body: '{}' },
      );
      showToast(
        res.retried
          ? `Event processed (${res.status})`
          : `Event status: ${res.status}${res.error ? ` — ${res.error}` : ''}`,
        res.retried ? 'success' : 'error',
      );
      await loadEvents();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry failed', 'error');
    }
  }

  function copyWebhookUrl(url: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      showToast('Webhook URL copied to clipboard', 'success');
    }
  }

  return (
    <CrmShell
      superAdminOnly
      title="Lead Source Integrations"
      subtitle="Super Admin configuration & health monitor for Website, WhatsApp Business, Instagram, Meta Lead Ads, and Google Ads (secrets remain strictly in backend environment)"
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">Loading integration channels...</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cards.map((card) => (
            <section
              key={card.channel}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-lcw-navy">
                    {CHANNEL_TITLES[card.channel] || card.channel}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Account: <span className="font-semibold">{card.connectedAccount}</span>
                  </p>
                </div>
                <StatusBadge status={card.status} />
              </div>

              {card.webhookUrl && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px]">
                  <code className="truncate text-slate-700">{card.webhookUrl}</code>
                  <button
                    type="button"
                    onClick={() => copyWebhookUrl(card.webhookUrl!)}
                    className="shrink-0 font-bold text-lcw-blue hover:underline"
                  >
                    Copy URL
                  </button>
                </div>
              )}

              <div className="mt-3 space-y-1 text-[11px] text-slate-500">
                <p>
                  Last Successful Sync:{' '}
                  {card.lastSuccessfulSyncAt
                    ? new Date(card.lastSuccessfulSyncAt).toLocaleString()
                    : 'Never'}
                </p>
                <p>
                  Last Webhook Received:{' '}
                  {card.lastWebhookReceivedAt
                    ? new Date(card.lastWebhookReceivedAt).toLocaleString()
                    : 'Never'}
                </p>
                {card.reconnectRequired && (
                  <p className="font-bold text-amber-700">
                    Token Expired — update backend secret and reconnect.
                  </p>
                )}
                {card.lastError && (
                  <p className="font-semibold text-rose-700">
                    Last Error: {card.lastError}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleTest(card.channel)}
                  disabled={testingChannel === card.channel}
                  className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                >
                  {testingChannel === card.channel ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggle(card)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
                >
                  {card.enabled ? 'Disable' : 'Enable'}
                </button>
              </div>
            </section>
          ))}
        </div>
      )}

      <button type="button" onClick={() => void loadEvents()} className="mb-3 rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue">Load webhook events</button>
      {/* Webhook Event Audit & Dead-Letter Retry Queue */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-lcw-navy">
              Webhook Event Log &amp; Retry Queue ({events.length})
            </h2>
            <p className="text-xs text-slate-500">
              All incoming webhook deliveries are logged for idempotency and dead-letter recovery.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-lcw-navy"
          >
            Refresh
          </button>
        </div>

        {events.length === 0 ? (
          <p className="py-4 text-xs text-slate-500">No events loaded. Select Load webhook events to check.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b text-[10px] font-bold uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Event Type</th>
                  <th className="py-2 pr-3">External ID</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Received</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev) => (
                  <tr key={ev._id}>
                    <td className="py-2 pr-3 font-bold text-lcw-navy">{ev.channel}</td>
                    <td className="py-2 pr-3">{ev.eventType}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">
                      {ev.externalEventId || '—'}
                    </td>
                    <td className="py-2 pr-3">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="py-2 pr-3 text-slate-500">
                      {new Date(ev.receivedAt).toLocaleString()}
                    </td>
                    <td className="py-2">
                      {ev.status === WebhookEventStatus.FAILED && (
                        <button
                          type="button"
                          onClick={() => handleRetryEvent(ev._id)}
                          className="rounded bg-lcw-orange px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Retry ({ev.retryCount}/3)
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </CrmShell>
  );
}

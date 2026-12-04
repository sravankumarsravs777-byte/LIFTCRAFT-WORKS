'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CrmShell } from '../../components/CrmShell';
import { StatusBadge } from '../../components/StatusBadge';
import { apiFetch } from '../../modules/api-client';

interface NotificationRecord {
  _id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: NotificationRecord[] }>(
        '/notifications?limit=50',
      );
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load notifications',
      );
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  async function markRead(id: string) {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications();
    } catch {
      // ignore
    }
  }

  return (
    <CrmShell
      title="Notifications"
      subtitle="Alerts for new enquiries, technician registrations, job assignments, material requests, and site updates"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-lcw-white p-8 text-center text-sm text-slate-500">
            No notifications yet.
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n._id}
              className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 shadow-sm ${
                n.isRead
                  ? 'border-slate-200 bg-lcw-white'
                  : 'border-lcw-blue/40 bg-lcw-white'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={n.type} />
                  {!n.isRead && (
                    <span className="h-2 w-2 rounded-full bg-lcw-blue" />
                  )}
                </div>
                <h3 className="mt-2 text-sm font-bold text-lcw-navy">
                  {n.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markRead(n._id)}
                  className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-semibold text-lcw-white"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </CrmShell>
  );
}

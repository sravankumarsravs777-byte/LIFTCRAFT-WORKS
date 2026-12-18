'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../modules/api-client';
import { CrmIcon } from '../CrmIcons';
import { StatusBadge } from '../StatusBadge';

export interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface NotificationPanelProps {
  unreadCount: number;
  onUnreadChange?: (count: number) => void;
}

export function NotificationPanel({
  unreadCount,
  onUnreadChange,
}: NotificationPanelProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        items: NotificationItem[];
        unreadCount?: number;
      }>('/notifications?limit=10');
      setItems(res.items || []);
      if (typeof res.unreadCount === 'number' && onUnreadChange) {
        onUnreadChange(res.unreadCount);
      }
    } catch {
      // keep silent in dropdown
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    if (open) {
      loadNotifications();
    }
  }, [open, loadNotifications]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  async function markRead(id: string) {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications();
    } catch {
      // ignore
    }
  }

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-lcw-white text-lcw-navy transition-colors hover:border-lcw-blue/60 hover:bg-lcw-bg"
      >
        <CrmIcon name="notifications" className="h-[18px] w-[18px]" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-lcw-white shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(calc(100vw-1.5rem),22rem)] origin-top-right overflow-hidden rounded-xl border border-slate-200 bg-lcw-white shadow-2xl sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-lcw-navy">Notifications</p>
              <p className="text-[11px] text-slate-500">
                {unreadCount} unread alert{unreadCount === 1 ? '' : 's'}
              </p>
            </div>
            <Link prefetch={false}
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-lcw-blue hover:underline"
            >
              View all
            </Link>
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Loading notifications...
              </div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                All caught up. No notifications yet.
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item._id}
                  className={`px-4 py-3 transition-colors ${
                    item.isRead ? 'bg-lcw-white' : 'bg-lcw-bg/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {!item.isRead && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-lcw-blue" />
                        )}
                        <p className="truncate text-xs font-bold text-lcw-navy">
                          {item.title}
                        </p>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                        {item.message}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <StatusBadge status={item.type} />
                        <span className="text-[10px] text-slate-400">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    {!item.isRead && (
                      <button
                        type="button"
                        onClick={() => markRead(item._id)}
                        className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

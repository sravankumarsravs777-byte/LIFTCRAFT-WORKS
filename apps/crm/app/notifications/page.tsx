'use client';

import React from 'react';
import { CrmShell } from '../../components/CrmShell';
import { StatusBadge } from '../../components/StatusBadge';
import { LCWInlineLoader } from '../../components/loaders/LcwLoaders';
import { Pagination } from '../../components/ui/Pagination';
import { useServerTable } from '../../hooks/usePaginatedQuery';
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
  const notificationsTable = useServerTable<NotificationRecord>({
    endpoint: '/notifications',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
  });

  async function markRead(id: string) {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
      notificationsTable.reload();
    } catch {
      // ignore
    }
  }

  return (
    <CrmShell
      title="Notifications"
      subtitle="Alerts for new enquiries, technician registrations, job assignments, material requests, and site updates"
    >
      {notificationsTable.error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {notificationsTable.error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-lcw-white shadow-sm">
        {notificationsTable.loading && notificationsTable.rows.length === 0 ? (
          <div className="p-6">
            <LCWInlineLoader size="xs" message="Loading notifications..." />
          </div>
        ) : notificationsTable.rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No notifications yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {notificationsTable.rows.map((n) => (
              <div
                key={n._id}
                className={`flex flex-wrap items-center justify-between gap-4 p-4 ${
                  n.isRead ? 'bg-lcw-white' : 'bg-blue-50/30'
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
            ))}
          </div>
        )}

        <Pagination
          page={notificationsTable.page}
          limit={notificationsTable.limit}
          totalRecords={notificationsTable.totalRecords}
          totalPages={notificationsTable.totalPages}
          hasNextPage={notificationsTable.hasNextPage}
          hasPreviousPage={notificationsTable.hasPreviousPage}
          onPageChange={notificationsTable.setPage}
          onPageSizeChange={notificationsTable.setLimit}
          disabled={notificationsTable.loading}
        />
      </div>
    </CrmShell>
  );
}

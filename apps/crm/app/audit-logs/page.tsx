'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';
import { downloadCsv } from '../../modules/csv-export';

interface AuditLogRecord {
  _id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorRole?: string;
  actorUserId?: { fullName: string; mobile: string };
  afterState?: Record<string, unknown>;
  createdAt: string;
}

export default function AuditLogsPage() {
  const { user, loading, hasPermission } = useAuth();
  const canRead = hasPermission('audit.read');
  const [rows, setRows] = useState<AuditLogRecord[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (loading || !user || !canRead) return;
    setError(null);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (actionFilter.trim()) qs.set('action', actionFilter.trim());
      if (entityFilter.trim()) qs.set('entityType', entityFilter.trim());
      const res = await apiFetch<{ items: AuditLogRecord[] }>(
        `/audit-logs?${qs.toString()}`,
      );
      setRows(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs');
    }
  }, [actionFilter, entityFilter, canRead, loading, user]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const columns: ColumnDef<AuditLogRecord>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (r) => <StatusBadge status={r.action} />,
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-lcw-navy">
            {r.actorUserId?.fullName || 'System'}
          </p>
          <p className="text-slate-500">{r.actorRole || '—'}</p>
        </div>
      ),
    },
    {
      key: 'entity',
      header: 'Target Entity',
      render: (r) => (
        <span className="text-xs font-medium text-lcw-navy">
          {r.entityType} ({r.entityId.slice(-6)})
        </span>
      ),
    },
    {
      key: 'details',
      header: 'Sanitized Summary',
      render: (r) => (
        <span className="font-mono text-[11px] text-slate-600">
          {r.afterState ? JSON.stringify(r.afterState).slice(0, 90) : '—'}
        </span>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (r) => (
        <span className="text-xs text-slate-500">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <CrmShell
      title="Audit Logs"
      subtitle="Immutable compliance trail of user actions, KYC document views, approvals, reassignments, and data changes"
      actions={
        rows.length > 0 && (
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `lcw-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Timestamp', 'Action', 'Actor', 'Role', 'Entity', 'Entity ID'],
                rows.map((r) => [
                  new Date(r.createdAt).toISOString(),
                  r.action,
                  r.actorUserId?.fullName || 'System',
                  r.actorRole || '',
                  r.entityType,
                  r.entityId,
                ]),
              )
            }
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-lcw-navy shadow-sm hover:border-lcw-blue hover:text-lcw-blue"
          >
            Export CSV
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-lcw-white p-4 sm:grid-cols-2">
        <input
          type="text"
          placeholder="Filter by action (e.g., KYC_DOCUMENT_ACCESSED)"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
        />
        <input
          type="text"
          placeholder="Filter by entityType (e.g., Job, Technician, MaterialRequest)"
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
        />
      </div>

      <DataTable columns={columns} rows={rows} rowKey={(r) => r._id} />
    </CrmShell>
  );
}

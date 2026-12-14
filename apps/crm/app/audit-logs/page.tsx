'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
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
  const auditTable = useServerTable<
    AuditLogRecord,
    { action: string; entityType: string }
  >({
    endpoint: '/audit-logs',
    enabled: !loading && Boolean(user) && canRead,
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { action: '', entityType: '' },
  });
  const rows = auditTable.rows;
  const error = auditTable.error;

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

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        {...auditTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={auditTable.search}
              onChange={auditTable.setSearch}
              placeholder="Search action, entity type, or role..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={auditTable.setFilter}
              onResetFilters={auditTable.resetAll}
              fields={[
                {
                  key: 'action',
                  label: 'Action',
                  type: 'text',
                  placeholder: 'Filter action...',
                  value: auditTable.filters.action,
                },
                {
                  key: 'entityType',
                  label: 'Entity Type',
                  type: 'text',
                  placeholder: 'Filter entityType...',
                  value: auditTable.filters.entityType,
                },
              ]}
            />
          </div>
        }
      />
    </CrmShell>
  );
}

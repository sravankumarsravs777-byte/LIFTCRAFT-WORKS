import React from 'react';

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const normalized = status.toUpperCase();
  const isSuccess = [
    'VERIFIED',
    'COMPLETED',
    'WORK_COMPLETED',
    'ACTIVE',
    'APPROVED',
    'ACCEPTED',
    'SIGNED',
    'PAID',
    'ISSUED',
    'RECEIVED',
    'CONVERTED',
  ].includes(normalized);

  const isWarningOrProgress = [
    'NEW',
    'CONTACTED',
    'SITE_INSPECTION',
    'QUOTATION_SENT',
    'SENT',
    'VIEWED',
    'PARTIALLY_PAID',
    'DISPATCHED',
    'IN_PROGRESS',
    'PENDING',
    'REQUESTED',
    'ASSIGNED',
    'PAUSED',
    'WAITING_MATERIAL',
    'PROFORMA',
    'DRAFT',
  ].includes(normalized);

  const isDanger = [
    'REJECTED',
    'CRITICAL',
    'HIGH',
    'OVERDUE',
    'MATERIAL_EXHAUSTED',
    'CANCELLED',
    'LOST',
    'EXPIRED',
    'TERMINATED',
    'REFUNDED',
  ].includes(normalized);

  const cls = isSuccess
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : isWarningOrProgress
      ? 'border-[#FF8A00]/30 bg-[#FF8A00]/10 text-[#B85D00]'
      : isDanger
        ? 'border-rose-200 bg-rose-50 text-rose-700'
        : 'border-slate-200 bg-lcw-bg text-lcw-navy';

  return (
    <span
      className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cls}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

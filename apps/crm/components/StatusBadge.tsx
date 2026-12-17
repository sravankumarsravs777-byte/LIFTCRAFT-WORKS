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
    'PUBLISHED',
    'WON',
  ].includes(normalized);

  const isWarningOrProgress = [
    'NEW',
    'CONTACTED',
    'QUALIFIED',
    'NEGOTIATION',
    'SITE_INSPECTION',
    'SITE_SURVEY',
    'QUOTATION_SENT',
    'SENT',
    'VIEWED',
    'PARTIALLY_PAID',
    'DISPATCHED',
    'IN_PROGRESS',
    'PENDING',
    'PENDING_APPROVAL',
    'NEEDS_INFORMATION',
    'REQUESTED',
    'ASSIGNED',
    'PAUSED',
    'WAITING_MATERIAL',
    'PROFORMA',
    'DRAFT',
    'UNDER_REVIEW',
    'SENT_TO_CUSTOMER',
    'AWAITING_SIGNATURE',
    'REVIEW',
    'SCHEDULED',
    'DUE_SOON',
    'OPEN',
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
    'UNPUBLISHED',
    'ARCHIVED',
  ].includes(normalized);

  const cls = isSuccess
    ? 'border-emerald-200 bg-emerald-50 text-[#16A36A]'
    : isWarningOrProgress
      ? 'border-amber-200 bg-amber-50 text-[#B85D00]'
      : isDanger
        ? 'border-rose-200 bg-rose-50 text-[#DC2626]'
        : 'border-slate-200 bg-lcw-bg text-lcw-navy';

  return (
    <span
      className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cls}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

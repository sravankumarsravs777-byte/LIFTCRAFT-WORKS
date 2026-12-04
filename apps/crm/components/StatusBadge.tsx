import React from 'react';

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const normalized = status.toUpperCase();
  const isAccent = [
    'VERIFIED',
    'COMPLETED',
    'WORK_COMPLETED',
    'ACTIVE',
    'APPROVED',
    'DISPATCHED',
    'RECEIVED',
    'CONVERTED',
    'IN_PROGRESS',
  ].includes(normalized);

  const isStrong = [
    'REJECTED',
    'CRITICAL',
    'HIGH',
    'MATERIAL_EXHAUSTED',
    'CANCELLED',
    'LOST',
  ].includes(normalized);

  const cls = isAccent
    ? 'border-lcw-blue/40 bg-lcw-blue/10 text-lcw-blue'
    : isStrong
      ? 'border-lcw-navy bg-lcw-navy text-lcw-white'
      : 'border-slate-300 bg-lcw-bg text-lcw-navy';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${cls}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

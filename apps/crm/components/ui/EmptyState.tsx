import React from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { CrmIcon, CrmIconName } from '../CrmIcons';

interface EmptyStateProps {
  title?: string;
  description: string;
  icon?: CrmIconName;
  action?: React.ReactNode;
}

export function EmptyState({
  title = 'No records found',
  description,
  icon = 'documents',
  action,
}: EmptyStateProps) {
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-lcw-white px-6 py-10 text-center">
      <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-lcw-bg text-slate-500">
        <CrmIcon name={icon} className="h-5 w-5" />
        <img
          src={LCW_BRAND.ASSETS.SYMBOL_LOGO}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1.5 -right-1.5 h-5 w-5 rounded bg-lcw-white p-0.5 shadow-sm ring-1 ring-slate-200 object-contain"
        />
      </div>
      <p className="mt-3 text-sm font-bold text-lcw-navy">{title}</p>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

import React from 'react';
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
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-lcw-white px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-lcw-bg text-slate-500">
        <CrmIcon name={icon} className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-bold text-lcw-navy">{title}</p>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

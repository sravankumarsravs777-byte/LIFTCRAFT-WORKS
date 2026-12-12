import React from 'react';

export function ResponsiveToolbar({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 bg-lcw-white p-4 tablet:flex-row tablet:items-end ${className}`}
    >
      {children}
    </div>
  );
}

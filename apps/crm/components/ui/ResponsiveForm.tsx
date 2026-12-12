import React from 'react';

export function ResponsiveForm({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 tablet:grid-cols-2 desktop:gap-4 ${className}`}
    >
      {children}
    </div>
  );
}

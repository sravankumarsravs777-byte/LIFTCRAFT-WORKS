import React from 'react';

export function ResponsiveGrid({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)] gap-4 small-tablet:grid-cols-2 tablet:gap-6 laptop:grid-cols-3 desktop:gap-8 ${className}`}
    >
      {children}
    </div>
  );
}

import React from 'react';

export function ResponsiveContainer({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`mx-auto w-full max-w-lcw-content px-page-xs mobile:px-page-mobile tablet:px-page-tablet desktop:px-page-desktop wide:px-page-wide ${className}`}
    >
      {children}
    </div>
  );
}

import React from 'react';

interface LoadingSkeletonProps {
  variant?: 'cards' | 'table' | 'panel';
  count?: number;
}

export function LoadingSkeleton({
  variant = 'cards',
  count = 4,
}: LoadingSkeletonProps) {
  if (variant === 'table') {
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-lcw-white p-4 shadow-sm">
        <div className="space-y-3">
          <div className="h-8 w-full animate-pulse rounded-lg bg-slate-100" />
          {Array.from({ length: count }).map((_, idx) => (
            <div
              key={idx}
              className="h-11 w-full animate-pulse rounded-lg bg-slate-50"
            />
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'panel') {
    return (
      <div className="rounded-xl border border-slate-200 bg-lcw-white p-5 shadow-sm">
        <div className="h-5 w-44 animate-pulse rounded bg-slate-100" />
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: count }).map((_, idx) => (
            <div
              key={idx}
              className="h-10 w-full animate-pulse rounded-lg bg-slate-50"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-slate-200 bg-lcw-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-24 animate-pulse rounded bg-slate-100" />
            <div className="h-9 w-9 animate-pulse rounded-xl bg-slate-100" />
          </div>
          <div className="mt-4 h-7 w-28 animate-pulse rounded bg-slate-100" />
          <div className="mt-2 h-3 w-36 animate-pulse rounded bg-slate-50" />
        </div>
      ))}
    </div>
  );
}

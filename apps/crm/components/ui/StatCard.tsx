'use client';

import Link from 'next/link';
import React from 'react';
import { CrmIcon, CrmIconName } from '../CrmIcons';

export interface StatCardProps {
  label: string;
  value: number | string;
  hint?: string;
  icon?: CrmIconName;
  accent?: 'navy' | 'orange' | 'blue' | 'emerald';
  href?: string;
}

const ACCENT_CLASSES: Record<NonNullable<StatCardProps['accent']>, string> = {
  navy: 'bg-lcw-navy/5 text-lcw-navy border-lcw-navy/15',
  orange: 'bg-blue-50 text-lcw-blue border-blue-200',
  blue: 'bg-lcw-light text-lcw-blue border-lcw-blue/20',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export function StatCard({
  label,
  value,
  hint,
  icon = 'dashboard',
  accent = 'navy',
  href,
}: StatCardProps) {
  const content = (
    <div className="group flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:border-blue-300 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium leading-snug text-slate-600 sm:text-sm">
          {label}
        </p>
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${ACCENT_CLASSES[accent]}`}
        >
          <CrmIcon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3">
        <p className="break-words text-xl font-semibold tabular-nums tracking-tight text-lcw-navy sm:text-[26px]">
          {value}
        </p>
        {hint && (
          <p className="mt-1.5 text-xs font-medium text-slate-500 group-hover:text-lcw-navy">
            {hint}
          </p>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} prefetch={false} className="block h-full rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue">
        {content}
      </Link>
    );
  }
  return content;
}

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
  navy: 'bg-lcw-navy/5 text-lcw-navy border-lcw-navy/10',
  orange: 'bg-[#FF8A00]/10 text-[#CC6E00] border-[#FF8A00]/25',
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
    <div className="group flex h-full flex-col justify-between rounded-xl border border-slate-200/90 bg-lcw-white p-5 shadow-[0_1px_3px_rgba(7,26,50,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-lcw-orange/60 hover:shadow-[0_10px_24px_rgba(7,26,50,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${ACCENT_CLASSES[accent]}`}
        >
          <CrmIcon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3">
        <p className="text-2xl font-bold tracking-tight text-lcw-navy sm:text-[28px]">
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
      <Link href={href} className="block h-full rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-lcw-orange">
        {content}
      </Link>
    );
  }
  return content;
}

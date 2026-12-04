import Link from 'next/link';
import React from 'react';

interface KpiCardProps {
  label: string;
  value: number | string;
  href?: string;
}

export function KpiCard({ label, value, href }: KpiCardProps) {
  const body = (
    <div className="rounded-xl border border-slate-200 bg-lcw-white p-5 shadow-sm transition-colors hover:border-lcw-blue">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-3xl font-extrabold text-lcw-navy">{value}</p>
    </div>
  );

  if (href) {
    return <Link href={href}>{body}</Link>;
  }
  return body;
}

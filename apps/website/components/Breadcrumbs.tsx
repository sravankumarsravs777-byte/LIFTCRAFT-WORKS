import Link from 'next/link';
import React from 'react';

export interface WebsiteBreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({
  items,
  tone = 'dark',
}: {
  items: WebsiteBreadcrumbItem[];
  tone?: 'dark' | 'light';
}) {
  const muted = tone === 'dark' ? 'text-slate-300' : 'text-slate-500';
  const active = tone === 'dark' ? 'text-white' : 'text-lcw-navy';
  const hover = tone === 'dark' ? 'hover:text-blue-300' : 'hover:text-lcw-blue';

  return (
    <nav aria-label="Breadcrumb" className={`flex flex-wrap items-center gap-1.5 text-xs ${muted}`}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <span aria-hidden="true">/</span>}
            {item.href && !isLast ? (
              <Link href={item.href} className={`font-medium transition-colors ${hover}`}>
                {item.label}
              </Link>
            ) : (
              <span className={isLast ? `font-semibold ${active}` : ''}>
                {item.label}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

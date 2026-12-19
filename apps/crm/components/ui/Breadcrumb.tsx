'use client';

import Link from 'next/link';
import React from 'react';
import { CrmIcon } from '../CrmIcons';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbProps {
  items: BreadcrumbItem[];
}

export function Breadcrumb({ items }: BreadcrumbProps) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && (
              <CrmIcon
                name="chevronRight"
                className="h-3.5 w-3.5 shrink-0 text-slate-400"
              />
            )}
            {item.href && !isLast ? (
              <Link prefetch={false}
                href={item.href}
                className="truncate font-medium text-slate-500 transition-colors hover:text-lcw-navy"
              >
                {item.label}
              </Link>
            ) : (
              <span
                className={`truncate ${
                  isLast
                    ? 'font-bold text-lcw-navy'
                    : 'font-medium text-slate-500'
                }`}
              >
                {item.label}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

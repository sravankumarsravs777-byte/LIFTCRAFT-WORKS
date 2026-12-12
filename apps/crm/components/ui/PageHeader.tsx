'use client';

import React from 'react';
import { Breadcrumb, BreadcrumbItem } from './Breadcrumb';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
}

export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  actions,
}: PageHeaderProps) {
  return (
    <div className="mb-4 flex flex-col gap-3 border-b border-slate-200/80 pb-4 sm:mb-6 tablet:flex-row tablet:items-end tablet:justify-between">
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <div className="mb-1.5">
            <Breadcrumb items={breadcrumbs} />
          </div>
        )}
        <h1 className="break-words text-fluid-h3 font-bold tracking-tight text-lcw-navy tablet:text-fluid-h2">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-stretch gap-2.5 tablet:w-auto tablet:items-center">
          {actions}
        </div>
      )}
    </div>
  );
}

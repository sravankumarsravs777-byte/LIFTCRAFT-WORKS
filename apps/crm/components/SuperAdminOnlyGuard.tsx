'use client';

import Link from 'next/link';
import React from 'react';
import { CrmIcon } from './CrmIcons';

export function SuperAdminOnlyGuard({
  moduleName = 'Website CMS',
}: {
  moduleName?: string;
}) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
        <CrmIcon name="alert" className="h-6 w-6" />
      </div>
      <h2 className="text-lg font-extrabold text-lcw-navy">
        Super Admin Access Required
      </h2>
      <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
        {moduleName} controls public website publishing and is restricted strictly to LIFTCRAFT WORKS Super Admin accounts.
      </p>
      <div className="mt-5 flex justify-center gap-3">
        <Link prefetch={false}
          href="/"
          className="inline-flex items-center gap-2 rounded-xl bg-lcw-blue px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  );
}

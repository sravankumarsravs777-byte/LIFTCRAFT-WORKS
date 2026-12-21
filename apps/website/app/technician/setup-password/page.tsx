'use client';

import React from 'react';
import Link from 'next/link';
import { LCW_CONTACT } from '../../../lib/contact-config';

export default function TechnicianSetupPasswordPage() {
  return (
    <div>
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
            LCW Technician Onboarding
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            6-Digit PIN Sign-In Active
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            {LCW_CONTACT.companyName} technician accounts now sign in using your
            registered mobile number and the 6-digit PIN created during
            registration.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-lcw-navy">
            <p className="font-bold">Password Setup Is No Longer Required</p>
            <p className="mt-1 text-slate-700">
              Once your technician registration is approved by CRM Admin, open
              the LCW Technician Android app and sign in directly using your
              registered 10-digit mobile number and your 6-digit PIN.
            </p>
          </div>
          <p className="text-sm text-slate-600">
            Forgot your 6-digit PIN? Contact LCW CRM Admin at{' '}
            <a
              href={LCW_CONTACT.phoneHref}
              className="font-semibold text-lcw-blue hover:underline"
            >
              {LCW_CONTACT.phone}
            </a>{' '}
            or email{' '}
            <a
              href={LCW_CONTACT.emailHref}
              className="font-semibold text-lcw-blue hover:underline"
            >
              {LCW_CONTACT.email}
            </a>{' '}
            to reset it in CRM.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/"
              className="rounded-lg bg-lcw-navy px-5 py-2.5 text-sm font-bold text-lcw-white transition-opacity hover:opacity-90"
            >
              Back to Home
            </Link>
            <Link
              href="/contact"
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
            >
              Contact Support
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

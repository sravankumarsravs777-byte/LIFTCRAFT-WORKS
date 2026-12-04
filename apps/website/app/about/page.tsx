import Link from 'next/link';
import React from 'react';
import { LCW_BRAND } from '@lcw/shared';

export default function AboutPage() {
  return (
    <div>
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            About {LCW_BRAND.COMPANY_NAME}
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Integrated Engineering for Vertical Mobility, Security &amp; Power
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-300">
            LIFTCRAFT WORKS (LCW) was built to eliminate fragmented site
            contracting. By uniting Lifts &amp; Elevators, CCTV &amp; Security
            Systems, and Electrical Services under one accountable team, we
            deliver safer sites, cleaner installations, and dependable AMC
            support.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-lcw-white p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
              Division 01
            </p>
            <h2 className="mt-2 text-lg font-bold text-lcw-navy">
              Lifts &amp; Elevators
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Passenger, home, hospital, and goods elevators, turnkey shaft
              installation, modernization, and preventive AMC programs.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-lcw-white p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
              Division 02
            </p>
            <h2 className="mt-2 text-lg font-bold text-lcw-navy">
              CCTV &amp; Security Systems
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              IP surveillance networks, NVR storage architecture, access control,
              and elevator-cabin security monitoring.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-lcw-white p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
              Division 03
            </p>
            <h2 className="mt-2 text-lg font-bold text-lcw-navy">
              Electrical Services
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              LT distribution panels, dedicated 3-phase lift power risers,
              earthing pits, backup changeover panels, and safety audits.
            </p>
          </div>
        </div>

        <div className="mt-10 rounded-xl border border-slate-200 bg-lcw-white p-8">
          <h2 className="text-xl font-bold text-lcw-navy">
            Verified Field Force &amp; Transparent Execution
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Every LCW technician undergoes strict identity and address
            verification prior to site deployment. Field progress, safety
            checklists, GPS check-ins, and material accountability are tracked
            digitally through our central platform so projects stay on schedule.
          </p>
          <div className="mt-6">
            <Link
              href="/quote"
              className="inline-block rounded-lg bg-lcw-blue px-5 py-2.5 text-sm font-semibold text-lcw-white hover:opacity-90"
            >
              Request a Consultation
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

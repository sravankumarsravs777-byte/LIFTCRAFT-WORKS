import type { Metadata } from 'next';
import React from 'react';
import { LCW_CONTACT } from '../../lib/contact-config';

export const metadata: Metadata = {
  title: "Terms & Conditions | LiftCraft Works",
  description: "Read the commercial terms for LiftCraft Works quotations, site readiness, installation and maintenance contracts.",
  alternates: { canonical: `${LCW_CONTACT.website}/terms-and-conditions` },
  openGraph: { title: "Terms & Conditions | LiftCraft Works", description: "Read the commercial terms for LiftCraft Works quotations, site readiness, installation and maintenance contracts.", url: `${LCW_CONTACT.website}/terms-and-conditions`, siteName: LCW_CONTACT.companyName },
};

export default function TermsAndConditionsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
        Legal &amp; Commercial Terms
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-lcw-navy">
        Terms &amp; Conditions
      </h1>
      <p className="mt-2 text-xs text-slate-500">
        {LCW_CONTACT.companyName} ({LCW_CONTACT.shortName}) &bull; {LCW_CONTACT.address}
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
        <section>
          <h2 className="text-base font-bold text-lcw-navy">1. Proposals &amp; Quotations</h2>
          <p className="mt-2">
            All project estimates, Bills of Quantities (BoQ), and AMC quotations
            issued by LIFTCRAFT WORKS are subject to physical site inspection,
            technical feasibility verification, and written customer approval.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">2. Site Readiness &amp; Safety</h2>
          <p className="mt-2">
            Installation schedules depend on civil shaft/conduit readiness, stable
            3-phase/single-phase power supply, and safe access for verified field
            technicians. Applicable statutory electrical and elevator safety checks
            govern handover and commissioning.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">3. AMC Coverage &amp; Payments</h2>
          <p className="mt-2">
            Annual Maintenance Contracts cover scheduled preventive visits and agreed
            spare categories specified in the signed contract schedule. Invoices and
            milestone payments are governed by the terms stated on the approved quote.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-lcw-navy">4. Governing Law</h2>
          <p className="mt-2">
            Commercial engagements with {LCW_CONTACT.companyName} are governed by
            applicable laws of India with jurisdiction in {LCW_CONTACT.address}.
          </p>
        </section>
      </div>
    </div>
  );
}

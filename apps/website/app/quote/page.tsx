import type { Metadata } from 'next';
import React from 'react';
import { QuoteEnquiryForm } from '../../components/QuoteEnquiryForm';
import { LCW_CONTACT } from '../../lib/contact-config';

export const metadata: Metadata = {
  title: "Request a Lift, CCTV or Electrical Quote | LiftCraft Works",
  description: "Request a site-specific quotation for lift installation, AMC, CCTV or electrical work in Hyderabad, Telangana and Andhra Pradesh.",
  alternates: { canonical: `${LCW_CONTACT.website}/quote` },
  openGraph: { title: "Request a Lift, CCTV or Electrical Quote | LiftCraft Works", description: "Request a site-specific quotation for lift installation, AMC, CCTV or electrical work in Hyderabad, Telangana and Andhra Pradesh.", url: `${LCW_CONTACT.website}/quote`, siteName: LCW_CONTACT.companyName },
};

export default function QuotePage() {
  return (
    <div>
      <section className="lcw-subpage-hero bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
            Project Quotation
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Get a Quote
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Provide your site details and optional site photos. Every submission
            is registered directly in the {LCW_CONTACT.companyName} CRM with a
            unique Enquiry ID.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <QuoteEnquiryForm heading="Project Quote Enquiry Form" />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-lcw-white px-6 py-4 text-sm shadow-sm">
          <p className="font-semibold text-lcw-navy">
            Need immediate assistance? Speak with our engineering team directly.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href={LCW_CONTACT.phoneHref}
              className="rounded-full border border-slate-300 px-4 py-2 text-xs font-bold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
            >
              Call {LCW_CONTACT.phone}
            </a>
            <a
              href={LCW_CONTACT.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-[#25D366] px-4 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
            >
              WhatsApp {LCW_CONTACT.whatsappDisplay}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

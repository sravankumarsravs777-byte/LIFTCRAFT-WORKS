import React from 'react';
import { QuoteEnquiryForm } from '../../components/QuoteEnquiryForm';

export default function QuotePage() {
  return (
    <div>
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Project Quotation
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Get a Quote
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Provide your site details and optional site photos. Every submission
            is registered directly in the LIFTCRAFT WORKS CRM with a unique
            Enquiry ID.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <QuoteEnquiryForm heading="Project Quote Enquiry Form" />
      </section>
    </div>
  );
}

import React from 'react';
import { QuoteEnquiryForm } from '../../components/QuoteEnquiryForm';
import { COMPANY_CONTACT } from '../../lib/services-data';

export default function ContactPage() {
  return (
    <div>
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Contact Us
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Connect With LIFTCRAFT WORKS
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Reach out for new elevator installations, AMC renewals, CCTV
            security layouts, or electrical contracting enquiries.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-lcw-white p-6">
            <h2 className="text-lg font-bold text-lcw-navy">Direct Contact</h2>
            <dl className="mt-4 space-y-4 text-sm">
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Address
                </dt>
                <dd className="mt-1 font-medium text-lcw-navy">
                  {COMPANY_CONTACT.address}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Phone
                </dt>
                <dd className="mt-1 font-semibold text-lcw-blue">
                  {COMPANY_CONTACT.phone}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Email
                </dt>
                <dd className="mt-1 font-semibold text-lcw-blue">
                  {COMPANY_CONTACT.email}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Working Hours
                </dt>
                <dd className="mt-1 text-slate-600">{COMPANY_CONTACT.hours}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="lg:col-span-7">
          <QuoteEnquiryForm heading="Send an Enquiry" />
        </div>
      </section>
    </div>
  );
}

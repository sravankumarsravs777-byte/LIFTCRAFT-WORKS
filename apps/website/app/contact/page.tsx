import type { Metadata } from 'next';
import React from 'react';
import { QuoteEnquiryForm } from '../../components/QuoteEnquiryForm';
import { LCW_CONTACT } from '../../lib/contact-config';

export const metadata: Metadata = {
  title: "Contact LiftCraft Works | Hyderabad",
  description: "Contact LCW in KPHB, Kukatpally for elevator, CCTV and electrical enquiries across Telangana and Andhra Pradesh. Working hours 9 AM–8 PM daily.",
  alternates: { canonical: `${LCW_CONTACT.website}/contact` },
  openGraph: { title: "Contact LiftCraft Works | Hyderabad", description: "Contact LCW in KPHB, Kukatpally for elevator, CCTV and electrical enquiries across Telangana and Andhra Pradesh. Working hours 9 AM–8 PM daily.", url: `${LCW_CONTACT.website}/contact`, siteName: LCW_CONTACT.companyName },
};

export default function ContactPage() {
  return (
    <div>
      <section className="lcw-subpage-hero bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
            Contact Us
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Connect With {LCW_CONTACT.companyName}
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Reach out for new elevator installations, AMC renewals, CCTV
            security layouts, or electrical contracting enquiries.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-lcw-navy">Direct Contact</h2>
            <dl className="mt-4 space-y-4 text-sm">
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Business Base
                </dt>
                <dd className="mt-1 font-medium text-lcw-navy">
                  {LCW_CONTACT.address}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Service Coverage
                </dt>
                <dd className="mt-1 font-medium text-lcw-navy">{LCW_CONTACT.serviceArea}</dd>
                <dd className="mt-1">
                  <a href={LCW_CONTACT.mapsUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-lcw-blue hover:underline">
                    View our Google Business Profile
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Phone
                </dt>
                <dd className="mt-1">
                  <a
                    href={LCW_CONTACT.phoneHref}
                    className="font-semibold text-lcw-blue hover:underline"
                  >
                    {LCW_CONTACT.phone}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  WhatsApp
                </dt>
                <dd className="mt-1">
                  <a
                    href={LCW_CONTACT.whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-lcw-blue hover:underline"
                  >
                    {LCW_CONTACT.whatsappDisplay}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Email
                </dt>
                <dd className="mt-1">
                  <a
                    href={LCW_CONTACT.emailHref}
                    className="font-semibold text-lcw-blue hover:underline"
                  >
                    {LCW_CONTACT.email}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Website
                </dt>
                <dd className="mt-1">
                  <a
                    href={LCW_CONTACT.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-lcw-blue hover:underline"
                  >
                    {LCW_CONTACT.websiteHost}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Business Hours
                </dt>
                <dd className="mt-1 text-slate-600">{LCW_CONTACT.hours}</dd>
                <dd className="mt-1 text-slate-600">{LCW_CONTACT.supportHours}</dd>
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

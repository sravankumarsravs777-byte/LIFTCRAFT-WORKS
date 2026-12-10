import type { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { VideoTestimonialsSection } from '../../components/VideoTestimonialsSection';
import { getPublishedTestimonials } from '../../lib/cms-api';
import { LCW_CONTACT } from '../../lib/contact-config';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Customer Video Testimonials | LIFTCRAFT WORKS',
  description:
    'Watch verified customer video feedback across LIFTCRAFT WORKS Lift & Elevator installations, CCTV & Security systems, and Electrical Services in Hyderabad & Telangana.',
  alternates: {
    canonical: `${LCW_CONTACT.website}/testimonials`,
  },
  openGraph: {
    title: 'Customer Video Testimonials | LIFTCRAFT WORKS',
    description:
      'Authentic project video reviews across Lifts & Elevators, CCTV & Security Systems, and Electrical Services.',
    url: `${LCW_CONTACT.website}/testimonials`,
    siteName: LCW_CONTACT.companyName,
  },
};

export default async function TestimonialsPage() {
  const liveTestimonials = await getPublishedTestimonials();

  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[
              { label: 'Home', href: '/' },
              { label: 'Customer Video Testimonials' },
            ]}
          />
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-blue-300">
            Client Stories &amp; Site Walkthroughs
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Customer Video Testimonials
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Filter video stories across our three engineering divisions: Lifts &amp; Elevators,
            CCTV &amp; Security Systems, and Electrical Services. Authentic recordings published in
            the CRM appear automatically here in real time.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap gap-2">
          <Link
            href="/testimonials/lifts"
            className="rounded-full border border-slate-200 bg-lcw-white px-4 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue"
          >
            Lift &amp; Elevator Stories &rarr;
          </Link>
          <Link
            href="/testimonials/cctv"
            className="rounded-full border border-slate-200 bg-lcw-white px-4 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue"
          >
            CCTV &amp; Security Stories &rarr;
          </Link>
          <Link
            href="/testimonials/electrical"
            className="rounded-full border border-slate-200 bg-lcw-white px-4 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue"
          >
            Electrical Service Stories &rarr;
          </Link>
        </div>
        <VideoTestimonialsSection liveTestimonials={liveTestimonials} />

        <div className="mt-14 rounded-2xl bg-lcw-navy p-8 text-lcw-white sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold">
              Ready to Start Your Elevator, CCTV, or Electrical Project?
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Book a technical site inspection in {LCW_CONTACT.address}.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 sm:mt-0">
            <Link
              href="/quote"
              className="rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-white hover:bg-blue-500"
            >
              Get a Free Quote
            </Link>
            <a
              href={LCW_CONTACT.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-5 py-3 text-sm font-bold text-emerald-200 hover:bg-emerald-500/25"
            >
              WhatsApp Us
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { VideoTestimonialsSection } from '../../components/VideoTestimonialsSection';
import { LCW_CONTACT } from '../../lib/contact-config';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Customer Stories | LIFTCRAFT WORKS',
  description:
    'Read approved customer feedback, photos and video stories across elevator installations, CCTV and electrical services in Hyderabad and Telangana.',
  alternates: {
    canonical: `${LCW_CONTACT.website}/testimonials`,
  },
  openGraph: {
    title: 'Customer Stories | LIFTCRAFT WORKS',
    description:
      'Approved customer feedback, photos and videos across our engineering services.',
    url: `${LCW_CONTACT.website}/testimonials`,
    siteName: LCW_CONTACT.companyName,
  },
};

export default function TestimonialsPage() {


  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[
              { label: 'Home', href: '/' },
              { label: 'Customer Stories' },
            ]}
          />
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-blue-300">
            Client Stories &amp; Site Walkthroughs
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Customer Stories
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Customer feedback, project photographs and optional video reviews across Lifts &amp; Elevators,
            CCTV &amp; Security Systems and Electrical Services.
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
        <VideoTestimonialsSection />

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

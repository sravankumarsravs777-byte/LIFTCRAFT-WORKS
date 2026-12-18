import type { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { BrandWatermark } from '../../components/BrandWatermark';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { getBreadcrumbSchema, JsonLd } from '../../components/JsonLd';
import { ResponsivePicture } from '../../components/ResponsivePicture';
import {
  ServiceCatalogGroup,
  ServicesCatalogClient,
} from '../../components/ServicesCatalogClient';
import { LCW_CONTACT } from '../../lib/contact-config';
import { getGroupedServices } from '../../lib/services-navigation';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'Engineering Services | Elevators, CCTV & Electrical | LIFTCRAFT WORKS',
  description:
    'Explore LIFTCRAFT WORKS engineering services across Elevators & Lifts, CCTV & Security Systems, and Residential, Commercial & Industrial Electrical Services in Hyderabad & Telangana.',
  alternates: {
    canonical: `${LCW_CONTACT.website}/services`,
  },
  openGraph: {
    title: 'Engineering Services | LIFTCRAFT WORKS',
    description:
      'Elevators & Lifts, CCTV & Security Systems, and Electrical Services with turnkey installation and AMC support.',
    url: `${LCW_CONTACT.website}/services`,
    siteName: LCW_CONTACT.companyName,
  },
};

export default function ServicesPage() {
  const groups: ServiceCatalogGroup[] = getGroupedServices().map((group) => ({
    id: group.id,
    title: group.title,
    shortTitle: group.shortTitle,
    tagline: group.tagline,
    primaryServices: group.primaryServices.map((svc) => ({
      slug: svc.slug,
      title: svc.title,
      summary: svc.summary,
      image: svc.image,
      imageAlt: svc.imageAlt,
      features: svc.highlights.slice(0, 3),
    })),
    extraServices: group.extraServices.map((svc) => ({
      slug: svc.slug,
      title: svc.title,
      summary: svc.summary,
      image: svc.image,
      imageAlt: svc.imageAlt,
      features: svc.highlights.slice(0, 3),
    })),
  }));

  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <JsonLd
        data={getBreadcrumbSchema([
          { name: 'Home', url: LCW_CONTACT.website },
          { name: 'Services', url: `${LCW_CONTACT.website}/services` },
        ])}
      />

      {/* Clean Corporate Hero */}
      <section className="bg-lcw-navy py-12 text-lcw-white sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[{ label: 'Home', href: '/' }, { label: 'Services' }]}
          />

          <div className="mt-5 max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
              Three Integrated Engineering Divisions
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
              Engineering Services Built for Reliability
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-300">
              Turnkey Elevators &amp; Lifts, CCTV &amp; Security Systems, and Electrical
              Infrastructure executed by verified LCW field engineers across Hyderabad &amp;
              Telangana.
            </p>
          </div>

          {/* Quick 3-Division Overview Cards */}
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {groups.map((group) => (
              <a
                key={group.id}
                href={`#${group.id}`}
                className="group flex items-center gap-3.5 rounded-2xl border border-white/15 bg-lcw-navy-light/90 p-4 transition-colors hover:border-blue-400/60 hover:bg-lcw-navy-light"
              >
                <div className="h-14 w-16 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-lcw-navy">
                  <ResponsivePicture
                    src={group.primaryServices[0]?.image || '/images/svc-passenger.jpg'}
                    alt={group.title}
                    sizes="64px"
                    loading="eager"
                    fetchPriority="low"
                    width={64}
                    height={56}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-lcw-white group-hover:text-blue-300">
                    {group.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-300">
                    {group.primaryServices.length} core services &rarr;
                  </p>
                </div>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Main Visual Catalog */}
      <div className="relative overflow-hidden">
        <BrandWatermark
          variant="symbol"
          opacity={LCW_BRAND.WATERMARK_OPACITY.WEBSITE}
          position="top-right"
          size="lg"
        />
        <div className="relative z-10">
          <ServicesCatalogClient groups={groups} />
        </div>
      </div>

      {/* Bottom Consultation CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-lcw-navy px-6 py-10 text-lcw-white shadow-card sm:px-10 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
              Site Inspection &amp; Estimate
            </p>
            <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
              Planning a New Installation or Annual Maintenance?
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Share your building details to schedule an engineering site survey and receive a
              clear technical quotation from {LCW_CONTACT.companyName}.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/quote"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white transition-colors hover:bg-blue-500"
            >
              Request a Quote
            </Link>
            <a
              href={LCW_CONTACT.phoneHref}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-bold text-lcw-white transition-colors hover:bg-white/20"
            >
              Call {LCW_CONTACT.phone}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}


import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import React from 'react';
import { TestimonialCategory } from '@lcw/shared';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { VideoTestimonialsSection } from '../../../components/VideoTestimonialsSection';
import { getPublishedTestimonials } from '../../../lib/cms-api';
import { LCW_CONTACT } from '../../../lib/contact-config';
import { MediaDivision } from '../../../lib/testimonials-data';

export const dynamic = 'force-static';
export const dynamicParams = false;

const CATEGORY_MAP: Record<
  MediaDivision,
  {
    enumValue: TestimonialCategory;
    title: string;
    subtitle: string;
    seoTitle: string;
    seoDescription: string;
  }
> = {
  lifts: {
    enumValue: TestimonialCategory.LIFTS,
    title: 'Lift & Elevator Customer Testimonials',
    subtitle:
      'Customer feedback on passenger elevators, home villas lifts, hospital lifts, modernization, and AMC service delivery across Hyderabad & Telangana.',
    seoTitle: 'Lift & Elevator Customer Video Testimonials | LIFTCRAFT WORKS',
    seoDescription:
      'Watch consent-approved customer video stories and reviews for LIFTCRAFT WORKS Passenger, Home, Hospital, and Goods Elevator installations and AMC services.',
  },
  cctv: {
    enumValue: TestimonialCategory.CCTV,
    title: 'CCTV & Security Customer Testimonials',
    subtitle:
      'Consent-approved client reviews on IP camera deployments, NVR retention architectures, biometric access control, and multi-site surveillance.',
    seoTitle: 'CCTV & Security Systems Testimonials | LIFTCRAFT WORKS',
    seoDescription:
      'Verified customer stories covering IP CCTV surveillance, NVR recording setups, and access control installations by LIFTCRAFT WORKS.',
  },
  electrical: {
    enumValue: TestimonialCategory.ELECTRICAL,
    title: 'Electrical Services Customer Testimonials',
    subtitle:
      'Verified client reviews covering commercial electrical fit-outs, distribution boards, safety audits, earthing, and standby power systems.',
    seoTitle: 'Electrical Services Customer Testimonials | LIFTCRAFT WORKS',
    seoDescription:
      'Customer feedback on residential and commercial electrical installations, HT/LT maintenance, and electrical safety inspections by LIFTCRAFT WORKS.',
  },
};

export function generateStaticParams(): Array<{ category: MediaDivision }> {
  return [{ category: 'lifts' }, { category: 'cctv' }, { category: 'electrical' }];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = CATEGORY_MAP[category as MediaDivision];
  if (!meta) return {};
  return {
    title: meta.seoTitle,
    description: meta.seoDescription,
    alternates: {
      canonical: `${LCW_CONTACT.website}/testimonials/${category}`,
    },
    openGraph: {
      title: meta.seoTitle,
      description: meta.seoDescription,
      url: `${LCW_CONTACT.website}/testimonials/${category}`,
      siteName: LCW_CONTACT.companyName,
    },
  };
}

export default async function TestimonialCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const meta = CATEGORY_MAP[category as MediaDivision];
  if (!meta) {
    notFound();
  }

  const liveTestimonials = await getPublishedTestimonials(meta.enumValue);

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: LCW_CONTACT.website },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Testimonials',
        item: `${LCW_CONTACT.website}/testimonials`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: meta.title,
        item: `${LCW_CONTACT.website}/testimonials/${category}`,
      },
    ],
  };

  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[
              { label: 'Home', href: '/' },
              { label: 'Testimonials', href: '/testimonials' },
              { label: meta.title },
            ]}
          />
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-blue-300">
            Division Customer Stories
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            {meta.title}
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            {meta.subtitle}
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap gap-2">
          <Link
            href="/testimonials"
            className="rounded-full border border-slate-200 bg-lcw-white px-4 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
          >
            All Categories
          </Link>
          {(['lifts', 'cctv', 'electrical'] as MediaDivision[]).map((div) => (
            <Link
              key={div}
              href={`/testimonials/${div}`}
              className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                div === category
                  ? 'bg-lcw-navy text-lcw-white'
                  : 'border border-slate-200 bg-lcw-white text-lcw-navy hover:border-lcw-blue'
              }`}
            >
              {CATEGORY_MAP[div].title}
            </Link>
          ))}
        </div>

        <VideoTestimonialsSection
          initialDivision={category as MediaDivision}
          heading={meta.title}
          subtitle={meta.subtitle}
          showFilters={false}
          liveTestimonials={liveTestimonials}
        />

        <div className="mt-14 rounded-2xl bg-lcw-navy p-8 text-lcw-white sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold">
              Plan Your Site Assessment With LIFTCRAFT WORKS
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Engineering consultation across {LCW_CONTACT.address}.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 sm:mt-0">
            <Link
              href="/quote"
              className="rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-white hover:bg-blue-500"
            >
              Get a Free Quote
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

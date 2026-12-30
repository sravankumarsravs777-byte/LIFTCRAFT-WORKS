'use client';

import Link from 'next/link';
import React from 'react';
import { LCW_CONTACT } from '../lib/contact-config';
import { getServiceBySlug, ServiceDetail } from '../lib/services-data';
import { getServiceAnchorForDivision } from '../lib/services-navigation';
import { Breadcrumbs } from './Breadcrumbs';
import { FaqAccordion } from './FaqAccordion';
import {
  getBreadcrumbSchema,
  getFaqSchema,
  getServiceSchema,
  JsonLd,
} from './JsonLd';
import { QuoteEnquiryForm } from './QuoteEnquiryForm';
import { CmsVideo } from './CmsVideo';
import { CmsSections, usePublishedPage } from './CmsPageSections';
import { resolveCmsMediaUrl } from '../lib/cms-api';
import { VideoTestimonialsSection } from './VideoTestimonialsSection';
import { ServiceImageCarousel } from './ServiceImageCarousel';
import { featuredServiceSlugs, getServiceImages } from '../lib/service-media';
import { guidesForService } from '../lib/buyer-guides';
import { LOCAL_SERVICE_COPY } from '../lib/local-service-copy';

interface ServicePageTemplateProps {
  service: ServiceDetail;
}

export function ServicePageTemplate({ service: defaults }: ServicePageTemplateProps) {
  const page = usePublishedPage(defaults.slug);
  const sections = new Map((page?.sections || []).map(s => [s.key, s]));
  const hero = sections.get('hero');
  const overview = sections.get('overview');
  const features = sections.get('features');
  const specs = sections.get('specifications');
  const applications = sections.get('applications');
  const process = sections.get('process');
  const faqs = sections.get('faqs');
  const copy = LOCAL_SERVICE_COPY[defaults.slug];
  const service: ServiceDetail = {
    ...defaults,
    seoTitle: copy?.title || defaults.seoTitle,
    metaDescription: copy?.description || defaults.metaDescription,
    title: hero?.heading || copy?.heading || defaults.title,
    heroDescription: hero?.body || copy?.intro || defaults.heroDescription,
    image: resolveCmsMediaUrl(hero?.mediaUrl) || defaults.image,
    imageAlt: hero?.mediaAlt || defaults.imageAlt,
    overview: overview?.body || defaults.overview,
    highlights: features?.items ? features.items.map(i => i.label) : defaults.highlights,
    technicalScope: specs?.items ? specs.items.map(i => ({label: i.label, value: i.value || ''})) : defaults.technicalScope,
    applications: applications?.items ? applications.items.map(i => i.label) : defaults.applications,
    workProcess: process?.items ? process.items.map((i, index) => ({step: String(index + 1).padStart(2, '0'), title: i.label, detail: i.description || ''})) : defaults.workProcess,
    faqs: faqs?.items ? faqs.items.map(i => ({question: i.label, answer: i.description || ''})) : defaults.faqs,
  };
  const buyerGuides = guidesForService(service.slug);
  const pageUrl = `${LCW_CONTACT.website}/services/${service.slug}`;
  const showHeroMedia = (featuredServiceSlugs as readonly string[]).includes(service.slug) || Boolean(resolveCmsMediaUrl(hero?.mediaUrl));
  const divisionAnchor = getServiceAnchorForDivision(service.divisionGroup);
  const relatedServices = service.relatedSlugs
    .map((slug) => getServiceBySlug(slug))
    .filter((item): item is ServiceDetail => Boolean(item));

  const whatsappServiceHref = `${LCW_CONTACT.whatsappBaseUrl}?text=${encodeURIComponent(
    `Hello LIFTCRAFT WORKS, I would like a quote for ${service.title}.`,
  )}`;

  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <JsonLd
        data={getServiceSchema({
          name: service.title,
          description: service.metaDescription,
          url: pageUrl,
          serviceType: service.divisionLabel,
          imageUrl: new URL(service.image, LCW_CONTACT.website).href,
        })}
      />
      <JsonLd
        data={getBreadcrumbSchema([
          { name: 'Home', url: LCW_CONTACT.website },
          { name: 'Services', url: `${LCW_CONTACT.website}/services` },
          { name: service.title, url: pageUrl },
        ])}
      />
      {service.faqs.length > 0 && <JsonLd data={getFaqSchema(service.faqs)} />}

      {/* 1. Hero Section with Large Professional Service Image */}
      <section className="lcw-subpage-hero bg-lcw-navy py-12 text-lcw-white sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[
              { label: 'Home', href: '/' },
              { label: 'Services', href: '/services' },
              {
                label: service.divisionLabel,
                href: `/services#${divisionAnchor}`,
              },
              { label: service.title },
            ]}
          />

          <div className="mt-6 grid items-center gap-8 lg:grid-cols-12">
            <div className={showHeroMedia ? 'lg:col-span-7' : 'lg:col-span-12'}>
              <span className="inline-block rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-blue-300">
                {service.divisionLabel} &bull; Hyderabad, Telangana &amp; Andhra Pradesh
              </span>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
                {service.title}
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300">
                {service.heroDescription}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#service-quote"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-lcw-blue px-6 py-2.5 text-sm font-semibold text-lcw-white shadow-sm transition-colors hover:bg-blue-500"
                >
                  Request a Quote
                </a>
                <a
                  href={whatsappServiceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/25 bg-white/10 px-6 py-2.5 text-sm font-semibold text-lcw-white transition-colors hover:bg-white/20"
                >
                  WhatsApp Enquiry
                </a>
                <Link
                  href={`/services#${divisionAnchor}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-white hover:text-white"
                >
                  All {service.divisionLabel}
                </Link>
              </div>
            </div>

            {showHeroMedia && <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-white/15 bg-lcw-navy-light shadow-floating">
                <ServiceImageCarousel images={getServiceImages(service.slug, service.image, resolveCmsMediaUrl(hero?.mediaUrl))} title={service.title} className="aspect-[4/3]" eager />
              </div>
            </div>}
          </div>
        </div>
      </section>

      {/* Main Content — Focused 8-Section Architecture */}
      <div className="mx-auto max-w-7xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
        {/* 2. Service Introduction & Technical Scope */}
        <section className="grid gap-8 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8 lg:col-span-7">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Service Overview
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold text-lcw-navy">
              Engineered for Long-Term Safety &amp; Performance
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              {service.overview}
            </p>

            {/* 3. Key Features & Engineering Benefits */}
            <div className="mt-6 border-t border-slate-100 pt-6">
              <h3 className="text-base font-bold text-lcw-navy">
                Key Features &amp; Engineering Benefits
              </h3>
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {service.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2.5 text-sm text-slate-700"
                  >
                    <svg
                      className="mt-0.5 h-4 w-4 shrink-0 text-lcw-blue"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path
                        fillRule="evenodd"
                        d="M16.704 5.29a1 1 0 010 1.42l-7.25 7.25a1 1 0 01-1.415 0L4.296 10.22a1 1 0 011.414-1.415l3.036 3.035 6.543-6.55a1 1 0 011.415 0z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <aside className="space-y-6 lg:col-span-5">
            {/* Technical Parameters */}
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-lcw-navy">
                Technical Specifications &amp; Scope
              </h2>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                {service.technicalScope.map((spec) => (
                  <div
                    key={spec.label}
                    className="rounded-xl border border-slate-100 bg-lcw-bg p-3.5"
                  >
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {spec.label}
                    </dt>
                    <dd className="mt-1 text-xs font-semibold text-lcw-navy sm:text-sm">
                      {spec.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* 4. Applications */}
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-lcw-navy">
                Key Building Applications
              </h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 text-sm text-slate-700">
                {service.applications.map((app) => (
                  <li
                    key={app}
                    className="flex items-center gap-2 rounded-lg bg-lcw-bg px-3 py-2 text-xs font-semibold text-lcw-navy"
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-lcw-blue" />
                    <span>{app}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </section>

        {/* 5. Installation & Execution Process */}
        <section className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Execution Workflow
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-lcw-navy">
              Installation &amp; Delivery Process
            </h2>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {service.workProcess.map((stage) => (
              <div
                key={stage.step}
                className="rounded-xl border border-slate-200/80 bg-lcw-bg/60 p-4"
              >
                <span className="text-xs font-extrabold uppercase tracking-wider text-lcw-blue">
                  Step {stage.step}
                </span>
                <h3 className="mt-1 text-sm font-bold text-lcw-navy">
                  {stage.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {stage.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 6. Maintenance & AMC Support */}
        <section className="grid items-center gap-6 rounded-2xl bg-lcw-navy p-6 text-lcw-white shadow-card sm:p-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-300">
              Lifecycle Maintenance Support
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold">
              Preventive AMC &amp; Priority Breakdown Support
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Every {service.shortTitle.toLowerCase()} deployment is supported by scheduled preventive
              inspections, genuine spares availability, and GPS-verified technician visits across {LCW_CONTACT.serviceArea}.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
            <Link
              href={service.divisionGroup === 'lifts' && service.slug !== 'elevator-amc-services' ? '/services/elevator-amc-services' : '/amc-services'}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-white/20"
            >
              Explore AMC Plans
            </Link>
            <a
              href="#service-quote"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-lcw-blue px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-blue-500"
            >
              Request Site Survey
            </a>
          </div>
        </section>

        {resolveCmsMediaUrl(hero?.videoUrl) && <CmsVideo key={hero?.videoUrl} src={resolveCmsMediaUrl(hero?.videoUrl)!} poster={service.image} title={service.title} className="mx-auto aspect-video w-full max-w-3xl rounded-xl" />}
        <CmsSections sections={(page?.sections || []).filter(s => s.key.startsWith('custom-'))} />
        {/* Verified Division Testimonials — renders only when published in CRM */}
        <VideoTestimonialsSection
          initialDivision={service.divisionGroup}
          liveTestimonials={[]}
          heading={`${service.divisionLabel} Client Stories`}
          showFilters={false}
          maxItems={2}
          hideWhenEmpty
        />

        {/* 7. Frequently Asked Questions */}
        {service.faqs.length > 0 && (
          <section className="mx-auto max-w-4xl">
            <h2 className="text-2xl font-extrabold text-lcw-navy">
              Frequently Asked Questions
            </h2>
            <div className="mt-5">
              <FaqAccordion items={service.faqs} />
            </div>
          </section>
        )}

        {/* Related Services */}
        {relatedServices.length > 0 && (
          <section>
            <h2 className="text-xl font-extrabold text-lcw-navy">
              Related Engineering Services
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {relatedServices.map((rel) => (
                <Link
                  key={rel.slug}
                  href={`/services/${rel.slug}`}
                  className="group rounded-2xl border border-slate-200 bg-lcw-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-lcw-blue/50 hover:shadow-card"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                    {rel.divisionLabel}
                  </p>
                  <h3 className="mt-1.5 text-base font-bold text-lcw-navy group-hover:text-lcw-blue">
                    {rel.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">
                    {rel.summary}
                  </p>
                  <span className="mt-3 inline-block text-xs font-bold text-lcw-blue">
                    View Service &rarr;
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {buyerGuides.length > 0 && (
          <section aria-label="Related buying guides" className="rounded-2xl border border-slate-200 bg-lcw-white p-6">
            <h2 className="text-xl font-extrabold text-lcw-navy">Buying and quotation guides</h2>
            <ul className="mt-3 space-y-2">
              {buyerGuides.map(guide => <li key={guide.slug}><Link href={'/guides/' + guide.slug} className="font-semibold text-lcw-blue hover:underline">{guide.title}</Link></li>)}
            </ul>
          </section>
        )}
        <p className="text-sm text-slate-600">Planning work in another location? <Link href="/service-areas" className="font-semibold text-lcw-blue hover:underline">Explore our Hyderabad, Telangana and Andhra Pradesh service areas.</Link></p>

        {/* 8. Request a Quote Form */}
        <section id="service-quote">
          <QuoteEnquiryForm
            defaultCategory={service.category}
            heading={`Request a Quote: ${service.title}`}
          />
        </section>
      </div>
    </div>
  );
}

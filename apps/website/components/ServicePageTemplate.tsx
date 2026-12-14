import Link from 'next/link';
import React from 'react';
import { LCW_CONTACT } from '../lib/contact-config';
import { getServiceBySlug, ServiceDetail } from '../lib/services-data';
import { Breadcrumbs } from './Breadcrumbs';
import { FaqAccordion } from './FaqAccordion';
import { ImageGallerySection } from './ImageGallerySection';
import {
  getBreadcrumbSchema,
  getFaqSchema,
  getServiceSchema,
  JsonLd,
} from './JsonLd';
import { QuoteEnquiryForm } from './QuoteEnquiryForm';
import { VideoTestimonialsSection } from './VideoTestimonialsSection';

interface ServicePageTemplateProps {
  service: ServiceDetail;
}

export function ServicePageTemplate({ service }: ServicePageTemplateProps) {
  const pageUrl = `${LCW_CONTACT.website}/services/${service.slug}`;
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
          imageUrl: `${LCW_CONTACT.website}${service.image}`,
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

      {/* 1 & 2. Premium Hero Section + Relevant Service Image */}
      <section className="bg-lcw-navy py-12 text-lcw-white sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[
              { label: 'Home', href: '/' },
              { label: 'Services', href: '/services' },
              {
                label: service.divisionLabel,
                href: `/services#${service.divisionGroup === 'lifts' ? 'elevators' : service.divisionGroup}`,
              },
              { label: service.title },
            ]}
          />

          <div className="mt-6 grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="inline-block rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-blue-300">
                {service.divisionLabel} &bull; Hyderabad &amp; Telangana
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
                  className="rounded-full bg-lcw-blue px-6 py-3 text-sm font-semibold text-lcw-white shadow-sm transition-colors hover:bg-blue-500"
                >
                  Get a Quote for {service.shortTitle}
                </a>
                <a
                  href={whatsappServiceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-6 py-3 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
                >
                  WhatsApp Enquiry
                </a>
                <Link
                  href="/projects"
                  className="rounded-full border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-lcw-white transition-colors hover:bg-white/20"
                >
                  View Projects
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-white/15 bg-lcw-navy-light shadow-floating">
                <div className="aspect-[4/3] w-full overflow-hidden">
                  <img
                    src={service.image}
                    alt={service.imageAlt}
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl space-y-14 px-4 py-12 sm:px-6 lg:px-8">
        {/* 3, 4, 5, 6 & 8. Overview + Problems/Solutions + Key Features + Technical Info */}
        <section className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-8 lg:col-span-2">
            {/* Overview */}
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold text-lcw-navy">
                Service Overview
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {service.overview}
              </p>
            </div>

            {/* Customer Problems & Solutions */}
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold text-lcw-navy">
                Common Site Challenges &amp; Our Engineering Solutions
              </h2>
              <div className="mt-5 space-y-4">
                {service.problemsAndSolutions.map((pair, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200/80 bg-lcw-bg/60 p-4"
                  >
                    <p className="text-xs font-bold uppercase tracking-wider text-rose-700">
                      Challenge: {pair.problem}
                    </p>
                    <p className="mt-1.5 text-sm font-medium text-lcw-navy">
                      <span className="font-bold text-lcw-blue">LCW Solution: </span>
                      {pair.solution}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Key Features & Benefits */}
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold text-lcw-navy">
                Key Features &amp; Engineering Benefits
              </h2>
              <ul className="mt-4 space-y-3">
                {service.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 text-sm text-slate-700"
                  >
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-lcw-blue" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Technical Scope */}
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold text-lcw-navy">
                Technical Information &amp; Scope
              </h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                {service.technicalScope.map((spec) => (
                  <div
                    key={spec.label}
                    className="rounded-xl border border-slate-100 bg-lcw-bg p-4"
                  >
                    <dt className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {spec.label}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-lcw-navy">
                      {spec.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <aside className="space-y-6">
            {/* Applications & Use Cases */}
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-lcw-navy">
                Applications &amp; Use Cases
              </h2>
              <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
                {service.applications.map((app) => (
                  <li
                    key={app}
                    className="border-b border-slate-100 pb-2 last:border-0"
                  >
                    {app}
                  </li>
                ))}
              </ul>
            </div>

            {/* Site Survey & WhatsApp CTA Card */}
            <div className="rounded-2xl bg-lcw-navy p-6 text-lcw-white shadow-card">
              <h2 className="text-base font-bold">Need a Site Inspection?</h2>
              <p className="mt-2 text-sm text-slate-300">
                Speak with our {service.divisionLabel} engineering team in{' '}
                {LCW_CONTACT.address} for a tailored technical survey and transparent quotation.
              </p>
              <div className="mt-4 flex flex-col gap-2.5">
                <a
                  href="#service-quote"
                  className="rounded-full bg-lcw-blue px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-white hover:bg-blue-500"
                >
                  Request Site Survey
                </a>
                <a
                  href={whatsappServiceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-emerald-200 hover:bg-emerald-500/25"
                >
                  WhatsApp {LCW_CONTACT.whatsappDisplay}
                </a>
                <a
                  href={LCW_CONTACT.phoneHref}
                  className="text-center text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Call {LCW_CONTACT.phone}
                </a>
              </div>
            </div>
          </aside>
        </section>

        {/* 7. Installation / Work Process */}
        <section className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Execution Workflow
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-lcw-navy">
              Our {service.shortTitle} Process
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

        {/* 9. Division Project & Engineering Image Gallery */}
        <section>
          <ImageGallerySection
            initialDivision={service.divisionGroup}
            heading={`${service.divisionLabel} Visual Gallery`}
            showFilters={false}
            maxItems={3}
          />
        </section>

        {/* 10. Customer Video Testimonials Preview */}
        <section>
          <VideoTestimonialsSection
            initialDivision={service.divisionGroup}
            heading={`${service.divisionLabel} Video Testimonials`}
            showFilters={false}
            maxItems={2}
          />
        </section>

        {/* 11. Frequently Asked Questions */}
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

        {/* 12. Related Services */}
        {relatedServices.length > 0 && (
          <section>
            <h2 className="text-2xl font-extrabold text-lcw-navy">
              Related Engineering Services
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
                    Learn more &rarr;
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 13 & 14. Quote Form CTA + WhatsApp */}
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

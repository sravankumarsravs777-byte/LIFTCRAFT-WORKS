import Link from 'next/link';
import React from 'react';
import { ServiceDetail } from '../lib/services-data';
import { QuoteEnquiryForm } from './QuoteEnquiryForm';

interface ServicePageTemplateProps {
  service: ServiceDetail;
}

export function ServicePageTemplate({ service }: ServicePageTemplateProps) {
  return (
    <div>
      {/* Hero Banner with Architectural Visual */}
      <section className="bg-lcw-navy py-14 text-lcw-white sm:py-16">
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            <span className="inline-block rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-blue-300">
              {service.divisionLabel}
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
                className="rounded-full bg-lcw-blue px-6 py-3 text-sm font-semibold text-lcw-white transition-colors hover:bg-blue-700"
              >
                Get a Quote for {service.shortTitle}
              </a>
              <Link
                href="/projects"
                className="rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-lcw-white transition-colors hover:border-white hover:bg-white/20"
              >
                View Projects
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-lcw-navy-light shadow-floating">
              <img
                src={service.image}
                alt={service.title}
                className="h-64 w-full object-cover sm:h-72"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Details & Specifications */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-8 lg:col-span-2">
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold text-lcw-navy">
                Engineering Highlights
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

            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-bold text-lcw-navy">
                Technical Scope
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
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm">
              <h3 className="text-base font-bold text-lcw-navy">
                Ideal Applications
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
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

            <div className="rounded-2xl bg-lcw-navy p-6 text-lcw-white shadow-card">
              <h3 className="text-base font-bold">Need a Site Survey?</h3>
              <p className="mt-2 text-sm text-slate-300">
                Our engineering team conducts shaft, security, and electrical
                load inspections before final quotation.
              </p>
              <Link
                href="/contact"
                className="mt-4 inline-block text-sm font-semibold text-blue-400 hover:underline"
              >
                Speak with an Engineer &rarr;
              </Link>
            </div>
          </aside>
        </div>

        <div id="service-quote" className="mt-12">
          <QuoteEnquiryForm
            defaultCategory={service.category}
            heading={`Request a Quote: ${service.title}`}
          />
        </div>
      </section>
    </div>
  );
}

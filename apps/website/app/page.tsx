import Link from 'next/link';
import React from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { QuoteEnquiryForm } from '../components/QuoteEnquiryForm';
import {
  COMPANY_CONTACT,
  PORTFOLIO_ITEMS,
  SERVICE_PAGES,
} from '../lib/services-data';

const WHY_CHOOSE_US = [
  {
    title: 'Multi-Division Single Accountability',
    description:
      'One engineering partner for vertical transportation, building security, and dedicated electrical infrastructure.',
  },
  {
    title: 'Strict Safety & Code Compliance',
    description:
      'IS/EN-aligned lift safety gear, ARD backup systems, overload protection, and certified earthing on every site.',
  },
  {
    title: 'Tracked Site Execution',
    description:
      'Every project and site is monitored via LCW CRM with verified technicians, GPS check-ins, and photo-backed reports.',
  },
  {
    title: 'Reliable AMC & Genuine Spares',
    description:
      'Preventive maintenance checklists and direct central inventory dispatch minimize elevator and security downtime.',
  },
];

export default function HomePage() {
  return (
    <div>
      {/* 1. Premium Hero Section */}
      <section className="bg-lcw-navy py-16 text-lcw-white sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-lcw-blue">
              {LCW_BRAND.COMPANY_NAME} ({LCW_BRAND.SHORT_NAME})
            </p>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Precision Elevators, Security Systems &amp; Electrical Engineering
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Turnkey design, installation, and lifecycle maintenance across{' '}
              <strong className="text-lcw-white">Lifts &amp; Elevators</strong>,{' '}
              <strong className="text-lcw-white">CCTV &amp; Security Systems</strong>, and{' '}
              <strong className="text-lcw-white">Electrical Services</strong> for
              residential, medical, commercial, and industrial facilities.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/quote"
                className="rounded-lg bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white transition-opacity hover:opacity-90"
              >
                Get a Project Quote
              </Link>
              <a
                href="#services"
                className="rounded-lg border border-slate-500 px-6 py-3 text-sm font-bold text-lcw-white transition-colors hover:border-lcw-blue hover:text-lcw-blue"
              >
                Explore Services
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-700 bg-lcw-white/5 p-6 backdrop-blur">
              <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
                Three Integrated Divisions
              </p>
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-slate-700/80 bg-lcw-navy p-4">
                  <h2 className="text-base font-bold text-lcw-white">
                    1. Lifts &amp; Elevators
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Passenger, Home, Hospital, Goods Elevators, Installation &amp; AMC Maintenance.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-700/80 bg-lcw-navy p-4">
                  <h2 className="text-base font-bold text-lcw-white">
                    2. CCTV &amp; Security Systems
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    IP Surveillance, NVR Storage, Biometric &amp; Access Control.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-700/80 bg-lcw-navy p-4">
                  <h2 className="text-base font-bold text-lcw-white">
                    3. Electrical Services
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    LT Panels, Elevator Power Feeders, Earthing &amp; Safety Audits.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Company Introduction */}
      <section className="border-b border-slate-200 bg-lcw-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
                About LIFTCRAFT WORKS
              </p>
              <h2 className="mt-2 text-2xl font-bold text-lcw-navy sm:text-3xl">
                Engineered Reliability from Shaft Design to Long-Term AMC
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
                LIFTCRAFT WORKS (LCW) brings together specialized mechanical,
                electronic security, and electrical engineering teams under one
                disciplined operations standard. From residential villa lifts to
                high-capacity hospital and freight elevators, our field execution
                is backed by verified technicians and transparent site reporting.
              </p>
            </div>
            <div className="flex flex-wrap gap-4 lg:col-span-5 lg:justify-end">
              <Link
                href="/about"
                className="rounded-lg bg-lcw-navy px-5 py-3 text-sm font-semibold text-lcw-white hover:opacity-95"
              >
                Learn About LCW
              </Link>
              <Link
                href="/contact"
                className="rounded-lg border border-lcw-navy px-5 py-3 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
              >
                Schedule Site Inspection
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Service Overview (All 8 Required Service Lines) */}
      <section id="services" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Our Services
          </p>
          <h2 className="mt-2 text-2xl font-bold text-lcw-navy sm:text-3xl">
            Complete Vertical Transport, Security &amp; Electrical Solutions
          </h2>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICE_PAGES.map((svc) => (
            <Link
              key={svc.slug}
              href={`/services/${svc.slug}`}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-lcw-white p-6 shadow-sm transition-colors hover:border-lcw-blue"
            >
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                  {svc.divisionLabel}
                </span>
                <h3 className="mt-2 text-lg font-bold text-lcw-navy group-hover:text-lcw-blue">
                  {svc.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {svc.summary}
                </p>
              </div>
              <span className="mt-5 inline-block text-xs font-bold uppercase tracking-wider text-lcw-blue">
                Explore &rarr;
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Why Choose Us */}
      <section className="bg-lcw-navy py-16 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Why Choose Us
          </p>
          <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
            Built on Safety, Accountability &amp; Field Discipline
          </h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {WHY_CHOOSE_US.map((item, idx) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-700 bg-lcw-white/5 p-6"
              >
                <span className="text-xs font-bold text-lcw-blue">
                  0{idx + 1}
                </span>
                <h3 className="mt-2 text-base font-bold text-lcw-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Featured Projects */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Featured Projects
            </p>
            <h2 className="mt-2 text-2xl font-bold text-lcw-navy sm:text-3xl">
              Delivered Across Commercial, Medical &amp; Industrial Sites
            </h2>
          </div>
          <Link
            href="/projects"
            className="text-sm font-bold text-lcw-blue hover:underline"
          >
            View All Projects &rarr;
          </Link>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {PORTFOLIO_ITEMS.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-lcw-white p-6 shadow-sm"
            >
              <span className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                {item.division}
              </span>
              <h3 className="mt-2 text-lg font-bold text-lcw-navy">
                {item.title}
              </h3>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                {item.location} &bull; {item.scope}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {item.summary}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Quote Enquiry Form & Contact Details */}
      <section className="border-t border-slate-200 bg-lcw-white py-16">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Contact &amp; Consultation
            </p>
            <h2 className="mt-2 text-2xl font-bold text-lcw-navy sm:text-3xl">
              Speak With Our Engineering Team
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Submit your project requirement directly to our operations desk.
              Every enquiry receives a unique LCW reference ID for transparent
              follow-up.
            </p>

            <div className="mt-8 space-y-4 rounded-xl bg-lcw-bg p-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Office Address
                </p>
                <p className="mt-1 text-sm font-semibold text-lcw-navy">
                  {COMPANY_CONTACT.address}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Phone
                </p>
                <p className="mt-1 text-sm font-semibold text-lcw-blue">
                  {COMPANY_CONTACT.phone}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Email
                </p>
                <p className="mt-1 text-sm font-semibold text-lcw-blue">
                  {COMPANY_CONTACT.email}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Service Hours
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {COMPANY_CONTACT.hours}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <QuoteEnquiryForm heading="Get a Quote" />
          </div>
        </div>
      </section>
    </div>
  );
}

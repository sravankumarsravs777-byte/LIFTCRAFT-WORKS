import type { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { ResponsivePicture } from '../../components/ResponsivePicture';
import { LCW_CONTACT } from '../../lib/contact-config';
import { PORTFOLIO_ITEMS } from '../../lib/services-data';

export const metadata: Metadata = {
  title: 'LIFTCRAFT WORKS | About Us – Integrated Engineering Solutions',
  description:
    'Discover LIFTCRAFT WORKS, an integrated engineering company offering lifts and elevators, CCTV security systems, electrical services and AMC support in Hyderabad, Telangana.',
  alternates: {
    canonical: `${LCW_CONTACT.website}/about`,
  },
  keywords: [
    'Integrated Engineering Solutions',
    'Elevator installation company in Hyderabad',
    'Lift maintenance services Hyderabad',
    'CCTV installation services Hyderabad',
    'Electrical contractors Hyderabad',
    'Elevator AMC services Telangana',
    'Building engineering solutions',
  ],
};

const VERIFIED_CAPABILITIES = [
  {
    value: '3 Divisions',
    label: 'Integrated Engineering',
    detail: 'Lifts & Elevators, CCTV & Security, and Electrical Services',
  },
  {
    value: 'Single Point',
    label: 'Accountable Execution',
    detail: 'Coordinated civil, mechanical, electronics, and electrical delivery',
  },
  {
    value: '100% Verified',
    label: 'KYC Field Technicians',
    detail: 'Identity-verified staff with GPS check-ins and safety logs',
  },
  {
    value: 'Full Lifecycle',
    label: 'Installation to AMC',
    detail: 'Preventive maintenance, genuine spares, and breakdown support',
  },
];

const THREE_DIVISIONS = [
  {
    number: '01',
    title: 'Lifts & Elevators',
    image: '/images/svc-passenger.jpg',
    href: '/services/passenger-elevators',
    summary:
      'Engineered vertical mobility solutions for residential, commercial, hospital, and industrial buildings.',
    items: [
      'Passenger and home elevators',
      'Hospital and goods elevators',
      'Elevator installation and commissioning',
      'Elevator modernization and upgrades',
      'Preventive and corrective maintenance',
      'Annual Maintenance Contracts (AMC)',
    ],
  },
  {
    number: '02',
    title: 'CCTV & Security Systems',
    image: '/images/svc-cctv.jpg',
    href: '/services/cctv-security',
    summary:
      'Integrated electronic security and surveillance systems built for reliable property monitoring and access control.',
    items: [
      'IP and HD CCTV surveillance',
      'Network video recording (NVR) systems',
      'Security camera installation',
      'Remote monitoring solutions',
      'Access control systems',
      'Elevator cabin security monitoring',
    ],
  },
  {
    number: '03',
    title: 'Electrical Services',
    image: '/images/svc-electrical.jpg',
    href: '/services/electrical-services',
    summary:
      'Dedicated electrical installation, power distribution, and safety infrastructure for commercial and industrial facilities.',
    items: [
      'LT electrical distribution panels',
      'Three-phase electrical infrastructure',
      'Elevator power supply systems',
      'Earthing and lightning protection',
      'Backup power changeover panels',
      'Electrical inspection and safety audits',
    ],
  },
];

const WHY_CHOOSE_LCW = [
  {
    title: 'Integrated Engineering Expertise',
    description:
      'Coordinate elevator, security, and electrical requirements through one accountable engineering partner.',
  },
  {
    title: 'Safety-Conscious Execution',
    description:
      'We prioritize thorough site inspections, installation standards, ARD & sensor checks, and safety compliance.',
  },
  {
    title: 'Skilled Technical Workforce',
    description:
      'KYC-verified field technicians, erectors, and electricians aligned through structured site coordination.',
  },
  {
    title: 'Transparent Project Execution',
    description:
      'Clear stage-wise communication, documented handovers, and tracked progress from design through commissioning.',
  },
  {
    title: 'Preventive Maintenance',
    description:
      'Structured AMC schedules designed to spot wear early, reduce unexpected breakdowns, and extend asset life.',
  },
  {
    title: 'Long-Term Technical Support',
    description:
      'Our commitment continues after handover with ongoing technical assistance, spare parts, and AMC coverage.',
  },
];

const WORKING_PROCESS = [
  {
    step: '01',
    title: 'Consultation',
    detail: 'Understand building requirements, traffic load, security scope, and project objectives.',
  },
  {
    step: '02',
    title: 'Site Inspection',
    detail: 'Evaluate shaft dimensions, power risers, cabling paths, and technical site conditions.',
  },
  {
    step: '03',
    title: 'Engineering & Planning',
    detail: 'Develop GAD-aligned technical layouts, equipment specifications, and execution milestones.',
  },
  {
    step: '04',
    title: 'Installation',
    detail: 'Execute mechanical, electrical, and security work with strict quality and safety checks.',
  },
  {
    step: '05',
    title: 'Testing & Handover',
    detail: 'Verify load performance, safety interlocks, emergency rescue systems, and formal handover.',
  },
  {
    step: '06',
    title: 'Maintenance & Support',
    detail: 'Provide ongoing preventive inspections, breakdown assistance, and structured AMC programs.',
  },
];

const TEAM_PILLARS = [
  {
    role: 'Engineering & Site Planning',
    focus:
      'Survey engineers and project coordinators who review shaft geometry, power load calculations, and multi-division drawings before work starts.',
  },
  {
    role: 'Installation & Commissioning Crew',
    focus:
      'Specialized lift erectors, VVVF drive technicians, and cabling teams trained in disciplined multi-trade site execution.',
  },
  {
    role: 'Electrical & Security Specialists',
    focus:
      'Licensed electrical and electronic security technicians delivering panel wiring, earthing pits, NVR networks, and cabin surveillance.',
  },
  {
    role: 'AMC & Field Support Force',
    focus:
      '100% identity- and address-verified technicians operating with GPS check-ins, safety checklists, and tracked spare dispatches.',
  },
];

const INDUSTRIES = [
  'Residential Apartments & Housing Projects',
  'Commercial Buildings & Office Spaces',
  'Hospitals & Healthcare Facilities',
  'Hotels & Hospitality Properties',
  'Industrial Facilities & Warehouses',
  'Educational Institutions',
  'Retail & Business Establishments',
];

export default function AboutPage() {
  return (
    <div className="bg-lcw-bg text-lcw-navy">
      {/* 01. Hero – Who We Are */}
      <section className="relative overflow-hidden bg-lcw-navy text-lcw-white">
        <div aria-hidden="true" className="absolute inset-0 opacity-20">
          <ResponsivePicture
            src="/images/hero-elevator.jpg"
            alt=""
            sizes="100vw"
            priority
            className="h-full w-full object-cover object-center"
          />
        </div>
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-lcw-navy via-lcw-navy/95 to-lcw-navy/80"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-3xl">
            <span className="inline-flex items-center rounded-full border border-lcw-blue/40 bg-lcw-blue/15 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-blue-300">
              {LCW_BRAND.COMPANY_NAME} &bull; Integrated Engineering Solutions
            </span>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-slate-300">
              Lifts &amp; Elevators &nbsp;|&nbsp; CCTV &amp; Security &nbsp;|&nbsp; Electrical Services
            </p>
            <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Integrated Engineering for Vertical Mobility, Security &amp; Power
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-300 sm:text-lg">
              One Team. Three Divisions. Complete Building Engineering Support across{' '}
              {LCW_CONTACT.address}. We bring elevator installation, electronic surveillance, and
              electrical infrastructure together under one accountable partner.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                href="/products"
                className="rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white shadow-sm transition-all hover:bg-blue-500"
              >
                Explore Our Services
              </Link>
              <Link
                href="/quote"
                className="rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-bold text-lcw-white backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                Request a Quote
              </Link>
            </div>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VERIFIED_CAPABILITIES.map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm"
              >
                <p className="text-xl font-extrabold text-blue-300">{item.value}</p>
                <p className="mt-1 text-sm font-bold text-lcw-white">{item.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 02. Our Company Story */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Who We Are &bull; Our Story
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
              Eliminating Fragmented Contracting Through One Accountable Partner
            </h2>
            <div className="mt-5 space-y-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              <p>
                <strong className="text-lcw-navy">LIFTCRAFT WORKS (LCW)</strong> was established with a clear
                objective: to simplify building engineering services through coordinated technical
                expertise and accountable project execution.
              </p>
              <p>
                Building owners, builders, and facility managers often have to coordinate multiple
                independent contractors for elevators, CCTV security networks, and three-phase
                electrical infrastructure. That fragmentation frequently leads to handoff gaps, site
                delays, finger-pointing during commissioning, and inconsistent maintenance afterwards.
              </p>
              <p>
                LCW solves this by uniting vertical mobility, electronic security, and electrical
                infrastructure under one engineering team—staying accountable from initial site
                inspection through installation, testing, and ongoing Annual Maintenance Contracts
                (AMC).
              </p>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-card">
              <div className="h-56 w-full overflow-hidden bg-lcw-navy">
                <ResponsivePicture
                  src="/images/svc-passenger.jpg"
                  alt="LIFTCRAFT WORKS Integrated Engineering"
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                  Unified Brand Positioning
                </p>
                <p className="mt-2 text-base font-bold text-lcw-navy">
                  One Team. Three Engineering Divisions. One Commitment to Quality.
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  Serving residential apartments, commercial complexes, hospitals, warehouses, and
                  institutions across {LCW_CONTACT.address}.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 03. Our Three Divisions */}
      <section className="border-y border-slate-200/80 bg-lcw-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Core Capabilities
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
              Our Three Engineering Divisions
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Coordinated mechanical, electronic surveillance, and electrical engineering designed to
              work seamlessly together in modern buildings.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {THREE_DIVISIONS.map((div) => (
              <article
                key={div.number}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-bg/60 shadow-sm transition-shadow hover:shadow-card"
              >
                <div className="h-48 w-full overflow-hidden bg-lcw-navy">
                  <ResponsivePicture
                    src={div.image}
                    alt={div.title}
                    sizes="(max-width: 1024px) 100vw, 33vw"
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                      Division {div.number}
                    </p>
                    <h3 className="mt-1.5 text-xl font-bold text-lcw-navy">{div.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{div.summary}</p>
                    <ul className="mt-4 space-y-2 border-t border-slate-200/80 pt-4 text-xs text-slate-700">
                      {div.items.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-lcw-blue" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-6 pt-2">
                    <Link
                      href={div.href}
                      className="inline-flex items-center text-xs font-bold uppercase tracking-wider text-lcw-blue hover:underline"
                    >
                      Explore {div.title} &rarr;
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 04. Why Choose LCW */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Why Choose LIFTCRAFT WORKS
          </p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
            Engineered for Reliability, Safety &amp; Long-Term Accountability
          </h2>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {WHY_CHOOSE_LCW.map((item, index) => (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-lcw-blue/10 text-xs font-extrabold text-lcw-blue">
                0{index + 1}
              </span>
              <h3 className="mt-4 text-base font-bold text-lcw-navy">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 05. Mission & Vision */}
      <section className="bg-lcw-navy py-16 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-white/15 bg-lcw-navy-light p-8">
              <p className="text-xs font-bold uppercase tracking-widest text-blue-300">
                Our Mission
              </p>
              <h2 className="mt-2 text-2xl font-bold">
                Dependable Engineering for Mobility, Security &amp; Power
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                To deliver dependable engineering solutions that improve building mobility, security,
                and electrical infrastructure through professional execution, technical expertise,
                and customer-focused service.
              </p>
            </div>

            <div className="rounded-2xl border border-white/15 bg-lcw-navy-light p-8">
              <p className="text-xs font-bold uppercase tracking-widest text-blue-300">
                Our Vision
              </p>
              <h2 className="mt-2 text-2xl font-bold">
                A Trusted Integrated Engineering Partner
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                To become a trusted integrated engineering solutions provider, recognized for quality,
                reliability, disciplined execution, and long-term customer relationships across
                Telangana and beyond.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 06. Our Working Process */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            How We Work
          </p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
            Our Six-Stage Engineering Process
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Every elevator, CCTV, and electrical engagement follows a documented execution workflow.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WORKING_PROCESS.map((stage) => (
            <div
              key={stage.step}
              className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-lcw-blue">
                  Step {stage.step}
                </span>
              </div>
              <h3 className="mt-2 text-base font-bold text-lcw-navy">{stage.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{stage.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 07. Projects & Experience */}
      <section className="border-y border-slate-200/80 bg-lcw-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
                Projects &amp; Experience
              </p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
                Representative Engineering Deployments
              </h2>
            </div>
            <Link
              href="/projects"
              className="rounded-full border border-slate-300 px-5 py-2 text-xs font-bold uppercase tracking-wider text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
            >
              View Project Portfolio &rarr;
            </Link>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {PORTFOLIO_ITEMS.map((item) => (
              <article
                key={item.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-lcw-bg/60 shadow-sm"
              >
                <div className="h-48 w-full overflow-hidden bg-lcw-navy">
                  <ResponsivePicture
                    src={item.image}
                    alt={item.title}
                    sizes="(max-width: 768px) 100vw, 50vw"
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-6">
                  <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                    {item.division}
                  </p>
                  <h3 className="mt-1.5 text-lg font-bold text-lcw-navy">{item.title}</h3>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    {item.location} &bull; {item.scope}
                  </p>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{item.summary}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 08. Our People & Accountability */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Our People &amp; Field Discipline
          </p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
            Verified Workforce Across Engineering, Installation &amp; AMC
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Every LCW field technician completes identity and address verification before site
            deployment, backed by digital GPS check-ins, progress logs, and safety checklists.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {TEAM_PILLARS.map((pillar) => (
            <div
              key={pillar.role}
              className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm"
            >
              <h3 className="text-base font-bold text-lcw-navy">{pillar.role}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{pillar.focus}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 09. Industries We Serve */}
      <section className="border-t border-slate-200/80 bg-lcw-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
                Industries &amp; Service Coverage
              </p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
                Engineering Support Across {LCW_CONTACT.address}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                We tailor elevator capacities, NVR surveillance coverage, and LT power protection
                specifically to the operational demands of each property type.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
              {INDUSTRIES.map((industry) => (
                <div
                  key={industry}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-lcw-bg px-4 py-3.5 text-sm font-semibold text-lcw-navy"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-lcw-blue" />
                  <span>{industry}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 10. Final CTA */}
      <section className="bg-lcw-navy py-16 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-white/15 bg-lcw-navy-light p-8 sm:p-10 lg:flex lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-blue-300">
                LIFTCRAFT WORKS &ndash; Integrated Engineering Solutions
              </p>
              <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                Building Better Infrastructure Starts with the Right Engineering Partner
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Whether you are planning a new elevator installation, upgrading CCTV security, or
                building three-phase electrical distribution, let&apos;s discuss your next project.
              </p>
              <p className="mt-3 text-xs font-medium text-slate-400">
                {LCW_CONTACT.address} &bull; {LCW_CONTACT.phone} &bull; {LCW_CONTACT.email}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-3 lg:mt-0 lg:shrink-0">
              <Link
                href="/quote"
                className="rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white shadow-sm transition-all hover:bg-blue-500"
              >
                Request a Free Consultation
              </Link>
              <Link
                href="/contact"
                className="rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-bold text-lcw-white transition-colors hover:bg-white/20"
              >
                Contact Our Team
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

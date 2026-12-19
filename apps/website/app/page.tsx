'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { LCW_BRAND, safeCmsUrl } from '@lcw/shared';
import { CmsVideo } from '../components/CmsVideo';
import { CmsSections, usePublishedPage } from '../components/CmsPageSections';
import { BrandWatermark } from '../components/BrandWatermark';
import { FaqAccordion } from '../components/FaqAccordion';
import { TechnicianShowcase } from '../components/TechnicianShowcase';
import { HeroEnquiryCard } from '../components/HeroEnquiryCard';
import { HomeLivePortfolio } from '../components/HomeLivePortfolio';
import { ImageGallerySection } from '../components/ImageGallerySection';
import { QuoteEnquiryForm } from '../components/QuoteEnquiryForm';
import { VideoTestimonialsSection } from '../components/VideoTestimonialsSection';
import {
  getPublishedPortfolio,
  getPublishedTestimonials,
  resolveCmsMediaUrl,
  PublicPortfolioProject,
  PublicTestimonial,
} from '../lib/cms-api';
import { LCW_CONTACT } from '../lib/contact-config';
import type { GalleryMediaItem } from '../lib/gallery-data';
import { SERVICE_PAGES } from '../lib/services-data';


function isVideoMediaUrl(url?: string): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov)(\?.*)?$/i.test(url);
}

const CAPABILITY_PILLARS = [
  {
    value: '3 Divisions',
    label: 'Integrated Engineering',
    detail: 'Lifts & Elevators, CCTV & Security, and Electrical Services',
  },
  {
    value: '8 Solutions',
    label: 'Turnkey Capabilities',
    detail: 'Passenger, Home, Hospital, Goods, Installation & AMC',
  },
  {
    value: '100% Verified',
    label: 'KYC Field Technicians',
    detail: 'GPS check-ins, safety checklists, and CRM-tracked execution',
  },
  {
    value: 'AMC Support',
    label: 'Preventive Maintenance',
    detail: 'Scheduled inspections, genuine spares & breakdown support',
  },
];

const FEATURED_SIX_SLUGS = [
  'passenger-elevators',
  'home-elevators',
  'hospital-elevators',
  'goods-elevators',
  'cctv-security',
  'electrical-services',
];

const WHY_CHOOSE_ITEMS = [
  {
    title: 'Professional Installation',
    description:
      'Precision shaft alignment, GAD-led civil coordination, and tested commissioning across commercial and residential sites.',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
      </svg>
    ),
  },
  {
    title: 'Quality Equipment',
    description:
      'Microprocessor VVVF drives, SS 304 cabins, HD IP optics, and industrial-grade switchgear engineered for longevity.',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
      </svg>
    ),
  },
  {
    title: 'Experienced Technical Team',
    description:
      'KYC-verified lift erectors, electronics specialists, and licensed electricians executing under one accountable lead.',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    title: 'Safety-Focused Solutions',
    description:
      'Automatic Rescue Devices (ARD), multi-beam door sensors, overload cut-offs, and dedicated earth pits on every site.',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
  {
    title: 'Reliable Maintenance',
    description:
      'Preventive AMC visits with structured digital inspection checklists, genuine spare dispatch, and photo-logged reporting.',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
  },
  {
    title: 'Customer Support',
    description:
      'Direct CRM enquiry tracking, transparent quotation milestones, and dedicated support from site survey through AMC.',
    icon: (
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
];

const WORK_PROCESS_STEPS = [
  {
    step: '01',
    title: 'Consultation',
    description: 'Understand customer requirements and project needs.',
  },
  {
    step: '02',
    title: 'Planning & Design',
    description: 'Develop the appropriate technical solution.',
  },
  {
    step: '03',
    title: 'Installation',
    description: 'Execute installation with professional standards.',
  },
  {
    step: '04',
    title: 'Maintenance & Support',
    description: 'Provide ongoing maintenance and technical assistance.',
  },
];

export default function HomePage() {
  const homePage = usePublishedPage('home');
  const [cmsPortfolio, setCmsPortfolio] = useState<PublicPortfolioProject[]>([]);
  const [cmsTestimonials, setCmsTestimonials] = useState<PublicTestimonial[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingTestimonials, setLoadingTestimonials] = useState(false);
  async function loadProjects() { setLoadingProjects(true); try { setCmsPortfolio(await getPublishedPortfolio(undefined, 6)); } finally { setLoadingProjects(false); } }
  async function loadTestimonials() { setLoadingTestimonials(true); try { setCmsTestimonials(await getPublishedTestimonials(undefined, 3)); } finally { setLoadingTestimonials(false); } }

  const homeSections = new Map(
    (homePage?.sections || []).map((s) => [s.key, s]),
  );
  const heroSec = homeSections.get('hero');
  const servicesSec = homeSections.get('services');
  const portfolioSec = homeSections.get('portfolio');
  const gallerySec = homeSections.get('gallery');
  const testimonialsSec = homeSections.get('testimonials');
  const sectorsSec = homeSections.get('sectors');
  const aboutSec = homeSections.get('about');
  const whySec = homeSections.get('why');
  const processSec = homeSections.get('process');
  const faqSec = homeSections.get('faqs');
  const ctaSec = homeSections.get('cta');
  const capabilitySec = homeSections.get('capabilities');
  const workSteps = processSec?.items ? processSec.items.map((item,i) => ({step:String(i+1).padStart(2,'0'),title:item.label,description:item.description || ''})) : WORK_PROCESS_STEPS;

  const referenceItems: GalleryMediaItem[] | undefined = gallerySec?.items?.flatMap((item,index) => {
    const src = resolveCmsMediaUrl(item.href);
    if (!src) return [];
    const division: GalleryMediaItem['division'] = item.value === 'cctv' ? 'cctv' : item.value === 'electrical' ? 'electrical' : 'lifts';
    return [{id:'reference-'+index,division,divisionLabel:division === 'cctv' ? 'CCTV Services' : division === 'electrical' ? 'Electrical Services' : 'Lift Services',category:'Reference visual',title:item.label,alt:item.label,caption:item.description || '',src,isActualProject:false}];
  });
  const heroMedia = resolveCmsMediaUrl(heroSec?.mediaUrl);
  const heroBgMedia = heroMedia && !isVideoMediaUrl(heroMedia) ? heroMedia : '/images/hero-elevator.jpg';
  const heroVideo = resolveCmsMediaUrl(heroSec?.videoUrl) || (isVideoMediaUrl(heroMedia) ? heroMedia : undefined);

  const withCardOverrides = (svc: typeof SERVICE_PAGES[number]) => {
    const card = homeSections.get('card-' + svc.slug);
    return {...svc, title: card?.heading || svc.title, shortTitle: card?.heading || svc.shortTitle, summary: card?.body || svc.summary, image: resolveCmsMediaUrl(card?.mediaUrl) || svc.image};
  };
  const featuredServices = FEATURED_SIX_SLUGS.map((slug) =>
    SERVICE_PAGES.find((svc) => svc.slug === slug),
  ).filter((svc): svc is NonNullable<typeof svc> => Boolean(svc)).map(withCardOverrides);

  const lifecycleServices = SERVICE_PAGES.filter(
    (svc) =>
      svc.slug === 'elevator-installation' ||
      svc.slug === 'elevator-maintenance',
  ).map(withCardOverrides);

  return (
    <div>
      {/* 1. Split-Screen Architectural Hero + Floating Quick Enquiry Panel */}
      <section className="relative overflow-hidden bg-lcw-navy text-lcw-white">
        {/* Full-bleed architectural background (supports CRM uploaded photo OR MP4 video) */}
        <div className="absolute inset-0">
          <img src={heroBgMedia} alt={heroSec?.mediaAlt || 'Modern architectural elevator inside a commercial building'} className="h-full w-full object-cover object-center" loading="eager" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#071A32]/95 via-[#071A32]/82 to-[#071A32]/55" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#071A32]/85 via-transparent to-[#071A32]/40" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Side: 50-55% Content */}
            <div className="lcw-fade-in lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-blue-400" />
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-100">
                  {heroSec?.subheading || 'ENGINEERING • INSTALLATION • MAINTENANCE'}
                </span>
              </div>

              {heroSec?.heading &&
              heroSec.heading !== 'Moving People. Powering Buildings. Building Trust.' ? (
                <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.35rem]">
                  {heroSec.heading}
                </h1>
              ) : (
                <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.35rem]">
                  <span className="block">Moving People.</span>
                  <span className="block">
                    <span className="text-blue-400">Powering</span> Buildings.
                  </span>
                  <span className="block">
                    Building <span className="text-blue-400">Trust.</span>
                  </span>
                </h1>
              )}

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-200 sm:text-lg">
                {heroSec?.body ||
                  'Reliable elevator, security and electrical solutions engineered to make every building safer, smarter and more efficient.'}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a
                  href={safeCmsUrl(heroSec?.ctaHref) || '#services'}
                  className="inline-flex items-center gap-2 rounded-full bg-lcw-blue px-6 py-3.5 text-sm font-bold text-lcw-white shadow-lg transition-all hover:bg-blue-700"
                >
                  {heroSec?.ctaLabel || 'Explore Our Services'}
                  <span aria-hidden="true">&rarr;</span>
                </a>
                <Link
                  href="/quote"
                  className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-6 py-3.5 text-sm font-bold text-lcw-white backdrop-blur-sm transition-colors hover:border-white/60 hover:bg-white/20"
                >
                  Request a Quote
                </Link>
              </div>

              {/* Compact 3 Service Highlights below CTA */}
              <div className="mt-9 grid max-w-xl grid-cols-1 gap-3 border-t border-white/15 pt-6 sm:grid-cols-3">
                <Link
                  href="/services/passenger-elevators"
                  className="group flex items-center gap-2.5 rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-blue-400" />
                  <span className="text-xs font-bold tracking-wide text-white group-hover:text-blue-200">
                    Elevator Solutions
                  </span>
                </Link>
                <Link
                  href="/services/cctv-security"
                  className="group flex items-center gap-2.5 rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-blue-400" />
                  <span className="text-xs font-bold tracking-wide text-white group-hover:text-blue-200">
                    Security Systems
                  </span>
                </Link>
                <Link
                  href="/services/electrical-services"
                  className="group flex items-center gap-2.5 rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-blue-400" />
                  <span className="text-xs font-bold tracking-wide text-white group-hover:text-blue-200">
                    Electrical Services
                  </span>
                </Link>
              </div>
            </div>

            {/* Right Side: 45-50% Floating White Quick Enquiry Card */}
            <div className="lcw-fade-in lg:col-span-5">
              <HeroEnquiryCard />
            </div>
          </div>
        </div>
      </section>

      {heroVideo && <div className="mx-auto max-w-4xl px-4 py-8"><CmsVideo key={heroVideo} src={heroVideo} poster={heroBgMedia} title={heroSec?.heading || 'LCW video'} /></div>}
      {/* 2. Verified Capabilities & Engineering Standards Bar */}
      <section className="border-b border-slate-200 bg-lcw-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {(capabilitySec?.items ? capabilitySec.items.map(i => ({label:i.label,value:i.value || '',detail:i.description || ''})) : CAPABILITY_PILLARS).map((item) => (
              <div
                key={item.label}
                className="flex items-start gap-3.5 rounded-2xl border border-slate-100 bg-lcw-bg p-4"
              >
                <span className="mt-1 h-8 w-1 shrink-0 rounded-full bg-lcw-blue" />
                <div>
                  <p className="text-lg font-extrabold tracking-tight text-lcw-navy">
                    {item.value}
                  </p>
                  <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                    {item.label}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Services Section: Complete Building Solutions */}
      <section
        id="services"
        className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              {servicesSec?.subheading || 'Our Services'}
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl">
              {servicesSec?.heading || 'Complete Building Solutions'}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              {servicesSec?.body ||
                'Six specialized engineering offerings across vertical mobility, intelligent surveillance, and electrical distribution — backed by turnkey installation and lifecycle AMC.'}
            </p>
          </div>
          <Link
            href="/quote"
            className="rounded-full border border-slate-300 bg-lcw-white px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
          >
            Request Custom Scope
          </Link>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featuredServices.map((svc) => (
            <Link
              key={svc.slug}
              href={`/services/${svc.slug}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-lcw-blue/60 hover:shadow-card"
            >
              <div className="relative h-52 w-full overflow-hidden bg-lcw-navy">
                <img
                  src={svc.image}
                  alt={svc.title}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute left-4 top-4 rounded-full bg-lcw-navy/85 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lcw-white backdrop-blur-sm">
                  {svc.divisionLabel}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <h3 className="text-xl font-bold text-lcw-navy transition-colors group-hover:text-lcw-blue">
                    {svc.shortTitle}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {svc.summary}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                    Explore More &rarr;
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>

        {/* Dedicated Installation & Maintenance Lifecycle Bar */}
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {lifecycleServices.map((svc) => (
            <Link
              key={svc.slug}
              href={`/services/${svc.slug}`}
              className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-lcw-white p-5 shadow-sm transition-all hover:border-lcw-blue hover:shadow-card"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-lcw-blue">
                  Lifecycle Engineering
                </p>
                <h3 className="mt-1 text-base font-bold text-lcw-navy group-hover:text-lcw-blue">
                  {svc.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {svc.summary}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-lcw-bg px-4 py-2 text-xs font-bold text-lcw-navy transition-colors group-hover:bg-lcw-blue group-hover:text-lcw-white">
                View &rarr;
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Why Choose LCW Section */}
      <section
        id="why-lcw"
        className="bg-lcw-navy py-16 text-lcw-white lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
              {whySec?.subheading || 'Engineering & Safety Standard'}
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {whySec?.heading || 'Why Choose LiftCraft Works?'}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              {whySec?.body || 'Built around safety, code-compliant engineering, verified field teams, and responsive post-handover maintenance.'}
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {(whySec?.items ? whySec.items.map((i,index) => ({title:i.label,description:i.description || '',icon:WHY_CHOOSE_ITEMS[index % WHY_CHOOSE_ITEMS.length].icon})) : WHY_CHOOSE_ITEMS).map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-lcw-navy-light p-6 transition-colors hover:border-blue-400/50"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-lcw-blue/20 text-blue-400">
                  {item.icon}
                </div>
                <h3 className="mt-4 text-lg font-bold text-lcw-white">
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

      <TechnicianShowcase section={homeSections.get('technician-app')} />

      {/* 5. Our Work Process Timeline */}
      <section
        id="process"
        className="border-b border-slate-200 bg-lcw-white py-16 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              {processSec?.subheading || 'Our Work Process'}
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl">
              {processSec?.heading || 'From Planning to Performance'}
            </h2>
          </div>

          {/* Horizontal Timeline on Desktop / Vertical Timeline on Mobile */}
          <div className="relative mt-12">
            <div
              className="absolute left-5 top-8 hidden h-0.5 w-[calc(100%-2.5rem)] bg-slate-200 lg:block"
              aria-hidden="true"
            />
            <div className="grid gap-8 lg:grid-cols-4">
              {workSteps.map((item, index) => (
                <div
                  key={item.step}
                  className="relative flex gap-4 lg:flex-col lg:gap-0"
                >
                  {index < workSteps.length - 1 && (
                    <div
                      className="absolute left-5 top-11 h-[calc(100%+0.75rem)] w-0.5 bg-slate-200 lg:hidden"
                      aria-hidden="true"
                    />
                  )}
                  <div className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-lcw-blue bg-lcw-white text-sm font-extrabold text-lcw-navy shadow-sm">
                    {item.step}
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-lcw-bg p-5 lg:mt-5">
                    <h3 className="text-base font-bold text-lcw-navy">
                      {item.step} &mdash; {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 6. Projects Section — Live CRM-published projects (build snapshot + browser refresh) */}
      <div className="mx-auto max-w-7xl px-4 pt-6 text-center"><button type="button" disabled={loadingProjects} onClick={loadProjects} className="rounded-lg border border-lcw-blue px-5 py-2 text-sm font-bold text-lcw-blue">{loadingProjects ? 'Loading…' : 'Load recent projects'}</button></div>
      <HomeLivePortfolio
        initialProjects={cmsPortfolio}
        subheading={portfolioSec?.subheading}
        heading={portfolioSec?.heading}
      />

      {/* Project Image & Video Gallery (Live CMS Projects + Reference Visuals) */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <ImageGallerySection
          heading={gallerySec?.heading || 'Engineering & Installation Gallery'}
          subtitle={gallerySec?.body}
          liveProjects={cmsPortfolio}
          referenceItems={referenceItems}
        />
      </section>

      {/* Customer Video Testimonials (Live CRM Published Stories — hidden cleanly if none published) */}
      <div className="mx-auto max-w-7xl px-4 pt-4 text-center"><button type="button" disabled={loadingTestimonials} onClick={loadTestimonials} className="rounded-lg border border-lcw-blue px-5 py-2 text-sm font-bold text-lcw-blue">{loadingTestimonials ? 'Loading…' : 'Load customer stories'}</button></div>
      <VideoTestimonialsSection
        maxItems={3}
        heading={testimonialsSec?.heading || 'Customer Video Testimonials'}
        subtitle={testimonialsSec?.body}
        liveTestimonials={cmsTestimonials}
        hideWhenEmpty
        showViewAllLink
        wrapSection
      />

      <CmsSections sections={(homePage?.sections || []).filter(s => s.key.startsWith('custom-') || (s.key !== 'hero' && !s.key.startsWith('card-') && (s.videoUrl || (s.mediaUrl && s.key !== 'gallery')))).map(s => s.key.startsWith('custom-') ? s : {...s,body:undefined,items:undefined,ctaHref:undefined,ctaLabel:undefined})} />
      {/* Industries We Serve */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              {sectorsSec?.subheading || 'Sectors & Applications'}
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl">
              {sectorsSec?.heading ||
                'Industries We Serve Across Telangana, Andhra Pradesh & India'}
            </h2>
          </div>
          <Link
            href="/quote"
            className="text-sm font-bold text-lcw-blue hover:underline"
          >
            Request Site Inspection &rarr;
          </Link>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(sectorsSec?.items ? sectorsSec.items.map(i => i.label) : [
            'Residential Apartments & Housing Societies',
            'Villas & Independent Residences',
            'Commercial Towers & IT Offices',
            'Hospitals & Healthcare Clinics',
            'Hotels & Hospitality Venues',
            'Industrial Plants & Warehouses',
            'Schools, Colleges & Institutions',
            'Retail Showrooms & Malls',
          ]).map((sector) => (
            <div
              key={sector}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-lcw-white p-5 text-sm font-bold text-lcw-navy shadow-sm"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-lcw-blue" />
              <span>{sector}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 7. About Section */}
      <section
        id="about"
        className="relative overflow-hidden border-y border-slate-200 bg-lcw-white py-16 lg:py-20"
      >
        <BrandWatermark
          variant="symbol"
          opacity={LCW_BRAND.WATERMARK_OPACITY.WEBSITE}
          position="bottom-right"
          size="lg"
        />
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
                {aboutSec?.subheading || 'About LIFTCRAFT WORKS'}
              </p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl">
                {aboutSec?.heading || 'Engineering Reliable Building Solutions'}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
                {aboutSec?.body ||
                  'LIFTCRAFT WORKS (LCW) is an integrated building solutions company uniting Lifts & Elevators, CCTV & Security Systems, and Electrical Services under one disciplined field execution and operations team.'}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/about"
                  className="rounded-full bg-lcw-navy px-6 py-3 text-sm font-semibold text-lcw-white transition-colors hover:bg-lcw-navy-light"
                >
                  Explore Company Profile
                </Link>
                <Link
                  href="/contact"
                  className="rounded-full border border-slate-300 px-6 py-3 text-sm font-semibold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
                >
                  Meet Our Team
                </Link>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              <div className="rounded-2xl border border-slate-200 bg-lcw-bg p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                  Our Mission
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  Deliver dependable vertical mobility, surveillance, and
                  electrical infrastructure through single-partner
                  accountability and disciplined technical execution.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-lcw-bg p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                  Our Vision
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  Set the regional benchmark for safe, transparent, and
                  efficient building engineering backed by digitally tracked
                  maintenance lifecycles.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-lcw-bg p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                  Quality Commitment
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  Laser rail alignment, genuine spares inventory, microprocessor
                  drives, and documented milestone inspections before every
                  project handover.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-lcw-bg p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                  Safety Commitment
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  IS/EN-aligned lift safety gear, ARD rescue lowering, certified
                  earthing, and strictly verified field technicians on every
                  active job site.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Customer Enquiry Full-Width CTA Section */}
      <section className="bg-lcw-navy py-16 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-400">
            {ctaSec?.subheading || 'Start Your Project With LCW'}
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
            {ctaSec?.heading || 'Have a Project in Mind?'}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-base text-slate-300">
            {ctaSec?.body || "Let's discuss the right solution for your building."}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href={safeCmsUrl(ctaSec?.ctaHref) || '/quote'}
              className="rounded-full bg-lcw-blue px-7 py-3.5 text-sm font-bold text-lcw-white shadow-lg transition-colors hover:bg-blue-700"
            >
              {ctaSec?.ctaLabel || 'Get a Free Quote'}
            </Link>
            <Link
              href="/contact"
              className="rounded-full border border-white/30 bg-white/10 px-7 py-3.5 text-sm font-bold text-lcw-white transition-colors hover:border-white hover:bg-white/20"
            >
              Contact Our Team
            </Link>
          </div>
        </div>
      </section>

      {/* 9. FAQ Accordion Section */}
      <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Frequently Asked Questions
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl">
            Answers Before You Build
          </h2>
        </div>

        <div className="mt-10">
          <FaqAccordion items={faqSec?.items?.map(item => ({question:item.label,answer:item.description || ''}))} />
        </div>
      </section>

      {/* 10. Full Quote & Direct Contact Section (preserves photo-upload QuoteEnquiryForm) */}
      <section className="border-t border-slate-200 bg-lcw-white py-16">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              Detailed Quotation &amp; Site Photos
            </p>
            <h2 className="mt-2 text-2xl font-bold text-lcw-navy sm:text-3xl">
              Speak With Our Engineering Team
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Need to attach shaft drawings or site photographs? Submit a
              detailed quote request directly to our CRM desk and receive an
              instant trackable LCW Enquiry ID.
            </p>

            <div className="mt-8 space-y-4 rounded-2xl border border-slate-200 bg-lcw-bg p-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Address
                </p>
                <p className="mt-1 text-sm font-semibold text-lcw-navy">
                  {LCW_CONTACT.address}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Phone
                </p>
                <a
                  href={LCW_CONTACT.phoneHref}
                  className="mt-1 inline-block text-sm font-semibold text-lcw-blue hover:underline"
                >
                  {LCW_CONTACT.phone}
                </a>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  WhatsApp
                </p>
                <a
                  href={LCW_CONTACT.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-block text-sm font-semibold text-lcw-blue hover:underline"
                >
                  {LCW_CONTACT.whatsappDisplay}
                </a>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Email
                </p>
                <a
                  href={LCW_CONTACT.emailHref}
                  className="mt-1 inline-block text-sm font-semibold text-lcw-blue hover:underline"
                >
                  {LCW_CONTACT.email}
                </a>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Business Hours
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {LCW_CONTACT.hours}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <QuoteEnquiryForm heading="Detailed Quote Request (With Site Photos)" />
          </div>
        </div>
      </section>
    </div>
  );
}

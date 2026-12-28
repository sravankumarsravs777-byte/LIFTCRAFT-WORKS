'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { safeCmsUrl } from '@lcw/shared';
import { CmsVideo } from '../components/CmsVideo';
import { CmsSections, usePublishedPage } from '../components/CmsPageSections';
import { FaqAccordion } from '../components/FaqAccordion';
import { HeroEnquiryCard } from '../components/HeroEnquiryCard';
import { ImageGallerySection } from '../components/ImageGallerySection';
import { ServiceImageCarousel } from '../components/ServiceImageCarousel';
import { VideoTestimonialsSection } from '../components/VideoTestimonialsSection';
import { TechnicianShowcase } from '../components/TechnicianShowcase';
import { getPublishedPortfolio, getPublishedTestimonials, resolveCmsMediaUrl, PublicPortfolioProject, PublicTestimonial } from '../lib/cms-api';
import { LCW_CONTACT } from '../lib/contact-config';
import type { GalleryMediaItem } from '../lib/gallery-data';
import { SERVICE_PAGES } from '../lib/services-data';
import { featuredServiceSlugs, getServiceImages } from '../lib/service-media';

const sectionInner = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const heading = 'text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl';
const primary = 'inline-flex min-h-[44px] items-center justify-center rounded-full bg-lcw-blue px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lcw-blue';
const secondary = 'inline-flex min-h-[44px] items-center justify-center rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue';
const shortSummary: Record<string, string> = {
  'passenger-elevators': 'Modern passenger lifts for apartments and commercial buildings.',
  'home-elevators': 'Compact, elegant lifts for independent homes and villas.',
  'hospital-elevators': 'Spacious bed and wheelchair lifts for healthcare facilities.',
  'goods-elevators': 'Heavy-duty freight lifts for warehouses and factories.',
  'cctv-security': 'CCTV surveillance, recording and access control solutions.',
  'electrical-services': 'Electrical installations, distribution panels and maintenance.',
};
const quality = [
  { title: 'Safety focused', description: 'Site checks and documented commissioning.' },
  { title: 'Professional installation', description: 'Technical planning and coordinated execution.' },
  { title: 'Quality equipment', description: 'Solutions selected for each project.' },
  { title: 'Reliable support', description: 'Maintenance and AMC options.' },
];
const process = ['Consultation', 'Planning & design', 'Installation', 'Maintenance & support'];
const sectors = ['Residential', 'Commercial', 'Healthcare', 'Industrial', 'Hospitality', 'Education & retail'];
const isVideo = (url?: string) => Boolean(url && /\.(mp4|webm|mov)(?:[?#]|$)/i.test(url));

export default function HomePage() {
  const page = usePublishedPage('home');
  const sections = new Map((page?.sections || []).map(s => [s.key, s]));
  const hero = sections.get('hero');
  const services = sections.get('services');
  const why = sections.get('why');
  const gallery = sections.get('gallery');
  const portfolio = sections.get('portfolio');
  const testimonials = sections.get('testimonials');
  const about = sections.get('about');
  const faq = sections.get('faqs');
  const cta = sections.get('cta');
  const steps = sections.get('process')?.items?.slice(0, 4).map(i => i.label) || process;
  const industries = sections.get('sectors')?.items?.map(i => i.label) || sectors;
  const capabilityItems = sections.get('capabilities')?.items;
  const [projects, setProjects] = useState<PublicPortfolioProject[]>([]);
  const [stories, setStories] = useState<PublicTestimonial[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingTestimonials, setLoadingTestimonials] = useState(false);
  const [projectsRequested, setProjectsRequested] = useState(false);
  const [storiesRequested, setStoriesRequested] = useState(false);
  async function loadProjects() {
    setLoadingProjects(true);
    try { setProjects(await getPublishedPortfolio(undefined, 6)); setProjectsRequested(true); }
    finally { setLoadingProjects(false); }
  }
  async function loadStories() {
    setLoadingTestimonials(true);
    try { setStories(await getPublishedTestimonials(undefined, 3)); setStoriesRequested(true); }
    finally { setLoadingTestimonials(false); }
  }
  const media = resolveCmsMediaUrl(hero?.mediaUrl);
  const heroImage = media && !isVideo(media) ? media : '/images/hero-elevator.jpg';
  const heroVideo = resolveCmsMediaUrl(hero?.videoUrl) || (isVideo(media) ? media : undefined);
  const cards = featuredServiceSlugs.flatMap(slug => {
    const service = SERVICE_PAGES.find(s => s.slug === slug);
    if (!service) return [];
    const override = sections.get('card-' + slug);
    return [{ slug, title: override?.heading || service.shortTitle, summary: override?.body || shortSummary[slug], images: getServiceImages(slug, service.image, resolveCmsMediaUrl(override?.mediaUrl)) }];
  });
  const excludedImages = [heroImage, ...cards.flatMap(card => card.images), ...SERVICE_PAGES.map(service => service.image)];
  const references: GalleryMediaItem[] = (gallery?.items || []).flatMap((item, index) => {
    const src = resolveCmsMediaUrl(item.href);
    if (!src || excludedImages.includes(src)) return [];
    const division = item.value === 'cctv' ? 'cctv' : item.value === 'electrical' ? 'electrical' : 'lifts';
    return [{ id: 'reference-' + index, division, divisionLabel: division === 'cctv' ? 'CCTV Services' : division === 'electrical' ? 'Electrical Services' : 'Lift Services', category: 'Reference visual', title: item.label, alt: item.label, caption: item.description || '', src, isActualProject: false }];
  });

  return <div className="bg-white">
    <section className="relative isolate overflow-hidden bg-lcw-navy text-white">
      <img className="absolute inset-0 -z-20 h-full w-full object-cover object-center" src={heroImage} alt={hero?.mediaAlt || 'Modern elevator installation'} loading="eager" fetchPriority="high" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#071A32]/95 via-[#071A32]/75 to-[#071A32]/25" />
      <div className={sectionInner + ' flex min-h-[450px] items-center py-20 lg:min-h-[540px]'}>
        <div className="max-w-2xl">
          <p className="text-sm font-semibold tracking-wide text-blue-200">{hero?.subheading || 'Elevators · Security · Electrical'}</p>
          <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">{hero?.heading || 'Engineering better buildings.'}</h1>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-200 sm:text-lg">{hero?.body || 'Integrated lift, CCTV and electrical solutions, from installation to ongoing support.'}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={safeCmsUrl(hero?.ctaHref) || '#services'} className={primary}>{hero?.ctaLabel || 'Explore Services'} <span aria-hidden="true" className="ml-2">→</span></Link>
            <Link href="/quote" className="inline-flex min-h-[44px] items-center rounded-full border border-white/60 px-6 py-3 text-sm font-semibold text-white hover:bg-white/15">Get a Quote</Link>
          </div>
        </div>
      </div>
    </section>
    {heroVideo && <div className={sectionInner + ' py-10'}><CmsVideo key={heroVideo} src={heroVideo} poster={heroImage} title={hero?.heading || 'LiftCraft Works'} /></div>}
    {capabilityItems?.length ? <section className={sectionInner + ' grid gap-4 border-b border-slate-200 py-6 sm:grid-cols-2 lg:grid-cols-4'}>{capabilityItems.map(item => <div key={item.label}><p className="font-bold text-lcw-navy">{item.value || item.label}</p>{item.value && <p className="text-sm text-slate-600">{item.label}</p>}</div>)}</section> : null}

    <section id="services" className={sectionInner + ' scroll-mt-24 py-16 lg:py-20'}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h2 className={heading}>{services?.heading || 'Our Services'}</h2><p className="mt-2 max-w-xl text-base text-slate-600">{services?.body || 'Six specialist solutions. One engineering partner.'}</p></div>
        <Link href="/services" className="font-semibold text-lcw-blue hover:underline">View all services →</Link>
      </div>
      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(card => <article key={card.slug} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-card">
          <ServiceImageCarousel images={card.images} title={card.title} />
          <div className="flex flex-1 flex-col p-5">
            <h3 className="text-xl font-bold text-lcw-navy">{card.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{card.summary}</p>
            <Link href={'/services/' + card.slug} className="mt-auto pt-5 text-sm font-semibold text-lcw-blue hover:underline">Explore service →</Link>
          </div>
        </article>)}
      </div>
      <div className="mt-6 flex flex-wrap gap-3"><Link href="/services/elevator-installation" className={secondary}>Lift installation</Link><Link href="/amc-services" className={secondary}>Maintenance &amp; AMC</Link></div>
    </section>

    <section id="why-lcw" className="bg-lcw-navy py-14 text-white lg:py-16">
      <div className={sectionInner}>
        <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{why?.heading || 'Why LiftCraft Works?'}</h2>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {(why?.items?.slice(0, 4).map(item => ({ title: item.label, description: item.description })) || quality).map(item => <div key={item.title} className="border-t border-white/25 pt-4">
            <span aria-hidden="true" className="mb-3 inline-grid h-8 w-8 place-items-center rounded-full bg-blue-500/25 text-lg text-blue-200">✓</span><h3 className="font-bold">{item.title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-300">{item.description}</p>
          </div>)}
        </div>
      </div>
    </section>

    <section id="process" className={sectionInner + ' py-14'}>
      <h2 className={heading}>{sections.get('process')?.heading || 'How we work'}</h2>
      <ol className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{steps.map((step, index) => <li key={index} className="flex min-h-20 items-center gap-4 rounded-xl bg-slate-50 p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-100 font-bold text-lcw-blue">{index + 1}</span><span className="font-semibold text-lcw-navy">{step}</span></li>)}</ol>
    </section>

    <section id="projects" className="bg-slate-50 py-14 lg:py-16">
      <div className={sectionInner}>
        <ImageGallerySection heading={gallery?.heading || portfolio?.heading || 'Engineering & installation gallery'} subtitle={gallery?.body || 'Project and installation photography.'} liveProjects={projects} referenceItems={references} excludedSources={excludedImages} maxItems={9} />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" disabled={loadingProjects} onClick={loadProjects} className={secondary}>{loadingProjects ? 'Loading…' : projectsRequested ? 'Refresh projects' : 'Load recent projects'}</button>
          <Link href="/projects" className="text-sm font-semibold text-lcw-blue hover:underline">View projects →</Link>
        </div>
      </div>
    </section>
    <section className={sectionInner + ' py-10'}>
      <div className="flex flex-wrap items-center justify-between gap-4"><h2 className={heading}>{testimonials?.heading || 'Customer stories'}</h2><button className={secondary} type="button" disabled={loadingTestimonials} onClick={loadStories}>{loadingTestimonials ? 'Loading…' : storiesRequested ? 'Refresh stories' : 'Load customer stories'}</button></div>
      {storiesRequested && stories.length === 0 && <p className="mt-4 text-sm text-slate-500">No published stories available.</p>}
      <VideoTestimonialsSection maxItems={3} heading={testimonials?.heading || 'Customer video testimonials'} subtitle={testimonials?.body} liveTestimonials={stories} hideWhenEmpty showViewAllLink />
    </section>
    <CmsSections sections={(page?.sections || []).filter(s => s.key.startsWith('custom-') || (!['hero', 'gallery', 'technician-app'].includes(s.key) && !s.key.startsWith('card-') && (s.videoUrl || s.mediaUrl))).map(s => s.key.startsWith('custom-') ? s : { ...s, heading: undefined, subheading: undefined, body: undefined, items: undefined, ctaHref: undefined, ctaLabel: undefined })} />
    <section className={sectionInner + ' grid gap-8 border-t border-slate-200 py-14 lg:grid-cols-2 lg:items-start'}>
      <div><h2 className={heading}>{about?.heading || 'One partner for your building.'}</h2><p className="mt-4 max-w-lg leading-relaxed text-slate-600">{about?.body || 'LiftCraft Works provides elevator, security and electrical solutions in Hyderabad and beyond.'}</p><Link href="/about" className="mt-5 inline-block font-semibold text-lcw-blue hover:underline">About LiftCraft Works →</Link></div>
      <div><h3 className="text-xl font-bold text-lcw-navy">{sections.get('sectors')?.heading || 'Industries we serve'}</h3><div className="mt-4 flex flex-wrap gap-2">{industries.map(item => <span key={item} className="rounded-full bg-slate-100 px-4 py-2 text-sm text-slate-700">{item}</span>)}</div></div>
    </section>
    <details className={sectionInner + ' border-t border-slate-200 py-6'}>
      <summary className="cursor-pointer text-lg font-bold text-lcw-navy">Maintenance &amp; technician service support</summary>
      <TechnicianShowcase section={sections.get('technician-app')} />
    </details>
    <section id="faq" className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <h2 className={heading}>Answers before you build</h2>
      <div className="mt-7"><FaqAccordion items={faq?.items?.map(i => ({ question: i.label, answer: i.description || '' }))} /></div>
    </section>
    <section className="bg-lcw-navy py-14 text-white">
      <div className={sectionInner + ' grid gap-8 lg:grid-cols-2 lg:items-start'}>
        <div><h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{cta?.heading || 'Let’s discuss your project.'}</h2><p className="mt-3 max-w-lg text-slate-200">{cta?.body || 'Tell us about your requirements and project location.'}</p>
          <div className="mt-6 flex flex-wrap gap-3"><Link href={safeCmsUrl(cta?.ctaHref) || '/quote'} className={primary}>{cta?.ctaLabel || 'Get a quote'}</Link><a href={LCW_CONTACT.whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-full border border-white/50 px-5 py-2 text-sm font-bold hover:bg-white/10">WhatsApp</a><a href={LCW_CONTACT.phoneHref} className="inline-flex min-h-[44px] items-center px-3 text-sm font-semibold">Call us</a></div>
          <Link href="/quote" className="mt-4 inline-block text-sm text-blue-200 hover:underline">Detailed quote with site photo upload →</Link>
        </div>
        <details className="rounded-2xl bg-white text-lcw-navy p-4 sm:p-5"><summary className="cursor-pointer font-bold">Quick project enquiry</summary><div className="mt-3"><HeroEnquiryCard /></div></details>
      </div>
    </section>
  </div>;
}

'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { safeCmsUrl } from '@lcw/shared';
import { CmsVideo } from '../components/CmsVideo';
import { CmsSections, usePublishedPage } from '../components/CmsPageSections';
import { FaqAccordion } from '../components/FaqAccordion';
import { HeroEnquiryCard } from '../components/HeroEnquiryCard';
import { ImageGallerySection } from '../components/ImageGallerySection';
import { ServiceImageCarousel } from '../components/ServiceImageCarousel';
import { VideoTestimonialsSection } from '../components/VideoTestimonialsSection';
import { TechnicianShowcase } from '../components/TechnicianShowcase';
import { readPublishedPortfolio, readPublishedTestimonials, resolveCmsMediaUrl, PublicPortfolioProject, PublicTestimonial } from '../lib/cms-api';
import { LCW_CONTACT } from '../lib/contact-config';
import type { GalleryMediaItem } from '../lib/gallery-data';
import { SERVICE_PAGES } from '../lib/services-data';
import { featuredServiceSlugs, getServiceImages } from '../lib/service-media';

const sectionInner = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const heading = 'text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl';
const primary = 'inline-flex min-h-[44px] items-center justify-center rounded-full bg-lcw-blue px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lcw-blue';
const secondary = 'inline-flex min-h-[44px] items-center justify-center rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue';
const shortSummary: Record<string, string> = {
  'passenger-elevators': 'Lifts for apartments and offices.',
  'home-elevators': 'Home lifts for houses and villas.',
  'hospital-elevators': 'Bed and wheelchair lifts.',
  'goods-elevators': 'Freight lifts for warehouses.',
  'cctv-security': 'Cameras and access control.',
  'electrical-services': 'Wiring, panels and maintenance.',
};
const quality = [
  { title: 'Safety focused', description: 'Site checks and documented commissioning.' },
  { title: 'Professional installation', description: 'Technical planning and coordinated execution.' },
  { title: 'Quality equipment', description: 'Solutions selected for each project.' },
  { title: 'Reliable support', description: 'Maintenance and AMC options.' },
];
const workflowSteps = ['Consultation', 'Planning & design', 'Installation', 'Maintenance & support'];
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
  const steps = sections.get('process')?.items?.slice(0, 4).map(i => i.label) || workflowSteps;
  const industries = sections.get('sectors')?.items?.map(i => i.label) || sectors;
  const capabilityItems = sections.get('capabilities')?.items;
  const [projects, setProjects] = useState<PublicPortfolioProject[]>([]);
  const [stories, setStories] = useState<PublicTestimonial[]>([]);
  const [projectsState, setProjectsState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [storiesState, setStoriesState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  // A page entry/refresh reads published CMS content once. No timer, polling,
  // focus-triggered refetch, draft reads or automatic writes.
  useEffect(() => {
    let active = true;
    void readPublishedPortfolio(undefined, 6).then(rows => {
      if (!active) return;
      setProjects(rows ?? []);
      setProjectsState(rows === null ? 'unavailable' : 'ready');
    });
    void readPublishedTestimonials(undefined, 3).then(rows => {
      if (!active) return;
      setStories(rows ?? []);
      setStoriesState(rows === null ? 'unavailable' : 'ready');
    });
    return () => { active = false; };
  }, []);
  const media = resolveCmsMediaUrl(hero?.mediaUrl);
  const heroImage = media && !isVideo(media) && media !== '/images/hero-elevator.jpg' ? media : '/images/hero-elevator-lcw.webp';
  const heroVideo = resolveCmsMediaUrl(hero?.videoUrl) || (isVideo(media) ? media : undefined);
  const cards = featuredServiceSlugs.flatMap(slug => {
    const service = SERVICE_PAGES.find(s => s.slug === slug);
    if (!service) return [];
    const override = sections.get('card-' + slug);
    return [{ slug, title: override?.heading || service.shortTitle, summary: override?.body || shortSummary[slug], images: getServiceImages(slug, service.image, resolveCmsMediaUrl(override?.mediaUrl)) }];
  });
  const excludedImages = [heroImage, '/images/hero-elevator.jpg', '/images/hero-elevator-lcw.webp', '/images/hero-elevator-lcw-mobile.webp', '/images/hero-elevator-lcw-1280.webp', ...cards.flatMap(card => card.images.flatMap(src => [src, src.replace(/\.webp$/, '-640.webp')])), ...SERVICE_PAGES.map(service => service.image)];
  const references: GalleryMediaItem[] = (gallery?.items || []).flatMap((item, index) => {
    const src = resolveCmsMediaUrl(item.href);
    if (!src || excludedImages.includes(src)) return [];
    const division = item.value === 'cctv' ? 'cctv' : item.value === 'electrical' ? 'electrical' : 'lifts';
    return [{ id: 'reference-' + index, division, divisionLabel: division === 'cctv' ? 'CCTV Services' : division === 'electrical' ? 'Electrical Services' : 'Lift Services', category: 'Reference visual', title: item.label, alt: item.label, caption: item.description || '', src, isActualProject: false }];
  });

  return <div className="bg-white">
    <section className="relative mx-3 mt-3 flex min-h-[470px] max-w-[1440px] flex-col justify-end overflow-hidden rounded-[26px] bg-lcw-navy text-white sm:mx-6 sm:min-h-[500px] sm:rounded-[36px] lg:mx-8 lg:min-h-[540px] min-[1504px]:mx-auto">
      <div className="absolute inset-0">
        <picture className="block h-full w-full">
          {heroImage === '/images/hero-elevator-lcw.webp' && <source media="(max-width: 639px)" srcSet="/images/hero-elevator-lcw-mobile.webp" />}
          <img src={heroImage} srcSet={heroImage === '/images/hero-elevator-lcw.webp' ? '/images/hero-elevator-lcw-1280.webp 1280w, /images/hero-elevator-lcw.webp 1920w' : undefined} sizes="(min-width: 1504px) 1440px, 100vw" width={1920} height={819} alt={hero?.mediaAlt || 'Panoramic glass elevator in a modern building atrium'} className="h-full w-full object-cover object-center" loading="eager" fetchPriority="high" />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-t from-[#06172f]/95 via-[#06172f]/55 to-[#06172f]/10" />
      </div>
      <div className="relative mx-auto w-full max-w-4xl px-5 pb-12 pt-20 text-center sm:px-10 sm:pb-16 lg:pb-20">
        <p className="mx-auto text-xs font-semibold uppercase tracking-[0.2em] text-blue-100">{hero?.subheading || 'Installation, repair & maintenance'}</p>
        <h1 className="mt-4 text-[2.2rem] font-extrabold leading-[1.12] tracking-tight sm:text-5xl lg:text-[3.55rem]">
          {hero?.heading && hero.heading !== 'Moving People. Powering Buildings. Building Trust.' ? hero.heading : <>Lifts, CCTV &amp; electrical services <span className="block text-blue-200">in Hyderabad.</span></>}
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-slate-100 sm:text-lg">{hero?.body || 'From home lifts and passenger elevators to lift repairs, CCTV camera installation and electrical work, we help you find the right solution for your building.'}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <a href={safeCmsUrl(hero?.ctaHref) || '#services'} className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-white px-6 py-3 text-sm font-bold text-lcw-navy hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{hero?.ctaLabel || 'Explore our services'} <span aria-hidden="true" className="ml-2">&rarr;</span></a>
          <a href="#quick-project-enquiry" className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/60 bg-lcw-navy/30 px-6 py-3 text-sm font-bold text-white hover:bg-white/15">Get a quote</a>
        </div>
      </div>
    </section>

    {heroVideo && <div className={sectionInner + ' py-10'}><CmsVideo key={heroVideo} src={heroVideo} poster={heroImage} title={hero?.heading || 'LiftCraft Works'} /></div>}
    {capabilityItems?.length ? <section className={sectionInner + ' grid gap-4 border-b border-slate-200 py-6 sm:grid-cols-2 lg:grid-cols-4'}>{capabilityItems.map(item => <div key={item.label}><p className="font-bold text-lcw-navy">{item.value || item.label}</p>{item.value && <p className="text-sm text-slate-600">{item.label}</p>}</div>)}</section> : null}

    <section id="services" className={sectionInner + ' scroll-mt-24 py-12 lg:py-16'}>
      <div className="mx-auto max-w-2xl text-center">
        <h2 className={heading}>{services?.heading || 'Find the right service for your building'}</h2>
        <p className="mt-3 text-base text-slate-600">{services?.body || 'Lift installation, security cameras and electrical work for homes, businesses and industry.'}</p>
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map(card => <article key={card.slug} className="group relative isolate overflow-hidden rounded-2xl bg-lcw-navy shadow-sm">
          <ServiceImageCarousel images={card.images} title={card.title} className="aspect-[5/4] sm:aspect-[3/4] xl:aspect-[5/7]" controlsPlacement="top" imageSizes="(min-width: 1280px) 195px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#07192e] via-[#07192e]/90 to-transparent px-4 pb-4 pt-16 text-white">
            <h3 className="text-base font-bold leading-tight sm:text-lg xl:text-base">{card.title}</h3>
            <p className="mt-1.5 min-h-[3rem] text-xs leading-relaxed text-slate-100">{card.summary}</p>
            <Link href={'/services/' + card.slug} className="pointer-events-auto mt-3 flex min-h-[44px] items-center justify-center rounded-full bg-white px-3 py-2 text-sm font-semibold text-lcw-navy hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Explore <span className="sr-only">{card.title}</span> <span aria-hidden="true" className="ml-1">&rarr;</span></Link>
          </div>
        </article>)}
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3"><Link href="/services" className={secondary}>All services &rarr;</Link><Link href="/services/elevator-repair-services" className={secondary}>Lift repair</Link><Link href="/amc-services" className={secondary}>Lift maintenance &amp; AMC</Link></div>
    </section>
    <section id="quick-project-enquiry" className={sectionInner + ' scroll-mt-24 pb-14 lg:pb-20'}>
      <div className="grid items-center gap-6 rounded-[28px] bg-[#edf3f9] p-5 sm:p-8 lg:grid-cols-2 lg:gap-12 lg:p-10">
        <div className="lg:pl-4">
          <h2 className={heading}>Tell us what you need.</h2>
          <p className="mt-4 max-w-lg leading-relaxed text-slate-700">Planning a lift for an existing home, a warehouse goods lift, or a new building? Need lift repair, CCTV installation or an electrical contractor in Hyderabad? Share your location and requirements so our team can help you plan the next step.</p>
          <div className="mt-5 flex flex-wrap gap-3"><a href={LCW_CONTACT.phoneHref} className={secondary}>Call our team</a><a href={LCW_CONTACT.whatsappHref} target="_blank" rel="noopener noreferrer" className={secondary}>WhatsApp us</a></div>
        </div>
        <HeroEnquiryCard />
      </div>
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
        <ImageGallerySection heading={gallery?.heading || portfolio?.heading || 'Engineering & installation gallery'} subtitle={gallery?.body || 'Project and installation photography.'} liveProjects={projects} contentState={projectsState} referenceItems={references} excludedSources={excludedImages} maxItems={9} />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href="/projects" className="text-sm font-semibold text-lcw-blue hover:underline">View projects →</Link>
        </div>
      </div>
    </section>
    <section id="customer-stories" className={sectionInner + ' py-10'}>
      <VideoTestimonialsSection maxItems={3} heading={testimonials?.heading || 'Customer stories'} subtitle={testimonials?.body || 'Feedback from our customers.'} liveTestimonials={stories} contentState={storiesState} compact showFilters={false} showViewAllLink />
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
        <Link href="#quick-project-enquiry" className="justify-self-start rounded-full border border-white/40 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 lg:justify-self-end">Quick project enquiry</Link>
      </div>
    </section>
  </div>;
}

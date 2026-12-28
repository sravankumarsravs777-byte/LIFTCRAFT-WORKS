'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { safeCmsUrl } from '@lcw/shared';
import { CmsVideo } from '../components/CmsVideo';
import { CmsSections, usePublishedPage } from '../components/CmsPageSections';
import { FaqAccordion } from '../components/FaqAccordion';
import { HeroEnquiryCard } from '../components/HeroEnquiryCard';
import { ImageGallerySection } from '../components/ImageGallerySection';
import { Navbar } from '../components/Navbar';
import { PremiumDivisionCard } from '../components/PremiumDivisionCard';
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
  // The four homepage divisions are a high-level guide; the original 18 images
  // remain in the individual service sliders and the service catalogue.
  const cardPhoto = (slug: string, fallback: string) => cards.find(card => card.slug === slug)?.images[0] || fallback;
  const divisionPhoto = (key: string, fallback: string) => { const url = resolveCmsMediaUrl(sections.get(key)?.mediaUrl); return url && !isVideo(url) ? url : fallback; };
  const divisionCards = [
    { number: '01', title: 'Lifts & Elevators', description: sections.get('division-elevators')?.body || 'Passenger, home, hospital and goods lifts for your building.', href: '/services#elevators', image: divisionPhoto('division-elevators', cardPhoto('passenger-elevators', '/images/services/passenger-elevators/1.webp')), imageAlt: 'Modern stainless steel passenger elevators', imagePosition: 'center' },
    { number: '02', title: 'CCTV & Security Systems', description: sections.get('division-cctv')?.body || sections.get('card-cctv-security')?.body || 'Security camera installation, surveillance and access control.', href: '/services#cctv', image: divisionPhoto('division-cctv', cardPhoto('cctv-security', '/images/services/cctv-security/1.webp')), imageAlt: 'Building security camera installed on a modern facade', imagePosition: '70% center' },
    { number: '03', title: 'Electrical Services', description: sections.get('division-electrical')?.body || sections.get('card-electrical-services')?.body || 'Electrical installations, distribution panels and power systems.', href: '/services#electrical', image: divisionPhoto('division-electrical', cardPhoto('electrical-services', '/images/services/electrical-services/1.webp')), imageAlt: 'Commercial electrical distribution and control panels', imagePosition: 'center' },
    { number: '04', title: 'Maintenance & Technical Support', description: sections.get('division-maintenance')?.body || 'Lift repair, AMC, inspections and ongoing technical support.', href: '/amc-services', image: divisionPhoto('division-maintenance', '/images/services/electrical-services/3.webp'), imageAlt: 'Technician inspecting industrial electrical equipment', imagePosition: '78% center' },
  ];
  const aboutMedia = resolveCmsMediaUrl(about?.mediaUrl);
  const aboutImage = aboutMedia && !isVideo(aboutMedia) ? aboutMedia : '/images/services/home-elevators/2.webp';
  const aboutVideo = resolveCmsMediaUrl(about?.videoUrl) || (isVideo(aboutMedia) ? aboutMedia : undefined);
  const aboutOriginal = /^\/images\/services\/[a-z-]+\/[123]\.webp$/.test(aboutImage);

  const excludedImages = [heroImage, aboutImage, ...divisionCards.map(card => card.image), '/images/hero-elevator.jpg', '/images/hero-elevator-lcw.webp', '/images/hero-elevator-lcw-mobile.webp', '/images/hero-elevator-lcw-1280.webp', ...cards.flatMap(card => card.images.flatMap(src => [src, src.replace(/\.webp$/, '-640.webp')])), ...SERVICE_PAGES.map(service => service.image)];
  const references: GalleryMediaItem[] = (gallery?.items || []).flatMap((item, index) => {
    const src = resolveCmsMediaUrl(item.href);
    if (!src || excludedImages.includes(src)) return [];
    const division = item.value === 'cctv' ? 'cctv' : item.value === 'electrical' ? 'electrical' : 'lifts';
    return [{ id: 'reference-' + index, division, divisionLabel: division === 'cctv' ? 'CCTV Services' : division === 'electrical' ? 'Electrical Services' : 'Lift Services', category: 'Reference visual', title: item.label, alt: item.label, caption: item.description || '', src, isActualProject: false }];
  });

  return <div className="bg-white pt-3 sm:pt-5">
    <section className="relative isolate mx-3 flex min-h-[580px] max-w-[1440px] flex-col rounded-[28px] bg-lcw-navy text-white sm:mx-6 sm:min-h-[610px] sm:rounded-[36px] lg:mx-8 lg:min-h-[640px] min-[1504px]:mx-auto">
      <div className="absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
        <picture className="block h-full w-full">
          {heroImage === '/images/hero-elevator-lcw.webp' && <source media="(max-width: 639px)" srcSet="/images/hero-elevator-lcw-mobile.webp" />}
          <img src={heroImage} srcSet={heroImage === '/images/hero-elevator-lcw.webp' ? '/images/hero-elevator-lcw-1280.webp 1280w, /images/hero-elevator-lcw.webp 1920w' : undefined} sizes="(min-width: 1504px) 1440px, 100vw" width={1920} height={819} alt={hero?.mediaAlt || 'Panoramic glass elevator inside a modern commercial building'} className="h-full w-full object-cover object-center" loading="eager" fetchPriority="high" />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-b from-[#071a32]/80 via-[#071a32]/20 to-[#071a32]/75" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071a32]/25 via-[#071a32]/20 to-[#071a32]/25" />
      </div>
      <Navbar cinematic />
      <div className="relative flex flex-1 flex-col items-center justify-center px-5 pb-12 pt-12 text-center sm:px-10 sm:pb-20 lg:pt-14">
        {hero?.subheading && !/^ENGINEERING/i.test(hero.subheading) && <p className="mb-3 text-xs font-semibold tracking-wide text-blue-100">{hero.subheading}</p>}
        <h1 className="mx-auto max-w-4xl text-[clamp(1.7rem,8.4vw,2.45rem)] font-extrabold leading-[1.06] tracking-tight [text-shadow:0_2px_22px_rgba(7,26,50,.6)] sm:text-6xl lg:text-[4rem]">
          <span className="block">Moving People.</span>
          <span className="block">Powering Buildings.</span>
          <span className="block text-blue-100">Building Trust.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-base font-medium leading-relaxed text-white [text-shadow:0_2px_12px_rgba(7,26,50,.7)] sm:text-lg">Reliable Elevator, CCTV &amp; Electrical Solutions. Engineered for Safety. Built on Trust.</p>
        {hero?.body && hero.body !== 'Reliable elevator, security and electrical solutions engineered to make every building safer, smarter and more efficient.' && hero.body !== 'Reliable Elevator, CCTV & Electrical Solutions. Engineered for Safety. Built on Trust.' && <p className="mx-auto mt-3 max-w-xl text-sm text-slate-100">{hero.body}</p>}
        <div className="mt-8 flex w-full flex-wrap justify-center gap-3">
          <a href={safeCmsUrl(hero?.ctaHref) || '#services'} className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-white px-6 py-3 text-sm font-bold text-lcw-navy transition-colors hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Explore Our Services <span aria-hidden="true" className="ml-2">&rarr;</span></a>
          <a href="#quick-project-enquiry" className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/70 bg-lcw-navy/30 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Get a Free Consultation</a>
        </div>
      </div>
    </section>

    {heroVideo && <div className={sectionInner + ' py-10'}><CmsVideo key={heroVideo} src={heroVideo} poster={heroImage} title={hero?.heading || 'LiftCraft Works'} /></div>}
    {capabilityItems?.length ? <section className={sectionInner + ' grid gap-4 border-b border-slate-200 py-6 sm:grid-cols-2 lg:grid-cols-4'}>{capabilityItems.map(item => <div key={item.label}><p className="font-bold text-lcw-navy">{item.value || item.label}</p>{item.value && <p className="text-sm text-slate-600">{item.label}</p>}</div>)}</section> : null}

    <section id="services" className={sectionInner + ' scroll-mt-5 py-14 lg:py-20'}>
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-lcw-blue">What we do</p>
        <h2 className={heading + ' mt-3'}>Complete Building Solutions. <span className="block">One Trusted Partner.</span></h2>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600">{services?.body || 'Lift installation and repair, CCTV camera installation, and electrical services for homes, businesses and industry in Hyderabad.'}</p>
      </div>
      <div className="mt-5 grid items-stretch gap-x-6 gap-y-8 overflow-visible pt-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-7">
        {divisionCards.map(card => <PremiumDivisionCard key={card.number} {...card} />)}
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
        <Link href="/services/passenger-elevators" className={secondary}>Passenger lifts</Link>
        <Link href="/services/home-elevators" className={secondary}>Home lifts</Link>
        <Link href="/services/hospital-elevators" className={secondary}>Hospital lifts</Link>
        <Link href="/services/goods-elevators" className={secondary}>Warehouse goods lifts</Link>
        <Link href="/services/elevator-repair-services" className={secondary}>Lift repair</Link>
      </div>
    </section>

    <section id="about-lcw" className={sectionInner + ' pb-14 lg:pb-20'}>
      <div className="grid overflow-hidden rounded-[28px] border border-slate-200 bg-white lg:grid-cols-2">
        <div className="relative min-h-[250px] overflow-hidden sm:min-h-[380px]">
          <img src={aboutImage} srcSet={aboutOriginal ? `${aboutImage.replace(/\.webp$/, '-640.webp')} 640w, ${aboutImage} 1280w` : undefined} sizes="(min-width: 1024px) 50vw, 100vw" width={1280} height={720} loading="lazy" decoding="async" alt={about?.mediaAlt || 'Example of a carefully designed modern residential elevator'} className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <div className="flex flex-col justify-center p-7 sm:p-10 lg:p-12">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-lcw-blue">About LiftCraft Works</p>
          <h2 className={heading + ' mt-3'}>{about?.heading || 'One partner for every building.'}</h2>
          <p className="mt-4 max-w-lg leading-relaxed text-slate-600">{about?.body || 'From home elevators and passenger lifts to CCTV security and electrical installations, LiftCraft Works supports building projects across Hyderabad and Telangana.'}</p>
          <div className="mt-5 flex flex-wrap gap-2">{industries.map(item => <span key={item} className="rounded-full bg-blue-50 px-3 py-2 text-xs font-medium text-lcw-navy">{item}</span>)}</div>
          <Link href="/about" className={primary + ' mt-7 self-start'}>About LiftCraft Works &rarr;</Link>
        </div>
      </div>
    </section>

    <section id="why-lcw" className="bg-[#f1f6fc] py-14 lg:py-20">
      <div className={sectionInner}>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className={heading}>{why?.heading || 'Why choose LCW?'}</h2>
          <p className="mt-3 text-slate-600">Our safety &amp; quality commitment extends from site assessment to ongoing support.</p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(why?.items?.slice(0, 4).map(item => ({ title: item.label, description: item.description })) || quality).map(item => <div key={item.title} className="rounded-[20px] border border-blue-100 bg-white p-6 shadow-sm">
            <span aria-hidden="true" className="mb-4 inline-grid h-10 w-10 place-items-center rounded-full bg-blue-100 text-xl font-bold text-lcw-blue">&#10003;</span><h3 className="text-lg font-bold text-lcw-navy">{item.title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
          </div>)}
        </div>
      </div>
    </section>
    <section id="projects" className={sectionInner + ' py-14 lg:py-20'}>
      <ImageGallerySection heading={gallery?.heading || portfolio?.heading || 'Our projects & installation gallery'} subtitle={gallery?.body || 'Project and installation photography.'} liveProjects={projects} contentState={projectsState} referenceItems={references} excludedSources={excludedImages} maxItems={9} />
      <div className="mt-6 flex justify-center"><Link href="/projects" className={secondary}>View our projects &rarr;</Link></div>
    </section>
    <section id="process" className="bg-[#f1f6fc] py-14 lg:py-20">
      <div className={sectionInner}>
        <div className="mx-auto max-w-2xl text-center"><h2 className={heading}>{sections.get('process')?.heading || 'Our work process'}</h2><p className="mt-3 text-slate-600">Clear steps from your initial enquiry to installation and ongoing service.</p></div>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{steps.map((step, index) => <li key={index} className="flex min-h-28 items-center gap-4 rounded-[20px] border border-blue-100 bg-white p-5"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-lcw-blue font-bold text-white">{String(index + 1).padStart(2, '0')}</span><span className="font-semibold text-lcw-navy">{step}</span></li>)}</ol>
      </div>
    </section>

    <section id="customer-stories" className={sectionInner + ' py-14 lg:py-20'}>
      <VideoTestimonialsSection maxItems={3} heading={testimonials?.heading || 'Customer testimonials'} subtitle={testimonials?.body || 'Feedback from our customers.'} liveTestimonials={stories} contentState={storiesState} compact showFilters={false} showViewAllLink />
    </section>
    <CmsSections sections={(page?.sections || []).filter(s => s.key.startsWith('custom-') || (!['hero', 'gallery', 'about', 'technician-app'].includes(s.key) && !s.key.startsWith('card-') && !s.key.startsWith('division-') && (s.videoUrl || s.mediaUrl))).map(s => s.key.startsWith('custom-') ? s : { ...s, heading: undefined, subheading: undefined, body: undefined, items: undefined, ctaHref: undefined, ctaLabel: undefined })} />
    {aboutVideo && <div className={sectionInner + ' pb-10'}><CmsVideo src={aboutVideo} poster={aboutImage} title="About LiftCraft Works" /></div>}
    <details className={sectionInner + ' border-t border-slate-200 py-6'}>
      <summary className="cursor-pointer text-lg font-bold text-lcw-navy">Maintenance &amp; technician service support</summary>
      <TechnicianShowcase section={sections.get('technician-app')} />
    </details>
    <section id="faq" className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <h2 className={heading + ' text-center'}>Answers before you build</h2>
      <div className="mt-7"><FaqAccordion items={faq?.items?.map(i => ({ question: i.label, answer: i.description || '' }))} /></div>
    </section>
    <section id="quick-project-enquiry" className={sectionInner + ' scroll-mt-5 pb-14 lg:pb-20'}>
      <div className="grid items-center gap-6 rounded-[28px] border border-blue-100 bg-[#edf3f9] p-5 sm:p-8 lg:grid-cols-2 lg:gap-12 lg:p-10">
        <div className="lg:pl-4">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-lcw-blue">Get in touch</p>
          <h2 className={heading + ' mt-3'}>{cta?.heading || "Let's discuss your project."}</h2>
          <p className="mt-4 max-w-lg leading-relaxed text-slate-700">{cta?.body || 'Planning a lift for an existing home, a warehouse goods lift, or a new building? Need lift repair, CCTV installation or an electrical contractor in Hyderabad? Share your location and requirements for a free consultation.'}</p>
          <div className="mt-6 flex flex-wrap gap-3"><a href={LCW_CONTACT.phoneHref} className={secondary}>Call our team</a><a href={LCW_CONTACT.whatsappHref} target="_blank" rel="noopener noreferrer" className={secondary}>WhatsApp us</a><Link href={safeCmsUrl(cta?.ctaHref) || '/quote'} className={primary}>{cta?.ctaLabel || 'Detailed quote'}</Link></div>
        </div>
        <HeroEnquiryCard />
      </div>
    </section>
  </div>;
}

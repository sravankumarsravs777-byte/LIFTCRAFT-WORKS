'use client';

import { useId, useState } from 'react';
import { safeCmsUrl } from '@lcw/shared';
import { BrandLogo } from './BrandLogo';
import { LCW_CONTACT } from '../lib/contact-config';
import { resolveCmsMediaUrl, type PublicWebsiteSection } from '../lib/cms-api';

const DEFAULT_SECTION: PublicWebsiteSection = {
  "key": "technician-app",
  "type": "CONTENT",
  "heading": "Maintenance You Can Trust",
  "subheading": "Connected Service",
  "body": "Our LCW Technician app helps our field team coordinate service visits, maintenance and follow-up.",
  "mediaUrl": "/images/technician-showcase/dashboard.png",
  "mediaAlt": "LCW Technician app dashboard preview with sample data",
  "ctaLabel": "Request Service",
  "items": [
    {
      "label": "Service Requests",
      "description": "Issues recorded and assigned to the right field team."
    },
    {
      "label": "Scheduled Maintenance",
      "description": "Technicians manage planned maintenance and inspection visits."
    },
    {
      "label": "Site Verification",
      "description": "Site check-ins and visit details help document service work."
    },
    {
      "label": "Quick Issue Response",
      "description": "Urgent breakdowns are prioritized for technician coordination."
    },
    {
      "label": "Service Progress",
      "description": "Technicians update assigned work as it progresses."
    },
    {
      "label": "Digital Service Reports",
      "description": "Service findings, photos and customer sign-off can be recorded digitally."
    }
  ]
};

const FEATURE_SYMBOLS = ['✉', '▦', '◎', '↗', '✓', '▤'];

export function TechnicianShowcase({ section }: { section?: PublicWebsiteSection }) {
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const features = (section?.items ?? DEFAULT_SECTION.items ?? []).filter(item => item.label.trim());
  const midpoint = Math.ceil(features.length / 2);
  const preview = resolveCmsMediaUrl(section?.mediaUrl) || DEFAULT_SECTION.mediaUrl;

  const featureCard = (item: (typeof features)[number], index: number) => {
    const open = active === index;
    const panel = `${id}-detail-${index}`;
    return (
      <div key={index} className={`relative ${open ? 'z-20' : 'z-0'}`}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setActive(current => current === index ? null : index)}
          className={`flex min-h-[72px] w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lcw-blue sm:px-5 ${open ? 'border-lcw-blue bg-blue-50' : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/50'}`}
        >
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-xl font-bold text-lcw-blue">{FEATURE_SYMBOLS[index % FEATURE_SYMBOLS.length]}</span>
          <span className="flex-1 text-sm font-bold text-lcw-navy sm:text-base">{item.label}</span>
          <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-lg text-lcw-blue">{open ? '−' : '+'}</span>
        </button>
        <div
          id={panel}
          hidden={!open}
          className="absolute inset-x-0 top-[calc(100%+0.4rem)] rounded-xl border border-blue-200 bg-white p-4 text-sm leading-relaxed text-slate-700 shadow-xl"
        >
          {item.description || item.value || item.label}
        </div>
      </div>
    );
  };

  return (
    <section
      id="technician-app"
      aria-labelledby={`${id}-heading`}
      onKeyDown={event => { if (event.key === 'Escape') setActive(null); }}
      className="border-b border-slate-200 bg-gradient-to-b from-white to-slate-50 py-14 sm:py-16 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <header className="mx-auto max-w-2xl text-center">
          <BrandLogo compact className="mb-2" />
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">{section?.subheading || DEFAULT_SECTION.subheading}</p>
          <h2 id={`${id}-heading`} className="mt-2 text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl">{section?.heading || DEFAULT_SECTION.heading}</h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">{section?.body || DEFAULT_SECTION.body}</p>
        </header>

        <div className="relative mx-auto mt-9 grid max-w-5xl items-center gap-6 lg:grid-cols-[minmax(0,1fr)_286px_minmax(0,1fr)] lg:gap-10">
          <div className="order-2 grid gap-3 lg:order-1 lg:gap-9">
            {features.slice(0, midpoint).map((item, index) => featureCard(item, index))}
          </div>

          <figure className="order-1 mx-auto w-full max-w-[270px] text-center lg:order-2">
            <div className="relative rounded-[2.7rem] border border-slate-500 bg-[#121a27] p-[7px] shadow-[0_20px_55px_-18px_rgba(15,23,42,0.45)] ring-2 ring-slate-200">
              <div aria-hidden="true" className="absolute -left-[3px] top-24 h-8 w-[3px] rounded-l bg-slate-500" />
              <div aria-hidden="true" className="absolute -right-[3px] top-28 h-12 w-[3px] rounded-r bg-slate-500" />
              <div className="overflow-hidden rounded-[2.25rem] bg-[#08192f]">
                <div aria-hidden="true" className="flex h-6 items-center justify-center"><span className="h-3 w-[72px] rounded-full bg-black" /></div>
                <img src={preview} alt={section?.mediaAlt || DEFAULT_SECTION.mediaAlt} width={1080} height={1920} loading="lazy" decoding="async" className="block aspect-[9/16] w-full object-contain" />
                <div aria-hidden="true" className="flex h-5 items-center justify-center bg-[#f5f6f8]"><span className="h-1 w-16 rounded-full bg-slate-900" /></div>
              </div>
            </div>
            <figcaption className="mt-3 text-xs text-slate-500">LCW Technician app preview · Sample data</figcaption>
          </figure>

          <div className="order-3 grid gap-3 lg:gap-9">
            {features.slice(midpoint).map((item, index) => featureCard(item, midpoint + index))}
          </div>
        </div>

        <div className="relative mt-20 text-center lg:mt-8">
          <a href={safeCmsUrl(section?.ctaHref) || LCW_CONTACT.phoneHref} className="inline-flex items-center gap-2 rounded-full bg-lcw-blue px-7 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lcw-blue">
            {section?.ctaLabel || DEFAULT_SECTION.ctaLabel}<span aria-hidden="true">→</span>
          </a>
        </div>
      </div>
    </section>
  );
}

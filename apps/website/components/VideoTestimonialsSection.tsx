'use client';

import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import { CmsVideo } from './CmsVideo';
import { LCW_BRAND, TestimonialCategory } from '@lcw/shared';
import {
  readPublishedTestimonials,
  PublicTestimonial,
  resolveCmsMediaUrl,
} from '../lib/cms-api';
import { MediaDivision, VideoTestimonialItem } from '../lib/testimonials-data';

interface VideoTestimonialsSectionProps {
  initialDivision?: 'all' | MediaDivision;
  heading?: string;
  subtitle?: string;
  showFilters?: boolean;
  maxItems?: number;
  liveTestimonials?: PublicTestimonial[];
  hideWhenEmpty?: boolean;
  showViewAllLink?: boolean;
  wrapSection?: boolean;
  compact?: boolean;
  contentState?: 'loading' | 'ready' | 'unavailable';
}

const CATEGORY_TABS: Array<{ key: 'all' | MediaDivision; label: string }> = [
  { key: 'all', label: 'All Divisions' },
  { key: 'lifts', label: 'Lift & Elevator Testimonials' },
  { key: 'cctv', label: 'CCTV & Security Testimonials' },
  { key: 'electrical', label: 'Electrical Service Testimonials' },
];

function TestimonialVideoCard({ item }: { item: VideoTestimonialItem }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm">
      {(item.videoSrc || item.posterSrc) && <div className="relative aspect-video w-full overflow-hidden bg-slate-100">
        {item.videoSrc ? (
          <CmsVideo key={item.videoSrc} src={item.videoSrc} poster={item.posterSrc} captions={item.captionsSrc} title={item.title} className="h-full w-full" />
        ) : (
          <img src={item.posterSrc} alt={item.title} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        )}
      </div>}

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
            {item.serviceCategory}
          </p>
          <h3 className="mt-1 text-base font-bold text-lcw-navy">
            {item.title}
          </h3>
          <blockquote className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">
            {item.feedbackSummary}
          </blockquote>
        </div>

        {item.projectLocation && <p className="mt-4 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-500">{item.projectLocation}</p>}
      </div>
    </article>
  );
}

function mapCmsTestimonial(t: PublicTestimonial): VideoTestimonialItem {
  const division: MediaDivision =
    t.category === TestimonialCategory.CCTV
      ? 'cctv'
      : t.category === TestimonialCategory.ELECTRICAL
        ? 'electrical'
        : 'lifts';
  const divisionLabel =
    division === 'cctv'
      ? 'CCTV & Security Testimonials'
      : division === 'electrical'
        ? 'Electrical Service Testimonials'
        : 'Lift & Elevator Testimonials';

  return {
    id: t.testimonialCode,
    division,
    divisionLabel,
    title: `${t.customerDisplayName}${t.projectReference ? ` — ${t.projectReference}` : ''}`,
    serviceCategory: t.serviceCategory,
    feedbackSummary: t.quote,
    projectLocation: t.projectLocation,
    status: 'published',
    expectedFolder: `/public/media/testimonials/${division}/`,
    videoSrc: resolveCmsMediaUrl(t.videoUrl),
    posterSrc: resolveCmsMediaUrl(t.photoUrl) || resolveCmsMediaUrl(t.thumbnailUrl),
    captionsSrc: resolveCmsMediaUrl(t.captionsVtt),
  };
}

export function VideoTestimonialsSection({
  initialDivision = 'all',
  heading = 'Customer Stories',
  subtitle = 'Verified customer stories across Lifts & Elevators, CCTV & Security Systems, and Electrical Services.',
  showFilters = true,
  maxItems,
  liveTestimonials,
  hideWhenEmpty = false,
  showViewAllLink = false,
  wrapSection = false,
  compact = false,
  contentState,
}: VideoTestimonialsSectionProps) {
  const [division, setDivision] = useState<'all' | MediaDivision>(
    initialDivision,
  );
  const [cmsRows, setCmsRows] = useState<PublicTestimonial[]>([]);
  const [readState, setReadState] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    if (liveTestimonials !== undefined) return;
    let active = true;
    setReadState('loading');
    void readPublishedTestimonials(initialDivision === 'cctv' ? TestimonialCategory.CCTV : initialDivision === 'electrical' ? TestimonialCategory.ELECTRICAL : initialDivision === 'lifts' ? TestimonialCategory.LIFTS : undefined)
      .then((rows) => {
        if (!active) return;
        setCmsRows(rows ?? []);
        setReadState(rows === null ? 'unavailable' : 'ready');
      });
    return () => { active = false; };
  }, [liveTestimonials === undefined, initialDivision]);

  const currentRows = liveTestimonials ?? cmsRows;
  const currentState = contentState ?? (liveTestimonials === undefined ? readState : 'ready');

  const visibleVideos = useMemo(() => {
    const seen = new Set<string>();
    const mappedCms = currentRows.filter(row => {
      if (seen.has(row.testimonialCode)) return false;
      seen.add(row.testimonialCode);
      return true;
    }).map(mapCmsTestimonial);
    const base =
      division === 'all'
        ? mappedCms
        : mappedCms.filter((v) => v.division === division);
    return maxItems ? base.slice(0, maxItems) : base;
  }, [currentRows, division, maxItems]);

  if (visibleVideos.length === 0 && hideWhenEmpty) {
    return null;
  }

  const innerContent = (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
            {heading}
          </h2>
          <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
        </div>

        {showFilters && (
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Testimonial Categories"
          >
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={division === tab.key}
                onClick={() => setDivision(tab.key)}
                className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                  division === tab.key
                    ? 'bg-lcw-navy text-lcw-white'
                    : 'border border-slate-200 bg-lcw-white text-lcw-navy hover:border-lcw-blue hover:text-lcw-blue'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {currentState !== 'ready' ? (
        <p role="status" className={compact ? 'mt-6 flex min-h-[76px] items-center rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600' : 'mt-8 flex min-h-[220px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600'}>{currentState === 'loading' ? 'Loading published customer stories…' : 'Customer stories are temporarily unavailable. Refresh this page to try again.'}</p>
      ) : visibleVideos.length === 0 && compact ? (
        <p role="status" className="mt-6 flex min-h-[76px] items-center rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No published customer stories yet.</p>
      ) : visibleVideos.length === 0 ? (
        <div className="mt-8 flex min-h-[220px] flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-lcw-white px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-lcw-bg p-2">
            <img
              src={LCW_BRAND.ASSETS.SYMBOL_LOGO}
              alt={LCW_BRAND.COMPANY_NAME}
              className="h-9 w-9 object-contain"
            />
          </div>
          <h3 className="mt-4 text-lg font-extrabold text-lcw-navy">
            No Published Testimonials in This Category Yet
          </h3>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
            Customer feedback, photos and video stories appear here once approved for publication.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/quote"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-lcw-blue px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-lcw-white transition-colors hover:bg-blue-700"
            >
              Request a Quote
            </Link>
            <Link
              href="/projects"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-slate-300 bg-lcw-white px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
            >
              View Projects
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visibleVideos.map((item) => (
              <TestimonialVideoCard key={item.id} item={item} />
            ))}
          </div>
          {showViewAllLink && (
            <div className="mt-8 text-center">
              <Link
                href="/testimonials"
                className="inline-flex items-center rounded-full border border-slate-300 bg-lcw-white px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
              >
                View All Customer Stories &rarr;
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );

  if (wrapSection) {
    return (
      <section className="border-t border-slate-200 bg-lcw-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {innerContent}
        </div>
      </section>
    );
  }

  return innerContent;
}

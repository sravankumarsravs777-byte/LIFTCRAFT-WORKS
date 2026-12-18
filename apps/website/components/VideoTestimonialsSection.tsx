'use client';

import Link from 'next/link';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LCW_BRAND, TestimonialCategory } from '@lcw/shared';
import {
  getPublishedTestimonials,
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
}

const CATEGORY_TABS: Array<{ key: 'all' | MediaDivision; label: string }> = [
  { key: 'all', label: 'All Divisions' },
  { key: 'lifts', label: 'Lift & Elevator Testimonials' },
  { key: 'cctv', label: 'CCTV & Security Testimonials' },
  { key: 'electrical', label: 'Electrical Service Testimonials' },
];

function TestimonialVideoCard({ item }: { item: VideoTestimonialItem }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      setPlaying(true);
    } else {
      vid.pause();
      setPlaying(false);
    }
  };

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm">
      <div className="relative aspect-video w-full overflow-hidden bg-lcw-navy">
        {item.videoSrc ? (
          <>
            <video
              ref={videoRef}
              controls
              preload="metadata"
              poster={item.posterSrc}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              className="h-full w-full object-cover"
            >
              <source src={item.videoSrc} type="video/mp4" />
              {item.captionsSrc && (
                <track
                  kind="captions"
                  src={item.captionsSrc}
                  srcLang="en"
                  label="English"
                  default
                />
              )}
            </video>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? `Pause ${item.title}` : `Play ${item.title}`}
              className="absolute right-3 top-3 rounded-full bg-lcw-navy/80 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-sm hover:bg-lcw-blue"
            >
              {playing ? 'Pause' : 'Play'}
            </button>
          </>
        ) : (
          <div className="relative flex h-full w-full items-center justify-center bg-lcw-navy p-6 text-center text-white">
            {item.posterSrc && (
              <img
                src={item.posterSrc}
                alt={item.title}
                width={640}
                height={360}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover opacity-35"
              />
            )}
            <div className="relative z-10 rounded-full bg-lcw-navy/80 px-4 py-1.5 text-xs font-bold text-white backdrop-blur-sm">
              {item.serviceCategory}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
            {item.serviceCategory}
          </p>
          <h3 className="mt-1 text-base font-bold text-lcw-navy">
            {item.title}
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {item.feedbackSummary}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-500">
          <span>{item.divisionLabel}</span>
          {item.projectLocation && (
            <span className="text-lcw-navy">{item.projectLocation}</span>
          )}
        </div>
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
    status: t.videoUrl ? 'published' : 'placeholder',
    expectedFolder: `/public/media/testimonials/${division}/`,
    videoSrc: resolveCmsMediaUrl(t.videoUrl),
    posterSrc: resolveCmsMediaUrl(t.thumbnailUrl || t.photoUrl),
    captionsSrc: resolveCmsMediaUrl(t.captionsVtt),
  };
}

export function VideoTestimonialsSection({
  initialDivision = 'all',
  heading = 'Customer Video Testimonials',
  subtitle = 'Verified customer stories across Lifts & Elevators, CCTV & Security Systems, and Electrical Services.',
  showFilters = true,
  maxItems,
  liveTestimonials,
  hideWhenEmpty = false,
  showViewAllLink = false,
  wrapSection = false,
}: VideoTestimonialsSectionProps) {
  const [division, setDivision] = useState<'all' | MediaDivision>(
    initialDivision,
  );
  const [cmsRows, setCmsRows] = useState<PublicTestimonial[]>(
    liveTestimonials ?? [],
  );

  useEffect(() => {
    if (liveTestimonials && liveTestimonials.length > 0) {
      setCmsRows(liveTestimonials);
      return;
    }
    getPublishedTestimonials()
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          setCmsRows(rows);
        }
      })
      .catch(() => {});
  }, [liveTestimonials]);

  const visibleVideos = useMemo(() => {
    const mappedCms = cmsRows.map(mapCmsTestimonial);
    const base =
      division === 'all'
        ? mappedCms
        : mappedCms.filter((v) => v.division === division);
    return maxItems ? base.slice(0, maxItems) : base;
  }, [cmsRows, division, maxItems]);

  if (visibleVideos.length === 0 && hideWhenEmpty) {
    return null;
  }

  const innerContent = (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Verified Customer Stories
          </p>
          <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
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

      {visibleVideos.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-lcw-white px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-lcw-bg p-2">
            <picture>
              <source type="image/avif" srcSet="/brand/lcw-logo-symbol.avif" />
              <source type="image/webp" srcSet="/brand/lcw-logo-symbol.webp" />
              <img
                src={LCW_BRAND.ASSETS.SYMBOL_LOGO}
                alt={LCW_BRAND.COMPANY_NAME}
                width={36}
                height={36}
                loading="lazy"
                decoding="async"
                className="h-9 w-9 object-contain"
              />
            </picture>
          </div>
          <h3 className="mt-4 text-lg font-extrabold text-lcw-navy">
            No Published Testimonials in This Category Yet
          </h3>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
            Verified customer project reviews and site video walkthroughs are published here directly once approved by our clients.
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
                View All Video Testimonials &rarr;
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

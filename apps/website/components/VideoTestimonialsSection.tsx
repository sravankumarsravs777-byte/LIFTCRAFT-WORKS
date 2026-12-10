'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TestimonialCategory } from '@lcw/shared';
import {
  getPublishedTestimonials,
  PublicTestimonial,
  resolveCmsMediaUrl,
} from '../lib/cms-api';
import {
  MediaDivision,
  VIDEO_TESTIMONIALS,
  VideoTestimonialItem,
} from '../lib/testimonials-data';

interface VideoTestimonialsSectionProps {
  initialDivision?: 'all' | MediaDivision;
  heading?: string;
  subtitle?: string;
  showFilters?: boolean;
  maxItems?: number;
  liveTestimonials?: PublicTestimonial[];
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
        {item.status === 'published' && item.videoSrc ? (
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
          <div className="relative flex h-full w-full flex-col items-center justify-center p-5 text-center text-white">
            {item.posterSrc && (
              <img
                src={item.posterSrc}
                alt={item.title}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover opacity-20"
              />
            )}
            <div className="relative z-10 flex flex-col items-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-white/10 text-blue-300">
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
              <span className="mt-3 rounded-full bg-lcw-blue/90 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                Customer Video Slot
              </span>
              <p className="mt-1.5 max-w-xs text-[11px] text-slate-200">
                Upload recording to <code>{item.expectedFolder}</code>
              </p>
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
          {item.projectLocation ? (
            <span className="text-lcw-navy">{item.projectLocation}</span>
          ) : (
            <span>Awaiting approved video upload</span>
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
  subtitle = 'Structured showcase slots ready for authentic customer video recordings across Lifts & Elevators, CCTV & Security Systems, and Electrical Services.',
  showFilters = true,
  maxItems,
  liveTestimonials,
}: VideoTestimonialsSectionProps) {
  const [division, setDivision] = useState<'all' | MediaDivision>(
    initialDivision,
  );
  const [cmsRows, setCmsRows] = useState<PublicTestimonial[]>(
    liveTestimonials ?? [],
  );

  useEffect(() => {
    if (liveTestimonials !== undefined) {
      setCmsRows(liveTestimonials);
    }
    getPublishedTestimonials()
      .then((rows) => {
        if (rows.length > 0) setCmsRows(rows);
      })
      .catch(() => {});
  }, [liveTestimonials]);

  const visibleVideos = useMemo(() => {
    const mappedCms = cmsRows.map(mapCmsTestimonial);
    const merged = [...mappedCms, ...VIDEO_TESTIMONIALS];
    const base =
      division === 'all'
        ? merged
        : merged.filter((v) => v.division === division);
    return maxItems ? base.slice(0, maxItems) : base;
  }, [cmsRows, division, maxItems]);

  return (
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
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Testimonial Categories">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={division === tab.key}
                onClick={() => setDivision(tab.key)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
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

      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {visibleVideos.map((item) => (
          <TestimonialVideoCard key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}

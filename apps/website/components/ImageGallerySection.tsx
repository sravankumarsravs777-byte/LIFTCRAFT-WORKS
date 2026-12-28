'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CmsVideo } from './CmsVideo';
import { BusinessDivision } from '@lcw/shared';
import {
  PublicPortfolioProject,
  resolveCmsMediaUrl,
} from '../lib/cms-api';
import { GALLERY_ITEMS, GalleryMediaItem } from '../lib/gallery-data';
import { MediaDivision } from '../lib/testimonials-data';

interface ImageGallerySectionProps {
  initialDivision?: 'all' | MediaDivision;
  heading?: string;
  subtitle?: string;
  showFilters?: boolean;
  maxItems?: number;
  liveProjects?: PublicPortfolioProject[];
  referenceItems?: GalleryMediaItem[];
  excludedSources?: string[];
  contentState?: 'loading' | 'ready' | 'unavailable';
}

interface ExtendedGalleryItem extends GalleryMediaItem {
  mediaKind?: 'image' | 'video';
  posterSrc?: string;
}

const DIVISION_TABS: Array<{ key: 'all' | MediaDivision; label: string }> = [
  { key: 'all', label: 'All Divisions' },
  { key: 'lifts', label: 'Lift Services' },
  { key: 'cctv', label: 'CCTV Services' },
  { key: 'electrical', label: 'Electrical Services' },
];

function mapDivisionFromCategory(category: BusinessDivision): {
  division: MediaDivision;
  label: string;
} {
  switch (category) {
    case BusinessDivision.CCTV_SECURITY:
      return { division: 'cctv', label: 'CCTV Services' };
    case BusinessDivision.ELECTRICAL:
      return { division: 'electrical', label: 'Electrical Services' };
    case BusinessDivision.LIFTS_ELEVATORS:
    default:
      return { division: 'lifts', label: 'Lift Services' };
  }
}

export function ImageGallerySection({
  initialDivision = 'all',
  heading = 'Engineering & Installation Gallery',
  subtitle = 'Live project photography and installation videos alongside reference visuals across passenger, home, hospital & goods elevators, CCTV surveillance, and electrical systems.',
  showFilters = true,
  maxItems,
  liveProjects,
  referenceItems,
  excludedSources = [],
  contentState = 'ready',
}: ImageGallerySectionProps) {
  const [division, setDivision] = useState<'all' | MediaDivision>(
    initialDivision,
  );
  const cmsProjects = liveProjects ?? [];
  const [lightboxItem, setLightboxItem] = useState<ExtendedGalleryItem | null>(
    null,
  );


  const liveGalleryItems = useMemo<ExtendedGalleryItem[]>(() => {
    const out: ExtendedGalleryItem[] = [];
    for (const proj of cmsProjects) {
      const { division: divKey, label: divLabel } = mapDivisionFromCategory(
        proj.category,
      );
      const coverUrl = resolveCmsMediaUrl(proj.coverImageUrl);
      if (coverUrl) {
        out.push({
          id: `cms-${proj.projectCode}-cover`,
          division: divKey,
          divisionLabel: divLabel,
          category: proj.location,
          title: proj.title,
          alt: `${proj.title} — ${proj.location}`,
          caption: proj.description,
          src: coverUrl,
          isActualProject: true,
          mediaKind: 'image',
        });
      }

      for (const [idx, g] of [...(proj.galleryItems || [])].sort((a, b) => a.sortOrder - b.sortOrder).entries()) {
        const resolved = resolveCmsMediaUrl(g.url);
        if (!resolved || resolved === coverUrl) continue;
        out.push({
          id: `cms-${proj.projectCode}-img-${idx}`,
          division: divKey,
          divisionLabel: divLabel,
          category: proj.location,
          title: g.caption || proj.title,
          alt: g.caption || proj.title,
          caption: `${proj.title} • ${proj.location}`,
          src: resolved,
          isActualProject: true,
          mediaKind: 'image',
        });
      }

      for (const [idx, v] of (proj.videoItems || []).entries()) {
        const resolvedVid = resolveCmsMediaUrl(v.url);
        if (!resolvedVid) continue;
        out.push({
          id: `cms-${proj.projectCode}-vid-${idx}`,
          division: divKey,
          divisionLabel: divLabel,
          category: `${proj.location} • Video`,
          title: v.caption || `${proj.title} (Site Video)`,
          alt: v.caption || proj.title,
          caption: `${proj.title} • Site Installation Video`,
          src: resolvedVid,
          posterSrc: resolveCmsMediaUrl(v.thumbnailUrl) || coverUrl,
          isActualProject: true,
          mediaKind: 'video',
        });
      }
    }
    return out;
  }, [cmsProjects]);

  const visibleItems = useMemo(() => {
    const merged: ExtendedGalleryItem[] = [
      ...liveGalleryItems,
      ...(referenceItems ?? GALLERY_ITEMS).map((item) => ({ ...item, mediaKind: 'image' as const })),
    ];
    // Keep the actual project copy first and prevent repeated illustrative photos.
    const mediaKey = (source: string) => source.trim().split('#')[0];
    const excluded = new Set(excludedSources.map(mediaKey));
    const seen = new Set<string>();
    const unique = merged.filter(item => {
      const key = mediaKey(item.src);
      // Do not present service/hero stock assets as real installations, even
      // if someone accidentally attaches one to a published project.
      if (!key || seen.has(key) || excluded.has(key)) return false;
      seen.add(key);
      return true;
    });
    const base =
      division === 'all'
        ? unique
        : unique.filter((item) => item.division === division);
    return maxItems ? base.slice(0, maxItems) : base;
  }, [liveGalleryItems, division, maxItems, referenceItems, excludedSources]);

  useEffect(() => {
    if (!lightboxItem) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setLightboxItem(null);
      } else if (e.key === 'ArrowRight' && visibleItems.length > 1) {
        const idx = visibleItems.findIndex((i) => i.id === lightboxItem?.id);
        const next = visibleItems[(idx + 1) % visibleItems.length];
        if (next) setLightboxItem(next);
      } else if (e.key === 'ArrowLeft' && visibleItems.length > 1) {
        const idx = visibleItems.findIndex((i) => i.id === lightboxItem?.id);
        const prev =
          visibleItems[(idx - 1 + visibleItems.length) % visibleItems.length];
        if (prev) setLightboxItem(prev);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [lightboxItem, visibleItems]);

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl">
            {heading}
          </h2>
          <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
        </div>

        {showFilters && (
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Gallery Division Filter">
            {DIVISION_TABS.map((tab) => (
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
      {contentState === 'loading' && <p role="status" className="mt-6 text-sm text-slate-500">Loading published installations…</p>}
      {contentState === 'unavailable' && <p role="status" className="mt-6 text-sm text-slate-500">Project photography is temporarily unavailable. Refresh this page to try again.</p>}
      {contentState === 'ready' && visibleItems.length === 0 && <p className="mt-6 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No published project media in this category yet.</p>}

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {visibleItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setLightboxItem(item)}
            className="group overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-lcw-blue/50 hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-lcw-navy">
              {item.mediaKind === 'video' ? (
                <>
                  {item.posterSrc && <img src={item.posterSrc} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  <span className="absolute inset-0 flex items-center justify-center bg-lcw-navy/35">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-lcw-blue text-white shadow-lg transition-transform group-hover:scale-110">
                      <svg className="ml-0.5 h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </span>
                  </span>
                </>
              ) : (
                <img
                  src={item.src}
                  alt={item.alt}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              )}
              <span
                className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider shadow-sm ${
                  item.isActualProject
                    ? 'bg-emerald-600 text-white'
                    : 'bg-lcw-navy/85 text-white'
                }`}
              >
                {item.isActualProject
                  ? item.mediaKind === 'video'
                    ? 'Live Site Video'
                    : 'LCW Real Project'
                  : 'Illustrative Visual'}
              </span>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                {item.divisionLabel} &bull; {item.category}
              </p>
              <h3 className="mt-1 text-base font-bold text-lcw-navy group-hover:text-lcw-blue">
                {item.title}
              </h3>
              <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                {item.caption}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* Lightbox Modal (supports both Photo & Video playback) */}
      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-lcw-navy/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-lcw-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                  {lightboxItem.divisionLabel} &bull;{' '}
                  {lightboxItem.isActualProject
                    ? 'Real LCW Project Media'
                    : 'Illustrative Engineering Reference'}
                </p>
                <h3 className="text-base font-bold text-lcw-navy">
                  {lightboxItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-lcw-bg"
              >
                Close (Esc)
              </button>
            </div>
            <div className="bg-lcw-navy">
              {lightboxItem.mediaKind === 'video' ? (
                <CmsVideo src={lightboxItem.src} poster={lightboxItem.posterSrc} title={lightboxItem.title} />
              ) : (
                <img
                  src={lightboxItem.src}
                  alt={lightboxItem.alt}
                  className="max-h-[70vh] w-full object-contain"
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs text-slate-600">
              <span>{lightboxItem.caption}</span>
              {visibleItems.length > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const idx = visibleItems.findIndex(
                        (i) => i.id === lightboxItem.id,
                      );
                      setLightboxItem(
                        visibleItems[
                          (idx - 1 + visibleItems.length) % visibleItems.length
                        ],
                      );
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-lcw-navy hover:border-lcw-blue"
                  >
                    &larr; Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = visibleItems.findIndex(
                        (i) => i.id === lightboxItem.id,
                      );
                      setLightboxItem(
                        visibleItems[(idx + 1) % visibleItems.length],
                      );
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1 font-semibold text-lcw-navy hover:border-lcw-blue"
                  >
                    Next &rarr;
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BusinessDivision } from '@lcw/shared';
import {
  getPublishedPortfolio,
  PublicPortfolioProject,
  resolveCmsMediaUrl,
} from '../lib/cms-api';

const DIVISION_FILTERS = [
  'All',
  'Lifts & Elevators',
  'CCTV & Security',
  'Electrical',
];

function mapDivisionLabel(category: BusinessDivision): string {
  switch (category) {
    case BusinessDivision.LIFTS_ELEVATORS:
      return 'Lifts & Elevators';
    case BusinessDivision.CCTV_SECURITY:
      return 'CCTV & Security';
    case BusinessDivision.ELECTRICAL:
    default:
      return 'Electrical Services';
  }
}

interface CombinedProjectCard {
  id: string;
  title: string;
  division: string;
  location: string;
  scope: string;
  summary: string;
  image: string;
  galleryItems: Array<{ url: string; caption: string }>;
  videoItems: Array<{ url: string; thumbnailUrl?: string; caption: string }>;
  beforeAfterPairs: Array<{ label: string; beforeUrl: string; afterUrl: string }>;
  isLiveCms: boolean;
}

export function ProjectsGalleryClient({
  cmsProjects: initialCmsProjects,
}: {
  cmsProjects: PublicPortfolioProject[];
}) {
  const [cmsProjects, setCmsProjects] =
    useState<PublicPortfolioProject[]>(initialCmsProjects);
  const [selectedDivision, setSelectedDivision] = useState('All');
  const [activeProject, setActiveProject] = useState<CombinedProjectCard | null>(
    null,
  );

  useEffect(() => {
    getPublishedPortfolio()
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          setCmsProjects(rows);
        }
      })
      .catch(() => {});
  }, []);

  const combinedItems = useMemo<CombinedProjectCard[]>(() => {
    return cmsProjects.map((p) => ({
      id: p.projectCode,
      title: p.title,
      division: mapDivisionLabel(p.category),
      location: p.location,
      scope: p.featured ? 'Featured Real Project' : 'Completed LCW Project',
      summary: p.description,
      image:
        resolveCmsMediaUrl(p.coverImageUrl) ||
        resolveCmsMediaUrl(p.galleryItems?.[0]?.url) ||
        '/images/svc-passenger.jpg',
      galleryItems: (p.galleryItems || [])
        .map((g) => ({
          url: resolveCmsMediaUrl(g.url) || '',
          caption: g.caption || p.title,
        }))
        .filter((g) => Boolean(g.url)),
      videoItems: (p.videoItems || [])
        .map((v) => ({
          url: resolveCmsMediaUrl(v.url) || '',
          thumbnailUrl: resolveCmsMediaUrl(v.thumbnailUrl),
          caption: v.caption || p.title,
        }))
        .filter((v) => Boolean(v.url)),
      beforeAfterPairs: (p.beforeAfterPairs || []).map((b) => ({
        label: b.label,
        beforeUrl: resolveCmsMediaUrl(b.beforeUrl) || b.beforeUrl,
        afterUrl: resolveCmsMediaUrl(b.afterUrl) || b.afterUrl,
      })),
      isLiveCms: true,
    }));
  }, [cmsProjects]);

  const filtered =
    selectedDivision === 'All'
      ? combinedItems
      : combinedItems.filter((item) =>
          item.division.includes(selectedDivision),
        );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {DIVISION_FILTERS.map((div) => (
          <button
            key={div}
            type="button"
            onClick={() => setSelectedDivision(div)}
            className={`rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
              selectedDivision === div
                ? 'bg-lcw-blue text-lcw-white'
                : 'border border-slate-200 bg-lcw-white text-lcw-navy hover:border-lcw-blue'
            }`}
          >
            {div}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-bold text-lcw-navy">
            No Published Projects in This Category Yet
          </p>
          <p className="mt-1.5 text-sm text-slate-600">
            Completed project photos, site videos, and descriptions published from the LCW CRM Portfolio Manager appear here automatically.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {filtered.map((item) => (
          <article
            key={item.id}
            id={item.id}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm transition-shadow hover:shadow-card"
          >
            <div className="relative h-56 w-full overflow-hidden bg-lcw-navy">
              <img
                src={item.image}
                alt={item.title}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              {item.isLiveCms && (
                <span className="absolute left-3 top-3 rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-sm">
                  Real LCW Project
                </span>
              )}
              {item.videoItems.length > 0 && (
                <span className="absolute right-3 top-3 rounded-full bg-lcw-navy/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                  {item.videoItems.length} Video{item.videoItems.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                  {item.division}
                </span>
                <span className="text-xs font-semibold text-slate-400">
                  {item.id}
                </span>
              </div>
              <h2 className="mt-2 text-xl font-bold text-lcw-navy">
                {item.title}
              </h2>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                {item.location} &bull; {item.scope}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {item.summary}
              </p>
              {item.isLiveCms &&
                (item.galleryItems.length > 0 ||
                  item.videoItems.length > 0 ||
                  item.beforeAfterPairs.length > 0) && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      {item.galleryItems.length} photos &bull; {item.videoItems.length}{' '}
                      videos
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveProject(item)}
                      className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-lcw-blue"
                    >
                      View Photos &amp; Videos
                    </button>
                  </div>
                )}
            </div>
          </article>
        ))}
        </div>
      )}

      {/* Interactive Media Showcase Modal */}
      {activeProject && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-lcw-navy/80 p-4 backdrop-blur-sm"
          onClick={() => setActiveProject(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                  {activeProject.division} &bull; {activeProject.location}
                </p>
                <h3 className="mt-1 text-xl font-bold text-lcw-navy">
                  {activeProject.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveProject(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <p className="mt-4 text-sm text-slate-600">{activeProject.summary}</p>

            {activeProject.videoItems.length > 0 && (
              <div className="mt-6">
                <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                  Project Site Videos
                </h4>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {activeProject.videoItems.map((vid, idx) => (
                    <div
                      key={idx}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                    >
                      <video
                        src={vid.url}
                        poster={vid.thumbnailUrl}
                        controls
                        preload="metadata"
                        className="aspect-video w-full bg-lcw-navy"
                      />
                      <p className="p-2.5 text-xs font-semibold text-lcw-navy">
                        {vid.caption}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeProject.galleryItems.length > 0 && (
              <div className="mt-6">
                <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                  Site Photo Gallery
                </h4>
                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {activeProject.galleryItems.map((img, idx) => (
                    <div
                      key={idx}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                    >
                      <img
                        src={img.url}
                        alt={img.caption}
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <p className="p-2 text-xs font-medium text-slate-700">
                        {img.caption}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

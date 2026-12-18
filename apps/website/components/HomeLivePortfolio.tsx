'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { BusinessDivision } from '@lcw/shared';
import {
  getPublishedPortfolio,
  PublicPortfolioProject,
  resolveCmsMediaUrl,
} from '../lib/cms-api';
import { ResponsivePicture } from './ResponsivePicture';

interface HomeLivePortfolioProps {
  initialProjects: PublicPortfolioProject[];
  subheading?: string;
  heading?: string;
}

function mapCmsDivisionLabel(category: BusinessDivision): string {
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

export function HomeLivePortfolio({
  initialProjects,
  subheading,
  heading,
}: HomeLivePortfolioProps) {
  const [projects, setProjects] =
    useState<PublicPortfolioProject[]>(initialProjects);

  useEffect(() => {
    if (initialProjects && initialProjects.length > 0) {
      setProjects(initialProjects);
      return;
    }
    getPublishedPortfolio()
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          setProjects(rows);
        }
      })
      .catch(() => {});
  }, [initialProjects]);

  const homePortfolioCards = projects.slice(0, 6).map((p) => ({
    id: p.projectCode,
    title: p.title,
    division: mapCmsDivisionLabel(p.category),
    location: p.location,
    scope: p.featured ? 'Featured Real Project' : 'Completed LCW Project',
    summary: p.description,
    image:
      resolveCmsMediaUrl(p.coverImageUrl) ||
      resolveCmsMediaUrl(p.galleryItems?.[0]?.url) ||
      '/images/svc-passenger.jpg',
    videoUrl: resolveCmsMediaUrl(p.videoItems?.[0]?.url),
    galleryCount: p.galleryItems?.length || 0,
    videoCount: p.videoItems?.length || 0,
  }));

  if (homePortfolioCards.length === 0) {
    return null;
  }

  return (
    <section
      id="projects"
      className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            {subheading || 'Portfolio'}
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-lcw-navy sm:text-4xl">
            {heading || 'Engineering Projects That Matter'}
          </h2>
        </div>
        <Link
          href="/projects"
          className="text-sm font-bold text-lcw-blue hover:underline"
        >
          View All Projects &rarr;
        </Link>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        {homePortfolioCards.map((item) => (
          <article
            key={item.id}
            className="group overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-lcw-blue/60 hover:shadow-card"
          >
            <div className="grid sm:grid-cols-5">
              <div className="relative h-48 overflow-hidden bg-lcw-navy sm:col-span-2 sm:h-full">
                {item.videoUrl && !item.image.includes('svc-') ? (
                  <video
                    src={item.videoUrl}
                    poster={item.image}
                    controls
                    preload="metadata"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ResponsivePicture
                    src={item.image}
                    alt={item.title}
                    sizes="(max-width: 640px) 100vw, 240px"
                    loading="lazy"
                    width={1200}
                    height={896}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                <span className="absolute left-3 top-3 rounded-full bg-lcw-blue px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  Real Project
                </span>
              </div>
              <div className="flex flex-col justify-between p-6 sm:col-span-3">
                <div>
                  <span className="inline-block rounded-full bg-lcw-bg px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                    {item.division}
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-lcw-navy">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    {item.location} &bull; {item.scope}
                  </p>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    {item.summary}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between pt-2">
                  <Link
                    href={`/projects#${item.id}`}
                    className="text-xs font-bold uppercase tracking-wider text-lcw-blue hover:underline"
                  >
                    View Project &rarr;
                  </Link>
                  {(item.galleryCount > 0 || item.videoCount > 0) && (
                    <span className="text-[11px] font-semibold text-slate-600">
                      {item.galleryCount} photos &bull; {item.videoCount} videos
                    </span>
                  )}
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

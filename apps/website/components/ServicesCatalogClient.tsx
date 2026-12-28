'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ServiceAnchorId } from '../lib/services-navigation';
import { ServiceImageCarousel } from './ServiceImageCarousel';
import { featuredServiceSlugs, getServiceImages } from '../lib/service-media';

export interface ServiceCatalogCard {
  slug: string;
  title: string;
  summary: string;
  image: string;
  imageAlt: string;
  features: string[];
}

export interface ServiceCatalogGroup {
  id: ServiceAnchorId;
  title: string;
  shortTitle: string;
  tagline: string;
  primaryServices: ServiceCatalogCard[];
  extraServices: ServiceCatalogCard[];
}

interface ServicesCatalogClientProps {
  groups: ServiceCatalogGroup[];
}

const VALID_ANCHORS = new Set<ServiceAnchorId>([
  'elevators',
  'cctv',
  'electrical',
]);

export function ServicesCatalogClient({ groups }: ServicesCatalogClientProps) {
  const [selectedDivision, setSelectedDivision] = useState<'all' | ServiceAnchorId>('all');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    function syncHash() {
      const rawHash = window.location.hash.replace(/^#/, '') as ServiceAnchorId;
      if (VALID_ANCHORS.has(rawHash)) {
        setSelectedDivision(rawHash);
      }
    }
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const visibleGroups =
    selectedDivision === 'all'
      ? groups
      : groups.filter((group) => group.id === selectedDivision);

  function toggleExtra(groupId: string) {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      {/* Division Filter Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-lcw-white p-3 shadow-sm sm:p-4"
        role="tablist"
        aria-label="Filter services by engineering division"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={selectedDivision === 'all'}
            onClick={() => setSelectedDivision('all')}
            className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-bold transition-colors sm:text-sm ${
              selectedDivision === 'all'
                ? 'bg-lcw-navy text-lcw-white'
                : 'bg-lcw-bg text-lcw-navy hover:bg-slate-200/70'
            }`}
          >
            All Divisions ({groups.reduce((sum, g) => sum + g.primaryServices.length, 0)})
          </button>

          {groups.map((group) => {
            const active = selectedDivision === group.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDivision(group.id)}
                className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-bold transition-colors sm:text-sm ${
                  active
                    ? 'bg-lcw-blue text-lcw-white shadow-sm'
                    : 'bg-lcw-bg text-lcw-navy hover:bg-blue-50 hover:text-lcw-blue'
                }`}
              >
                {group.title} ({group.primaryServices.length})
              </button>
            );
          })}
        </div>

        <Link
          href="/quote"
          className="hidden text-xs font-bold text-lcw-blue hover:underline sm:inline-flex"
        >
          Need Site Assessment? Request a Quote &rarr;
        </Link>
      </div>

      {/* Category Sections */}
      <div className="mt-10 space-y-14">
        {visibleGroups.map((group) => {
          const isExpanded = Boolean(expandedGroups[group.id]);
          const cards = isExpanded
            ? [...group.primaryServices, ...group.extraServices]
            : group.primaryServices;

          return (
            <section
              key={group.id}
              id={group.id}
              className="scroll-mt-24"
              aria-labelledby={`heading-${group.id}`}
            >
              {/* Clean Division Header */}
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2
                    id={`heading-${group.id}`}
                    className="mt-1 text-2xl font-extrabold tracking-tight text-lcw-navy sm:text-3xl"
                  >
                    {group.title}
                  </h2>
                  <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
                    {group.tagline}
                  </p>
                </div>

                {group.extraServices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleExtra(group.id)}
                    className="min-h-[40px] rounded-full border border-slate-300 bg-lcw-white px-4 py-2 text-xs font-bold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
                  >
                    {isExpanded
                      ? 'Show Core Services Only'
                      : `View All ${group.primaryServices.length + group.extraServices.length} Services (+${group.extraServices.length})`}
                  </button>
                )}
              </div>

              {/* Service Cards Grid: 1 Image + Name + 2-3 Line Summary + 3 Features + Dual Buttons */}
              <div className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {cards.map((svc) => (
                  <article
                    key={svc.slug}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-lcw-blue/50 hover:shadow-card"
                  >
                    {(featuredServiceSlugs as readonly string[]).includes(svc.slug) &&
                      <ServiceImageCarousel images={getServiceImages(svc.slug, svc.image)} title={svc.title} className="aspect-video" />}

                    <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                      <div>
                        <h3 className="text-lg font-bold text-lcw-navy">
                          <Link
                            href={`/services/${svc.slug}`}
                            className="transition-colors hover:text-lcw-blue"
                          >
                            {svc.title}
                          </Link>
                        </h3>
                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                          {svc.summary}
                        </p>

                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-2.5 pt-2">
                        <Link
                          href={`/services/${svc.slug}`}
                          className="inline-flex min-h-[42px] items-center justify-center rounded-full border border-slate-300 bg-lcw-white px-3 py-2 text-center text-xs font-bold text-lcw-navy transition-colors hover:border-lcw-navy hover:bg-lcw-bg"
                        >
                          View Details
                        </Link>
                        <Link
                          href="/quote"
                          className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-lcw-blue px-3 py-2 text-center text-xs font-bold text-lcw-white transition-colors hover:bg-blue-700"
                        >
                          Request a Quote
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}


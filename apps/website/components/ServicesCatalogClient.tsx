'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ServiceAnchorId } from '../lib/services-navigation';
import { ResponsivePicture } from './ResponsivePicture';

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
        {visibleGroups.map((group, idx) => {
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
                  <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
                    Division 0{idx + 1}
                  </p>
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
                    <Link
                      href={`/services/${svc.slug}`}
                      className="relative block aspect-[16/10] w-full overflow-hidden bg-lcw-navy"
                    >
                      <ResponsivePicture
                        src={svc.image}
                        alt={svc.imageAlt}
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        loading="lazy"
                        width={1200}
                        height={896}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-lcw-navy/85 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-lcw-white backdrop-blur-sm">
                        {group.shortTitle}
                      </span>
                    </Link>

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

                        <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                          {svc.features.slice(0, 3).map((feature) => (
                            <li
                              key={feature}
                              className="flex items-start gap-2 text-xs leading-relaxed text-slate-700"
                            >
                              <svg
                                className="mt-0.5 h-4 w-4 shrink-0 text-lcw-blue"
                                viewBox="0 0 20 20"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path
                                  fillRule="evenodd"
                                  d="M16.704 5.29a1 1 0 010 1.42l-7.25 7.25a1 1 0 01-1.415 0L4.296 10.22a1 1 0 011.414-1.415l3.036 3.035 6.543-6.55a1 1 0 011.415 0z"
                                  clipRule="evenodd"
                                />
                              </svg>
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>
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


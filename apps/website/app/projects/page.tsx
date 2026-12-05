'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { PORTFOLIO_ITEMS } from '../../lib/services-data';

const DIVISION_FILTERS = [
  'All',
  'Lifts & Elevators',
  'CCTV & Security',
  'Electrical',
];

export default function ProjectsPage() {
  const [selectedDivision, setSelectedDivision] = useState('All');

  const filtered =
    selectedDivision === 'All'
      ? PORTFOLIO_ITEMS
      : PORTFOLIO_ITEMS.filter((item) =>
          item.division.includes(selectedDivision),
        );

  return (
    <div>
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Projects &amp; Portfolio
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Proven Execution Across Building &amp; Industrial Sites
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Representative installations combining elevator engineering,
            surveillance coverage, and electrical infrastructure.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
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

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {filtered.map((item) => (
            <article
              key={item.id}
              id={item.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm transition-shadow hover:shadow-card"
            >
              <div className="h-52 w-full overflow-hidden bg-lcw-navy">
                <img
                  src={item.image}
                  alt={item.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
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
              </div>
            </article>
          ))}
        </div>

        <div className="mt-12 rounded-xl bg-lcw-navy p-8 text-lcw-white sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold">
              Planning a New Lift, Security, or Electrical Project?
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Share your site scope and receive a tailored engineering proposal.
            </p>
          </div>
          <Link
            href="/quote"
            className="mt-4 inline-block rounded-lg bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white hover:opacity-90 sm:mt-0"
          >
            Get a Quote
          </Link>
        </div>
      </section>
    </div>
  );
}

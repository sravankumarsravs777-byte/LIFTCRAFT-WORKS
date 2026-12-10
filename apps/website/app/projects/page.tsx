import type { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { ProjectsGalleryClient } from '../../components/ProjectsGalleryClient';
import { getPublishedPortfolio } from '../../lib/cms-api';
import { LCW_CONTACT } from '../../lib/contact-config';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Projects & Engineering Portfolio | LIFTCRAFT WORKS',
  description:
    'Explore completed and representative Elevator, CCTV Security, and Electrical Infrastructure projects executed by LIFTCRAFT WORKS.',
  alternates: {
    canonical: `${LCW_CONTACT.website}/projects`,
  },
};

export default async function ProjectsPage() {
  const cmsProjects = await getPublishedPortfolio();

  return (
    <div>
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[{ label: 'Home', href: '/' }, { label: 'Projects & Portfolio' }]}
          />
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-lcw-blue">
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
        <ProjectsGalleryClient cmsProjects={cmsProjects} />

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

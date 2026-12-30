import type { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';
import { LCW_CONTACT } from '../../lib/contact-config';

export const metadata: Metadata = {
  title: "Building AMC Plans for Lifts, CCTV & Electrical | LiftCraft Works",
  description: "Explore annual maintenance plans for elevators, CCTV systems and electrical panels. Discuss preventive visits and contract coverage.",
  alternates: { canonical: `${LCW_CONTACT.website}/amc-services` },
  openGraph: { title: "Building AMC Plans for Lifts, CCTV & Electrical | LiftCraft Works", description: "Explore annual maintenance plans for elevators, CCTV systems and electrical panels. Discuss preventive visits and contract coverage.", url: `${LCW_CONTACT.website}/amc-services`, siteName: LCW_CONTACT.companyName },
};

const AMC_PLANS = [
  {
    name: 'Comprehensive AMC',
    division: 'Elevators & Critical Systems',
    badge: 'Full Spares + Preventive',
    features: [
      'Monthly / scheduled preventive visits with digital checklist verification',
      'Coverage for eligible wear-and-tear spares and genuine replacements',
      'Priority emergency breakdown attendance and rescue testing',
      'Before/after photo logs and CRM maintenance history reports',
    ],
  },
  {
    name: 'Semi-Comprehensive / Standard AMC',
    division: 'Lifts, CCTV & Electrical Panels',
    badge: 'Scheduled Maintenance + Breakdown',
    features: [
      'Scheduled preventive inspections, cleaning, lubrication & calibration',
      'Safety interlock, ARD battery, NVR health & earthing resistance checks',
      'Consumables included; major spare parts quoted transparently via LCW CRM',
      'Dedicated engineer dispatch tracked via mobile work reports',
    ],
  },
  {
    name: 'Integrated Building AMC',
    division: 'All 3 LCW Divisions Combined',
    badge: 'Single Contract Coverage',
    features: [
      'Unified annual coverage for Elevators, CCTV/Access Control & LT Panels',
      'Single contract billing cycle and consolidated monthly compliance report',
      'Reduced downtime through coordinated power + lift + security diagnostics',
      'Automated renewal alerts and preventive visit scheduling',
    ],
  },
];

export default function AmcServicesPage() {
  return (
    <div>
      <section className="lcw-subpage-hero bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Preventive Maintenance &amp; Lifecycle Care
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Annual Maintenance Contracts (AMC)
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-300">
            Proactive maintenance across Lifts &amp; Elevators, CCTV &amp; Security
            Networks, and Electrical Panels — executed by verified technicians with
            digital checklists and genuine spares.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-3">
          {AMC_PLANS.map((plan) => (
            <div
              key={plan.name}
              className="flex flex-col rounded-xl border border-slate-200 bg-lcw-white p-6 shadow-sm"
            >
              <span className="inline-block w-fit rounded-full bg-lcw-bg px-3 py-1 text-xs font-bold text-lcw-blue">
                {plan.badge}
              </span>
              <h2 className="mt-3 text-xl font-bold text-lcw-navy">{plan.name}</h2>
              <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                {plan.division}
              </p>
              <ul className="mt-4 flex-1 space-y-2.5 text-sm text-slate-600">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-lcw-blue" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
              <Link
                href="/quote"
                className="mt-6 block rounded-lg bg-lcw-blue py-2.5 text-center text-sm font-bold text-lcw-white hover:bg-blue-700"
              >
                Request AMC Proposal
              </Link>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-xl border border-slate-200 bg-lcw-bg p-6 text-sm text-lcw-navy">
          <p className="font-bold">Need immediate breakdown assistance or AMC inspection?</p>
          <p className="mt-1 text-slate-600">
            Call {LCW_CONTACT.phone} or WhatsApp {LCW_CONTACT.whatsappDisplay} ({LCW_CONTACT.amcNote}).
          </p>
        </div>
      </section>
    </div>
  );
}

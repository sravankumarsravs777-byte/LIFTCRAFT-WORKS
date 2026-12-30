import type { Metadata } from 'next';
import { LCW_CONTACT } from '../../lib/contact-config';
import Link from 'next/link';
import React from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { SERVICE_PAGES } from '../../lib/services-data';

export const metadata: Metadata = {
  title: "Elevator, CCTV & Electrical Solutions | LiftCraft Works",
  description: "Explore elevator types, camera systems, access control and electrical solutions for homes and commercial buildings in Telangana and Andhra Pradesh.",
  alternates: { canonical: `${LCW_CONTACT.website}/products` },
  openGraph: { title: "Elevator, CCTV & Electrical Solutions | LiftCraft Works", description: "Explore elevator types, camera systems, access control and electrical solutions for homes and commercial buildings in Telangana and Andhra Pradesh.", url: `${LCW_CONTACT.website}/products`, siteName: LCW_CONTACT.companyName },
};

const SOLUTION_GROUPS = [
  {
    division: 'Division 01 • Lifts & Elevators',
    title: 'Elevator Systems & Modernization Hardware',
    items: [
      {
        name: 'MRL Gearless Passenger Lifts',
        spec: '6–26 Passengers • VVVF Drive • ARD Rescue',
        detail:
          'Energy-efficient permanent-magnet gearless traction machines with SS 304 cabins and infrared light curtains.',
      },
      {
        name: 'Compact Villa & Home Elevators',
        spec: '4–6 Passengers • Low Pit • Single/3-Phase',
        detail:
          'Space-saving residential lifts with glass or custom wood-laminate finishes and whisper-quiet travel.',
      },
      {
        name: 'Hospital Bed & Goods Freight Lifts',
        spec: '15–26 Pax Stretcher / 500–5000 kg Freight',
        detail:
          'Deep cabins with micro-leveling (+/- 3 mm) and reinforced industrial freight platforms.',
      },
      {
        name: 'Controller & Drive Modernization Kits',
        spec: 'VVVF Controllers • Door Operators • COP/LOP',
        detail:
          'Upgrade aging relay-based lifts to microprocessor closed-loop drives without replacing the shaft.',
      },
    ],
  },
  {
    division: 'Division 02 • CCTV & Security Systems',
    title: 'Surveillance, Recording & Access Control',
    items: [
      {
        name: 'IP & HD Night-Vision Cameras',
        spec: '2MP / 4MP / 5MP / 4K • Dome, Bullet, PTZ',
        detail:
          'Perimeter, lobby, parking, and lift-cabin surveillance optics engineered for low-light clarity.',
      },
      {
        name: 'Enterprise NVR & DVR Storage',
        spec: '4 / 8 / 16 / 32 / 64 Channels • Surveillance HDD',
        detail:
          'Calculated multi-week video retention with PoE switch fabrics, UPS backup, and remote viewing.',
      },
      {
        name: 'Biometric & RFID Access Control',
        spec: 'Fingerprint / Card / Elevator Floor Access',
        detail:
          'Magnetic locks, door controllers, attendance terminals, and video intercoms integrated per building zone.',
      },
    ],
  },
  {
    division: 'Division 03 • Electrical Services',
    title: 'Power Distribution, Protection & Backup',
    items: [
      {
        name: 'LT Distribution & AMF Changeover Panels',
        spec: 'MCCB / ACB / Automatic Mains Failure',
        detail:
          'Custom-wired LT panels, elevator power risers, and automatic DG changeover assemblies.',
      },
      {
        name: 'Earthing Pits & Surge Protection',
        spec: 'Copper / Chemical Earthing • SPD Type 1+2',
        detail:
          'Dedicated low-resistance earth pits protecting microprocessor lift drives and IP security racks.',
      },
      {
        name: 'Commercial Wiring & Electrical AMC',
        spec: 'IS-Compliant Cabling • Preventive Audits',
        detail:
          'Structured power cabling, thermography inspections, load balancing, and breakdown troubleshooting.',
      },
    ],
  },
];

export default function ProductsPage() {
  return (
    <div>
      <section className="lcw-subpage-hero bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            {LCW_BRAND.COMPANY_NAME} Solutions Catalog
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Products &amp; Integrated Engineering Solutions
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-300">
            Specified, supplied, installed, and maintained by one accountable
            engineering team across Elevators, Security Systems, and Electrical
            Distribution.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl space-y-12 px-4 py-14 sm:px-6 lg:px-8">
        {SOLUTION_GROUPS.map((group) => (
          <div key={group.division}>
            <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
              {group.division}
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-lcw-navy">
              {group.title}
            </h2>
            <div className="mt-6 grid gap-6 md:grid-cols-2">
              {group.items.map((item) => (
                <div
                  key={item.name}
                  className="rounded-xl border border-slate-200 bg-lcw-white p-6 shadow-sm"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-lcw-blue">
                    {item.spec}
                  </p>
                  <h3 className="mt-1.5 text-lg font-bold text-lcw-navy">
                    {item.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ))}

        <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8">
          <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
            Complete Service Directory
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-lcw-navy">
            All Dedicated Engineering Service Pages
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {[
              { group: 'lifts' as const, heading: 'Lifts & Elevators' },
              { group: 'cctv' as const, heading: 'CCTV & Security Systems' },
              { group: 'electrical' as const, heading: 'Electrical Services' },
            ].map((col) => (
              <div key={col.group}>
                <h3 className="border-b border-slate-100 pb-2 text-sm font-bold text-lcw-navy">
                  {col.heading}
                </h3>
                <ul className="mt-3 space-y-2 text-xs font-semibold">
                  {SERVICE_PAGES.filter((s) => s.divisionGroup === col.group).map(
                    (svc) => (
                      <li key={svc.slug}>
                        <Link
                          href={`/services/${svc.slug}`}
                          className="text-slate-600 transition-colors hover:text-lcw-blue"
                        >
                          {svc.title} &rarr;
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-lcw-navy p-8 text-lcw-white sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold">Need a custom specification or BoQ?</h2>
            <p className="mt-1 text-sm text-slate-300">
              Share your floor count, camera points, or electrical load for an itemized quotation.
            </p>
          </div>
          <Link
            href="/quote"
            className="mt-4 inline-block rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white hover:bg-blue-700 sm:mt-0"
          >
            Request Proposal
          </Link>
        </div>
      </section>
    </div>
  );
}

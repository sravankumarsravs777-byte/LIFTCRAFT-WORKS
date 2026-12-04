import Link from 'next/link';
import React from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { BrandLogo } from './BrandLogo';
import { COMPANY_CONTACT, SERVICE_PAGES } from '../lib/services-data';

export function Footer() {
  return (
    <footer className="bg-lcw-navy text-lcw-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-8">
        <div>
          <BrandLogo variant="dark" />
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            {LCW_BRAND.COMPANY_NAME} delivers engineered Lifts &amp; Elevators,
            CCTV &amp; Security Systems, and Electrical Services with strict safety
            and lifecycle accountability.
          </p>
        </div>

        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-lcw-blue">
            Elevator Solutions
          </h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-300">
            {SERVICE_PAGES.slice(0, 6).map((svc) => (
              <li key={svc.slug}>
                <Link
                  href={`/services/${svc.slug}`}
                  className="transition-colors hover:text-lcw-blue"
                >
                  {svc.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-lcw-blue">
            Security, Electrical &amp; Company
          </h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-300">
            <li>
              <Link
                href="/services/cctv-security"
                className="hover:text-lcw-blue"
              >
                CCTV &amp; Security Systems
              </Link>
            </li>
            <li>
              <Link
                href="/services/electrical-services"
                className="hover:text-lcw-blue"
              >
                Electrical Services
              </Link>
            </li>
            <li>
              <Link href="/about" className="hover:text-lcw-blue">
                About Us
              </Link>
            </li>
            <li>
              <Link href="/projects" className="hover:text-lcw-blue">
                Projects / Portfolio
              </Link>
            </li>
            <li>
              <Link href="/quote" className="hover:text-lcw-blue">
                Get a Quote
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-lcw-blue">
            Contact Us
          </h3>
          <div className="mt-3 space-y-2 text-sm text-slate-300">
            <p>{COMPANY_CONTACT.address}</p>
            <p>
              Phone:{' '}
              <a
                href={`tel:${COMPANY_CONTACT.phone.replace(/\s+/g, '')}`}
                className="text-lcw-white hover:text-lcw-blue"
              >
                {COMPANY_CONTACT.phone}
              </a>
            </p>
            <p>
              Email:{' '}
              <a
                href={`mailto:${COMPANY_CONTACT.email}`}
                className="text-lcw-white hover:text-lcw-blue"
              >
                {COMPANY_CONTACT.email}
              </a>
            </p>
            <p className="text-xs text-slate-400">{COMPANY_CONTACT.hours}</p>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-700/70">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-slate-400 sm:flex-row sm:px-6 lg:px-8">
          <p>
            &copy; {new Date().getFullYear()} {LCW_BRAND.COMPANY_NAME} (
            {LCW_BRAND.SHORT_NAME}). All rights reserved.
          </p>
          <p>Lifts &amp; Elevators • CCTV &amp; Security • Electrical Services</p>
        </div>
      </div>
    </footer>
  );
}

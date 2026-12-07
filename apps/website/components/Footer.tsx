import Link from 'next/link';
import React from 'react';
import { LCW_CONTACT } from '../lib/contact-config';
import { SERVICE_PAGES } from '../lib/services-data';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  return (
    <footer className="bg-[#1A2C43] text-[#FFFFFF]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
        {/* Column 1 — Company */}
        <div>
          <BrandLogo variant="dark" />
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            {LCW_CONTACT.companyName} delivers integrated building engineering
            solutions with disciplined field safety, technical quality, and
            lifecycle support.
          </p>
          <ul className="mt-4 space-y-1.5 text-xs font-semibold text-slate-200">
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1E95D0]" />
              Lifts &amp; Elevators
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1E95D0]" />
              CCTV &amp; Security Systems
            </li>
            <li className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1E95D0]" />
              Electrical Services
            </li>
          </ul>
        </div>

        {/* Column 2 — Quick Navigation */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-[#1E95D0]">
            Quick Navigation
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
            <li>
              <Link href="/" className="transition-colors hover:text-[#1E95D0]">
                Home
              </Link>
            </li>
            <li>
              <Link
                href="/about"
                className="transition-colors hover:text-[#1E95D0]"
              >
                About Us
              </Link>
            </li>
            <li>
              <Link
                href="/products"
                className="transition-colors hover:text-[#1E95D0]"
              >
                Products &amp; Solutions
              </Link>
            </li>
            <li>
              <Link
                href="/amc-services"
                className="transition-colors hover:text-[#1E95D0]"
              >
                AMC Services
              </Link>
            </li>
            <li>
              <Link
                href="/projects"
                className="transition-colors hover:text-[#1E95D0]"
              >
                Projects
              </Link>
            </li>
            <li>
              <Link
                href="/#process"
                className="transition-colors hover:text-[#1E95D0]"
              >
                Our Process
              </Link>
            </li>
            <li>
              <Link
                href="/quote"
                className="transition-colors hover:text-[#1E95D0]"
              >
                Get a Quote
              </Link>
            </li>
            <li>
              <Link
                href="/contact"
                className="transition-colors hover:text-[#1E95D0]"
              >
                Contact Us
              </Link>
            </li>
          </ul>
        </div>

        {/* Column 3 — Our Services */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-[#1E95D0]">
            Our Services
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
            {SERVICE_PAGES.map((svc) => (
              <li key={svc.slug}>
                <Link
                  href={`/services/${svc.slug}`}
                  className="transition-colors hover:text-[#1E95D0]"
                >
                  {svc.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Column 4 — Contact Details */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-[#1E95D0]">
            Contact Details
          </h3>
          <div className="mt-4 space-y-2.5 text-sm text-slate-300">
            <p className="font-bold text-[#FFFFFF]">
              {LCW_CONTACT.companyName}
            </p>
            <p>{LCW_CONTACT.address}</p>
            <p>
              Phone:{' '}
              <a
                href={LCW_CONTACT.phoneHref}
                className="font-semibold text-[#FFFFFF] transition-colors hover:text-[#1E95D0]"
              >
                {LCW_CONTACT.phone}
              </a>
            </p>
            <p>
              WhatsApp:{' '}
              <a
                href={LCW_CONTACT.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#FFFFFF] transition-colors hover:text-[#1E95D0]"
              >
                {LCW_CONTACT.whatsappDisplay}
              </a>
            </p>
            <p>
              Email:{' '}
              <a
                href={LCW_CONTACT.emailHref}
                className="font-semibold text-[#FFFFFF] transition-colors hover:text-[#1E95D0]"
              >
                {LCW_CONTACT.email}
              </a>
            </p>
            <p>
              Website:{' '}
              <a
                href={LCW_CONTACT.website}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#FFFFFF] transition-colors hover:text-[#1E95D0]"
              >
                {LCW_CONTACT.websiteHost}
              </a>
            </p>
            <div className="border-t border-white/10 pt-2.5 text-xs leading-relaxed text-slate-300">
              <p className="font-semibold text-[#FFFFFF]">Business Hours</p>
              <p className="mt-0.5">{LCW_CONTACT.hours}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 bg-[#132133]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-slate-300 sm:flex-row sm:px-6 lg:px-8">
          <p>
            &copy; {new Date().getFullYear()} {LCW_CONTACT.companyName} (
            {LCW_CONTACT.shortName}). All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/privacy-policy"
              className="transition-colors hover:text-[#1E95D0]"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms-and-conditions"
              className="transition-colors hover:text-[#1E95D0]"
            >
              Terms &amp; Conditions
            </Link>
            <span>Lifts &amp; Elevators • CCTV &amp; Security • Electrical</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

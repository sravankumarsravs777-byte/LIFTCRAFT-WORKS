'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { SERVICE_PAGES } from '../lib/services-data';
import { BrandLogo } from './BrandLogo';

const LIFT_NAV = SERVICE_PAGES.filter((s) => s.divisionGroup === 'lifts');
const CCTV_NAV = SERVICE_PAGES.filter(
  (s) => s.divisionGroup === 'cctv' && s.slug !== 'cctv-security',
);
const ELECTRICAL_NAV = SERVICE_PAGES.filter(
  (s) => s.divisionGroup === 'electrical' && s.slug !== 'electrical-services',
);

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const megaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setServicesOpen(false);
        setMobileOpen(false);
      }
    }
    function onOutside(e: MouseEvent) {
      if (megaRef.current && !megaRef.current.contains(e.target as Node)) {
        setServicesOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onOutside);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setServicesOpen(false);
  }, [pathname]);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const navLinkClass = (active: boolean) =>
    `text-sm font-semibold transition-colors whitespace-nowrap ${
      active ? 'text-lcw-blue' : 'text-lcw-navy hover:text-lcw-blue'
    }`;

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-lcw-white/95 shadow-sm backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-lcw-content items-center justify-between gap-3 px-page-xs py-3 mobile:px-page-mobile tablet:px-page-tablet desktop:px-page-desktop wide:px-page-wide">
        {/* Left: Brand Logo */}
        <Link
          href="/"
          className="shrink-0 focus:outline-none"
          onClick={() => {
            setMobileOpen(false);
            setServicesOpen(false);
          }}
        >
          <BrandLogo variant="light" />
        </Link>

        {/* Center: Primary Navigation + 3-Column Mega Menu */}
        <nav
          className="hidden items-center gap-5 lg:flex"
          aria-label="Primary Navigation"
        >
          <Link href="/" className={navLinkClass(isActive('/'))}>
            Home
          </Link>
          <Link
            href="/about"
            className={navLinkClass(
              isActive('/about') || isActive('/about-us'),
            )}
          >
            About Us
          </Link>

          <div
            ref={megaRef}
            className="relative"
            onMouseEnter={() => setServicesOpen(true)}
            onMouseLeave={() => setServicesOpen(false)}
          >
            <button
              type="button"
              onClick={() => setServicesOpen((v) => !v)}
              aria-expanded={servicesOpen}
              aria-haspopup="true"
              className={`inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold transition-colors ${
                pathname.startsWith('/services')
                  ? 'text-lcw-blue'
                  : 'text-lcw-navy hover:text-lcw-blue'
              }`}
            >
              <span>Services</span>
              <svg
                className={`h-3.5 w-3.5 transition-transform ${
                  servicesOpen ? 'rotate-180' : ''
                }`}
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            {servicesOpen && (
              <div className="fixed inset-x-0 top-[62px] z-50 mx-auto max-w-6xl px-4 pt-2">
                <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-2xl">
                  <div className="grid gap-6 md:grid-cols-3">
                    {/* Lifts */}
                    <div>
                      <p className="border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-lcw-blue">
                        Lifts &amp; Elevators
                      </p>
                      <ul className="mt-2.5 space-y-1">
                        {LIFT_NAV.map((svc) => (
                          <li key={svc.slug}>
                            <Link
                              href={`/services/${svc.slug}`}
                              onClick={() => setServicesOpen(false)}
                              className={`block rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                pathname === `/services/${svc.slug}`
                                  ? 'bg-lcw-bg text-lcw-blue'
                                  : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                              }`}
                            >
                              {svc.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* CCTV */}
                    <div>
                      <Link
                        href="/services/cctv-security"
                        onClick={() => setServicesOpen(false)}
                        className="block border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-lcw-blue hover:underline"
                      >
                        CCTV &amp; Security Systems
                      </Link>
                      <ul className="mt-2.5 space-y-1">
                        {CCTV_NAV.map((svc) => (
                          <li key={svc.slug}>
                            <Link
                              href={`/services/${svc.slug}`}
                              onClick={() => setServicesOpen(false)}
                              className={`block rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                pathname === `/services/${svc.slug}`
                                  ? 'bg-lcw-bg text-lcw-blue'
                                  : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                              }`}
                            >
                              {svc.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Electrical */}
                    <div>
                      <Link
                        href="/services/electrical-services"
                        onClick={() => setServicesOpen(false)}
                        className="block border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-lcw-blue hover:underline"
                      >
                        Electrical Services
                      </Link>
                      <ul className="mt-2.5 space-y-1">
                        {ELECTRICAL_NAV.map((svc) => (
                          <li key={svc.slug}>
                            <Link
                              href={`/services/${svc.slug}`}
                              onClick={() => setServicesOpen(false)}
                              className={`block rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                pathname === `/services/${svc.slug}`
                                  ? 'bg-lcw-bg text-lcw-blue'
                                  : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                              }`}
                            >
                              {svc.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    <span className="font-medium text-slate-500">
                      Integrated engineering under one accountable partner in Hyderabad &amp; Telangana.
                    </span>
                    <Link
                      href="/products"
                      onClick={() => setServicesOpen(false)}
                      className="font-bold text-lcw-blue hover:underline"
                    >
                      View All Solutions &rarr;
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>

          <Link href="/projects" className={navLinkClass(isActive('/projects'))}>
            Projects
          </Link>
          <Link
            href="/testimonials"
            className={navLinkClass(isActive('/testimonials'))}
          >
            Testimonials
          </Link>
          <Link
            href="/amc-services"
            className={navLinkClass(isActive('/amc-services'))}
          >
            AMC
          </Link>
          <Link href="/blog" className={navLinkClass(isActive('/blog'))}>
            Blog
          </Link>
          <Link href="/contact" className={navLinkClass(isActive('/contact'))}>
            Contact
          </Link>
        </nav>

        {/* Right: Dual CTA Buttons */}
        <div className="hidden items-center gap-2.5 lg:flex">
          <Link
            href="/contact"
            className="rounded-full border border-slate-300 bg-lcw-white px-4 py-2 text-sm font-semibold text-lcw-navy transition-colors hover:border-lcw-navy hover:bg-lcw-bg"
          >
            Contact Us
          </Link>
          <Link
            href="/quote"
            className="rounded-full bg-lcw-blue px-5 py-2 text-sm font-semibold text-lcw-white shadow-sm transition-all hover:bg-blue-700"
          >
            Get a Quote
          </Link>
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-200 bg-lcw-white px-3 py-2 text-sm font-semibold text-lcw-navy transition-colors hover:bg-lcw-bg lg:hidden"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          aria-controls="lcw-mobile-navigation"
        >
          {mobileOpen ? 'Close' : 'Menu'}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          id="lcw-mobile-navigation"
          className="max-h-[82dvh] overflow-y-auto border-t border-slate-200 bg-lcw-white px-page-xs py-4 shadow-md mobile:px-page-mobile lg:hidden"
        >
          <div className="flex flex-col gap-1.5">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Home
            </Link>
            <Link
              href="/about"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/about') || isActive('/about-us')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              About Us
            </Link>

            <div className="my-1 space-y-3 border-y border-slate-100 py-3">
              {[
                { label: 'Lifts & Elevators', items: LIFT_NAV },
                { label: 'CCTV & Security', items: CCTV_NAV },
                { label: 'Electrical Services', items: ELECTRICAL_NAV },
              ].map((group) => (
                <div key={group.label}>
                  <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
                    {group.items.map((svc) => (
                      <Link
                        key={svc.slug}
                        href={`/services/${svc.slug}`}
                        onClick={() => setMobileOpen(false)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                          pathname === `/services/${svc.slug}`
                            ? 'bg-lcw-bg font-bold text-lcw-blue'
                            : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                        }`}
                      >
                        {svc.title}
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <Link
              href="/products"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/products')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Products &amp; Solutions
            </Link>
            <Link
              href="/projects"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/projects')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Projects
            </Link>
            <Link
              href="/testimonials"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/testimonials')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Testimonials
            </Link>
            <Link
              href="/amc-services"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/amc-services')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              AMC Services
            </Link>
            <Link
              href="/blog"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/blog')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Engineering Blog
            </Link>
            <Link
              href="/contact"
              onClick={() => setMobileOpen(false)}
              className={`rounded-lg px-3 py-2.5 text-sm font-semibold ${
                isActive('/contact')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Contact
            </Link>
            <div className="mt-3 grid grid-cols-1 gap-2.5 mobile:grid-cols-2">
              <Link
                href="/contact"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center justify-center rounded-full border border-slate-300 px-4 py-2.5 text-center text-sm font-semibold text-lcw-navy"
              >
                Contact Us
              </Link>
              <Link
                href="/quote"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-11 items-center justify-center rounded-full bg-lcw-blue px-4 py-2.5 text-center text-sm font-semibold text-lcw-white"
              >
                Get a Quote
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

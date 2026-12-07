'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useState } from 'react';
import { BrandLogo } from './BrandLogo';
import { SERVICE_PAGES } from '../lib/services-data';

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const navLinkClass = (active: boolean) =>
    `text-sm font-semibold transition-colors whitespace-nowrap ${
      active ? 'text-lcw-blue' : 'text-lcw-navy hover:text-lcw-blue'
    }`;

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-lcw-white/95 shadow-sm backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        {/* Left: Brand Logo */}
        <Link
          href="/"
          className="shrink-0 focus:outline-none"
          onClick={() => setMobileOpen(false)}
        >
          <BrandLogo variant="light" />
        </Link>

        {/* Centre: Horizontal Primary Navigation */}
        <nav
          className="hidden items-center gap-5 lg:flex"
          aria-label="Primary"
        >
          <Link href="/" className={navLinkClass(isActive('/'))}>
            Home
          </Link>
          <Link href="/about" className={navLinkClass(isActive('/about'))}>
            About Us
          </Link>

          <div
            className="relative"
            onMouseEnter={() => setServicesOpen(true)}
            onMouseLeave={() => setServicesOpen(false)}
          >
            <button
              type="button"
              onClick={() => setServicesOpen((v) => !v)}
              className={`inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold transition-colors ${
                pathname.startsWith('/services')
                  ? 'text-lcw-blue'
                  : 'text-lcw-navy hover:text-lcw-blue'
              }`}
              aria-expanded={servicesOpen}
            >
              Services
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
              <div className="absolute left-0 top-full pt-2">
                <div className="w-72 rounded-xl border border-slate-200 bg-lcw-white p-2 shadow-card">
                  {SERVICE_PAGES.map((svc) => (
                    <Link
                      key={svc.slug}
                      href={`/services/${svc.slug}`}
                      onClick={() => setServicesOpen(false)}
                      className={`block rounded-lg px-3 py-2 text-sm transition-colors ${
                        pathname === `/services/${svc.slug}`
                          ? 'bg-lcw-bg font-semibold text-lcw-blue'
                          : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                      }`}
                    >
                      <span className="block font-semibold">{svc.title}</span>
                      <span className="block text-xs text-slate-500">
                        {svc.divisionLabel}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          <Link href="/products" className={navLinkClass(isActive('/products'))}>
            Solutions
          </Link>
          <Link href="/amc-services" className={navLinkClass(isActive('/amc-services'))}>
            AMC
          </Link>
          <Link href="/projects" className={navLinkClass(isActive('/projects'))}>
            Projects
          </Link>
          <Link href="/#process" className={navLinkClass(false)}>
            Process
          </Link>
          <Link href="/contact" className={navLinkClass(isActive('/contact'))}>
            Contact
          </Link>
        </nav>

        {/* Right: Dual CTA Buttons matching screenshot pill aesthetic */}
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
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-lcw-white px-3 py-2 text-sm font-semibold text-lcw-navy transition-colors hover:bg-lcw-bg lg:hidden"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? 'Close' : 'Menu'}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-lcw-white px-4 py-4 shadow-md lg:hidden">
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
                isActive('/about')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              About Us
            </Link>
            <div className="my-1 border-y border-slate-100 py-2">
              <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                Services
              </p>
              <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2">
                {SERVICE_PAGES.map((svc) => (
                  <Link
                    key={svc.slug}
                    href={`/services/${svc.slug}`}
                    onClick={() => setMobileOpen(false)}
                    className={`rounded-lg px-3 py-2 text-sm ${
                      pathname === `/services/${svc.slug}`
                        ? 'bg-lcw-bg font-semibold text-lcw-blue'
                        : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                    }`}
                  >
                    {svc.title}
                  </Link>
                ))}
              </div>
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
              href="/#process"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
            >
              Our Process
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
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Link
                href="/contact"
                onClick={() => setMobileOpen(false)}
                className="rounded-full border border-slate-300 px-4 py-2.5 text-center text-sm font-semibold text-lcw-navy"
              >
                Contact Us
              </Link>
              <Link
                href="/quote"
                onClick={() => setMobileOpen(false)}
                className="rounded-full bg-lcw-blue px-4 py-2.5 text-center text-sm font-semibold text-lcw-white"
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

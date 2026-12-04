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

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-lcw-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="focus:outline-none" onClick={() => setMobileOpen(false)}>
          <BrandLogo variant="light" />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary">
          <Link
            href="/"
            className={`text-sm font-semibold transition-colors ${
              isActive('/') ? 'text-lcw-blue' : 'text-lcw-navy hover:text-lcw-blue'
            }`}
          >
            Home
          </Link>
          <Link
            href="/about"
            className={`text-sm font-semibold transition-colors ${
              isActive('/about') ? 'text-lcw-blue' : 'text-lcw-navy hover:text-lcw-blue'
            }`}
          >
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
              className={`inline-flex items-center gap-1 text-sm font-semibold transition-colors ${
                pathname.startsWith('/services')
                  ? 'text-lcw-blue'
                  : 'text-lcw-navy hover:text-lcw-blue'
              }`}
              aria-expanded={servicesOpen}
            >
              Services
              <span className="text-xs">&#9662;</span>
            </button>
            {servicesOpen && (
              <div className="absolute left-0 top-full w-64 rounded-lg border border-slate-200 bg-lcw-white p-2 shadow-lg">
                {SERVICE_PAGES.map((svc) => (
                  <Link
                    key={svc.slug}
                    href={`/services/${svc.slug}`}
                    onClick={() => setServicesOpen(false)}
                    className={`block rounded-md px-3 py-2 text-sm transition-colors ${
                      pathname === `/services/${svc.slug}`
                        ? 'bg-lcw-bg font-semibold text-lcw-blue'
                        : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                    }`}
                  >
                    <span className="block font-medium">{svc.title}</span>
                    <span className="block text-xs text-slate-500">
                      {svc.divisionLabel}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link
            href="/projects"
            className={`text-sm font-semibold transition-colors ${
              isActive('/projects')
                ? 'text-lcw-blue'
                : 'text-lcw-navy hover:text-lcw-blue'
            }`}
          >
            Projects
          </Link>
          <Link
            href="/contact"
            className={`text-sm font-semibold transition-colors ${
              isActive('/contact')
                ? 'text-lcw-blue'
                : 'text-lcw-navy hover:text-lcw-blue'
            }`}
          >
            Contact Us
          </Link>
          <Link
            href="/quote"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-semibold text-lcw-white transition-opacity hover:opacity-90"
          >
            Get a Quote
          </Link>
        </nav>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold text-lcw-navy md:hidden"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? 'Close' : 'Menu'}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-lcw-white px-4 py-4 md:hidden">
          <div className="flex flex-col gap-2">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
            >
              Home
            </Link>
            <Link
              href="/about"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
            >
              About Us
            </Link>
            <div className="mt-1 border-t border-slate-100 pt-2">
              <p className="px-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                Services
              </p>
              {SERVICE_PAGES.map((svc) => (
                <Link
                  key={svc.slug}
                  href={`/services/${svc.slug}`}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-md px-3 py-1.5 text-sm text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue"
                >
                  {svc.title}
                </Link>
              ))}
            </div>
            <Link
              href="/projects"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
            >
              Projects / Portfolio
            </Link>
            <Link
              href="/contact"
              onClick={() => setMobileOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-semibold text-lcw-navy hover:bg-lcw-bg"
            >
              Contact Us
            </Link>
            <Link
              href="/quote"
              onClick={() => setMobileOpen(false)}
              className="mt-2 rounded-lg bg-lcw-blue px-4 py-2.5 text-center text-sm font-semibold text-lcw-white"
            >
              Get a Quote
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SERVICE_PAGES } from '../lib/services-data';
import { BrandLogo } from './BrandLogo';
import { useMobileNav } from './MobileNavContext';

const LIFT_NAV = SERVICE_PAGES.filter((s) => s.divisionGroup === 'lifts');
const CCTV_NAV = SERVICE_PAGES.filter(
  (s) => s.divisionGroup === 'cctv' && s.slug !== 'cctv-security',
);
const ELECTRICAL_NAV = SERVICE_PAGES.filter(
  (s) => s.divisionGroup === 'electrical' && s.slug !== 'electrical-services',
);

const MOBILE_SERVICE_GROUPS = [
  { key: 'lifts', label: 'Lifts & Elevators', items: LIFT_NAV },
  { key: 'cctv', label: 'CCTV & Security', items: CCTV_NAV },
  { key: 'electrical', label: 'Electrical Services', items: ELECTRICAL_NAV },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const { mobileMenuOpen: mobileOpen, setMobileMenuOpen: setMobileOpen } =
    useMobileNav();
  const [servicesOpen, setServicesOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [mounted, setMounted] = useState(false);
  const megaRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasMobileOpenRef = useRef(false);

  const closeMobileDrawer = useCallback(
    (restoreFocus = false) => {
      setMobileOpen(false);
      setOpenGroups({});
      if (restoreFocus) {
        requestAnimationFrame(() => {
          menuTriggerRef.current?.focus();
        });
      }
    },
    [setMobileOpen],
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mobileOpen && !wasMobileOpenRef.current) {
      requestAnimationFrame(() => {
        closeButtonRef.current?.focus();
      });
    }
    wasMobileOpenRef.current = mobileOpen;
  }, [mobileOpen]);

  useEffect(() => {
    setMobileOpen(false);
    setServicesOpen(false);
    setOpenGroups({});
  }, [pathname, setMobileOpen]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setServicesOpen(false);
        if (mobileOpen) {
          closeMobileDrawer(true);
        }
      }
    }
    function onOutside(e: MouseEvent) {
      if (megaRef.current && !megaRef.current.contains(e.target as Node)) {
        setServicesOpen(false);
      }
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    function onMediaChange(e: MediaQueryListEvent) {
      if (e.matches) {
        setMobileOpen(false);
        setOpenGroups({});
      }
    }

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onOutside);
    mq.addEventListener('change', onMediaChange);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onOutside);
      mq.removeEventListener('change', onMediaChange);
    };
  }, [mobileOpen, closeMobileDrawer, setMobileOpen]);

  function toggleServiceGroup(key: string) {
    setOpenGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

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
          ref={menuTriggerRef}
          type="button"
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-200 bg-lcw-white px-3.5 py-2 text-sm font-semibold text-lcw-navy transition-colors hover:bg-lcw-bg focus:outline-none focus:ring-2 focus:ring-lcw-blue lg:hidden"
          onClick={() => (mobileOpen ? closeMobileDrawer(true) : setMobileOpen(true))}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          aria-controls="lcw-mobile-navigation"
        >
          {mobileOpen ? 'Close' : 'Menu'}
        </button>
      </div>

      {/* Full-Height Mobile Drawer (portaled to body to avoid backdrop-blur fixed containment) */}
      {mounted &&
        mobileOpen &&
        createPortal(
          <div
            id="lcw-mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col bg-lcw-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:hidden"
          >
            {/* Fixed Top Drawer Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-lcw-white px-4 py-3 sm:px-6">
              <Link
                href="/"
                className="shrink-0 focus:outline-none focus:ring-2 focus:ring-lcw-blue"
                onClick={() => closeMobileDrawer(false)}
              >
                <BrandLogo variant="light" />
              </Link>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => closeMobileDrawer(true)}
                aria-label="Close navigation menu"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-200 bg-lcw-white px-3.5 py-2 text-sm font-semibold text-lcw-navy transition-colors hover:bg-lcw-bg focus:outline-none focus:ring-2 focus:ring-lcw-blue"
              >
                Close
              </button>
            </div>

            {/* Scrollable Navigation Content */}
            <nav
              aria-label="Mobile Navigation"
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6"
            >
              <div className="mx-auto flex max-w-2xl flex-col gap-1.5 pb-6">
                <Link
                  href="/"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  Home
                </Link>
                <Link
                  href="/about"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/about') || isActive('/about-us')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  About Us
                </Link>

                {/* Collapsible Services Accordion */}
                <div className="my-2 space-y-2 rounded-xl border border-slate-200 bg-lcw-bg/60 p-2.5">
                  <p className="px-2 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Services
                  </p>
                  {MOBILE_SERVICE_GROUPS.map((group) => {
                    const isExpanded = Boolean(openGroups[group.key]);
                    const buttonId = `mobile-service-trigger-${group.key}`;
                    const panelId = `mobile-service-panel-${group.key}`;
                    return (
                      <div
                        key={group.key}
                        className="rounded-lg border border-slate-200/80 bg-lcw-white"
                      >
                        <button
                          id={buttonId}
                          type="button"
                          onClick={() => toggleServiceGroup(group.key)}
                          aria-expanded={isExpanded}
                          aria-controls={panelId}
                          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-bold text-lcw-navy transition-colors hover:bg-lcw-bg focus:outline-none focus:ring-2 focus:ring-lcw-blue"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate">{group.label}</span>
                            <span className="rounded-full bg-lcw-bg px-2 py-0.5 text-[11px] font-semibold text-lcw-blue">
                              {group.items.length}
                            </span>
                          </span>
                          <svg
                            className={`h-4 w-4 shrink-0 text-lcw-blue transition-transform duration-200 ${
                              isExpanded ? 'rotate-180' : ''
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

                        <div
                          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                            isExpanded
                              ? 'grid-rows-[1fr] opacity-100'
                              : 'pointer-events-none grid-rows-[0fr] opacity-0'
                          }`}
                        >
                          <div
                            id={panelId}
                            role="region"
                            aria-labelledby={buttonId}
                            aria-hidden={!isExpanded}
                            className="overflow-hidden"
                          >
                            <div className="grid grid-cols-1 gap-1 border-t border-slate-100 px-2 py-2 sm:grid-cols-2">
                              {group.items.map((svc) => (
                                <Link
                                  key={svc.slug}
                                  href={`/services/${svc.slug}`}
                                  tabIndex={isExpanded ? 0 : -1}
                                  onClick={() => closeMobileDrawer(false)}
                                  className={`flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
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
                        </div>
                      </div>
                    );
                  })}
                </div>

                <Link
                  href="/products"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/products')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  Products &amp; Solutions
                </Link>
                <Link
                  href="/projects"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/projects')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  Projects
                </Link>
                <Link
                  href="/testimonials"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/testimonials')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  Testimonials
                </Link>
                <Link
                  href="/amc-services"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/amc-services')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  AMC Services
                </Link>
                <Link
                  href="/blog"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/blog')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  Engineering Blog
                </Link>
                <Link
                  href="/contact"
                  onClick={() => closeMobileDrawer(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-semibold transition-colors ${
                    isActive('/contact')
                      ? 'bg-lcw-bg text-lcw-blue'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  Contact
                </Link>

                <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-4 mobile:grid-cols-2">
                  <Link
                    href="/contact"
                    onClick={() => closeMobileDrawer(false)}
                    className="flex min-h-11 items-center justify-center rounded-full border border-slate-300 bg-lcw-white px-4 py-2.5 text-center text-sm font-semibold text-lcw-navy transition-colors hover:bg-lcw-bg"
                  >
                    Contact Us
                  </Link>
                  <Link
                    href="/quote"
                    onClick={() => closeMobileDrawer(false)}
                    className="flex min-h-11 items-center justify-center rounded-full bg-lcw-blue px-4 py-2.5 text-center text-sm font-semibold text-lcw-white shadow-sm transition-colors hover:bg-blue-700"
                  >
                    Get a Quote
                  </Link>
                </div>
              </div>
            </nav>
          </div>,
          document.body,
        )}
    </header>
  );
}

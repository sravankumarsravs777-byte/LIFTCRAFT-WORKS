'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getGroupedServices,
  ServiceAnchorId,
} from '../lib/services-navigation';
import { BrandLogo } from './BrandLogo';

const SERVICE_GROUPS = getGroupedServices();
const HOVER_CLOSE_DELAY_MS = 180;

function CategoryIcon({ id }: { id: ServiceAnchorId }) {
  switch (id) {
    case 'elevators':
      return (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M12 3v18M8 10l2-2 2 2M14 14l2 2 2-2" />
        </svg>
      );
    case 'cctv':
      return (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M2 10l12-5 5 5-12 5-5-5z" />
          <path d="M14 15v4h5" />
          <circle cx="19" cy="19" r="1.5" />
        </svg>
      );
    case 'electrical':
    default:
      return (
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>
      );
  }
}

export function Navbar({ cinematic = false }: { cinematic?: boolean } = {}) {
  const pathname = usePathname();
  if (!cinematic && pathname === '/') return null;
  return <NavbarContent cinematic={cinematic} />;
}

function NavbarContent({ cinematic }: { cinematic: boolean }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [openMobileCategory, setOpenMobileCategory] =
    useState<ServiceAnchorId | null>(null);

  const megaZoneRef = useRef<HTMLDivElement>(null);
  const servicesButtonRef = useRef<HTMLButtonElement>(null);
  const mobileToggleRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedByHoverAtRef = useRef<number>(0);
  const servicesOpenRef = useRef<boolean>(false);
  const wasMobileOpenRef = useRef(false);

  const cancelCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const applyServicesOpen = useCallback((next: boolean) => {
    servicesOpenRef.current = next;
    setServicesOpen(next);
  }, []);

  const openServicesMenu = useCallback(
    (viaHover = false) => {
      cancelCloseTimer();
      if (!servicesOpenRef.current && viaHover) {
        openedByHoverAtRef.current = Date.now();
      }
      applyServicesOpen(true);
    },
    [cancelCloseTimer, applyServicesOpen],
  );

  const scheduleCloseServicesMenu = useCallback(() => {
    cancelCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      openedByHoverAtRef.current = 0;
      applyServicesOpen(false);
      closeTimerRef.current = null;
    }, HOVER_CLOSE_DELAY_MS);
  }, [cancelCloseTimer, applyServicesOpen]);

  const closeServicesMenuImmediately = useCallback(
    (restoreTriggerFocus = false) => {
      cancelCloseTimer();
      openedByHoverAtRef.current = 0;
      applyServicesOpen(false);
      if (restoreTriggerFocus) {
        servicesButtonRef.current?.focus();
      }
    },
    [cancelCloseTimer, applyServicesOpen],
  );

  // Close menus on route navigation
  useEffect(() => {
    cancelCloseTimer();
    openedByHoverAtRef.current = 0;
    applyServicesOpen(false);
    setMobileOpen(false);
  }, [pathname, cancelCloseTimer, applyServicesOpen]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (servicesOpenRef.current) {
          closeServicesMenuImmediately(true);
        }
        if (mobileOpen) {
          setMobileOpen(false);
        }
      }
    }
    function onOutsidePointerDown(e: MouseEvent | TouchEvent) {
      if (
        megaZoneRef.current &&
        !megaZoneRef.current.contains(e.target as Node)
      ) {
        cancelCloseTimer();
        openedByHoverAtRef.current = 0;
        applyServicesOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onOutsidePointerDown);
    document.addEventListener('touchstart', onOutsidePointerDown, {
      passive: true,
    });
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onOutsidePointerDown);
      document.removeEventListener('touchstart', onOutsidePointerDown);
      cancelCloseTimer();
    };
  }, [mobileOpen, cancelCloseTimer, applyServicesOpen, closeServicesMenuImmediately]);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
      wasMobileOpenRef.current = true;
    } else {
      document.body.style.overflow = '';
      if (wasMobileOpenRef.current) {
        wasMobileOpenRef.current = false;
        mobileToggleRef.current?.focus();
      }
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const navLinkClass = (active: boolean) =>
    `inline-flex min-h-[40px] items-center rounded-lg px-2 text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue ${
      cinematic ? (active ? 'text-white underline underline-offset-[6px] decoration-blue-300' : 'text-white hover:text-blue-200') : active ? 'text-lcw-blue' : 'text-lcw-navy hover:text-lcw-blue'
    }`;

  function handleServicesTriggerKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
  ) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      openServicesMenu();
      requestAnimationFrame(() => {
        const firstLink = megaZoneRef.current?.querySelector<HTMLElement>(
          '[data-mega-menu-panel] a',
        );
        firstLink?.focus();
      });
    }
  }

  function handleMegaZoneBlur(e: React.FocusEvent<HTMLDivElement>) {
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && megaZoneRef.current?.contains(nextTarget)) {
      return;
    }
    cancelCloseTimer();
    openedByHoverAtRef.current = 0;
    applyServicesOpen(false);
  }

  return (
    <header className={cinematic ? "relative z-50 rounded-t-[28px] bg-transparent" : "sticky top-0 z-50 border-b border-slate-200/80 bg-lcw-white/95 shadow-sm backdrop-blur-md"}>
      {/* Shared interaction wrapper keeps header bar and mega menu in one seamless boundary */}
      <div
        ref={megaZoneRef}
        className="relative"
        onBlur={handleMegaZoneBlur}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          {/* Left: Brand Logo */}
          <Link
            href="/"
            className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue"
            onClick={() => {
              setMobileOpen(false);
              closeServicesMenuImmediately(false);
            }}
          >
            <BrandLogo variant="light" />
          </Link>

          {/* Center: Primary Navigation */}
          <nav
            className={cinematic ? "hidden flex-1 items-center justify-center gap-5 lg:flex xl:gap-8" : "hidden items-center gap-1 lg:flex xl:gap-3"}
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
              {cinematic ? 'About' : 'About Us'}
            </Link>

            {/* Services Trigger Container extends vertically to touch top-full mega menu boundary with zero gap */}
            <div
              className="relative -my-3 flex items-center py-3"
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
                  openServicesMenu(true);
                }
              }}
              onPointerLeave={(e) => {
                if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
                  scheduleCloseServicesMenu();
                }
              }}
            >
              <button
                ref={servicesButtonRef}
                type="button"
                id="nav-services-trigger"
                aria-expanded={servicesOpen}
                aria-haspopup="true"
                aria-controls="nav-services-megamenu"
                onClick={() => {
                  cancelCloseTimer();
                  if (!servicesOpenRef.current) {
                    openedByHoverAtRef.current = 0;
                    applyServicesOpen(true);
                    return;
                  }
                  if (Date.now() - openedByHoverAtRef.current < 400) {
                    openedByHoverAtRef.current = 0;
                    applyServicesOpen(true);
                    return;
                  }
                  openedByHoverAtRef.current = 0;
                  applyServicesOpen(false);
                }}
                onKeyDown={handleServicesTriggerKeyDown}
                className={`inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue ${
                  cinematic ? (servicesOpen ? 'bg-white/15 text-white' : 'text-white hover:bg-white/10') : pathname.startsWith('/services') || servicesOpen
                    ? 'bg-lcw-bg text-lcw-blue'
                    : 'text-lcw-navy hover:bg-lcw-bg/70 hover:text-lcw-blue'
                }`}
              >
                <span>Services</span>
                <svg
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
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
            </div>

            <Link
              href="/projects"
              className={navLinkClass(isActive('/projects'))}
            >
              Projects
            </Link>
            {!cinematic && <>
            <Link
              href="/testimonials"
              className={navLinkClass(isActive('/testimonials'))}
            >
              Customer Stories
            </Link>
            <Link
              href="/amc-services"
              className={navLinkClass(isActive('/amc-services'))}
            >
              Maintenance
            </Link>
            <Link href="/blog" className={navLinkClass(isActive('/blog'))}>
              Blog
            </Link>
            </>}
            <Link
              href="/contact"
              className={navLinkClass(isActive('/contact'))}
            >
              Contact
            </Link>
          </nav>

          {/* Right: Dual CTA Buttons */}
          <div className="hidden items-center gap-2.5 lg:flex">
            <Link
              href="/quote"
              className="inline-flex min-h-[40px] items-center rounded-full bg-lcw-blue px-5 py-2 text-sm font-semibold text-lcw-white shadow-sm transition-all hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue focus-visible:ring-offset-2"
            >
              Get a Quote
            </Link>
          </div>

          {/* Mobile & Tablet Menu Toggle (< 1024px) */}
          <button
            ref={mobileToggleRef}
            type="button"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-lcw-white px-3.5 py-2 text-sm font-semibold text-lcw-navy transition-colors hover:bg-lcw-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue lg:hidden"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? 'Close' : 'Menu'}
          </button>
        </div>

        {/* Desktop Mega Menu: Seamless top-full placement + invisible pt-2 hover bridge + 180ms grace timer */}
        <div
          id="nav-services-megamenu"
          data-mega-menu-panel
          role="region"
          aria-labelledby="nav-services-trigger"
          aria-hidden={!servicesOpen}
          onPointerEnter={(e) => {
            if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
              openServicesMenu();
            }
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
              scheduleCloseServicesMenu();
            }
          }}
          className={`absolute inset-x-0 top-full -mt-px z-50 mx-auto hidden max-w-5xl px-4 transition-all duration-200 ease-out lg:block ${
            servicesOpen
              ? 'visible pointer-events-auto translate-y-0 opacity-100'
              : 'invisible pointer-events-none -translate-y-1.5 opacity-0'
          }`}
        >
          {/* Transparent top buffer inside the pointer-events-auto region removes any gap below the header bar */}
          <div className="pt-2.5">
            <div className="rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-2xl">
              <div className="grid grid-cols-3 gap-5">
                {SERVICE_GROUPS.map((group) => (
                  <div
                    key={group.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-100 bg-lcw-bg/60 p-4 transition-colors hover:border-lcw-blue/30 hover:bg-lcw-white"
                  >
                    <div>
                      <Link
                        href={group.overviewHref}
                        onClick={() => closeServicesMenuImmediately(false)}
                        className="group flex items-start gap-2.5 border-b border-slate-200/80 pb-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue"
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lcw-blue/10 text-lcw-blue transition-colors group-hover:bg-lcw-blue group-hover:text-lcw-white">
                          <CategoryIcon id={group.id} />
                        </span>
                        <div className="min-w-0">
                          <span className="flex items-center gap-1 text-sm font-bold text-lcw-navy group-hover:text-lcw-blue">
                            {group.title}
                            <span
                              aria-hidden="true"
                              className="text-xs transition-transform group-hover:translate-x-0.5"
                            >
                              &rarr;
                            </span>
                          </span>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                            {group.tagline}
                          </p>
                        </div>
                      </Link>

                      <ul className="mt-3 space-y-0.5">
                        {group.navLinks.map((item) => {
                          const href = `/services/${item.slug}`;
                          const active = pathname === href;
                          return (
                            <li key={item.slug}>
                              <Link
                                href={href}
                                onClick={() =>
                                  closeServicesMenuImmediately(false)
                                }
                                className={`block rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue ${
                                  active
                                    ? 'bg-lcw-blue/10 text-lcw-blue'
                                    : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                                }`}
                              >
                                {item.label}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    <div className="mt-3 border-t border-slate-200/70 pt-2.5">
                      <Link
                        href={group.overviewHref}
                        onClick={() => closeServicesMenuImmediately(false)}
                        className="inline-flex items-center gap-1 rounded text-xs font-bold text-lcw-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue"
                      >
                        Explore {group.shortTitle} &rarr;
                      </Link>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs">
                <span className="font-medium text-slate-500">
                  Integrated engineering for Lifts, CCTV Security &amp; Electrical Systems.
                </span>
                <Link
                  href="/services"
                  onClick={() => closeServicesMenuImmediately(false)}
                  className="inline-flex min-h-[36px] items-center rounded-full bg-lcw-blue px-4 py-1.5 font-bold text-lcw-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lcw-blue focus-visible:ring-offset-2"
                >
                  Explore All Services &rarr;
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Drawer (< 1024px) — Full Viewport Height with Tap-to-Expand Accordions */}
      {mobileOpen && (
        <div
          className={cinematic ? "fixed inset-x-0 top-[84px] z-50 h-[calc(100dvh-84px)] overflow-y-auto border-t border-slate-200 bg-lcw-white px-4 py-4 pb-24 shadow-lg lg:hidden" : "fixed inset-x-0 top-[73px] z-50 h-[calc(100dvh-73px)] overflow-y-auto border-t border-slate-200 bg-lcw-white px-4 py-4 pb-24 shadow-lg lg:hidden"}
          role="dialog"
          aria-label="Mobile Navigation"
        >
          <div className="flex flex-col gap-1">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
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
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
                isActive('/about') || isActive('/about-us')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              {cinematic ? 'About' : 'About Us'}
            </Link>

            {/* Tap-to-Expand 3-Category Services Accordion */}
            <div className="my-1.5 rounded-xl border border-slate-200 bg-lcw-bg/60 p-2">
              <Link
                href="/services"
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-[44px] items-center justify-between rounded-lg px-3 py-2 text-sm font-bold ${
                  pathname === '/services'
                    ? 'bg-lcw-white text-lcw-blue shadow-sm'
                    : 'text-lcw-navy hover:bg-lcw-white hover:text-lcw-blue'
                }`}
              >
                <span>All Services</span>
                <span className="text-xs font-bold text-lcw-blue">
                  Explore All Services &rarr;
                </span>
              </Link>

              <div className="mt-1 space-y-1">
                {SERVICE_GROUPS.map((group) => {
                  const isOpen = openMobileCategory === group.id;
                  return (
                    <div
                      key={group.id}
                      className="overflow-hidden rounded-lg border border-slate-200/70 bg-lcw-white"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setOpenMobileCategory((curr) =>
                            curr === group.id ? null : group.id,
                          )
                        }
                        className="flex min-h-[44px] w-full items-center justify-between px-3 py-2 text-left text-xs font-bold text-lcw-navy transition-colors hover:bg-lcw-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lcw-blue"
                      >
                        <span className="flex items-center gap-2">
                          <span className="text-lcw-blue">
                            <CategoryIcon id={group.id} />
                          </span>
                          <span>{group.title}</span>
                        </span>
                        <svg
                          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 ${
                            isOpen ? 'rotate-180 text-lcw-blue' : ''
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

                      {isOpen && (
                        <div className="border-t border-slate-100 px-2 py-1.5">
                          <Link
                            href={group.overviewHref}
                            onClick={() => setMobileOpen(false)}
                            className="flex min-h-[42px] items-center rounded-md px-2.5 py-1.5 text-xs font-bold text-lcw-blue hover:bg-lcw-bg"
                          >
                            View {group.shortTitle} &rarr;
                          </Link>
                          <div className="mt-0.5 space-y-0.5">
                            {group.navLinks.map((item) => {
                              const href = `/services/${item.slug}`;
                              return (
                                <Link
                                  key={item.slug}
                                  href={href}
                                  onClick={() => setMobileOpen(false)}
                                  className={`flex min-h-[42px] items-center rounded-md px-2.5 py-1.5 text-xs font-medium ${
                                    pathname === href
                                      ? 'bg-lcw-bg font-bold text-lcw-blue'
                                      : 'text-lcw-navy hover:bg-lcw-bg hover:text-lcw-blue'
                                  }`}
                                >
                                  {item.label}
                                </Link>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <Link
              href="/products"
              onClick={() => setMobileOpen(false)}
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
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
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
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
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
                isActive('/testimonials')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Customer Stories
            </Link>
            <Link
              href="/amc-services"
              onClick={() => setMobileOpen(false)}
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
                isActive('/amc-services')
                  ? 'bg-lcw-bg text-lcw-blue'
                  : 'text-lcw-navy hover:bg-lcw-bg'
              }`}
            >
              Maintenance &amp; AMC
            </Link>
            <Link
              href="/blog"
              onClick={() => setMobileOpen(false)}
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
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
              className={`flex min-h-[44px] items-center rounded-lg px-3 py-2 text-sm font-semibold ${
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
                className="flex min-h-[44px] items-center justify-center rounded-full border border-slate-300 px-4 py-2 text-center text-sm font-semibold text-lcw-navy"
              >
                Contact Us
              </Link>
              <Link
                href="/quote"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center justify-center rounded-full bg-lcw-blue px-4 py-2 text-center text-sm font-semibold text-lcw-white"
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

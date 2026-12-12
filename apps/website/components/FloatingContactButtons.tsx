'use client';

import Link from 'next/link';
import React from 'react';
import { LCW_CONTACT } from '../lib/contact-config';
import { useMobileNav } from './MobileNavContext';

export function FloatingContactButtons() {
  const { mobileMenuOpen } = useMobileNav();

  if (mobileMenuOpen) {
    return null;
  }

  return (
    <>
      {/* Desktop / Tablet Floating WhatsApp & Call */}
      <div
        className="fixed bottom-6 right-6 z-40 hidden flex-col gap-3 sm:flex"
        aria-label="Quick Contact Actions"
      >
        <a
          href={LCW_CONTACT.whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Chat with ${LCW_CONTACT.companyName} on WhatsApp (${LCW_CONTACT.whatsappDisplay})`}
          title={`WhatsApp ${LCW_CONTACT.whatsappDisplay}`}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-green-400 focus:ring-offset-2"
        >
          <svg
            className="h-6 w-6 fill-current"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.81 14.11c-.25.7-1.44 1.34-1.99 1.42-.52.08-1.18.11-1.9-.12-.44-.14-1-.33-1.72-.64-3.02-1.3-4.99-4.35-5.14-4.55-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.61-.38.81-.38.2 0 .41 0 .59.01.19.01.44-.07.69.53.25.6.86 2.09.94 2.24.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.17-.32.38-.45.51-.15.15-.31.31-.13.61.18.3.8 1.32 1.72 2.14 1.18 1.05 2.18 1.38 2.48 1.53.3.15.48.13.66-.08.18-.2.76-.88.96-1.18.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.08.13.08.73-.17 1.43z" />
          </svg>
        </a>

        <a
          href={LCW_CONTACT.phoneHref}
          aria-label={`Call ${LCW_CONTACT.companyName} at ${LCW_CONTACT.phone}`}
          title={`Call ${LCW_CONTACT.phone}`}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-lcw-navy text-white shadow-lg transition-transform hover:scale-105 hover:bg-lcw-blue focus:outline-none focus:ring-2 focus:ring-lcw-blue focus:ring-offset-2"
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
        </a>
      </div>

      {/* Sticky Mobile Action Bar (<640px) */}
      <div
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-slate-200 bg-lcw-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(7,26,50,0.08)] backdrop-blur-md sm:hidden"
        aria-label="Mobile Quick Enquiry Bar"
      >
        <a
          href={LCW_CONTACT.phoneHref}
          className="flex min-h-11 items-center justify-center gap-1.5 py-3 text-xs font-bold text-lcw-navy hover:bg-lcw-bg"
        >
          <span>Call</span>
        </a>
        <a
          href={LCW_CONTACT.whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-center gap-1.5 border-x border-slate-200 bg-[#25D366]/10 py-3 text-xs font-bold text-emerald-800"
        >
          <span>WhatsApp</span>
        </a>
        <Link
          href="/quote"
          className="flex min-h-11 items-center justify-center bg-lcw-blue py-3 text-xs font-bold text-lcw-white"
        >
          Get a Quote
        </Link>
      </div>
    </>
  );
}

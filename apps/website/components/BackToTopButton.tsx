'use client';

import React, { useEffect, useState } from 'react';
import { useMobileNav } from './MobileNavContext';

export function BackToTopButton() {
  const [visible, setVisible] = useState(false);
  const { mobileMenuOpen } = useMobileNav();

  useEffect(() => {
    function onScroll() {
      setVisible(window.scrollY > 420);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible || mobileMenuOpen) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Back to top"
      title="Back to top"
      className="fixed bottom-20 left-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-lcw-white text-lcw-navy shadow-md transition-all hover:border-lcw-blue hover:text-lcw-blue sm:bottom-6 sm:left-6"
    >
      <svg
        className="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m18 15-6-6-6 6" />
      </svg>
    </button>
  );
}

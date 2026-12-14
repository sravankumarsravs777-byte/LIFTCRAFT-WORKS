'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect } from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { BrandWatermark } from '../../components/BrandWatermark';
import { BrandHeader } from '../../components/auth/BrandHeader';
import { FeatureHighlights } from '../../components/auth/FeatureHighlights';
import { IndustryImageGallery } from '../../components/auth/IndustryImageGallery';
import { LoginForm } from '../../components/auth/LoginForm';
import { resolvePostLoginRoute, useAuth } from '../../hooks/useAuth';

export default function LoginPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      router.replace(resolvePostLoginRoute(user));
    }
  }, [user, loading, router]);

  return (
    <main className="relative flex min-h-screen w-full items-center overflow-x-hidden bg-gradient-to-br from-[#F4F7FC] via-[#EEF5FF] to-[#DFECFE] text-[#172033]">
      {/* Subtle architectural background accents matching LCW corporate palette */}
      <div
        className="pointer-events-none absolute -right-28 -top-28 h-[420px] w-[420px] rounded-full bg-[#2563EB]/10 blur-2xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-[#2563EB]/10 blur-2xl"
        aria-hidden="true"
      />
      <svg
        className="pointer-events-none absolute right-0 top-0 hidden h-64 w-64 text-[#2563EB]/15 lg:block"
        viewBox="0 0 260 260"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M260 0H60C110 75 185 150 260 200V0Z"
          fill="currentColor"
        />
      </svg>
      <BrandWatermark
        variant="symbol"
        opacity={LCW_BRAND.WATERMARK_OPACITY.LOGIN}
        position="bottom-right"
        size="lg"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col justify-center px-4 py-8 sm:px-8 lg:px-12 lg:py-10">
        {/* Compact mobile-only top brand + concise intro */}
        <div className="mb-6 flex flex-col items-center text-center lg:hidden">
          <BrandHeader compact />
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-[#071A32] sm:text-3xl">
            Manage Your Projects &amp; Services Effortlessly
          </h1>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-600 sm:text-sm">
            Unified CRM platform for Elevators, Security &amp; Electrical enquiries, field operations, AMC and billing.
          </p>
        </div>

        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* LEFT COLUMN: Branding, Headline, Highlights & Industry Photos */}
          <section className="hidden flex-col justify-between space-y-7 lg:col-span-7 lg:flex">
            <div>
              <BrandHeader />

              <h1 className="mt-7 max-w-xl text-4xl font-extrabold leading-[1.15] tracking-tight text-[#071A32] xl:text-[42px]">
                Manage Your Projects &amp; Services Effortlessly
              </h1>

              {/* Minimal orange accent rule */}
              <div
                className="mt-3.5 h-1 w-24 rounded-full bg-[#FF8A00]"
                aria-hidden="true"
              />

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                A unified business platform to manage enquiries, projects, service operations, AMC, finance and your field team for Elevators, Security and Electrical services.
              </p>
            </div>

            <FeatureHighlights />

            <div className="pt-1">
              <IndustryImageGallery />
            </div>
          </section>

          {/* RIGHT COLUMN: Enterprise White Login Card */}
          <section className="flex flex-col items-center justify-center lg:col-span-5 lg:items-end">
            <LoginForm />
          </section>
        </div>
      </div>
    </main>
  );
}

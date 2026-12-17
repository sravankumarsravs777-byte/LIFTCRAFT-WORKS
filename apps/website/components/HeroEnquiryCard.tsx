'use client';

import React, { useRef, useState } from 'react';
import {
  isValidIndianMobile,
  isValidOptionalEmail,
  ServiceCategory,
} from '@lcw/shared';
import { submitPublicEnquiry } from '../lib/api';
import { captureWebsiteAttribution } from '../lib/attribution';
import { LCWInlineLoader } from './loaders/LcwLoaders';

const HERO_SERVICE_OPTIONS: Array<{
  label: string;
  category: ServiceCategory;
}> = [
  { label: 'Passenger Elevators', category: ServiceCategory.PASSENGER_ELEVATOR },
  { label: 'Home Elevators', category: ServiceCategory.HOME_ELEVATOR },
  { label: 'Hospital Elevators', category: ServiceCategory.HOSPITAL_ELEVATOR },
  { label: 'Goods Elevators', category: ServiceCategory.GOODS_ELEVATOR },
  { label: 'Elevator Installation', category: ServiceCategory.ELEVATOR_INSTALLATION },
  { label: 'Elevator Maintenance / AMC', category: ServiceCategory.ELEVATOR_MAINTENANCE },
  { label: 'CCTV & Security', category: ServiceCategory.CCTV_SECURITY },
  { label: 'Electrical Services', category: ServiceCategory.ELECTRICAL_SERVICES },
];

export function HeroEnquiryCard() {
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory>(
    HERO_SERVICE_OPTIONS[0].category,
  );
  const [location, setLocation] = useState('');
  const [message, setMessage] = useState('');
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [enquiryCode, setEnquiryCode] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!isValidIndianMobile(mobile)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!isValidOptionalEmail(email)) {
      setError('Please enter a valid email address or leave it blank.');
      return;
    }
    if (location.trim().length < 2) {
      setError('Please enter your project city or site location.');
      return;
    }
    if (message.trim().length < 10) {
      setError('Please enter project details (at least 10 characters).');
      return;
    }

    const option =
      HERO_SERVICE_OPTIONS.find((item) => item.category === selectedCategory) ||
      HERO_SERVICE_OPTIONS[0];

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const attr = captureWebsiteAttribution('HeroEnquiryCard');
      const res = await submitPublicEnquiry({
        customerName: fullName.trim(),
        mobile: mobile.trim(),
        email: email.trim() || undefined,
        serviceCategory: option.category,
        location: location.trim(),
        projectDescription: `[${option.label}] ${message.trim()}`,
        sourcePage: attr.websitePage,
        ...attr,
        websiteHoneypot,
      });
      setEnquiryCode(res.enquiryCode);
      setFullName('');
      setMobile('');
      setEmail('');
      setSelectedCategory(HERO_SERVICE_OPTIONS[0].category);
      setLocation('');
      setMessage('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit enquiry right now. Please call us or try again.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-3xl border border-slate-100 bg-lcw-white p-5 text-lcw-navy shadow-floating sm:p-7">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-lcw-blue">
            Quick Project Enquiry
          </p>
          <h2 className="mt-1 text-xl font-extrabold text-lcw-navy">
            Let&apos;s Build Something Reliable
          </h2>
        </div>
        <span className="hidden rounded-full bg-lcw-bg px-3 py-1 text-[11px] font-bold text-lcw-navy sm:inline-block">
          Direct CRM Desk
        </span>
      </div>

      {enquiryCode ? (
        <div className="py-6" role="status" aria-live="polite">
          <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-lcw-blue">
            Enquiry Registered
          </span>
          <h3 className="mt-3 text-lg font-extrabold text-lcw-navy">
            Thank you for contacting LIFTCRAFT WORKS
          </h3>
          <p className="mt-2 text-sm text-slate-600">
            Your enquiry is saved in our operations CRM with reference code:
          </p>
          <div className="mt-4 rounded-xl border border-blue-200 bg-lcw-bg px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Enquiry ID
            </p>
            <p className="text-xl font-extrabold tracking-wide text-lcw-navy">
              {enquiryCode}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEnquiryCode(null)}
            className="mt-5 min-h-[44px] w-full rounded-xl bg-lcw-navy px-4 py-3 text-sm font-bold text-lcw-white transition-colors hover:bg-lcw-navy-light"
          >
            Send Another Enquiry
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3.5">
          {/* Honeypot */}
          <div className="hidden" aria-hidden="true">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={websiteHoneypot}
              onChange={(e) => setWebsiteHoneypot(e.target.value)}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="hero-fullName"
              className="block text-xs font-bold text-lcw-navy"
            >
              Full Name *
            </label>
            <input
              id="hero-fullName"
              name="customerName"
              type="text"
              required
              autoComplete="off"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter full name or company"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-lcw-bg px-3.5 py-2.5 text-sm text-lcw-navy placeholder:text-slate-400 focus:border-lcw-blue focus:bg-lcw-white focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hero-mobile"
                className="block text-xs font-bold text-lcw-navy"
              >
                Mobile Number *
              </label>
              <input
                id="hero-mobile"
                name="mobile"
                type="tel"
                inputMode="numeric"
                required
                autoComplete="off"
                maxLength={10}
                minLength={10}
                pattern="[6-9][0-9]{9}"
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\\D/g, "").slice(0, 10))}
                placeholder="Enter 10-digit mobile number"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-lcw-bg px-3.5 py-2.5 text-sm text-lcw-navy placeholder:text-slate-400 focus:border-lcw-blue focus:bg-lcw-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="hero-email"
                className="block text-xs font-bold text-lcw-navy"
              >
                Email Address
              </label>
              <input
                id="hero-email"
                name="email"
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-lcw-bg px-3.5 py-2.5 text-sm text-lcw-navy placeholder:text-slate-400 focus:border-lcw-blue focus:bg-lcw-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hero-service"
                className="block text-xs font-bold text-lcw-navy"
              >
                Select Service *
              </label>
              <select
                id="hero-service"
                name="serviceCategory"
                value={selectedCategory}
                onChange={(e) =>
                  setSelectedCategory(e.target.value as ServiceCategory)
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-lcw-bg px-3 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:bg-lcw-white focus:outline-none"
              >
                {HERO_SERVICE_OPTIONS.map((opt) => (
                  <option key={opt.category} value={opt.category}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="hero-location"
                className="block text-xs font-bold text-lcw-navy"
              >
                Project Location *
              </label>
              <input
                id="hero-location"
                name="location"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City / Area / Site"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-lcw-bg px-3.5 py-2.5 text-sm text-lcw-navy placeholder:text-slate-400 focus:border-lcw-blue focus:bg-lcw-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="hero-message"
              className="block text-xs font-bold text-lcw-navy"
            >
              Message *
            </label>
            <textarea
              id="hero-message"
              name="projectDescription"
              rows={2}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Floors, lift capacity, cameras, or electrical requirement..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-lcw-bg px-3.5 py-2.5 text-sm text-lcw-navy placeholder:text-slate-400 focus:border-lcw-blue focus:bg-lcw-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 min-h-[46px] w-full rounded-xl bg-lcw-blue px-5 py-3 text-sm font-bold text-lcw-white shadow-sm transition-all hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Submitting Enquiry...' : 'Submit Enquiry \u2192'}
          </button>
          {submitting && (
            <div className="flex justify-center pt-1">
              <LCWInlineLoader size="xs" message="Sending enquiry to LCW team..." />
            </div>
          )}
        </form>
      )}
    </div>
  );
}

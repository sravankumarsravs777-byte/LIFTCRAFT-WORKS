'use client';

import React, { useRef, useState } from 'react';
import {
  normalizeEnquiryMobile,
  isValidOptionalEmail,
  ServiceCategory,
  UPLOAD_LIMITS,
} from '@lcw/shared';
import { submitPublicEnquiry, uploadEnquiryImage } from '../lib/api';
import { captureWebsiteAttribution } from '../lib/attribution';
import { LCWInlineLoader } from './loaders/LcwLoaders';
import { EnquiryPhoneField } from './EnquiryPhoneField';

interface QuoteEnquiryFormProps {
  defaultCategory?: ServiceCategory;
  heading?: string;
}

const SERVICE_CATEGORY_OPTIONS: Array<{ value: ServiceCategory; label: string }> = [
  { value: ServiceCategory.PASSENGER_ELEVATOR, label: 'Passenger Elevators' },
  { value: ServiceCategory.HOME_ELEVATOR, label: 'Home Elevators' },
  { value: ServiceCategory.HOSPITAL_ELEVATOR, label: 'Hospital Elevators' },
  { value: ServiceCategory.GOODS_ELEVATOR, label: 'Goods Elevators' },
  { value: ServiceCategory.ELEVATOR_INSTALLATION, label: 'Elevator Installation' },
  { value: ServiceCategory.ELEVATOR_MAINTENANCE, label: 'Elevator Maintenance / AMC' },
  { value: ServiceCategory.CCTV_SECURITY, label: 'CCTV & Security Systems' },
  { value: ServiceCategory.ELECTRICAL_SERVICES, label: 'Electrical Services' },
];

export function QuoteEnquiryForm({
  defaultCategory = ServiceCategory.PASSENGER_ELEVATOR,
  heading = 'Request a Project Quote',
}: QuoteEnquiryFormProps) {
  const [customerName, setCustomerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [serviceCategory, setServiceCategory] =
    useState<ServiceCategory>(defaultCategory);
  const [location, setLocation] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');
  const [attachments, setAttachments] = useState<
    Array<{ file: File; storageKey?: string }>
  >([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || submittingRef.current) return;
    setError(null);
    if (attachments.length + files.length > UPLOAD_LIMITS.MAX_ENQUIRY_IMAGES) {
      setError(`You can attach up to ${UPLOAD_LIMITS.MAX_ENQUIRY_IMAGES} images.`);
      return;
    }
    for (const file of files) {
      if (!UPLOAD_LIMITS.ALLOWED_IMAGE_MIME_TYPES.includes(file.type as 'image/jpeg' | 'image/png' | 'image/webp')) {
        setError(`${file.name}: Only JPEG, PNG, and WebP images are allowed.`);
        return;
      }
      if (file.size > UPLOAD_LIMITS.MAX_IMAGE_BYTES) {
        setError(`${file.name}: Image must be 5 MB or smaller.`);
        return;
      }
    }
    // Selecting an optional image is local only. Upload after form validation,
    // on explicit submission, and retain successful upload keys on manual retry.
    setAttachments((prev) => [...prev, ...files.map((file) => ({ file }))]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);

    if (customerName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    const normalizedMobile = normalizeEnquiryMobile(mobile);
    if (!normalizedMobile) {
      setError(mobile.startsWith('+') ? 'Please enter a valid international number including the country code.' : 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!isValidOptionalEmail(email)) {
      setError('Please enter a valid email address or leave it blank.');
      return;
    }
    if (location.trim().length < 2) {
      setError('Please specify the site city or location.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const keys: string[] = [];
      setUploadingImages(attachments.some((item) => !item.storageKey));
      for (let i = 0; i < attachments.length; i++) {
        const item = attachments[i];
        if (item.storageKey) {
          keys.push(item.storageKey);
          continue;
        }
        const stored = await uploadEnquiryImage(item.file);
        keys.push(stored.storageKey);
        setAttachments((prev) => prev.map((entry, index) => index === i ? { ...entry, storageKey: stored.storageKey } : entry));
      }
      setUploadingImages(false);
      const attr = captureWebsiteAttribution('QuoteEnquiryForm');
      const res = await submitPublicEnquiry({
        customerName: customerName.trim(),
        mobile: normalizedMobile,
        email: email.trim() || undefined,
        serviceCategory,
        location: location.trim(),
        projectDescription: projectDescription.trim() || undefined,
        attachmentKeys: keys,
        sourcePage: attr.websitePage,
        ...attr,
        websiteHoneypot,
      });

      setSubmittedCode(res.enquiryCode);
      setCustomerName('');
      setMobile('');
      setEmail('');
      setLocation('');
      setProjectDescription('');
      setAttachments([]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not submit enquiry. Please try again.',
      );
    } finally {
      submittingRef.current = false;
      setUploadingImages(false);
      setSubmitting(false);
    }
  }

  if (submittedCode) {
    return (
      <div className="rounded-xl border border-slate-200 bg-lcw-white p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-widest text-lcw-blue">
          Enquiry Received
        </p>
        <h3 className="mt-2 text-2xl font-bold text-lcw-navy">
          Thank you for contacting LIFTCRAFT WORKS
        </h3>
        <p className="mt-3 text-sm text-slate-600">
          Your enquiry has been logged directly into our operations CRM. Please
          save your reference ID:
        </p>
        <div className="mt-4 inline-block rounded-lg border border-lcw-blue/30 bg-lcw-bg px-5 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Enquiry ID
          </span>
          <p className="text-xl font-extrabold tracking-wide text-lcw-navy">
            {submittedCode}
          </p>
        </div>
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setSubmittedCode(null)}
            className="rounded-lg bg-lcw-navy px-5 py-2.5 text-sm font-semibold text-lcw-white hover:opacity-95"
          >
            Submit Another Enquiry
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-8"
      noValidate
    >
      <h3 className="text-xl font-bold text-lcw-navy">{heading}</h3>
      <p className="mt-1 text-sm text-slate-600">Share your site details for Lifts &amp; Elevators, CCTV &amp; Security, or Electrical Services.</p>

      {/* Honeypot anti-spam field hidden from human visitors */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="lcw-website-hp">Website</label>
        <input
          id="lcw-website-hp"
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
          className="mt-4 rounded-lg border border-lcw-navy/20 bg-lcw-bg px-4 py-3 text-sm font-medium text-lcw-navy"
        >
          {error}
        </div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="customerName"
            className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
          >
            Customer Name *
          </label>
          <input
            id="customerName"
            disabled={submitting}
            name="customerName"
            type="text"
            required
            maxLength={100}
            autoComplete="name"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Your full name or company"
            className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-lcw-white px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
          />
        </div>

        <EnquiryPhoneField id="mobile" value={mobile} onChange={setMobile} disabled={submitting} />

        <div>
          <label
            htmlFor="email"
            className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
          >
            Email (Optional)
          </label>
          <input
            id="email"
            disabled={submitting}
            name="email"
            type="email"
            maxLength={254}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-lcw-white px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="serviceCategory"
            className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
          >
            Service Category *
          </label>
          <select
            id="serviceCategory"
            disabled={submitting}
            name="serviceCategory"
            value={serviceCategory}
            onChange={(e) =>
              setServiceCategory(e.target.value as ServiceCategory)
            }
            className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-lcw-white px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
          >
            {SERVICE_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="location"
            className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
          >
            Location *
          </label>
          <input
            id="location"
            disabled={submitting}
            type="text"
            required
            maxLength={200}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City, Area, or Site Landmark"
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-lcw-white px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="projectDescription"
            className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
          >
            Project Description (Optional)
          </label>
          <textarea
            id="projectDescription"
            disabled={submitting}
            rows={3}
            maxLength={2000}
            value={projectDescription}
            onChange={(e) => setProjectDescription(e.target.value)}
            placeholder="Number of floors, passenger/load capacity, CCTV camera count, or electrical panel requirements..."
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-lcw-white px-3.5 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="siteImages"
            className="block text-xs font-semibold uppercase tracking-wider text-lcw-navy"
          >
            Optional Site Images (JPEG, PNG, WebP — max 5 files, 5 MB each)
          </label>
          <input
            id="siteImages"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileSelect}
            disabled={submitting}
            className="mt-1.5 block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-lcw-navy file:px-4 file:py-2 file:text-xs file:font-semibold file:text-lcw-white hover:file:opacity-90"
          />
          {uploadingImages && (
            <div className="mt-2">
              <LCWInlineLoader
                size="xs"
                message="Uploading and validating image(s)..."
              />
            </div>
          )}
          {attachments.length > 0 && (
            <ul className="mt-2 space-y-1">
              {attachments.map((u, index) => (
                <li
                  key={`${u.file.name}-${u.file.lastModified}-${index}`}
                  className="flex items-center justify-between rounded bg-lcw-bg px-3 py-1.5 text-xs text-lcw-navy"
                >
                  <span>{u.file.name}</span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== index))}
                    className="font-semibold text-lcw-blue hover:underline"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={submitting || uploadingImages}
          className="w-full rounded-lg bg-lcw-blue px-6 py-3 text-sm font-bold text-lcw-white transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto"
        >
          {submitting ? 'Submitting Enquiry...' : 'Submit Quote Enquiry'}
        </button>
        {submitting && !uploadingImages && (
          <LCWInlineLoader size="xs" message="Sending enquiry..." />
        )}
      </div>
    </form>
  );
}

'use client';

import { ATTRIBUTION_KEY, readCookieConsent } from './cookie-consent';

export interface WebsiteEnquiryAttribution {
  websitePage?: string;
  landingPage?: string;
  enquiryForm?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
}

const SESSION_ATTR_KEY = ATTRIBUTION_KEY;

/**
 * Captures real page, landing page, referrer, and UTM attribution when present
 * without inventing unavailable parameters.
 */
export function captureWebsiteAttribution(
  enquiryForm: string,
): WebsiteEnquiryAttribution {
  if (typeof window === 'undefined') {
    return { enquiryForm };
  }

  const websitePage = window.location.pathname || undefined;
  if (!readCookieConsent()?.attribution) return { websitePage, enquiryForm };
  let stored: WebsiteEnquiryAttribution = {};

  try {
    const raw = window.sessionStorage.getItem(SESSION_ATTR_KEY);
    if (raw) {
      stored = JSON.parse(raw) as WebsiteEnquiryAttribution;
    }
  } catch {
    // ignore storage errors
  }

  const params = new URLSearchParams(window.location.search);
  const utmSource = params.get('utm_source')?.trim() || stored.utmSource;
  const utmMedium = params.get('utm_medium')?.trim() || stored.utmMedium;
  const utmCampaign = params.get('utm_campaign')?.trim() || stored.utmCampaign;
  const utmContent = params.get('utm_content')?.trim() || stored.utmContent;
  const utmTerm = params.get('utm_term')?.trim() || stored.utmTerm;
  const landingPage = stored.landingPage || window.location.pathname + window.location.search;
  const referrer =
    stored.referrer ||
    (typeof document !== 'undefined' && document.referrer
      ? document.referrer
      : undefined);

  const nextStored: WebsiteEnquiryAttribution = {
    ...(landingPage ? { landingPage } : {}),
    ...(referrer ? { referrer } : {}),
    ...(utmSource ? { utmSource } : {}),
    ...(utmMedium ? { utmMedium } : {}),
    ...(utmCampaign ? { utmCampaign } : {}),
    ...(utmContent ? { utmContent } : {}),
    ...(utmTerm ? { utmTerm } : {}),
  };

  try {
    window.sessionStorage.setItem(SESSION_ATTR_KEY, JSON.stringify(nextStored));
  } catch {
    // ignore storage errors
  }

  return {
    ...nextStored,
    ...(websitePage ? { websitePage } : {}),
    enquiryForm,
  };
}

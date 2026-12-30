import { readCookieConsent } from './cookie-consent';
import { createWebsiteEventTracker, isAnalyticsProduction } from './analytics-event-core';

const tracker = createWebsiteEventTracker(
  () =>
    typeof window !== 'undefined' &&
    isAnalyticsProduction(window.location.hostname, process.env.NEXT_PUBLIC_LCW_PREVIEW === 'true') &&
    readCookieConsent()?.analytics === true &&
    Boolean(document.getElementById('lcw-gtm')),
  () => (window as Window & { dataLayer?: unknown[] }).dataLayer,
);

export const trackWebsiteEvent = tracker.emit;
export const trackSuccessfulEnquiry = tracker.successfulEnquiry;

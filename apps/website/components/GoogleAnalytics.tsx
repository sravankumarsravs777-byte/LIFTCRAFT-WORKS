
'use client';

import { useEffect } from 'react';
import { useCookieConsent } from '../lib/cookie-consent';
import { getLinkEvent, isAnalyticsProduction } from '../lib/analytics-event-core';
import { trackWebsiteEvent } from '../lib/analytics-events';
import { LCW_CONTACT } from '../lib/contact-config';

const GTM_ID = 'GTM-NG3FJMCS';

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  lcwConsentInitialized?: boolean;
};

export function GoogleAnalytics() {
  const { ready, consent } = useCookieConsent();
  const allowed = consent?.analytics === true;

  useEffect(() => {
    if (!ready) return;

    if (
      !isAnalyticsProduction(window.location.hostname, process.env.NEXT_PUBLIC_LCW_PREVIEW === 'true')
    ) {
      return;
    }

    const w = window as AnalyticsWindow;

    w.dataLayer = w.dataLayer || [];

    w.gtag = w.gtag || function () {
      w.dataLayer!.push(arguments);
    };

    if (!w.lcwConsentInitialized) {
      w.gtag('consent', 'default', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });

      w.lcwConsentInitialized = true;
    }

    w.gtag('consent', 'update', {
      analytics_storage: allowed ? 'granted' : 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });

    const existing = document.getElementById('lcw-gtm');

    if (!allowed) {
      if (existing) window.location.reload();
      return;
    }

    if (existing) return;

    w.dataLayer.push({
      'gtm.start': Date.now(),
      event: 'gtm.js',
    });

    const script = document.createElement('script');

    script.id = 'lcw-gtm';
    script.async = true;
    script.src =
      `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`;

    document.head.appendChild(script);
  }, [ready, allowed]);

  useEffect(() => {
    if (!ready || !allowed || !isAnalyticsProduction(window.location.hostname, process.env.NEXT_PUBLIC_LCW_PREVIEW === 'true')) return;

    function handleClick(event: MouseEvent) {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest('a[href]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href) return;
      const name = getLinkEvent(href, window.location.href, LCW_CONTACT.mapsUrl);
      if (name) trackWebsiteEvent(name);
    }

    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [ready, allowed]);

  return null;
}

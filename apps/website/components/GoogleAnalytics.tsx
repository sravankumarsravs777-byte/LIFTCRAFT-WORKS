
'use client';

import { useEffect } from 'react';
import { useCookieConsent } from '../lib/cookie-consent';

const GTM_ID = 'GTM-NG3FJMCS';

const PRODUCTION_HOSTS = [
  'liftcraftworks.in',
  'www.liftcraftworks.in',
];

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
      process.env.NEXT_PUBLIC_LCW_PREVIEW === 'true' ||
      !PRODUCTION_HOSTS.includes(window.location.hostname)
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

  return null;
}

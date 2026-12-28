
'use client';

import { useEffect } from 'react';
import { useCookieConsent } from '../lib/cookie-consent';

const GTM_ID = 'GTM-NG3FJMCS';

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

export function GoogleAnalytics() {
  const { ready, consent } = useCookieConsent();

  useEffect(() => {
    if (!ready) return;

    if (process.env.NEXT_PUBLIC_LCW_PREVIEW === 'true') {
      return;
    }

    const w = window as AnalyticsWindow;
    const allowed = consent?.analytics === true;

    w.dataLayer = w.dataLayer || [];

    w.gtag = w.gtag || function () {
      w.dataLayer!.push(arguments);
    };

    w.gtag('consent', 'default', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });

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
  }, [ready, consent]);

  return null;
}

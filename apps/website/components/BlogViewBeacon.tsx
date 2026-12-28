'use client';

import { useEffect, useRef } from 'react';
import { resolveWebsiteApiBaseUrl } from '../lib/api-base';
import { useCookieConsent } from '../lib/cookie-consent';

const API_BASE = resolveWebsiteApiBaseUrl();

export function BlogViewBeacon({ slug }: { slug: string }) {
  const { consent } = useCookieConsent();
  const recorded = useRef<string | null>(null);
  useEffect(() => {
    if (!slug || !consent?.analytics || recorded.current === slug) return;
    recorded.current = slug;
    fetch(`${API_BASE}/public/cms/blog/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
    }).catch(() => {});
  }, [slug, consent?.analytics]);

  return null;
}

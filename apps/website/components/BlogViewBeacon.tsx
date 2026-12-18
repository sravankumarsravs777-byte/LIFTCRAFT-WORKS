'use client';

import { useEffect } from 'react';
import { resolveWebsiteApiBaseUrl } from '../lib/api-base';

const API_BASE = resolveWebsiteApiBaseUrl();

export function BlogViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    if (!slug) return;
    fetch(`${API_BASE}/public/cms/blog/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
    }).catch(() => {});
  }, [slug]);

  return null;
}

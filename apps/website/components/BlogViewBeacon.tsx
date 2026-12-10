'use client';

import { useEffect } from 'react';
import { API_BASE_URL } from '../lib/api-config';

export function BlogViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    if (!slug) return;
    fetch(`${API_BASE_URL}/public/cms/blog/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
    }).catch(() => {});
  }, [slug]);

  return null;
}

'use client';

import { useEffect } from 'react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

export function BlogViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    if (!slug) return;
    fetch(`${API_BASE}/public/cms/blog/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
    }).catch(() => {});
  }, [slug]);

  return null;
}

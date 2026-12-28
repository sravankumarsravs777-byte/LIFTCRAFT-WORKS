import type { MetadataRoute } from 'next';
import { LCW_CONTACT } from '../lib/contact-config';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  if (process.env.NEXT_PUBLIC_LCW_PREVIEW === 'true') {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
      },
    ],
    sitemap: `${LCW_CONTACT.website}/sitemap.xml`,
  };
}

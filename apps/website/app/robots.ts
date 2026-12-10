import type { MetadataRoute } from 'next';
import { LCW_CONTACT } from '../lib/contact-config';

export default function robots(): MetadataRoute.Robots {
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

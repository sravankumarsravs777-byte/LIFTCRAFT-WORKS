import type { Metadata } from 'next';
import { LCW_CONTACT } from './contact-config';
import { ServiceDetail } from './services-data';

export function buildServiceMetadata(service: ServiceDetail): Metadata {
  const canonicalUrl = `${LCW_CONTACT.website}/services/${service.slug}`;
  const ogImage = `${LCW_CONTACT.website}${service.image}`;

  return {
    title: service.seoTitle,
    description: service.metaDescription,
    keywords: service.keywords,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: 'website',
      title: service.seoTitle,
      description: service.metaDescription,
      url: canonicalUrl,
      siteName: LCW_CONTACT.companyName,
      images: [
        {
          url: ogImage,
          alt: service.imageAlt,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: service.seoTitle,
      description: service.metaDescription,
      images: [ogImage],
    },
  };
}

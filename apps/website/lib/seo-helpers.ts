import type { Metadata } from 'next';
import { LCW_CONTACT } from './contact-config';
import { ServiceDetail } from './services-data';
import { LOCAL_SERVICE_COPY } from './local-service-copy';

export function buildServiceMetadata(service: ServiceDetail): Metadata {
  const copy = LOCAL_SERVICE_COPY[service.slug];
  const canonicalUrl = `${LCW_CONTACT.website}/services/${service.slug}`;
  const ogImage = `${LCW_CONTACT.website}${service.image}`;

  return {
    title: copy?.title || service.seoTitle,
    description: copy?.description || service.metaDescription,
    keywords: service.keywords,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: 'website',
      title: copy?.title || service.seoTitle,
      description: copy?.description || service.metaDescription,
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
      title: copy?.title || service.seoTitle,
      description: copy?.description || service.metaDescription,
      images: [ogImage],
    },
  };
}

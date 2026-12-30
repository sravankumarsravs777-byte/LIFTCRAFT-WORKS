import React from 'react';
import { LCW_BRAND } from '@lcw/shared';
import { LCW_CONTACT } from '../lib/contact-config';

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

export function getOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${LCW_CONTACT.website}/#organization`,
    name: LCW_CONTACT.companyName,
    url: LCW_CONTACT.website,
    sameAs: [LCW_CONTACT.mapsUrl],
    logo: `${LCW_CONTACT.website}${LCW_BRAND.ASSETS.ORIGINAL_LOGO}`,
    email: LCW_CONTACT.email,
    telephone: LCW_CONTACT.phone,
    areaServed: [
      { '@type': 'AdministrativeArea', name: 'Telangana' },
      { '@type': 'AdministrativeArea', name: 'Andhra Pradesh' },
    ],
  };
}

export function getLocalBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${LCW_CONTACT.website}/#business`,
    parentOrganization: { '@id': `${LCW_CONTACT.website}/#organization` },
    name: LCW_CONTACT.companyName,
    url: LCW_CONTACT.website,
    sameAs: [LCW_CONTACT.mapsUrl],
    image: `${LCW_CONTACT.website}${LCW_BRAND.ASSETS.ORIGINAL_LOGO}`,
    telephone: LCW_CONTACT.phone,
    email: LCW_CONTACT.email,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Kukatpally, Hyderabad',
      postalCode: '500072',
      addressRegion: 'Telangana',
      addressCountry: 'IN',
    },
    areaServed: [
      { '@type': 'City', name: 'Hyderabad' },
      { '@type': 'AdministrativeArea', name: 'Telangana' },
      { '@type': 'AdministrativeArea', name: 'Andhra Pradesh' },
    ],
    openingHoursSpecification: {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: '09:00',
      closes: '20:00',
    },
  };
}

export function getBreadcrumbSchema(
  items: Array<{ name: string; url: string }>,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function getServiceSchema(params: {
  name: string;
  description: string;
  url: string;
  serviceType: string;
  imageUrl?: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: params.name,
    description: params.description,
    serviceType: params.serviceType,
    url: params.url,
    ...(params.imageUrl ? { image: params.imageUrl } : {}),
    provider: { '@id': `${LCW_CONTACT.website}/#business` },
    areaServed: [
      { '@type': 'AdministrativeArea', name: 'Telangana' },
      { '@type': 'AdministrativeArea', name: 'Andhra Pradesh' },
    ],
  };
}

export function getFaqSchema(
  faqs: Array<{ question: string; answer: string }>,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

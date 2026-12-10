import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import React from 'react';
import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug, SERVICE_PAGES } from '../../../lib/services-data';

export const dynamicParams = false;

const STATIC_LEGACY_SLUGS = new Set([
  'passenger-elevators',
  'home-elevators',
  'hospital-elevators',
  'goods-elevators',
  'elevator-installation',
  'elevator-maintenance',
  'cctv-security',
  'electrical-services',
]);

export function generateStaticParams() {
  return SERVICE_PAGES.filter((svc) => !STATIC_LEGACY_SLUGS.has(svc.slug)).map(
    (svc) => ({ slug: svc.slug }),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const service = getServiceBySlug(slug);
  if (!service) return {};
  return buildServiceMetadata(service);
}

export default async function DynamicServicePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const service = getServiceBySlug(slug);
  if (!service) notFound();
  return <ServicePageTemplate service={service} />;
}

import type { Metadata } from 'next';
import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { SERVICE_PAGES } from '../../../lib/services-data';

const service = SERVICE_PAGES.find((s) => s.slug === 'cctv-security')!;

export const metadata: Metadata = {
  title: `${service.title} | LIFTCRAFT WORKS`,
  description: service.summary,
};

export default function CctvSecurityPage() {
  return <ServicePageTemplate service={service} />;
}

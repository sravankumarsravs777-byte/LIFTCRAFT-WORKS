import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug } from '../../../lib/services-data';

const service = getServiceBySlug('electrical-services')!;

export const metadata = buildServiceMetadata(service);

export default function ElectricalServicesPage() {
  return <ServicePageTemplate service={service} />;
}

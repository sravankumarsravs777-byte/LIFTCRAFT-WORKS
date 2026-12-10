import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug } from '../../../lib/services-data';

const service = getServiceBySlug('elevator-maintenance')!;

export const metadata = buildServiceMetadata(service);

export default function ElevatorMaintenancePage() {
  return <ServicePageTemplate service={service} />;
}

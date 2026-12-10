import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug } from '../../../lib/services-data';

const service = getServiceBySlug('elevator-installation')!;

export const metadata = buildServiceMetadata(service);

export default function ElevatorInstallationPage() {
  return <ServicePageTemplate service={service} />;
}

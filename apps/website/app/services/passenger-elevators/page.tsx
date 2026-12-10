import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug } from '../../../lib/services-data';

const service = getServiceBySlug('passenger-elevators')!;

export const metadata = buildServiceMetadata(service);

export default function PassengerElevatorsPage() {
  return <ServicePageTemplate service={service} />;
}

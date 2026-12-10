import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug } from '../../../lib/services-data';

const service = getServiceBySlug('home-elevators')!;

export const metadata = buildServiceMetadata(service);

export default function HomeElevatorsPage() {
  return <ServicePageTemplate service={service} />;
}

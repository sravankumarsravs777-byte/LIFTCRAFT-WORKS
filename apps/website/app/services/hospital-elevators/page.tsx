import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug } from '../../../lib/services-data';

const service = getServiceBySlug('hospital-elevators')!;

export const metadata = buildServiceMetadata(service);

export default function HospitalElevatorsPage() {
  return <ServicePageTemplate service={service} />;
}

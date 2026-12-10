import { ServicePageTemplate } from '../../../components/ServicePageTemplate';
import { buildServiceMetadata } from '../../../lib/seo-helpers';
import { getServiceBySlug } from '../../../lib/services-data';

const service = getServiceBySlug('goods-elevators')!;

export const metadata = buildServiceMetadata(service);

export default function GoodsElevatorsPage() {
  return <ServicePageTemplate service={service} />;
}

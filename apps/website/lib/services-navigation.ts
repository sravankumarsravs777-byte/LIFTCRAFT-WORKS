import { SERVICE_PAGES, ServiceDetail } from './services-data';
import {
  SERVICE_CATEGORY_CONFIG,
  type NavServiceLink,
  type ServiceAnchorId,
  type ServiceCategoryMeta,
} from './services-nav-config';
import type { MediaDivision } from './testimonials-data';

export {
  SERVICE_CATEGORY_CONFIG,
  type NavServiceLink,
  type ServiceAnchorId,
  type ServiceCategoryMeta,
};

function resolveServicesBySlugs(slugs: string[]): ServiceDetail[] {
  const bySlug = new Map(SERVICE_PAGES.map((svc) => [svc.slug, svc]));
  return slugs
    .map((slug) => bySlug.get(slug))
    .filter((svc): svc is ServiceDetail => Boolean(svc));
}

export interface ServiceCategoryGroup extends ServiceCategoryMeta {
  primaryServices: ServiceDetail[];
  allServices: ServiceDetail[];
  extraServices: ServiceDetail[];
}

export function getGroupedServices(): ServiceCategoryGroup[] {
  return SERVICE_CATEGORY_CONFIG.map((meta) => {
    const primaryServices = resolveServicesBySlugs(meta.primarySlugs);
    const primarySet = new Set(meta.primarySlugs);
    const allInDivision = SERVICE_PAGES.filter(
      (svc) => svc.divisionGroup === meta.divisionGroup,
    );
    const extraServices = allInDivision.filter(
      (svc) => !primarySet.has(svc.slug),
    );
    const allServices = [...primaryServices, ...extraServices];

    return {
      ...meta,
      primaryServices,
      allServices,
      extraServices,
    };
  });
}

export function getServiceAnchorForDivision(
  divisionGroup: MediaDivision,
): ServiceAnchorId {
  switch (divisionGroup) {
    case 'lifts':
      return 'elevators';
    case 'cctv':
      return 'cctv';
    case 'electrical':
    default:
      return 'electrical';
  }
}

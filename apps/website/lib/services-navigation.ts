import { SERVICE_PAGES, ServiceDetail } from './services-data';
import { MediaDivision } from './testimonials-data';

export type ServiceAnchorId = 'elevators' | 'cctv' | 'electrical';

export interface NavServiceLink {
  slug: string;
  label: string;
}

export interface ServiceCategoryMeta {
  id: ServiceAnchorId;
  divisionGroup: MediaDivision;
  title: string;
  shortTitle: string;
  tagline: string;
  overviewHref: string;
  heroImage: string;
  heroImageAlt: string;
  primarySlugs: string[];
  navLinks: NavServiceLink[];
}

export const SERVICE_CATEGORY_CONFIG: ServiceCategoryMeta[] = [
  {
    id: 'elevators',
    divisionGroup: 'lifts',
    title: 'Elevators & Lifts',
    shortTitle: 'Elevators & Lifts',
    tagline:
      'Passenger, residential, hospital & goods lifts with installation, maintenance and AMC.',
    overviewHref: '/services#elevators',
    heroImage: '/images/svc-passenger.jpg',
    heroImageAlt: 'Passenger elevator cabin with stainless steel finish',
    primarySlugs: [
      'passenger-elevators',
      'home-elevators',
      'hospital-elevators',
      'goods-elevators',
      'elevator-installation',
      'elevator-maintenance',
      'elevator-amc-services',
      'elevator-modernization',
    ],
    navLinks: [
      { slug: 'passenger-elevators', label: 'Passenger Elevators' },
      { slug: 'home-elevators', label: 'Home Elevators' },
      { slug: 'hospital-elevators', label: 'Hospital Elevators' },
      { slug: 'goods-elevators', label: 'Goods Elevators' },
      { slug: 'elevator-installation', label: 'Elevator Installation' },
      { slug: 'elevator-maintenance', label: 'Elevator Maintenance' },
      { slug: 'elevator-amc-services', label: 'Elevator AMC Services' },
      { slug: 'elevator-modernization', label: 'Elevator Modernization' },
    ],
  },
  {
    id: 'cctv',
    divisionGroup: 'cctv',
    title: 'CCTV & Security',
    shortTitle: 'CCTV & Security',
    tagline:
      'HD & IP camera systems, video surveillance, access control and building security.',
    overviewHref: '/services#cctv',
    heroImage: '/images/svc-cctv.jpg',
    heroImageAlt: 'Commercial CCTV surveillance system installation',
    primarySlugs: [
      'cctv-camera-installation',
      'ip-camera-systems',
      'video-surveillance-solutions',
      'access-control-systems',
      'cctv-security',
    ],
    navLinks: [
      { slug: 'cctv-camera-installation', label: 'CCTV Camera Systems' },
      { slug: 'ip-camera-systems', label: 'IP Camera Systems' },
      { slug: 'video-surveillance-solutions', label: 'Video Surveillance' },
      { slug: 'access-control-systems', label: 'Access Control Systems' },
      { slug: 'cctv-security', label: 'Security Solutions' },
    ],
  },
  {
    id: 'electrical',
    divisionGroup: 'electrical',
    title: 'Electrical Services',
    shortTitle: 'Electrical Services',
    tagline:
      'Residential, commercial & industrial electrical installation, maintenance and lighting.',
    overviewHref: '/services#electrical',
    heroImage: '/images/svc-electrical.jpg',
    heroImageAlt: 'Commercial electrical distribution and panel installation',
    primarySlugs: [
      'residential-electrical-services',
      'commercial-electrical-services',
      'industrial-electrical-services',
      'electrical-panel-installation',
      'electrical-maintenance',
      'lighting-installation',
    ],
    navLinks: [
      { slug: 'residential-electrical-services', label: 'Residential Electrical' },
      { slug: 'commercial-electrical-services', label: 'Commercial Electrical' },
      { slug: 'industrial-electrical-services', label: 'Industrial Electrical' },
      { slug: 'electrical-panel-installation', label: 'Electrical Installation' },
      { slug: 'electrical-maintenance', label: 'Electrical Maintenance' },
      { slug: 'lighting-installation', label: 'Lighting Solutions' },
    ],
  },
];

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

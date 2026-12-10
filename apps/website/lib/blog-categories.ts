import { BlogCategory } from '@lcw/shared';

export interface BlogCategoryMeta {
  enumValue: BlogCategory;
  slug: string;
  label: string;
  description: string;
}

export const BLOG_CATEGORIES: BlogCategoryMeta[] = [
  {
    enumValue: BlogCategory.ELEVATOR_KNOWLEDGE,
    slug: 'elevator-knowledge',
    label: 'Elevator Knowledge',
    description:
      'Engineering buyer guides, shaft planning, passenger capacity sizing, and elevator modernization insights.',
  },
  {
    enumValue: BlogCategory.ELEVATOR_MAINTENANCE,
    slug: 'elevator-maintenance',
    label: 'Elevator Maintenance',
    description:
      'Preventive maintenance checklists, AMC coverage guides, and SLA reliability benchmarks.',
  },
  {
    enumValue: BlogCategory.HOME_ELEVATORS,
    slug: 'home-elevators',
    label: 'Home Elevators',
    description:
      'Pitless, MRL, and villa lift planning guides for independent residences and duplex homes.',
  },
  {
    enumValue: BlogCategory.CCTV_SECURITY,
    slug: 'cctv-security',
    label: 'CCTV & Security',
    description:
      'IP vs HD surveillance comparison, NVR retention planning, access control, and biometric security guides.',
  },
  {
    enumValue: BlogCategory.ELECTRICAL_SERVICES,
    slug: 'electrical-services',
    label: 'Electrical Services',
    description:
      'Residential, commercial, and industrial wiring, DB panel architecture, and HT/LT electrical execution.',
  },
  {
    enumValue: BlogCategory.ELECTRICAL_SAFETY,
    slug: 'electrical-safety',
    label: 'Electrical Safety',
    description:
      'Earthing best practices, DB panel safety, surge protection, and commercial load auditing.',
  },
  {
    enumValue: BlogCategory.INDUSTRY_UPDATES,
    slug: 'industry-updates',
    label: 'Industry Updates',
    description:
      'Updates on smart vertical mobility, surveillance compliance, and building electrical standards.',
  },
  {
    enumValue: BlogCategory.PROJECT_UPDATES,
    slug: 'project-updates',
    label: 'Project Updates',
    description:
      'Commissioning notes, site engineering milestones, and field execution briefings.',
  },
  {
    enumValue: BlogCategory.CUSTOMER_GUIDES,
    slug: 'customer-guides',
    label: 'Customer Guides',
    description:
      'Step-by-step property owner checklists for quotations, inspections, and lifecycle AMC selection.',
  },
];

export function getBlogCategoryBySlug(slug: string): BlogCategoryMeta | undefined {
  return BLOG_CATEGORIES.find((c) => c.slug === slug);
}

export function getBlogCategoryByEnum(
  value: BlogCategory,
): BlogCategoryMeta | undefined {
  return BLOG_CATEGORIES.find((c) => c.enumValue === value);
}

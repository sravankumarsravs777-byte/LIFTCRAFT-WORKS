import type { Metadata } from 'next';
import { LCW_CONTACT } from '../../lib/contact-config';
import BlogLiveIndex from '../../components/BlogLiveIndex';

export const dynamic = 'force-static';
export const metadata: Metadata = {
  title: 'Engineering Blog & Technical Guides | LIFTCRAFT WORKS',
  description:
    'Technical guides on passenger & home elevators, CCTV surveillance architecture, electrical safety inspections, and preventive AMC maintenance.',
  alternates: {
    canonical: `${LCW_CONTACT.website}/blog`,
  },
  openGraph: {
    title: 'Engineering Blog & Technical Guides | LIFTCRAFT WORKS',
    description:
      'Practical engineering guides for elevators, CCTV security systems, and building electrical infrastructure.',
    url: `${LCW_CONTACT.website}/blog`,
    siteName: LCW_CONTACT.companyName,
  },
};


export default function BlogIndexPage() { return <BlogLiveIndex />; }

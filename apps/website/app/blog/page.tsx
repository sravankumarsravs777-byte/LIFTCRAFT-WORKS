import Link from 'next/link';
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


export default function BlogIndexPage() {
  return <>
    <BlogLiveIndex />
    <section className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 lg:px-8">
      <Link href="/guides" className="font-semibold text-lcw-blue underline">Explore lift, CCTV and electrical buying and quotation guides</Link>
    </section>
  </>;
}

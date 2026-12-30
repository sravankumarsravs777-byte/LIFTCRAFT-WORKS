import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { BUYER_GUIDES } from '../../lib/buyer-guides';
import { LCW_CONTACT } from '../../lib/contact-config';

export const dynamic = 'force-static';
export const metadata: Metadata = {
  title: 'Lift, CCTV & Electrical Buying Guides | LiftCraft Works',
  description: 'Compare lift prices, sizes, installation, AMC, CCTV and electrical quotations with practical buying guides from LiftCraft Works.',
  alternates: {canonical: LCW_CONTACT.website + '/guides'},
};
export default function BuyerGuidesPage() {
  return <div className="bg-lcw-bg text-lcw-navy">
    <section className="lcw-subpage-hero bg-lcw-navy py-12 text-white sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Breadcrumbs items={[{label:'Home',href:'/'},{label:'Buying guides'}]} />
        <h1 className="mt-6 text-3xl font-extrabold sm:text-4xl">Lift, CCTV and electrical buying guides</h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-slate-200">Prepare your project requirements, compare quotations and make informed decisions about your building.</p>
      </div>
    </section>
    <div className="mx-auto grid max-w-7xl gap-4 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:px-8">
      {BUYER_GUIDES.map(guide => <article key={guide.slug} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold"><Link href={'/guides/'+guide.slug} className="hover:text-lcw-blue">{guide.title}</Link></h2>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">{guide.description}</p>
        <Link href={'/guides/'+guide.slug} className="mt-4 inline-block font-semibold text-lcw-blue underline">Read guide</Link>
      </article>)}
      <Link href="/blog" className="font-semibold text-lcw-blue underline">Explore engineering blog articles</Link>
    </div>
  </div>;
}

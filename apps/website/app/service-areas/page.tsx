import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { getBreadcrumbSchema, JsonLd } from '../../components/JsonLd';
import { LCW_CONTACT } from '../../lib/contact-config';
import { REGIONAL_GUIDES, REGIONAL_SERVICE_LINKS } from '../../lib/regional-seo';

const title = 'Lift, CCTV & Electrical Service Areas | LiftCraft Works';
const description = 'Explore LiftCraft Works service coverage in Hyderabad, Telangana and Andhra Pradesh. Find lift installation, repair, AMC, CCTV and electrical services.';
const url = LCW_CONTACT.website + '/service-areas';

export const metadata: Metadata = {
  title, description,
  alternates: { canonical: url },
  openGraph: { title, description, url, type: 'website', siteName: LCW_CONTACT.companyName },
};

export default function ServiceAreasPage() {
  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <JsonLd data={getBreadcrumbSchema([{ name: 'Home', url: LCW_CONTACT.website }, { name: 'Service Areas', url }])} />
      <section className="lcw-subpage-hero bg-lcw-navy py-12 text-lcw-white sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs tone="dark" items={[{ label: 'Home', href: '/' }, { label: 'Service Areas' }]} />
          <h1 className="mt-5 text-3xl font-extrabold sm:text-5xl">Lift, CCTV &amp; electrical service areas</h1>
          <p className="mt-3 max-w-3xl text-slate-300">From our Hyderabad business base, we serve projects across Telangana and Andhra Pradesh. Explore your region and contact us to confirm site availability.</p>
        </div>
      </section>
      <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
        <section>
          <h2 className="text-2xl font-extrabold">Find services by location</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {REGIONAL_GUIDES.map(guide => <Link key={guide.slug} href={'/service-areas/' + guide.slug} className="rounded-2xl border border-slate-200 bg-white p-5 hover:border-lcw-blue">
              <h3 className="text-lg font-bold text-lcw-blue">{guide.label}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{guide.areas}</p>
            </Link>)}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-2xl font-extrabold">How to choose the best lift, CCTV or electrical contractor for your site</h2>
          <p className="mt-3 text-slate-600">Compare providers using the actual site requirements, not just a headline price. Ask for a written scope, relevant project experience, equipment specifications, installation responsibilities, safety checks, warranty and maintenance terms. For CCTV, compare camera coverage and recording requirements; for electrical installations, ask about load assessment, distribution and testing.</p>
          <h3 className="mt-6 text-lg font-bold">Explore specialist services</h3>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">{REGIONAL_SERVICE_LINKS.map(service => <li key={service.slug}><Link className="font-semibold text-lcw-blue hover:underline" href={'/services/' + service.slug}>{service.label}</Link></li>)}</ul>
          <Link href="/quote" className="mt-6 inline-flex min-h-[44px] items-center rounded-full bg-lcw-blue px-6 font-bold text-white">Request a quote</Link>
        </section>
      </div>
    </div>
  );
}

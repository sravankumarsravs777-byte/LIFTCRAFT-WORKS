import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { getBreadcrumbSchema, JsonLd } from '../../../components/JsonLd';
import { LCW_CONTACT } from '../../../lib/contact-config';
import { REGIONAL_GUIDES, REGIONAL_SERVICE_LINKS } from '../../../lib/regional-seo';

export const dynamicParams = false;
export function generateStaticParams() {
  return REGIONAL_GUIDES.map(guide => ({ region: guide.slug }));
}

type Props = { params: Promise<{ region: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { region } = await params;
  const guide = REGIONAL_GUIDES.find(item => item.slug === region);
  if (!guide) notFound();
  const canonical = LCW_CONTACT.website + '/service-areas/' + guide.slug;
  return {
    title: guide.title, description: guide.description,
    alternates: { canonical },
    openGraph: { title: guide.title, description: guide.description, url: canonical, type: 'website', siteName: LCW_CONTACT.companyName },
  };
}

export default async function RegionalPage({ params }: Props) {
  const { region } = await params;
  const guide = REGIONAL_GUIDES.find(item => item.slug === region);
  if (!guide) notFound();
  const url = LCW_CONTACT.website + '/service-areas/' + guide.slug;
  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <JsonLd data={getBreadcrumbSchema([{ name: 'Home', url: LCW_CONTACT.website }, { name: 'Service Areas', url: LCW_CONTACT.website + '/service-areas' }, { name: guide.label, url }])} />
      <section className="lcw-subpage-hero bg-lcw-navy py-12 text-lcw-white sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs tone="dark" items={[{ label: 'Home', href: '/' }, { label: 'Service Areas', href: '/service-areas' }, { label: guide.label }]} />
          <h1 className="mt-5 text-3xl font-extrabold sm:text-5xl">{guide.heading}</h1>
          <p className="mt-3 max-w-3xl leading-relaxed text-slate-300">{guide.introduction}</p>
        </div>
      </section>
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-2xl font-bold">Service coverage</h2>
          <p className="mt-3 text-slate-600">{guide.areas}</p>
          <div className="mt-6 space-y-5">{guide.sections.map(section => <div key={section.title}><h3 className="text-lg font-bold">{section.title}</h3><p className="mt-2 leading-relaxed text-slate-600">{section.body}</p></div>)}</div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-xl font-bold">Explore lift, security and electrical services</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">{REGIONAL_SERVICE_LINKS.map(service => <li key={service.slug}><Link href={'/services/' + service.slug} className="font-semibold text-lcw-blue hover:underline">{service.label}</Link></li>)}</ul>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Link href="/quote" className="inline-flex min-h-[44px] items-center rounded-full bg-lcw-blue px-6 font-bold text-white">Request a quote</Link>
            <a href={LCW_CONTACT.phoneHref} className="font-semibold text-lcw-blue hover:underline">Call {LCW_CONTACT.phone}</a>
          </div>
          <p className="mt-5 text-sm text-slate-600">Other locations: {REGIONAL_GUIDES.filter(item => item.slug !== guide.slug).map(item => <Link key={item.slug} href={'/service-areas/' + item.slug} className="mr-4 font-semibold text-lcw-blue hover:underline">{item.label}</Link>)}</p>
        </section>
      </div>
    </div>
  );
}

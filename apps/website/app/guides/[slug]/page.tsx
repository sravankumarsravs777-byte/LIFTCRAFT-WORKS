import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { JsonLd, getBreadcrumbSchema } from '../../../components/JsonLd';
import { BUYER_GUIDES, getBuyerGuide } from '../../../lib/buyer-guides';
import { LCW_CONTACT } from '../../../lib/contact-config';
import { getServiceBySlug } from '../../../lib/services-data';

export const dynamic = 'force-static';
export const dynamicParams = false;
export function generateStaticParams() {
  return BUYER_GUIDES.map(guide => ({slug: guide.slug}));
}
export async function generateMetadata({params}: {params: Promise<{slug: string}>}): Promise<Metadata> {
  const guide = getBuyerGuide((await params).slug);
  if (!guide) return {};
  const canonical = LCW_CONTACT.website + '/guides/' + guide.slug;
  return {
    title: guide.metaTitle, description: guide.description,
    alternates: {canonical},
    openGraph: {type: 'article', title: guide.metaTitle, description: guide.description, url: canonical, siteName: LCW_CONTACT.companyName},
  };
}
export default async function BuyerGuidePage({params}: {params: Promise<{slug:string}>}) {
  const guide = getBuyerGuide((await params).slug);
  if (!guide) notFound();
  const url = LCW_CONTACT.website + '/guides/' + guide.slug;
  return (
    <div className="bg-lcw-bg text-lcw-navy">
      <JsonLd data={{'@context':'https://schema.org','@type':'Article', headline:guide.title, description:guide.description, mainEntityOfPage:url, author:{'@id':LCW_CONTACT.website + '/#organization'}, publisher:{'@id':LCW_CONTACT.website + '/#organization'}, inLanguage:'en-IN'}} />
      <JsonLd data={getBreadcrumbSchema([{name:'Home',url:LCW_CONTACT.website},{name:'Buying guides',url:LCW_CONTACT.website+'/guides'},{name:guide.title,url}])} />
      <section className="lcw-subpage-hero bg-lcw-navy py-12 text-white sm:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs items={[{label:'Home',href:'/'},{label:'Buying guides',href:'/guides'},{label:guide.title}]} />
          <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">{guide.title}</h1>
          <p className="mt-4 text-base leading-relaxed text-slate-200">{guide.answer}</p>
        </div>
      </section>
      <article className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
        {guide.sections.map(section => (
          <section key={section.heading} className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="text-xl font-bold">{section.heading}</h2>
            <p className="mt-3 leading-relaxed text-slate-600">{section.body}</p>
          </section>
        ))}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-xl font-bold">Frequently asked questions</h2>
          {guide.questions.map(q => <div key={q.question} className="mt-5"><h3 className="font-semibold">{q.question}</h3><p className="mt-2 leading-relaxed text-slate-600">{q.answer}</p></div>)}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-xl font-bold">Related services and guides</h2>
          <ul className="mt-4 space-y-3">
            {guide.services.map(slug => <li key={slug}><Link className="font-semibold text-lcw-blue underline" href={'/services/'+slug}>{getServiceBySlug(slug)?.title || slug.replace(/-/g,' ')}</Link></li>)}
            {BUYER_GUIDES.filter(other => other.slug !== guide.slug && other.services.some(slug => guide.services.includes(slug))).map(other => <li key={other.slug}><Link className="font-semibold text-lcw-blue underline" href={'/guides/'+other.slug}>{other.title}</Link></li>)}
            <li><Link className="font-semibold text-lcw-blue underline" href="/service-areas">Service availability in Hyderabad, Telangana and Andhra Pradesh</Link></li>
            <li><Link className="font-semibold text-lcw-blue underline" href="/guides">All buying guides</Link></li>
          </ul>
        </section>
        <section className="rounded-2xl bg-lcw-navy p-6 text-white sm:p-8">
          <h2 className="text-xl font-bold">Discuss your project with LiftCraft Works</h2>
          <p className="mt-2 text-slate-200">Share your location, building requirements and available drawings for an itemised quotation.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/quote" className="inline-flex min-h-[44px] items-center rounded-full bg-lcw-blue px-6 py-3 font-semibold text-white">Get Quotation</Link>
            <a href={LCW_CONTACT.whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-full border border-white/30 px-6 py-3 font-semibold">WhatsApp Enquiry</a>
            <a href={LCW_CONTACT.phoneHref} className="inline-flex min-h-[44px] items-center rounded-full border border-white/30 px-6 py-3 font-semibold">Call LCW</a>
          </div>
        </section>
      </article>
    </div>
  );
}

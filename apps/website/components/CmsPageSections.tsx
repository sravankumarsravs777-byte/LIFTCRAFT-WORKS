'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { safeCmsUrl, youtubeVideoId } from '@lcw/shared';
import { getPublishedWebsitePage, PublicWebsitePage, PublicWebsiteSection, resolveCmsMediaUrl } from '../lib/cms-api';
import { CmsVideo } from './CmsVideo';

export function usePublishedPage(slug: string) {
  const [result, setResult] = useState<{slug: string; page: PublicWebsitePage | null} | null>(null);
  useEffect(() => {
    if (!slug) return;
    let active = true;
    getPublishedWebsitePage(slug).then(page => { if (active) setResult({ slug, page }); });
    return () => { active = false; };
  }, [slug]);
  return result?.slug === slug ? result.page : null;
}

/** React escapes text, and URL schemes are allow-listed. No raw HTML or arbitrary embed. */
export function CmsSections({ sections }: { sections: PublicWebsiteSection[] }) {
  return <>{sections.filter(s => s.key !== 'layout').map((s, index) => {
    const media = resolveCmsMediaUrl(s.mediaUrl);
    const video = resolveCmsMediaUrl(s.videoUrl) || (media && (youtubeVideoId(media) || /\.(mp4|webm|mov)(?:[?#]|$)/i.test(media)) ? media : undefined);
    const href = safeCmsUrl(s.ctaHref);
    return <section key={s.key || index} className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className={`grid gap-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 ${media || video ? 'md:grid-cols-2' : ''}`}>
        <div>
          {s.subheading && <p className="mb-2 text-xs font-bold uppercase tracking-widest text-lcw-blue">{s.subheading}</p>}
          {s.heading && (index === 0 ? <h1 className="text-3xl font-extrabold text-lcw-navy">{s.heading}</h1> : <h2 className="text-2xl font-bold text-lcw-navy">{s.heading}</h2>)}
          {s.body && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">{s.body}</p>}
          {s.items?.length ? <dl className="mt-4 grid gap-3">{s.items.map((item, i) => <div key={i} className="rounded-lg bg-lcw-bg p-3">
            <dt className="font-bold text-lcw-navy">{item.label}</dt>
            {item.value && <dd className="text-sm text-slate-700">{item.value}</dd>}
            {item.description && <dd className="text-sm text-slate-600">{item.description}</dd>}
            {safeCmsUrl(item.href) && <a className="text-sm font-bold text-lcw-blue" href={safeCmsUrl(item.href)}>Learn more →</a>}
          </div>)}</dl> : null}
          {s.ctaLabel && href && <a className="mt-5 inline-block rounded-lg bg-lcw-blue px-5 py-3 text-sm font-bold text-white" href={href}>{s.ctaLabel}</a>}
        </div>
        {video ? <CmsVideo key={video} src={video} title={s.heading || 'LCW video'} poster={media && media !== video ? media : undefined} className="aspect-video w-full rounded-xl" /> :
          media ? <img className="aspect-video w-full rounded-xl bg-slate-100 object-contain" src={media} alt={s.mediaAlt || s.heading || ''} loading="lazy" decoding="async" /> : null}
      </div>
    </section>;
  })}</>;
}

/** The existing designed pages stay intact unless Super Admin deliberately publishes a replacement. */
export function ManagedPageContent({ children }: { children: React.ReactNode }) {
  const path = usePathname().replace(/\/$/, '');
  const accepted: Record<string,string> = {
    '/about': 'about', '/about-us': 'about', '/services': 'services',
    '/amc-services': 'amc-services', '/products': 'products', '/contact': 'contact',
  };
  const slug = accepted[path] || '';
  const page = usePublishedPage(slug);
  const replacement = page?.sections?.some(s => s.key === 'layout' && s.body === 'replace');
  return <>
    {!replacement && children}
    {page?.sections?.length && replacement ? <>
      <CmsSections sections={page.sections} />
      <div className="mx-auto max-w-7xl px-4 pb-10 text-center"><a href="/quote" className="inline-block rounded-lg bg-lcw-blue px-6 py-3 font-bold text-white">Request a Quote</a></div>
    </> : page?.sections?.some(s => s.key.startsWith('custom-')) ?
      <CmsSections sections={page.sections.filter(s => s.key.startsWith('custom-'))} /> : null}
  </>;
}

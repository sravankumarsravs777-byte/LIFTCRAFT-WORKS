import Link from 'next/link';
import React from 'react';

export interface PremiumDivisionCardProps {
  number: string;
  title: string;
  description: string;
  href: string;
  image: string;
  imageAlt: string;
  imagePosition?: string;
}

export function PremiumDivisionCard({ number, title, description, href, image, imageAlt, imagePosition = 'center' }: PremiumDivisionCardProps) {
  const original = /^\/images\/services\/[a-z-]+\/[123]\.webp$/.test(image);
  const srcSet = original ? `${image.replace(/\.webp$/, '-640.webp')} 640w, ${image} 1280w` : undefined;
  return (
    <article className="lcw-premium-card relative isolate flex min-h-[350px] flex-col justify-end overflow-hidden rounded-[24px] border-2 border-transparent bg-lcw-navy text-white sm:min-h-[380px]">
      <img src={image} srcSet={srcSet} sizes="(min-width: 1280px) 286px, (min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" width={original ? 1280 : undefined} height={original ? 720 : undefined} loading="lazy" decoding="async" alt={imageAlt} style={{ objectPosition: imagePosition }} className="lcw-premium-card-image absolute inset-0 h-full w-full object-cover" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-lcw-navy via-lcw-navy/65 to-lcw-navy/5" />
      <span className="absolute left-4 top-4 rounded-full border border-white/50 bg-lcw-navy/50 px-3 py-1 text-xs font-semibold tracking-wide text-white">{number}</span>
      <div className="relative flex min-h-[205px] flex-col justify-end px-5 pb-5 pt-8">
        <h3 className="text-xl font-bold leading-tight tracking-tight">{title}</h3>
        <p className="mt-2 min-h-[3.75rem] text-sm leading-relaxed text-slate-100">{description}</p>
        <Link href={href} className="mt-4 flex min-h-[44px] items-center justify-between rounded-full bg-white px-5 py-2.5 text-sm font-bold text-lcw-navy hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          Explore <span className="sr-only">{title}</span><span aria-hidden="true">&rarr;</span>
        </Link>
      </div>
    </article>
  );
}

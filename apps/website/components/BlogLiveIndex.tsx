'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { Breadcrumbs } from './Breadcrumbs';
import { BLOG_CATEGORIES, getBlogCategoryByEnum } from '../lib/blog-categories';
import {
  getPublishedBlogPosts,
  PublicBlogPost,
  resolveCmsMediaUrl,
} from '../lib/cms-api';
import { LCW_CONTACT } from '../lib/contact-config';

export default function BlogLiveIndex({initialCategory}: {initialCategory?: string}) {
  const [posts, setPosts] = useState<PublicBlogPost[]>([]);
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const selected = initialCategory || new URLSearchParams(window.location.search).get('category') || '';
    setCategory(selected);
    getPublishedBlogPosts(selected || undefined).then(rows => { if (active) { setPosts(rows); setLoading(false); } });
    return () => { active = false; };
  }, [initialCategory]);
  const categoryList = BLOG_CATEGORIES.map(c => ({ slug: c.slug, label: c.label, description: c.description }));
  for (const post of posts) if (post.categorySlug && !categoryList.some(c => c.slug === post.categorySlug)) categoryList.push({slug:post.categorySlug,label:post.categorySlug.replace(/-/g,' '),description:''});
  const selectCategory = async (slug: string) => {
    setCategory(slug); setLoading(true);
    window.history.replaceState(null, '', slug ? '/blog/?category=' + encodeURIComponent(slug) : '/blog/');
    try { setPosts(await getPublishedBlogPosts(slug || undefined)); }
    finally { setLoading(false); }
  };
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: LCW_CONTACT.website },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Engineering Blog',
        item: `${LCW_CONTACT.website}/blog`,
      },
    ],
  };

  return (
    <main className="bg-lcw-bg text-lcw-navy">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <section className="bg-lcw-navy py-14 text-lcw-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <Breadcrumbs
            tone="dark"
            items={[{ label: 'Home', href: '/' }, { label: 'Engineering Blog' }]}
          />
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-blue-300">
            Technical Knowledge Base
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Engineering Blog &amp; Compliance Guides
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            Practical resources prepared by {LCW_CONTACT.companyName} engineers
            on lift planning, NVR security coverage, electrical safety audits, and
            scheduled AMC maintenance.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {/* Category Filter Strip */}
        <nav aria-label="Blog Categories" className="flex flex-wrap gap-2">
          <button type="button" disabled={loading} onClick={() => selectCategory('')} className={`rounded-full px-4 py-2 text-xs font-bold ${!category ? 'bg-lcw-navy text-white' : 'border border-slate-200 bg-white'}`}>All Topics</button>
          {categoryList.map((cat) => (
            <a
              key={cat.slug}
              href={`/blog/?category=${encodeURIComponent(cat.slug)}`}
              className="rounded-full border border-slate-200 bg-lcw-white px-4 py-2 text-xs font-bold text-lcw-navy transition-colors hover:border-lcw-blue hover:text-lcw-blue"
            >
              {cat.label}
            </a>
          ))}
        </nav>

        {loading ? <p className="mt-8 text-sm text-slate-600">Loading articles…</p> : posts.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-lcw-white p-8 shadow-sm">
            <h2 className="text-xl font-bold text-lcw-navy">
              Published Engineering Articles Coming Soon
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Articles published from our Editorial CMS appear here automatically
              once reviewed and approved. Explore our category topics or request a
              site consultation.
            </p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {categoryList.slice(0, 6).map((cat) => (
                <a
                  key={cat.slug}
                  href={`/blog/?category=${encodeURIComponent(cat.slug)}`}
                  className="rounded-xl border border-slate-200 bg-lcw-bg p-4 transition-colors hover:border-lcw-blue"
                >
                  <p className="text-sm font-bold text-lcw-navy">{cat.label}</p>
                  {cat.description && (
                    <p className="mt-1 text-xs text-slate-600">{cat.description}</p>
                  )}
                </a>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => {
              const catMeta = getBlogCategoryByEnum(post.category);
              const coverUrl = resolveCmsMediaUrl(post.coverImageUrl);
              const focal = post.coverFocalPoint || { x: 50, y: 50 };
              return (
                <article
                  key={post.postCode}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm transition-shadow hover:shadow-card"
                >
                  {coverUrl && (
                    <Link
                      href={`/blog/read/?slug=${encodeURIComponent(post.slug)}`}
                      className="block aspect-[16/9] w-full overflow-hidden bg-lcw-navy"
                    >
                      <img
                        src={coverUrl}
                        alt={post.coverAlt || post.title}
                        loading="lazy"
                        style={{ objectPosition: `${focal.x}% ${focal.y}%` }}
                        className="h-full w-full object-cover"
                      />
                    </Link>
                  )}
                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                        <span>{catMeta?.label || post.category.replace(/_/g, ' ')}</span>
                        <span className="text-slate-400">
                          {post.readingTimeMinutes || 1} min read
                        </span>
                      </div>
                      <h2 className="mt-2 text-lg font-bold text-lcw-navy">
                        <Link href={`/blog/read/?slug=${encodeURIComponent(post.slug)}`} className="hover:text-lcw-blue">
                          {post.title}
                        </Link>
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        {post.excerpt}
                      </p>
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                      <span>{post.authorName}</span>
                      <Link
                        href={`/blog/read/?slug=${encodeURIComponent(post.slug)}`}
                        className="font-bold text-lcw-blue hover:underline"
                      >
                        Read Article &rarr;
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-12 rounded-2xl bg-lcw-navy p-8 text-lcw-white sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold">
              Need Engineering Advice for Your Property?
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Speak directly with our elevator, CCTV, or electrical engineering desk.
            </p>
          </div>
          <Link
            href="/quote"
            className="mt-4 inline-block rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-white hover:bg-blue-500 sm:mt-0"
          >
            Request Site Inspection
          </Link>
        </div>
      </section>
    </main>
  );
}

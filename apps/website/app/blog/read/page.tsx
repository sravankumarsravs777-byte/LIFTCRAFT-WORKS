'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getPublishedBlogPost, PublicBlogDetail, resolveCmsMediaUrl } from '../../../lib/cms-api';

export default function LiveBlogArticle() {
  const [article, setArticle] = useState<PublicBlogDetail | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const slug = new URLSearchParams(window.location.search).get('slug') || '';
    if (!/^[a-z0-9-]{1,160}$/.test(slug)) { setLoading(false); return; }
    getPublishedBlogPost(slug).then(result => {
      if (active) { setArticle(result); setLoading(false); }
    });
    return () => { active = false; };
  }, []);
  const post = article?.post;
  return <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
    <Link href="/blog" className="font-bold text-lcw-blue">← Back to Blog</Link>
    {loading ? <p className="py-12 text-slate-600">Loading article…</p> : !post ?
      <p className="py-12 text-slate-600">This article is not available. Please try again later.</p> : <>
        <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-lcw-navy">{post.title}</h1>
        <p className="mt-3 text-slate-600">{post.authorName} {post.readingTimeMinutes ? ` · ${post.readingTimeMinutes} min read` : ''}</p>
        {resolveCmsMediaUrl(post.coverImageUrl) && <img src={resolveCmsMediaUrl(post.coverImageUrl)} alt={post.coverAlt || post.title} className="mt-6 max-h-[480px] w-full rounded-2xl object-cover" />}
        {post.excerpt && <p className="mt-6 text-lg font-semibold text-slate-700">{post.excerpt}</p>}
        {/* Worker sanitizes the published blog HTML on every read. */}
        <div className="prose prose-slate mt-8 max-w-none" dangerouslySetInnerHTML={{__html: post.contentHtml || ''}} />
        {article?.related.length ? <div className="mt-10 border-t pt-6"><h2 className="text-xl font-bold">Related articles</h2>{article.related.map(item => <a key={item.slug} className="mt-3 block font-semibold text-lcw-blue" href={`/blog/read/?slug=${encodeURIComponent(item.slug)}`}>{item.title}</a>)}</div> : null}
      </>}
  </article>;
}

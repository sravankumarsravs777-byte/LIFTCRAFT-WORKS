import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import React from 'react';
import { BlogViewBeacon } from '../../../components/BlogViewBeacon';
import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { resolveWebsiteApiOrigin } from '../../../lib/api-base';
import { getBlogCategoryByEnum } from '../../../lib/blog-categories';
import {
  getPublishedBlogPost,
  getPublishedBlogPosts,
  resolveCmsMediaUrl,
} from '../../../lib/cms-api';
import { LCW_CONTACT } from '../../../lib/contact-config';
import { SERVICE_PAGES } from '../../../lib/services-data';

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const posts = await getPublishedBlogPosts();
  if (!posts || posts.length === 0) {
    return [{ slug: 'engineering-guide' }];
  }
  return posts.map((post) => ({ slug: post.slug }));
}

function sanitizeArticleHtml(html: string): string {
  const apiOrigin = resolveWebsiteApiOrigin();

  return (html || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/<\s*h1(\s[^>]*)?>/gi, '<h2$1>')
    .replace(/<\/\s*h1\s*>/gi, '</h2>')
    .replace(/src="(\/api\/v1\/public\/media\/[^"]+)"/gi, `src="${apiOrigin}$1"`)
    .replace(/poster="(\/api\/v1\/public\/media\/[^"]+)"/gi, `poster="${apiOrigin}$1"`);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getPublishedBlogPost(slug);
  if (!detail) {
    return { title: 'Article Not Found | LIFTCRAFT WORKS' };
  }
  const { post } = detail;
  const title = post.seoTitle || `${post.title} | LIFTCRAFT WORKS`;
  const description = post.metaDescription || post.excerpt;
  const ogTitle = post.ogTitle || title;
  const ogDescription = post.ogDescription || description;
  const ogImage = resolveCmsMediaUrl(post.ogImageUrl || post.coverImageUrl);
  const canonical = post.canonicalUrl || `${LCW_CONTACT.website}/blog/${post.slug}`;

  return {
    title,
    description,
    ...(post.noIndex ? { robots: { index: false, follow: true } } : {}),
    alternates: { canonical },
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      url: canonical,
      siteName: LCW_CONTACT.companyName,
      type: 'article',
      ...(ogImage ? { images: [{ url: ogImage }] } : {}),
    },
  };
}

export default async function BlogDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = await getPublishedBlogPost(slug);
  if (!detail) {
    if (slug === 'engineering-guide') {
      return (
        <main className="mx-auto max-w-3xl px-4 py-20 text-center">
          <h1 className="text-3xl font-extrabold text-lcw-navy">
            LIFTCRAFT WORKS Engineering Blog
          </h1>
          <p className="mt-4 text-sm text-slate-600">
            Browse published technical guides on Lifts &amp; Elevators, CCTV Security, and Electrical Services.
          </p>
          <Link
            href="/blog"
            className="mt-6 inline-block rounded-lg bg-lcw-blue px-6 py-3 text-sm font-bold text-white"
          >
            View All Blog Articles
          </Link>
        </main>
      );
    }
    notFound();
  }

  const { post, related } = detail;
  const categoryMeta = getBlogCategoryByEnum(post.category);
  const coverUrl = resolveCmsMediaUrl(post.coverImageUrl);
  const authorAvatar = resolveCmsMediaUrl(post.authorAvatarUrl);
  const focal = post.coverFocalPoint || { x: 50, y: 50 };
  const safeHtml = sanitizeArticleHtml(post.contentHtml || '');
  const articleUrl = `${LCW_CONTACT.website}/blog/${post.slug}`;
  const tocItems = post.tocItems || [];

  const matchedServices = (post.relatedServiceSlugs || [])
    .map((s) => SERVICE_PAGES.find((sp) => sp.slug === s))
    .filter((s): s is (typeof SERVICE_PAGES)[number] => Boolean(s));

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.metaDescription || post.excerpt,
    author: {
      '@type': 'Person',
      name: post.authorName || LCW_CONTACT.companyName,
    },
    publisher: {
      '@type': 'Organization',
      name: LCW_CONTACT.companyName,
    },
    datePublished: post.publishedAt,
    dateModified: post.updatedAt || post.publishedAt,
    mainEntityOfPage: articleUrl,
    ...(coverUrl ? { image: coverUrl } : {}),
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: LCW_CONTACT.website },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Blog',
        item: `${LCW_CONTACT.website}/blog`,
      },
      ...(categoryMeta
        ? [
            {
              '@type': 'ListItem',
              position: 3,
              name: categoryMeta.label,
              item: `${LCW_CONTACT.website}/blog/category/${categoryMeta.slug}`,
            },
          ]
        : []),
      {
        '@type': 'ListItem',
        position: categoryMeta ? 4 : 3,
        name: post.title,
        item: articleUrl,
      },
    ],
  };

  return (
    <main className="bg-lcw-bg text-lcw-navy">
      <BlogViewBeacon slug={post.slug} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />

      <article>
        {/* 1-5: Breadcrumb, Category, Title, Author & Dates */}
        <header className="bg-lcw-navy py-14 text-lcw-white">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <Breadcrumbs
              tone="dark"
              items={[
                { label: 'Home', href: '/' },
                { label: 'Engineering Blog', href: '/blog' },
                ...(categoryMeta
                  ? [
                      {
                        label: categoryMeta.label,
                        href: `/blog/category/${categoryMeta.slug}`,
                      },
                    ]
                  : []),
                { label: post.title },
              ]}
            />
            {categoryMeta && (
              <Link
                href={`/blog/category/${categoryMeta.slug}`}
                className="mt-5 inline-block rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-blue-300 hover:bg-white/20"
              >
                {categoryMeta.label}
              </Link>
            )}
            <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">
              {post.title}
            </h1>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
              <div className="flex items-center gap-3">
                {authorAvatar && (
                  <img
                    src={authorAvatar}
                    alt={post.authorName}
                    width={40}
                    height={40}
                    decoding="async"
                    className="h-10 w-10 rounded-full border border-white/20 object-cover"
                  />
                )}
                <div className="text-xs">
                  <p className="font-bold text-white">{post.authorName}</p>
                  {post.authorRoleTitle && (
                    <p className="text-slate-300">{post.authorRoleTitle}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                {post.publishedAt && (
                  <span>
                    Published{' '}
                    {new Date(post.publishedAt).toLocaleDateString('en-IN', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                )}
                {post.updatedAt && (
                  <span>
                    &bull; Updated{' '}
                    {new Date(post.updatedAt).toLocaleDateString('en-IN', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                )}
                <span>&bull; {post.readingTimeMinutes || 1} min read</span>
              </div>
            </div>
          </div>
        </header>

        <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Main Semantic Body */}
            <div className="lg:col-span-8">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white p-6 shadow-sm sm:p-10">
                {/* 6. Cover Image Figure */}
                {coverUrl && (
                  <figure className="mb-8">
                    <div className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-lcw-navy">
                      <img
                        src={coverUrl}
                        alt={post.coverAlt || post.title}
                        width={1200}
                        height={675}
                        loading="eager"
                        fetchPriority="high"
                        decoding="async"
                        style={{ objectPosition: `${focal.x}% ${focal.y}%` }}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    {(post.coverCaption || post.coverCredit) && (
                      <figcaption className="mt-2.5 text-xs text-slate-500">
                        {post.coverCaption}
                        {post.coverCaption && post.coverCredit ? ' — ' : ''}
                        {post.coverCredit ? `Photo: ${post.coverCredit}` : ''}
                      </figcaption>
                    )}
                  </figure>
                )}

                {/* 7. Article Summary */}
                <p className="rounded-xl border-l-4 border-lcw-blue bg-lcw-bg px-4 py-3.5 text-base font-medium leading-relaxed text-lcw-navy">
                  {post.excerpt}
                </p>

                {/* Mobile Inline TOC */}
                {tocItems.length > 0 && (
                  <nav
                    aria-label="Article Table of Contents"
                    className="my-6 rounded-xl border border-slate-200 bg-lcw-bg/60 p-4 lg:hidden"
                  >
                    <p className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                      In This Article
                    </p>
                    <ul className="mt-2 space-y-1.5 text-xs">
                      {tocItems.map((item) => (
                        <li
                          key={item.id}
                          className={item.level === 3 ? 'pl-4' : ''}
                        >
                          <a
                            href={`#${item.id}`}
                            className="font-semibold text-lcw-blue hover:underline"
                          >
                            {item.text}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </nav>
                )}

                <hr className="my-6 border-slate-200" />

                {/* 9-10. Structured HTML Body */}
                <section
                  className="max-w-3xl space-y-4 text-[15px] leading-7 text-slate-700 [&_h2]:mt-8 [&_h2]:scroll-mt-24 [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:text-lcw-navy [&_h3]:mt-6 [&_h3]:scroll-mt-24 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-lcw-navy [&_p]:leading-7 [&_ul]:my-4 [&_ul]:space-y-1.5 [&_ul]:pl-6 [&_ul]:list-disc [&_ol]:my-4 [&_ol]:space-y-1.5 [&_ol]:pl-6 [&_ol]:list-decimal [&_blockquote]:my-5 [&_blockquote]:border-l-4 [&_blockquote]:border-lcw-blue [&_blockquote]:bg-lcw-bg [&_blockquote]:px-4 [&_blockquote]:py-3 [&_blockquote]:italic [&_blockquote]:text-lcw-navy [&_table]:my-6 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-300 [&_th]:bg-lcw-bg [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-bold [&_td]:border [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2 [&_td]:text-xs [&_a]:font-semibold [&_a]:text-lcw-blue [&_a]:underline [&_img]:my-6 [&_img]:rounded-xl [&_hr]:my-8 [&_hr]:border-slate-200"
                  dangerouslySetInnerHTML={{ __html: safeHtml }}
                />

                {/* Downloadable Resources */}
                {post.downloadableResources &&
                  post.downloadableResources.length > 0 && (
                    <div className="mt-8 rounded-xl border border-slate-200 bg-lcw-bg p-5">
                      <h2 className="text-sm font-bold text-lcw-navy">
                        Engineering Downloads &amp; Checklists
                      </h2>
                      <ul className="mt-3 space-y-2">
                        {post.downloadableResources.map((res, idx) => (
                          <li key={idx}>
                            <a
                              href={resolveCmsMediaUrl(res.url) || res.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 text-xs font-bold text-lcw-blue hover:underline"
                            >
                              Download {res.label} &rarr;
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                {/* Tags & Social Share */}
                <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
                  <div className="flex flex-wrap gap-2">
                    {(post.tags || []).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-lcw-bg px-3 py-1 text-xs font-semibold text-slate-600"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-500">Share:</span>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`${post.title} — ${articleUrl}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-lcw-navy hover:border-lcw-blue"
                    >
                      WhatsApp
                    </a>
                    <a
                      href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(articleUrl)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-lcw-navy hover:border-lcw-blue"
                    >
                      LinkedIn
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Sticky Sidebar: 8. TOC & Related Services */}
            <aside className="space-y-6 lg:col-span-4">
              {tocItems.length > 0 && (
                <nav
                  aria-label="Table of Contents"
                  className="hidden rounded-2xl border border-slate-200 bg-lcw-white p-5 shadow-sm lg:sticky lg:top-24 lg:block"
                >
                  <h2 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                    Table of Contents
                  </h2>
                  <ul className="mt-3 space-y-2 text-xs">
                    {tocItems.map((item) => (
                      <li
                        key={item.id}
                        className={item.level === 3 ? 'pl-3 border-l border-slate-200' : ''}
                      >
                        <a
                          href={`#${item.id}`}
                          className="font-semibold text-slate-700 hover:text-lcw-blue"
                        >
                          {item.text}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}

              {matchedServices.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-lcw-white p-5 shadow-sm">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                    Related Engineering Services
                  </h2>
                  <ul className="mt-3 space-y-2.5">
                    {matchedServices.map((svc) => (
                      <li key={svc.slug}>
                        <Link
                          href={`/services/${svc.slug}`}
                          className="block rounded-xl border border-slate-100 bg-lcw-bg p-3 transition-colors hover:border-lcw-blue"
                        >
                          <p className="text-xs font-bold text-lcw-navy">{svc.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                            {svc.summary}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>
          </div>

          {/* 11. Related Articles */}
          {related.length > 0 && (
            <div className="mt-12">
              <h2 className="text-xl font-bold text-lcw-navy">Related Guides</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {related.map((item) => (
                  <Link
                    key={item.postCode}
                    href={`/blog/${item.slug}`}
                    className="rounded-xl border border-slate-200 bg-lcw-white p-5 shadow-sm hover:border-lcw-blue"
                  >
                    <p className="text-sm font-bold text-lcw-navy">{item.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                      {item.excerpt}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* 12. Contact / Get a Quote CTA */}
          <div className="mt-12 rounded-2xl bg-lcw-navy p-8 text-lcw-white sm:flex sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-bold">
                Plan Your Engineering Requirement With LCW
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Schedule a site survey in {LCW_CONTACT.address}.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-3 sm:mt-0">
              <Link
                href="/quote"
                className="rounded-full bg-lcw-blue px-6 py-3 text-sm font-bold text-white hover:bg-blue-500"
              >
                Get a Free Quote
              </Link>
              <Link
                href="/contact"
                className="rounded-full border border-white/25 px-5 py-3 text-sm font-bold text-white hover:bg-white/10"
              >
                Contact Engineers
              </Link>
            </div>
          </div>
        </section>
      </article>
    </main>
  );
}

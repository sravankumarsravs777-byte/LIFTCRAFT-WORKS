import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import React from 'react';
import { Breadcrumbs } from '../../../../components/Breadcrumbs';
import {
  BLOG_CATEGORIES,
  getBlogCategoryBySlug,
} from '../../../../lib/blog-categories';
import {
  getPublishedBlogCategories,
  getPublishedBlogPosts,
  resolveCmsMediaUrl,
} from '../../../../lib/cms-api';
import { LCW_CONTACT } from '../../../../lib/contact-config';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams(): Array<{ slug: string }> {
  return BLOG_CATEGORIES.map((c) => ({ slug: c.slug }));
}

async function resolveCategoryMeta(slug: string) {
  const staticCat = getBlogCategoryBySlug(slug);
  const dbCats = await getPublishedBlogCategories();
  const dbCat = dbCats.find((c) => c.slug === slug);
  if (dbCat) {
    return {
      slug: dbCat.slug,
      label: dbCat.name,
      description:
        dbCat.description ||
        staticCat?.description ||
        `Technical articles in ${dbCat.name} by LIFTCRAFT WORKS.`,
      queryParam: dbCat.enumKey || dbCat.slug,
    };
  }
  if (staticCat) {
    return {
      slug: staticCat.slug,
      label: staticCat.label,
      description: staticCat.description,
      queryParam: staticCat.enumValue,
    };
  }
  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await resolveCategoryMeta(slug);
  if (!category) return {};
  return {
    title: `${category.label} | LIFTCRAFT WORKS Engineering Blog`,
    description: category.description,
    alternates: {
      canonical: `${LCW_CONTACT.website}/blog/category/${category.slug}`,
    },
  };
}

export default async function BlogCategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [category, dbCats] = await Promise.all([
    resolveCategoryMeta(slug),
    getPublishedBlogCategories(),
  ]);
  if (!category) {
    notFound();
  }

  const posts = await getPublishedBlogPosts(category.queryParam);
  const navCats =
    dbCats.length > 0
      ? dbCats.map((c) => ({ slug: c.slug, label: c.name }))
      : BLOG_CATEGORIES.map((c) => ({ slug: c.slug, label: c.label }));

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
      {
        '@type': 'ListItem',
        position: 3,
        name: category.label,
        item: `${LCW_CONTACT.website}/blog/category/${category.slug}`,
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
            items={[
              { label: 'Home', href: '/' },
              { label: 'Engineering Blog', href: '/blog' },
              { label: category.label },
            ]}
          />
          <p className="mt-5 text-xs font-bold uppercase tracking-widest text-blue-300">
            Blog Category
          </p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            {category.label}
          </h1>
          <p className="mt-3 max-w-2xl text-base text-slate-300">
            {category.description}
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <nav aria-label="Blog Categories" className="flex flex-wrap gap-2">
          <Link
            href="/blog"
            className="rounded-full border border-slate-200 bg-lcw-white px-4 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
          >
            All Topics
          </Link>
          {navCats.map((c) => (
            <Link
              key={c.slug}
              href={`/blog/category/${c.slug}`}
              className={`rounded-full px-4 py-2 text-xs font-bold ${
                c.slug === category.slug
                  ? 'bg-lcw-navy text-lcw-white'
                  : 'border border-slate-200 bg-lcw-white text-lcw-navy hover:border-lcw-blue'
              }`}
            >
              {c.label}
            </Link>
          ))}
        </nav>

        {posts.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-slate-200 bg-lcw-white p-8 shadow-sm">
            <h2 className="text-lg font-bold text-lcw-navy">
              No published articles in {category.label} yet
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Articles published under {category.label} in the CMS will render here
              automatically.
            </p>
            <Link
              href="/quote"
              className="mt-5 inline-block rounded-full bg-lcw-blue px-5 py-2.5 text-xs font-bold text-white"
            >
              Consult Our Engineers
            </Link>
          </div>
        ) : (
          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => {
              const coverUrl = resolveCmsMediaUrl(post.coverImageUrl);
              const focal = post.coverFocalPoint || { x: 50, y: 50 };
              return (
                <article
                  key={post.postCode}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-sm"
                >
                  {coverUrl && (
                    <Link
                      href={`/blog/${post.slug}`}
                      className="block aspect-[16/9] w-full overflow-hidden bg-lcw-navy"
                    >
                      <img
                        src={coverUrl}
                        alt={post.coverAlt || post.title}
                        width={800}
                        height={450}
                        loading="lazy"
                        decoding="async"
                        style={{ objectPosition: `${focal.x}% ${focal.y}%` }}
                        className="h-full w-full object-cover"
                      />
                    </Link>
                  )}
                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-lcw-blue">
                        <span>{category.label}</span>
                        <span className="text-slate-600">
                          {post.readingTimeMinutes || 1} min read
                        </span>
                      </div>
                      <h2 className="mt-2 text-lg font-bold text-lcw-navy">
                        <Link href={`/blog/${post.slug}`} className="hover:text-lcw-blue">
                          {post.title}
                        </Link>
                      </h2>
                      <p className="mt-2 text-sm text-slate-600">{post.excerpt}</p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                      <span>{post.authorName}</span>
                      <Link
                        href={`/blog/${post.slug}`}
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
      </section>
    </main>
  );
}

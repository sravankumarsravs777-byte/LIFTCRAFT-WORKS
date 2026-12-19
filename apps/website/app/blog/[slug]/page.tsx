import type { Metadata } from 'next';
import BlogArticleClient from '../../../components/BlogArticleClient';
import { getPublishedBlogPosts,getPublishedBlogPost,resolveCmsMediaUrl } from '../../../lib/cms-api';
import { LCW_CONTACT } from '../../../lib/contact-config';
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const posts = await getPublishedBlogPosts();
  if (!posts || posts.length === 0) {
    return [{ slug: 'engineering-guide' }];
  }
  return posts.filter(post => post.slug !== 'read').map((post) => ({ slug: post.slug })).concat([{slug:'engineering-guide'}]).filter((post,index,all)=>all.findIndex(x=>x.slug===post.slug)===index);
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


export default async function BlogDetailPage({params}: {params:Promise<{slug:string}>}) {
  const {slug} = await params;
  return <BlogArticleClient initialSlug={slug} />;
}

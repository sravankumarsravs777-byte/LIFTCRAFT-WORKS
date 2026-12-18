import type { Metadata } from 'next';
import BlogLiveIndex from '../../../../components/BlogLiveIndex';
import { BLOG_CATEGORIES,getBlogCategoryBySlug } from '../../../../lib/blog-categories';
import { LCW_CONTACT } from '../../../../lib/contact-config';
export const dynamic = 'force-static';
export const dynamicParams = false;
export function generateStaticParams() {return BLOG_CATEGORIES.map(c=>({slug:c.slug}));}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata> {
  const {slug}=await params; const cat=getBlogCategoryBySlug(slug);
  return cat ? {title:cat.label+' | LIFTCRAFT WORKS Engineering Blog',description:cat.description,alternates:{canonical:LCW_CONTACT.website+'/blog/category/'+slug}} : {};
}
export default async function BlogCategoryPage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  return <BlogLiveIndex initialCategory={slug} />;
}

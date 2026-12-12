'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { BlogCategory, MediaFolder, WebsiteContentStatus } from '@lcw/shared';
import { CrmShell } from '../../../components/CrmShell';
import { StatusBadge } from '../../../components/StatusBadge';
import { BlogPreviewModal } from '../../../components/blog/BlogPreviewModal';
import {
  CoverImageState,
  CoverImageUploader,
} from '../../../components/blog/CoverImageUploader';
import { MediaPickerModal } from '../../../components/blog/MediaPickerModal';
import { RichTextArticleEditor } from '../../../components/blog/RichTextArticleEditor';
import {
  BlogSeoState,
  SeoAnalyticsPanel,
} from '../../../components/blog/SeoAnalyticsPanel';
import { useToast } from '../../../components/ui/ToastProvider';
import { useAuth } from '../../../hooks/useAuth';
import { apiFetch } from '../../../modules/api-client';

interface CategoryItem {
  _id: string;
  slug: string;
  name: string;
  enumKey?: BlogCategory;
  isActive: boolean;
}

interface AuthorItem {
  _id: string;
  slug: string;
  name: string;
  roleTitle: string;
  avatarUrl?: string;
}

interface RevisionItem {
  _id: string;
  revisionNumber: number;
  note?: string;
  createdAt: string;
  changedBy?: { fullName: string };
}

interface BlogArticleDetail {
  _id: string;
  postCode: string;
  title: string;
  slug: string;
  category: BlogCategory;
  categorySlug?: string;
  excerpt: string;
  contentHtml: string;
  contentJson?: Record<string, unknown>;
  coverMediaId?: string;
  coverImageUrl?: string;
  coverAlt?: string;
  coverCaption?: string;
  coverCredit?: string;
  coverFocalPoint?: { x: number; y: number };
  coverCropAspect?: string;
  authorId?: string;
  authorName: string;
  authorRoleTitle?: string;
  authorAvatarUrl?: string;
  tags: string[];
  relatedServiceSlugs?: string[];
  downloadableResources?: Array<{ label: string; url: string; mediaId?: string }>;
  featured?: boolean;
  seoTitle?: string;
  metaDescription?: string;
  focusKeyword?: string;
  secondaryKeywords?: string[];
  canonicalUrl?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  noIndex?: boolean;
  includeInSitemap?: boolean;
  status: WebsiteContentStatus;
  scheduledPublishAt?: string;
  publishedAt?: string;
  revisionNumber: number;
  viewCount?: number;
  updatedAt?: string;
}

const SERVICE_SLUG_CHOICES = [
  { slug: 'passenger-elevators', label: 'Passenger Elevators' },
  { slug: 'home-elevators', label: 'Home Elevators' },
  { slug: 'hospital-elevators', label: 'Hospital Elevators' },
  { slug: 'goods-elevators', label: 'Goods Elevators' },
  { slug: 'elevator-amc-services', label: 'Elevator AMC Services' },
  { slug: 'elevator-modernization', label: 'Elevator Modernization' },
  { slug: 'cctv-camera-installation', label: 'CCTV Camera Installation' },
  { slug: 'ip-camera-systems', label: 'IP Camera Systems' },
  { slug: 'access-control-systems', label: 'Access Control Systems' },
  { slug: 'commercial-electrical-services', label: 'Commercial Electrical Services' },
  { slug: 'electrical-safety-inspection', label: 'Electrical Safety Inspection' },
];

function BlogEditorStudioInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const articleIdParam = searchParams.get('id') || undefined;

  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canWrite = hasPermission('blog.write');
  const canPublish = hasPermission('blog.publish');

  const [articleId, setArticleId] = useState<string | undefined>(articleIdParam);
  const [postCode, setPostCode] = useState<string>('');
  const [status, setStatus] = useState<WebsiteContentStatus>(WebsiteContentStatus.DRAFT);
  const [revisionNumber, setRevisionNumber] = useState<number>(1);
  const [publishedAt, setPublishedAt] = useState<string | undefined>(undefined);

  const [title, setTitle] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [contentJson, setContentJson] = useState<Record<string, unknown> | undefined>(
    undefined,
  );
  const [wordCount, setWordCount] = useState(0);
  const [readingTimeMinutes, setReadingTimeMinutes] = useState(1);
  const [missingAltCount, setMissingAltCount] = useState(0);

  const [category, setCategory] = useState<BlogCategory>(BlogCategory.ELEVATOR_KNOWLEDGE);
  const [categorySlug, setCategorySlug] = useState<string>('elevator-knowledge');
  const [authorId, setAuthorId] = useState<string>('');
  const [authorName, setAuthorName] = useState('LIFTCRAFT WORKS Engineering Team');
  const [authorRoleTitle, setAuthorRoleTitle] = useState('');
  const [featured, setFeatured] = useState(false);
  const [tagsInput, setTagsInput] = useState('');
  const [relatedServices, setRelatedServices] = useState<string[]>([]);
  const [resources, setResources] = useState<
    Array<{ label: string; url: string; mediaId?: string }>
  >([]);
  const [scheduledDate, setScheduledDate] = useState('');

  const [cover, setCover] = useState<CoverImageState>({
    coverAlt: '',
    coverCaption: '',
    coverCredit: '',
    coverFocalPoint: { x: 50, y: 50 },
    coverCropAspect: '16:9',
  });

  const [seo, setSeo] = useState<BlogSeoState>({
    seoTitle: '',
    metaDescription: '',
    slug: '',
    focusKeyword: '',
    secondaryKeywords: '',
    canonicalUrl: '',
    ogTitle: '',
    ogDescription: '',
    ogImageUrl: '',
    noIndex: false,
    includeInSitemap: true,
  });

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [authors, setAuthors] = useState<AuthorItem[]>([]);
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedText, setLastSavedText] = useState<string>('');

  const [previewOpen, setPreviewOpen] = useState(false);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [assistOpen, setAssistOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [resourcePickerOpen, setResourcePickerOpen] = useState(false);
  const [assistResult, setAssistResult] = useState<{
    suggestedSeoTitle: string;
    suggestedMetaDescription: string;
    suggestedAltText: string;
    outlineHtml: string;
  } | null>(null);
  const [assistLoading, setAssistLoading] = useState(false);

  const autosaveKey = useMemo(
    () => `lcw_blog_autosave_${articleId || 'new'}`,
    [articleId],
  );

  const loadMeta = useCallback(async () => {
    const [cats, auths] = await Promise.all([
      apiFetch<CategoryItem[]>('/cms/blog/categories'),
      apiFetch<AuthorItem[]>('/cms/blog/authors'),
    ]);
    setCategories(cats || []);
    setAuthors(auths || []);
    if (!articleIdParam && auths?.length) {
      setAuthorId(auths[0]._id);
      setAuthorName(auths[0].name);
      setAuthorRoleTitle(auths[0].roleTitle);
    }
  }, [articleIdParam]);

  const loadArticle = useCallback(async (id: string) => {
    const post = await apiFetch<BlogArticleDetail>(`/cms/blog/${id}`);
    setArticleId(post._id);
    setPostCode(post.postCode);
    setStatus(post.status);
    setRevisionNumber(post.revisionNumber || 1);
    setPublishedAt(post.publishedAt);
    setTitle(post.title);
    setExcerpt(post.excerpt);
    setContentHtml(post.contentHtml || '');
    setContentJson(post.contentJson);
    setCategory(post.category);
    setCategorySlug(post.categorySlug || '');
    setAuthorId(post.authorId || '');
    setAuthorName(post.authorName);
    setAuthorRoleTitle(post.authorRoleTitle || '');
    setFeatured(Boolean(post.featured));
    setTagsInput((post.tags || []).join(', '));
    setRelatedServices(post.relatedServiceSlugs || []);
    setResources(post.downloadableResources || []);
    setScheduledDate(
      post.scheduledPublishAt
        ? new Date(post.scheduledPublishAt).toISOString().slice(0, 16)
        : '',
    );
    setCover({
      coverMediaId: post.coverMediaId,
      coverImageUrl: post.coverImageUrl,
      coverAlt: post.coverAlt || '',
      coverCaption: post.coverCaption || '',
      coverCredit: post.coverCredit || '',
      coverFocalPoint: post.coverFocalPoint || { x: 50, y: 50 },
      coverCropAspect:
        (post.coverCropAspect as '16:9' | '4:3' | '21:9') || '16:9',
    });
    setSeo({
      seoTitle: post.seoTitle || '',
      metaDescription: post.metaDescription || '',
      slug: post.slug || '',
      focusKeyword: post.focusKeyword || '',
      secondaryKeywords: (post.secondaryKeywords || []).join(', '),
      canonicalUrl: post.canonicalUrl || '',
      ogTitle: post.ogTitle || '',
      ogDescription: post.ogDescription || '',
      ogImageUrl: post.ogImageUrl || '',
      noIndex: Boolean(post.noIndex),
      includeInSitemap: post.includeInSitemap ?? true,
    });
    setDirty(false);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await loadMeta();
        if (articleIdParam) {
          await loadArticle(articleIdParam);
        }
      } catch (err) {
        if (active) {
          showToast(
            err instanceof Error ? err.message : 'Unable to load blog studio',
            'error',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [articleIdParam, loadMeta, loadArticle, showToast]);

  // Browser unsaved-changes guard
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Periodic local autosave every 15s (never auto-publishes!)
  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          autosaveKey,
          JSON.stringify({
            savedAt: new Date().toISOString(),
            title,
            excerpt,
            contentHtml,
          }),
        );
        setLastSavedText(`Local snapshot ${new Date().toLocaleTimeString()}`);
      } catch {}
    }, 3000);
    return () => clearTimeout(timer);
  }, [dirty, autosaveKey, title, excerpt, contentHtml]);

  async function saveArticle(
    targetStatus?: WebsiteContentStatus,
    extraNote?: string,
  ) {
    if (!title.trim()) {
      showToast('Article title is required', 'error');
      return;
    }
    if (!excerpt.trim()) {
      showToast('Article summary / excerpt is required', 'error');
      return;
    }
    if (!contentHtml.trim() || contentHtml === '<p></p>') {
      showToast('Article body content cannot be empty', 'error');
      return;
    }
    if (
      targetStatus === WebsiteContentStatus.SCHEDULED &&
      !scheduledDate
    ) {
      showToast('Select a future date & time to schedule publishing', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        slug: seo.slug.trim() || undefined,
        category,
        categorySlug: categorySlug || undefined,
        excerpt: excerpt.trim(),
        contentHtml,
        contentJson,
        coverMediaId: cover.coverMediaId,
        coverImageUrl: cover.coverImageUrl,
        coverAlt: cover.coverAlt,
        coverCaption: cover.coverCaption,
        coverCredit: cover.coverCredit,
        coverFocalPoint: cover.coverFocalPoint,
        coverCropAspect: cover.coverCropAspect,
        authorId: authorId || undefined,
        authorName,
        authorRoleTitle: authorRoleTitle || undefined,
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        relatedServiceSlugs: relatedServices,
        downloadableResources: resources,
        featured,
        seoTitle: seo.seoTitle.trim() || undefined,
        metaDescription: seo.metaDescription.trim() || undefined,
        focusKeyword: seo.focusKeyword.trim() || undefined,
        secondaryKeywords: seo.secondaryKeywords
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
        canonicalUrl: seo.canonicalUrl.trim() || undefined,
        ogTitle: seo.ogTitle.trim() || undefined,
        ogDescription: seo.ogDescription.trim() || undefined,
        ogImageUrl: seo.ogImageUrl.trim() || undefined,
        noIndex: seo.noIndex,
        includeInSitemap: seo.includeInSitemap,
        scheduledPublishAt: scheduledDate
          ? new Date(scheduledDate).toISOString()
          : undefined,
        ...(targetStatus ? { status: targetStatus } : {}),
      };

      let saved: BlogArticleDetail;
      if (articleId) {
        saved = await apiFetch<BlogArticleDetail>(`/cms/blog/${articleId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...payload,
            note: extraNote || (targetStatus ? `Status -> ${targetStatus}` : 'Draft updated'),
          }),
        });
      } else {
        saved = await apiFetch<BlogArticleDetail>('/cms/blog', {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            status: targetStatus || WebsiteContentStatus.DRAFT,
          }),
        });
        router.replace(`/blog-cms/editor?id=${saved._id}`);
      }

      setArticleId(saved._id);
      setPostCode(saved.postCode);
      setStatus(saved.status);
      setRevisionNumber(saved.revisionNumber);
      setPublishedAt(saved.publishedAt);
      setSeo((prev) => ({ ...prev, slug: saved.slug }));
      setDirty(false);
      setLastSavedText(`Saved Rev #${saved.revisionNumber} at ${new Date().toLocaleTimeString()}`);
      if (typeof window !== 'undefined') localStorage.removeItem(autosaveKey);
      showToast(
        targetStatus === WebsiteContentStatus.PUBLISHED
          ? 'Article published to live website'
          : `Saved (${saved.status})`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
      setScheduleOpen(false);
    }
  }

  async function openRevisions() {
    if (!articleId) {
      showToast('Save a draft first to view revision history', 'error');
      return;
    }
    try {
      const list = await apiFetch<RevisionItem[]>(`/cms/blog/${articleId}/revisions`);
      setRevisions(list || []);
      setRevisionsOpen(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load revisions', 'error');
    }
  }

  async function handleRestoreRevision(revId: string) {
    if (!articleId) return;
    try {
      await apiFetch(`/cms/blog/${articleId}/revisions/${revId}/restore`, {
        method: 'POST',
      });
      await loadArticle(articleId);
      setRevisionsOpen(false);
      showToast('Previous revision restored as active version', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed', 'error');
    }
  }

  async function runAiAssist() {
    setAssistLoading(true);
    try {
      const res = await apiFetch<{
        suggestedSeoTitle: string;
        suggestedMetaDescription: string;
        suggestedAltText: string;
        outlineHtml: string;
      }>('/cms/blog/ai-assist', {
        method: 'POST',
        body: JSON.stringify({
          title: title || 'Engineering Technical Guide',
          category,
          focusKeyword: seo.focusKeyword || undefined,
          contentHtml,
        }),
      });
      setAssistResult(res);
      setAssistOpen(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Assistant unavailable', 'error');
    } finally {
      setAssistLoading(false);
    }
  }

  const activeCategoryLabel =
    categories.find((c) => c.slug === categorySlug || c.enumKey === category)?.name ||
    category.replace(/_/g, ' ');

  return (
    <CrmShell
      title={articleId ? `Article Studio — ${postCode || 'Editing'}` : 'Create Blog Article'}
      subtitle="Enterprise rich-text publishing workspace with Media Library integration, SEO checks & workflow controls"
      hidePageHeader
    >
      {/* Sticky Top Publishing Toolbar */}
      <div className="sticky top-16 z-20 -mx-4 mb-6 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-col gap-3 tablet:flex-row tablet:flex-wrap tablet:items-center tablet:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (
                  dirty &&
                  !window.confirm('You have unsaved changes. Leave the editor anyway?')
                ) {
                  return;
                }
                router.push('/blog-cms');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              &larr; All Articles
            </button>
            <StatusBadge status={status} />
            <span className="text-xs font-semibold text-slate-500">
              {postCode || 'New Draft'} &bull; Rev #{revisionNumber}
            </span>
            {dirty ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                Unsaved changes
              </span>
            ) : (
              lastSavedText && (
                <span className="text-[11px] font-medium text-emerald-700">
                  {lastSavedText}
                </span>
              )
            )}
          </div>

          <div
            className="flex max-w-full flex-wrap items-center gap-2 overflow-x-auto pb-1"
            role="toolbar"
            aria-label="Article publishing actions"
          >
            <button
              type="button"
              onClick={runAiAssist}
              disabled={assistLoading}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              {assistLoading ? 'Drafting...' : 'Writing Assistant'}
            </button>
            <button
              type="button"
              onClick={openRevisions}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              Versions
            </button>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              Preview
            </button>

            {canWrite && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    saveArticle(
                      status === WebsiteContentStatus.PUBLISHED
                        ? WebsiteContentStatus.PUBLISHED
                        : WebsiteContentStatus.DRAFT,
                    )
                  }
                  className="rounded-lg border border-lcw-blue bg-white px-3.5 py-1.5 text-xs font-bold text-lcw-blue hover:bg-lcw-light disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Draft'}
                </button>
                {status !== WebsiteContentStatus.REVIEW &&
                  status !== WebsiteContentStatus.PUBLISHED && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => saveArticle(WebsiteContentStatus.REVIEW)}
                      className="rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
                    >
                      Submit for Review
                    </button>
                  )}
              </>
            )}

            {canPublish && (
              <>
                {status === WebsiteContentStatus.REVIEW && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveArticle(WebsiteContentStatus.APPROVED)}
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Approve
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setScheduleOpen((v) => !v)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
                >
                  Schedule
                </button>
                {status !== WebsiteContentStatus.PUBLISHED ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveArticle(WebsiteContentStatus.PUBLISHED)}
                    className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                  >
                    Publish
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveArticle(WebsiteContentStatus.UNPUBLISHED)}
                    className="rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    Unpublish
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Inline Schedule Popover Bar */}
        {scheduleOpen && canPublish && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-lcw-bg px-4 py-2.5 text-xs">
            <label className="font-bold text-lcw-navy">
              Schedule Publication Date &amp; Time:
            </label>
            <input
              type="datetime-local"
              value={scheduledDate}
              onChange={(e) => {
                setScheduledDate(e.target.value);
                setDirty(true);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => saveArticle(WebsiteContentStatus.SCHEDULED)}
              className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-white"
            >
              Confirm Schedule
            </button>
            <button
              type="button"
              onClick={() => setScheduleOpen(false)}
              className="text-xs font-semibold text-slate-500"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading Article Studio...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT: Main Article Studio */}
          <div className="space-y-5 lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Article Title (Rendered as Page H1)
                </label>
                <input
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Enter a clear, authoritative engineering article title..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3 text-xl font-extrabold text-lcw-navy placeholder:text-slate-300 focus:border-lcw-blue focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Article Summary / Excerpt
                </label>
                <textarea
                  rows={2}
                  value={excerpt}
                  onChange={(e) => {
                    setExcerpt(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="2–3 sentence executive summary displayed at top of article and in category cards..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none"
                />
              </div>
            </div>

            <CoverImageUploader
              value={cover}
              onChange={(next) => {
                setCover(next);
                setDirty(true);
              }}
            />

            <RichTextArticleEditor
              contentHtml={contentHtml}
              onChange={({
                html,
                json,
                wordCount: wc,
                readingTimeMinutes: rtm,
                missingAltCount: mac,
              }) => {
                setContentHtml(html);
                setContentJson(json);
                setWordCount(wc);
                setReadingTimeMinutes(rtm);
                setMissingAltCount(mac);
                setDirty(true);
              }}
            />
          </div>

          {/* RIGHT: Publishing, Taxonomy & SEO Sidebar */}
          <div className="space-y-5 lg:col-span-4">
            {/* Publishing & Author */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-lcw-navy">
                Publishing &amp; Classification
              </h3>

              <div>
                <label className="block text-[11px] font-bold text-lcw-navy">
                  Category
                </label>
                <select
                  value={categorySlug || category}
                  onChange={(e) => {
                    const picked = categories.find(
                      (c) => c.slug === e.target.value || c.enumKey === e.target.value,
                    );
                    if (picked) {
                      setCategorySlug(picked.slug);
                      setCategory(picked.enumKey || BlogCategory.INDUSTRY_UPDATES);
                    } else {
                      setCategory(e.target.value as BlogCategory);
                    }
                    setDirty(true);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-lcw-navy"
                >
                  {categories.length > 0
                    ? categories
                        .filter((c) => c.isActive || c.slug === categorySlug)
                        .map((c) => (
                          <option key={c._id} value={c.slug}>
                            {c.name}
                          </option>
                        ))
                    : Object.values(BlogCategory).map((c) => (
                        <option key={c} value={c}>
                          {c.replace(/_/g, ' ')}
                        </option>
                      ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-lcw-navy">
                  Author Profile
                </label>
                <select
                  value={authorId}
                  onChange={(e) => {
                    const found = authors.find((a) => a._id === e.target.value);
                    setAuthorId(e.target.value);
                    if (found) {
                      setAuthorName(found.name);
                      setAuthorRoleTitle(found.roleTitle);
                    }
                    setDirty(true);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-lcw-navy"
                >
                  {authors.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.name} ({a.roleTitle})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-lcw-navy">
                  Tags (comma-separated)
                </label>
                <input
                  value={tagsInput}
                  onChange={(e) => {
                    setTagsInput(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="elevator, amc, safety, hyderabad"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-lcw-navy">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => {
                    setFeatured(e.target.checked);
                    setDirty(true);
                  }}
                />
                Mark as Featured Article on Website
              </label>

              {publishedAt && (
                <p className="text-[11px] text-slate-500">
                  Published: {new Date(publishedAt).toLocaleString()}
                </p>
              )}

              {articleId && canPublish && status !== WebsiteContentStatus.ARCHIVED && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveArticle(WebsiteContentStatus.ARCHIVED)}
                  className="w-full rounded-lg border border-slate-200 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Archive Article
                </button>
              )}
            </div>

            {/* Related Services & Downloadable Resources */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-lcw-navy">
                Related LCW Services &amp; Downloads
              </h3>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-2.5">
                {SERVICE_SLUG_CHOICES.map((svc) => {
                  const checked = relatedServices.includes(svc.slug);
                  return (
                    <label
                      key={svc.slug}
                      className="flex items-center gap-2 text-xs text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setRelatedServices((prev) =>
                            e.target.checked
                              ? [...prev, svc.slug]
                              : prev.filter((s) => s !== svc.slug),
                          );
                          setDirty(true);
                        }}
                      />
                      {svc.label}
                    </label>
                  );
                })}
              </div>

              <div className="pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-lcw-navy">
                    Downloadable Brochures / PDFs
                  </span>
                  <button
                    type="button"
                    onClick={() => setResourcePickerOpen(true)}
                    className="text-xs font-bold text-lcw-blue hover:underline"
                  >
                    + Attach PDF
                  </button>
                </div>
                {resources.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {resources.map((res, idx) => (
                      <li
                        key={idx}
                        className="flex items-center justify-between gap-2 rounded-lg bg-lcw-bg px-2.5 py-1.5 text-xs"
                      >
                        <input
                          value={res.label}
                          onChange={(e) => {
                            const val = e.target.value;
                            setResources((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, label: val } : r)),
                            );
                            setDirty(true);
                          }}
                          className="flex-1 bg-transparent font-medium text-lcw-navy focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setResources((prev) => prev.filter((_, i) => i !== idx));
                            setDirty(true);
                          }}
                          className="text-[11px] font-semibold text-red-600"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Expandable SEO Panel */}
            <SeoAnalyticsPanel
              articleId={articleId}
              articleTitle={title}
              excerpt={excerpt}
              coverImageUrl={cover.coverImageUrl}
              coverAlt={cover.coverAlt}
              missingInlineAltCount={missingAltCount}
              wordCount={wordCount}
              seo={seo}
              onChange={(next) => {
                setSeo(next);
                setDirty(true);
              }}
            />
          </div>
        </div>
      )}

      {/* Preview Modal */}
      <BlogPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={title}
        categoryLabel={activeCategoryLabel}
        excerpt={excerpt}
        contentHtml={contentHtml}
        coverImageUrl={cover.coverImageUrl}
        coverAlt={cover.coverAlt}
        coverCaption={cover.coverCaption}
        coverCredit={cover.coverCredit}
        coverFocalPoint={cover.coverFocalPoint}
        authorName={authorName}
        authorRoleTitle={authorRoleTitle}
        readingTimeMinutes={readingTimeMinutes}
        tags={tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)}
      />

      {/* Revision History Modal */}
      {revisionsOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-lcw-navy/60 p-0 sm:items-center sm:p-4">
          <div className="max-h-[94dvh] w-full max-w-lg overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[80vh] sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-bold text-lcw-navy">
                Article Version History
              </h3>
              <button
                type="button"
                onClick={() => setRevisionsOpen(false)}
                className="text-xs font-semibold text-slate-500"
              >
                Close
              </button>
            </div>
            <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto p-5">
              {revisions.length === 0 ? (
                <p className="text-xs text-slate-500">No revisions recorded yet.</p>
              ) : (
                revisions.map((rev) => (
                  <div
                    key={rev._id}
                    className="flex items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-lcw-navy">
                        Revision #{rev.revisionNumber}
                      </p>
                      <p className="text-slate-600">{rev.note || 'Updated article'}</p>
                      <p className="text-[11px] text-slate-400">
                        {rev.changedBy?.fullName || 'Staff'} &bull;{' '}
                        {new Date(rev.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => handleRestoreRevision(rev._id)}
                        className="rounded-lg border border-lcw-blue px-3 py-1 font-bold text-lcw-blue hover:bg-lcw-light"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Human-in-the-loop Writing Assistant Drawer */}
      {assistOpen && assistResult && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-lcw-navy/60 p-0 sm:items-center sm:p-4">
          <div className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-4 shadow-2xl space-y-4 sm:max-h-[90vh] sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-lcw-navy">
                  LCW Writing &amp; SEO Assistant
                </h3>
                <p className="text-xs text-slate-500">
                  Review suggestions before applying. Content is never auto-published.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssistOpen(false)}
                className="text-xs font-semibold text-slate-500"
              >
                Close
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <strong className="text-lcw-navy">Suggested SEO Title</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setSeo((s) => ({ ...s, seoTitle: assistResult.suggestedSeoTitle }));
                      setDirty(true);
                    }}
                    className="font-bold text-lcw-blue hover:underline"
                  >
                    Apply Title
                  </button>
                </div>
                <p className="mt-1 text-slate-700">{assistResult.suggestedSeoTitle}</p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <strong className="text-lcw-navy">Suggested Meta Description</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setSeo((s) => ({
                        ...s,
                        metaDescription: assistResult.suggestedMetaDescription,
                      }));
                      setDirty(true);
                    }}
                    className="font-bold text-lcw-blue hover:underline"
                  >
                    Apply Meta
                  </button>
                </div>
                <p className="mt-1 text-slate-700">
                  {assistResult.suggestedMetaDescription}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <strong className="text-lcw-navy">Suggested Cover Alt Text</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setCover((c) => ({ ...c, coverAlt: assistResult.suggestedAltText }));
                      setDirty(true);
                    }}
                    className="font-bold text-lcw-blue hover:underline"
                  >
                    Apply Alt Text
                  </button>
                </div>
                <p className="mt-1 text-slate-700">{assistResult.suggestedAltText}</p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <strong className="text-lcw-navy">Structured Section Outline (H2/H3)</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setContentHtml((prev) =>
                        prev && prev !== '<p></p>'
                          ? `${prev}${assistResult.outlineHtml}`
                          : assistResult.outlineHtml,
                      );
                      setDirty(true);
                      setAssistOpen(false);
                    }}
                    className="rounded-lg bg-lcw-blue px-3 py-1 font-bold text-white"
                  >
                    Insert Outline into Draft
                  </button>
                </div>
                <div
                  className="mt-2 max-h-40 overflow-y-auto rounded bg-lcw-bg p-3 text-slate-700 [&_h2]:font-bold [&_h3]:font-semibold"
                  dangerouslySetInnerHTML={{ __html: assistResult.outlineHtml }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={resourcePickerOpen}
        onClose={() => setResourcePickerOpen(false)}
        onSelect={(asset) => {
          setResources((prev) => [
            ...prev,
            { label: asset.title || asset.originalName, url: asset.publicUrl, mediaId: asset._id },
          ]);
          setDirty(true);
        }}
        defaultFolder={MediaFolder.BLOGS}
        defaultMimeGroup="pdf"
        title="Attach Downloadable Brochure / Specification PDF"
      />
    </CrmShell>
  );
}

export default function BlogEditorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-lcw-bg text-sm font-semibold text-lcw-navy">
          Loading Blog Studio...
        </div>
      }
    >
      <BlogEditorStudioInner />
    </Suspense>
  );
}

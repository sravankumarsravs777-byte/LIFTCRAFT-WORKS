'use client';

import React, { useEffect, useState } from 'react';
import { MediaFolder } from '@lcw/shared';
import { apiFetch, getApiBaseUrl } from '../../modules/api-client';
import { MediaPickerModal } from './MediaPickerModal';

export interface BlogSeoState {
  seoTitle: string;
  metaDescription: string;
  slug: string;
  focusKeyword: string;
  secondaryKeywords: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  noIndex: boolean;
  includeInSitemap: boolean;
}

interface SeoAnalyticsPanelProps {
  articleId?: string;
  articleTitle: string;
  excerpt: string;
  coverImageUrl?: string;
  coverAlt: string;
  missingInlineAltCount: number;
  wordCount: number;
  seo: BlogSeoState;
  onChange: (next: BlogSeoState) => void;
}

export function SeoAnalyticsPanel({
  articleId,
  articleTitle,
  excerpt,
  coverImageUrl,
  coverAlt,
  missingInlineAltCount,
  wordCount,
  seo,
  onChange,
}: SeoAnalyticsPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [ogPickerOpen, setOgPickerOpen] = useState(false);
  const [slugDuplicate, setSlugDuplicate] = useState(false);

  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');
  const effectiveTitle = seo.seoTitle.trim() || articleTitle.trim() || 'Untitled Engineering Article';
  const effectiveDesc =
    seo.metaDescription.trim() ||
    excerpt.trim() ||
    'Read technical specifications and safety guidance from LIFTCRAFT WORKS.';
  const effectiveSlug = seo.slug.trim() || 'article-slug';

  const [checkedSlug, setCheckedSlug] = useState('');
  async function checkSlug() {
    const clean = seo.slug.trim();
    if (!clean) return;
    try {
      const qs = new URLSearchParams({ slug: clean });
      if (articleId) qs.set('excludeId', articleId);
      const result = await apiFetch<{ available: boolean }>(`/cms/blog/check-slug?${qs.toString()}`);
      setSlugDuplicate(!result.available);
      setCheckedSlug(clean);
    } catch {
      setCheckedSlug('');
    }
  }

  const titleLen = effectiveTitle.length;
  const descLen = effectiveDesc.length;
  const kwLower = seo.focusKeyword.trim().toLowerCase();

  const checks: Array<{ ok: boolean; label: string; warnOnly?: boolean }> = [
    {
      ok: titleLen >= 30 && titleLen <= 60,
      label: `SEO Title length (${titleLen}/60 chars recommended)`,
    },
    {
      ok: descLen >= 100 && descLen <= 160,
      label: `Meta Description length (${descLen}/160 chars recommended)`,
    },
    {
      ok: Boolean(coverImageUrl),
      label: coverImageUrl ? 'Cover image attached' : 'Missing cover image',
    },
    {
      ok: !coverImageUrl || Boolean(coverAlt.trim()),
      label:
        !coverImageUrl || coverAlt.trim()
          ? 'Cover image alt text present'
          : 'Missing cover image alt text',
    },
    {
      ok: missingInlineAltCount === 0,
      label:
        missingInlineAltCount === 0
          ? 'All inline article images have alt text'
          : `${missingInlineAltCount} inline image(s) missing alt text`,
    },
    {
      ok: checkedSlug === seo.slug.trim() && !slugDuplicate,
      label: checkedSlug !== seo.slug.trim() ? 'URL slug not checked' : slugDuplicate ? 'Duplicate URL slug detected' : 'URL slug is unique',
    },
    {
      ok: !kwLower || effectiveTitle.toLowerCase().includes(kwLower),
      label: kwLower
        ? `Focus keyword "${seo.focusKeyword}" in title`
        : 'Add a focus keyword for topical check',
      warnOnly: true,
    },
    {
      ok: wordCount >= 300,
      label: `Content depth (${wordCount} words; 300+ recommended for guides)`,
      warnOnly: true,
    },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <div>
          <h3 className="text-sm font-bold text-lcw-navy">Advanced SEO &amp; Open Graph</h3>
          <p className="text-xs text-slate-500">
            Search snippet preview, metadata lengths &amp; indexation controls
          </p>
        </div>
        <span className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-lcw-navy">
          {expanded ? 'Collapse' : 'Expand'}
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-slate-200 p-5">
          {/* Google Search Snippet Preview */}
          <div className="rounded-xl border border-slate-200 bg-lcw-bg/60 p-4">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Search Result Preview
            </p>
            <p className="truncate text-xs text-emerald-700">
              https://liftcraftworks.in/blog/{effectiveSlug}
            </p>
            <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-blue-700">
              {effectiveTitle}
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{effectiveDesc}</p>
          </div>

          {/* Warnings & Checks */}
          <div className="space-y-1.5 rounded-xl border border-slate-200 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-lcw-navy">
              SEO Completeness Checks
            </p>
            {checks.map((chk, idx) => (
              <div key={idx} className="flex items-center gap-2 text-xs">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    chk.ok
                      ? 'bg-emerald-500'
                      : chk.warnOnly
                        ? 'bg-amber-500'
                        : 'bg-red-500'
                  }`}
                />
                <span className={chk.ok ? 'text-slate-700' : 'font-semibold text-lcw-navy'}>
                  {chk.label}
                </span>
              </div>
            ))}
          </div>

          {/* Fields */}
          <div>
            <div className="flex items-center justify-between text-[11px] font-bold text-lcw-navy">
              <label>URL Slug</label>
              {slugDuplicate && (
                <span className="text-red-600">Duplicate slug already in use</span>
              )}
            </div>
            <input
              value={seo.slug}
              onChange={(e) => onChange({ ...seo, slug: e.target.value })}
              placeholder="auto-generated-from-title"
              className={`mt-1 w-full rounded-lg border px-3 py-1.5 text-xs ${
                slugDuplicate ? 'border-red-400 bg-red-50' : 'border-slate-200'
              }`}
            />
            <button type="button" onClick={() => void checkSlug()} className="mt-1 rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue">Check URL slug</button>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] font-bold text-lcw-navy">
              <label>SEO Title</label>
              <span className={titleLen > 60 ? 'text-amber-600' : 'text-slate-500'}>
                {titleLen} / 60
              </span>
            </div>
            <input
              value={seo.seoTitle}
              onChange={(e) => onChange({ ...seo, seoTitle: e.target.value })}
              placeholder={articleTitle || 'SEO Title'}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] font-bold text-lcw-navy">
              <label>Meta Description</label>
              <span className={descLen > 160 ? 'text-amber-600' : 'text-slate-500'}>
                {descLen} / 160
              </span>
            </div>
            <textarea
              rows={2}
              value={seo.metaDescription}
              onChange={(e) => onChange({ ...seo, metaDescription: e.target.value })}
              placeholder="Concise summary shown in Google search snippets"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-bold text-lcw-navy">
                Focus Keyword
              </label>
              <input
                value={seo.focusKeyword}
                onChange={(e) => onChange({ ...seo, focusKeyword: e.target.value })}
                placeholder="e.g. passenger elevator amc"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-lcw-navy">
                Secondary Keywords
              </label>
              <input
                value={seo.secondaryKeywords}
                onChange={(e) => onChange({ ...seo, secondaryKeywords: e.target.value })}
                placeholder="comma-separated"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-lcw-navy">
              Canonical URL (Optional)
            </label>
            <input
              value={seo.canonicalUrl}
              onChange={(e) => onChange({ ...seo, canonicalUrl: e.target.value })}
              placeholder="https://liftcraftworks.in/blog/..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-lcw-navy">
              Open Graph &amp; Indexation
            </p>
            <input
              value={seo.ogTitle}
              onChange={(e) => onChange({ ...seo, ogTitle: e.target.value })}
              placeholder="Open Graph Title (defaults to SEO Title)"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <textarea
              rows={2}
              value={seo.ogDescription}
              onChange={(e) => onChange({ ...seo, ogDescription: e.target.value })}
              placeholder="Open Graph Description (defaults to Meta Description)"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <div className="flex gap-2">
              <input
                value={seo.ogImageUrl}
                onChange={(e) => onChange({ ...seo, ogImageUrl: e.target.value })}
                placeholder="Open Graph Image URL (defaults to Cover Image)"
                className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => setOgPickerOpen(true)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
              >
                Pick
              </button>
            </div>
            {seo.ogImageUrl && (
              <img
                src={
                  seo.ogImageUrl.startsWith('/api/')
                    ? `${apiOrigin}${seo.ogImageUrl}`
                    : seo.ogImageUrl
                }
                alt="OG Preview"
                className="h-24 w-44 rounded-lg border border-slate-200 object-cover"
              />
            )}

            <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium text-lcw-navy">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!seo.noIndex}
                  onChange={(e) => onChange({ ...seo, noIndex: !e.target.checked })}
                />
                Allow Search Indexing (index)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={seo.includeInSitemap}
                  onChange={(e) =>
                    onChange({ ...seo, includeInSitemap: e.target.checked })
                  }
                />
                Include in XML Sitemap
              </label>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={ogPickerOpen}
        onClose={() => setOgPickerOpen(false)}
        onSelect={(asset) =>
          onChange({ ...seo, ogImageUrl: asset.publicUrl })
        }
        defaultFolder={MediaFolder.BLOGS}
        defaultMimeGroup="image"
        title="Select Open Graph Social Image"
      />
    </div>
  );
}

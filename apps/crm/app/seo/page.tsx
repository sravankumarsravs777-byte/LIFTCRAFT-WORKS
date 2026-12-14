'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';

interface SeoRow {
  _id: string;
  routePath: string;
  seoTitle: string;
  metaDescription: string;
  canonicalUrl?: string;
  ogImageUrl?: string;
  socialDescription?: string;
  defaultImageAlt?: string;
  noIndex: boolean;
  includeInSitemap: boolean;
}

export default function SeoManagerPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canWrite = hasPermission('seo.write');

  const [rows, setRows] = useState<SeoRow[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [routePath, setRoutePath] = useState('/about');
  const [seoTitle, setSeoTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [ogImageUrl, setOgImageUrl] = useState('');
  const [socialDescription, setSocialDescription] = useState('');
  const [defaultImageAlt, setDefaultImageAlt] = useState('');
  const [noIndex, setNoIndex] = useState(false);
  const [includeInSitemap, setIncludeInSitemap] = useState(true);

  const loadSeo = useCallback(async () => {
    try {
      const res = await apiFetch<unknown>('/cms/seo');
      setRows(normalizePaginatedPayload<SeoRow>(res).data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load SEO settings', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadSeo();
  }, [loadSeo]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/cms/seo', {
        method: 'POST',
        body: JSON.stringify({
          routePath,
          seoTitle,
          metaDescription,
          canonicalUrl: canonicalUrl || undefined,
          ogImageUrl: ogImageUrl || undefined,
          socialDescription: socialDescription || undefined,
          defaultImageAlt: defaultImageAlt || undefined,
          noIndex,
          includeInSitemap,
        }),
      });
      showToast(`SEO rules saved for ${routePath}`, 'success');
      setModalOpen(false);
      await loadSeo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save SEO rule', 'error');
    }
  }

  const columns: ColumnDef<SeoRow>[] = [
    {
      key: 'route',
      header: 'Route Path',
      render: (r) => <span className="font-mono text-xs font-bold text-lcw-navy">{r.routePath}</span>,
    },
    {
      key: 'title',
      header: 'SEO Title & Meta Description',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.seoTitle}</p>
          <p className="line-clamp-1 text-xs text-slate-500">{r.metaDescription}</p>
        </div>
      ),
    },
    {
      key: 'index',
      header: 'Indexing & Sitemap',
      render: (r) => (
        <span className="text-xs font-semibold">
          {r.noIndex ? 'noindex' : 'index'} &bull;{' '}
          {r.includeInSitemap ? 'in sitemap' : 'excluded'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Edit',
      render: (r) =>
        canWrite ? (
          <button
            type="button"
            onClick={() => {
              setRoutePath(r.routePath);
              setSeoTitle(r.seoTitle);
              setMetaDescription(r.metaDescription);
              setCanonicalUrl(r.canonicalUrl || '');
              setOgImageUrl(r.ogImageUrl || '');
              setSocialDescription(r.socialDescription || '');
              setDefaultImageAlt(r.defaultImageAlt || '');
              setNoIndex(r.noIndex);
              setIncludeInSitemap(r.includeInSitemap);
              setModalOpen(true);
            }}
            className="rounded-lg border border-slate-200 px-3 py-1 text-[11px] font-bold text-lcw-navy hover:border-lcw-orange"
          >
            Edit SEO
          </button>
        ) : null,
    },
  ];

  return (
    <CrmShell
      superAdminOnly
      title="SEO Manager"
      subtitle="Configure per-route SEO titles, meta descriptions, canonical URLs, OG social tags, and sitemap inclusion"
      actions={
        canWrite && (
          <button
            type="button"
            onClick={() => {
              setRoutePath('/');
              setSeoTitle('');
              setMetaDescription('');
              setCanonicalUrl('');
              setOgImageUrl('');
              setSocialDescription('');
              setDefaultImageAlt('');
              setNoIndex(false);
              setIncludeInSitemap(true);
              setModalOpen(true);
            }}
            className="rounded-xl bg-lcw-orange px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#E67C00]"
          >
            + Configure Route SEO
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        emptyMessage="No custom SEO overrides configured yet; public defaults are active."
      />

      <Modal
        open={modalOpen}
        title="Configure Route SEO Metadata"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-lcw-navy">Route Path</label>
            <input
              required
              value={routePath}
              onChange={(e) => setRoutePath(e.target.value)}
              placeholder="/services/passenger-elevators"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-lcw-navy">SEO Title</label>
            <input
              required
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-lcw-navy">Meta Description</label>
            <textarea
              required
              rows={2}
              value={metaDescription}
              onChange={(e) => setMetaDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={canonicalUrl}
              onChange={(e) => setCanonicalUrl(e.target.value)}
              placeholder="Canonical URL override"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              value={ogImageUrl}
              onChange={(e) => setOgImageUrl(e.target.value)}
              placeholder="Open Graph Image URL"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <input
            value={defaultImageAlt}
            onChange={(e) => setDefaultImageAlt(e.target.value)}
            placeholder="Default Image Alt Text"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <div className="flex flex-wrap gap-6 pt-1 text-xs font-semibold text-lcw-navy">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeInSitemap}
                onChange={(e) => setIncludeInSitemap(e.target.checked)}
              />
              Include in sitemap.xml
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={noIndex}
                onChange={(e) => setNoIndex(e.target.checked)}
              />
              Mark noindex
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white"
            >
              Save SEO Settings
            </button>
          </div>
        </form>
      </Modal>
    </CrmShell>
  );
}

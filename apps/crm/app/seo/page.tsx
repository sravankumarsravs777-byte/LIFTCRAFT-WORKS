'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';
import { SEO_KEYWORD_TARGETS, mergeSeoRow } from '../../modules/seo-control';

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
  const { hasPermission, isSuperAdmin } = useAuth();
  const { showToast } = useToast();
  const canRead = isSuperAdmin && hasPermission('seo.read');
  const canWrite = canRead && hasPermission('seo.write');

  const [rows, setRows] = useState<SeoRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastLoaded, setLastLoaded] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const inFlight = useRef(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExisting, setEditingExisting] = useState(false);

  const [routePath, setRoutePath] = useState('/about');
  const [seoTitle, setSeoTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [ogImageUrl, setOgImageUrl] = useState('');
  const [socialDescription, setSocialDescription] = useState('');
  const [defaultImageAlt, setDefaultImageAlt] = useState('');
  const [noIndex, setNoIndex] = useState(false);
  const [includeInSitemap, setIncludeInSitemap] = useState(true);

  async function loadSeo() {
    if (!canRead || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const res = await apiFetch<unknown>('/cms/seo');
      setRows(normalizePaginatedPayload<SeoRow>(res).data);
      setLoaded(true);
      setLastLoaded(new Date().toLocaleString());
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load SEO settings', 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite || !loaded || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const saved = await apiFetch<SeoRow>('/cms/seo', {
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
      setModalOpen(false);
      if (saved?._id && saved.routePath) {
        setRows(current => mergeSeoRow(current, saved));
        showToast(`SEO rules saved for ${saved.routePath}`, 'success');
      } else {
        setLoaded(false);
        setLastLoaded(null);
        setRows([]);
        showToast('Saved. Refresh settings to confirm the current list.', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save SEO rule', 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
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
            disabled={busy}
            onClick={() => {
              setEditingExisting(true);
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
      loadHeaderCounts={false}
      title="SEO Control Center"
      subtitle="Manage website SEO settings, keyword targets and publishing from one place."
      actions={
        canRead && (
          <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={loadSeo} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-lcw-navy disabled:opacity-50">
            {busy ? 'Working…' : 'Refresh SEO settings'}
          </button>
          {canWrite && <button
            type="button"
            disabled={busy || !loaded}
            onClick={() => {
              setEditingExisting(false);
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
          </button>}
          </div>
        )
      }
    >
      {canRead ? <>
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-lcw-navy">Reports & rankings</h2>
          <p className="mt-1 text-xs text-slate-500">Open the original reporting tools when you need fresh data. No automatic or paid scans run here.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              ['Search Console', 'https://search.google.com/search-console?resource_id=sc-domain%3Aliftcraftworks.in'],
              ['Google Analytics', 'https://analytics.google.com/analytics/web/'],
              ['Google Business Profile', 'https://business.google.com/'],
              ['OpenSEO rank tracking', 'https://app.openseo.so/p/e0610ddc-2e6d-4d17-8790-88343a35fb0a/local-seo'],
            ].map(([label, href]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-lcw-blue">{label} ↗</a>)}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-lcw-navy">Publish original content</h2>
          <p className="mt-1 text-xs text-slate-500">Use existing CRM editors. Review the draft, publish explicitly, then verify the public page and sitemap after the approved website build.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {hasPermission('blog.read') && <Link prefetch={false} href="/blog-cms" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-lcw-blue">Blog CMS</Link>}
            {hasPermission('portfolio.read') && <Link prefetch={false} href="/portfolio" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-lcw-blue">Project portfolio</Link>}
            {hasPermission('cms.read') && <Link prefetch={false} href="/cms" className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-lcw-blue">Website CMS</Link>}
          </div>
        </section>
      </div>
      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-lcw-navy">Keyword-to-page map</h2>
          <input aria-label="Filter keyword map" placeholder="Filter keywords or routes" value={filter} onChange={e => setFilter(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
        </div>
        <p className="mt-1 text-xs text-slate-500">Target search intents, not measured rankings. Filtering is local and makes no API requests.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-slate-200"><th className="p-2">Search intent</th><th className="p-2">Target page</th></tr></thead>
            <tbody>{SEO_KEYWORD_TARGETS.filter(row => (row.keyword + ' ' + row.path).toLowerCase().includes(filter.trim().toLowerCase())).map(row =>
              <tr key={row.path} className="border-b border-slate-100"><td className="p-2 font-medium text-lcw-navy">{row.keyword}</td><td className="p-2"><a className="break-all text-lcw-blue underline" href={'https://liftcraftworks.in' + row.path} target="_blank" rel="noopener noreferrer">{row.path} ↗</a></td></tr>
            )}</tbody>
          </table>
        </div>
      </section>
      <section className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-slate-700">
        Saved route rules are not proof that live metadata changed. Some static routes do not consume every CRM override. Verify the generated HTML and sitemap after an approved website build.
      </section>
      <p className="mb-2 text-xs text-slate-500" role="status">{loaded ? 'Settings retrieved: ' + lastLoaded : 'Settings not loaded. Select Refresh SEO settings to retrieve saved rules.'}</p>
      {loaded && <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        loading={busy}
        emptyMessage="No custom SEO overrides returned; public defaults may be active."
      />}
      </> : <p className="text-sm text-slate-600">SEO read permission required.</p>}

      <Modal
        open={canWrite && modalOpen}
        title="Configure Route SEO Metadata"
        onClose={() => { if (!busy) setModalOpen(false); }}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-lcw-navy">Route Path</label>
            <input
              required
              value={routePath}
              readOnly={editingExisting}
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
              disabled={busy || !loaded}
              className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              Save SEO Settings
            </button>
          </div>
        </form>
      </Modal>
    </CrmShell>
  );
}

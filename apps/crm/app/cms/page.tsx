'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CMS_TEMPLATES, CmsSection as WebsiteSection, makeCustomSection } from './content-templates';
import { MediaFolder, WebsiteContentStatus, safeCmsUrl, youtubeVideoId } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { MediaPickerModal } from '../../components/blog/MediaPickerModal';
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog';
import { StatCard } from '../../components/ui/StatCard';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useToast } from '../../components/ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, getApiBaseUrl } from '../../modules/api-client';

function previewMedia(value?: string) {
  const url = safeCmsUrl(value);
  if (!url) return undefined;
  if (url.startsWith('/api/')) return getApiBaseUrl().replace(/\/api\/v1\/?$/, '') + url;
  if (url.startsWith('/')) return (typeof window !== 'undefined' && window.location.hostname.startsWith('staging.') ? 'https://staging.lcw-website.pages.dev' : 'https://liftcraftworks.in') + url;
  return url;
}


interface WebsitePageRow {
  _id: string;
  slug: string;
  title: string;
  pageType: string;
  isSystemPage: boolean;
  status: WebsiteContentStatus;
  revisionNumber: number;
  scheduledPublishAt?: string;
  publishedAt?: string;
  sections: WebsiteSection[];
}

interface RevisionRow {
  _id: string;
  revisionNumber: number;
  note?: string;
  createdAt: string;
  changedBy?: { fullName: string };
}

interface CmsStats {
  pages: { total: number; published: number };
  portfolio: { total: number; published: number };
  testimonials: { total: number; published: number };
  blogs: { total: number; published: number };
  seoConfigs: number;
}

export default function WebsiteCmsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canWrite = hasPermission('cms.write');
  const canPublish = hasPermission('cms.publish');

  const pagesTable = useServerTable<WebsitePageRow, { status: string }>({
    endpoint: '/cms/pages',
    initialSortBy: 'updatedAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '' },
  });
  const pages = pagesTable.rows;
  function openEditor(page: WebsitePageRow) {
    const defaults = CMS_TEMPLATES.find(t => t.slug === page.slug)?.sections || [];
    setEditing({...page, sections:[...(page.sections || []), ...defaults.filter(s => !(page.sections || []).some(existing => existing.key === s.key))]});
  }
  const [stats, setStats] = useState<CmsStats | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<WebsitePageRow | null>(null);
  const [revisions, setRevisions] = useState<RevisionRow[]>([]);
  const [revModalPage, setRevModalPage] = useState<WebsitePageRow | null>(null);
  const [previewPage, setPreviewPage] = useState<WebsitePageRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebsitePageRow | null>(null);
  const [sectionMediaIndex, setSectionMediaIndex] = useState<number | null>(null);
  const [sectionMediaItemIndex, setSectionMediaItemIndex] = useState<number | null>(null);

  const [newSlug, setNewSlug] = useState('home');
  const [newTitle, setNewTitle] = useState('Home page');
  const [newType, setNewType] = useState('HOME');

  const [scheduleDate, setScheduleDate] = useState('');

  const loadCms = pagesTable.reload;
  const loadCmsStats = useCallback(async () => {
    try {
      const cmsStats = await apiFetch<CmsStats>('/cms/stats');
      setStats(cmsStats);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load Website CMS',
        'error',
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast]);


  async function handleCreatePage(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await apiFetch<WebsitePageRow>('/cms/pages', {
        method: 'POST',
        body: JSON.stringify({
          slug: newSlug,
          title: newTitle,
          pageType: newType,
          sections: CMS_TEMPLATES.find(t => t.slug === newSlug)?.sections || [makeCustomSection([])],
          status: WebsiteContentStatus.DRAFT,
          openExisting: true,
        }),
      });
      showToast('Page editor opened', 'success');
      setCreateOpen(false);
      openEditor(created);

      await loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create page', 'error');
    }
  }

  async function handleUpdatePage(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/cms/pages/${editing._id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editing.title,
          pageType: editing.pageType,
          sections: editing.sections,
          note: 'Updated via CRM Website CMS',
        }),
      });
      showToast('Page saved & revision recorded', 'success');
      setEditing(null);
      await loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update page', 'error');
    }
  }

  async function changePublishStatus(
    page: WebsitePageRow,
    status: WebsiteContentStatus,
    scheduledPublishAt?: string,
  ) {
    try {
      await apiFetch(`/cms/pages/${page._id}/publish-status`, {
        method: 'POST',
        body: JSON.stringify({ status, scheduledPublishAt }),
      });
      showToast(`Page ${page.slug} set to ${status}`, 'success');
      await loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed', 'error');
    }
  }

  async function openRevisions(page: WebsitePageRow) {
    try {
      const list = await apiFetch<RevisionRow[]>(`/cms/pages/${page._id}/revisions`);
      setRevisions(list || []);
      setRevModalPage(page);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load revisions', 'error');
    }
  }

  async function handleRestoreRevision(revId: string) {
    if (!revModalPage) return;
    try {
      await apiFetch(`/cms/pages/${revModalPage._id}/revisions/${revId}/restore`, {
        method: 'POST',
      });
      showToast('Revision restored cleanly', 'success');
      setRevModalPage(null);
      await loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed', 'error');
    }
  }

  async function handleDeletePage() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/cms/pages/${deleteTarget._id}`, { method: 'DELETE' });
      showToast(`Deleted page ${deleteTarget.slug}`, 'success');
      setDeleteTarget(null);
      await loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete blocked', 'error');
    }
  }

  const columns: ColumnDef<WebsitePageRow>[] = [
    {
      key: 'title',
      header: 'Page',
      render: (r) => (
        <div>
          <p className="font-bold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            /{r.slug} &bull; Rev #{r.revisionNumber}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (r) => <span className="text-xs font-semibold">{r.pageType}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Workflow & Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewPage(r)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-lcw-navy hover:border-lcw-blue"
          >
            Preview
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => openEditor(r)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-lcw-navy hover:border-lcw-orange"
            >
              Edit
            </button>
          )}
          <button
            type="button"
            onClick={() => openRevisions(r)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
          >
            Revisions
          </button>
          {canPublish && r.status !== WebsiteContentStatus.PUBLISHED && (
            <button
              type="button"
              onClick={() => changePublishStatus(r, WebsiteContentStatus.PUBLISHED)}
              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
            >
              Publish
            </button>
          )}
          {canPublish && r.status === WebsiteContentStatus.PUBLISHED && (
            <button
              type="button"
              onClick={() => changePublishStatus(r, WebsiteContentStatus.UNPUBLISHED)}
              className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white"
            >
              Unpublish
            </button>
          )}
          {canPublish && !r.isSystemPage && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-600"
            >
              Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      superAdminOnly
      title="Website CMS Control Panel"
      subtitle="Edit website content, images and videos. Save, preview, and publish without a code change."
      actions={
        canWrite && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-xl bg-lcw-orange px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#E67C00]"
          >
            + Edit a Website Page
          </button>
        )
      }
    >
      <div className="mb-4 flex flex-wrap gap-2">{[['Portfolio','/portfolio'],['Testimonials','/testimonials-cms'],['Blog','/blog-cms'],['Media library','/media-library'],['SEO','/seo']].map(([label, href]) => <a key={href} href={href} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-lcw-navy">{label}</a>)}</div>
      <button type="button" onClick={() => void loadCmsStats()} className="mb-3 rounded-lg border border-lcw-blue px-3 py-2 text-xs font-bold text-lcw-blue">Load CMS totals</button>
      {stats && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard
            label="CMS Pages"
            value={stats.pages.total}
            hint={`${stats.pages.published} published`}
            icon="apps"
          />
          <StatCard
            label="Portfolio"
            value={stats.portfolio.total}
            hint={`${stats.portfolio.published} published`}
            icon="projects"
            href="/portfolio"
          />
          <StatCard
            label="Testimonials"
            value={stats.testimonials.total}
            hint={`${stats.testimonials.published} approved & live`}
            icon="leads"
            href="/testimonials-cms"
          />
          <StatCard
            label="Blog Articles"
            value={stats.blogs.total}
            hint={`${stats.blogs.published} published`}
            icon="quotations"
            href="/blog-cms"
          />
          <StatCard
            label="SEO Routes"
            value={stats.seoConfigs}
            hint="Configured metadata rules"
            icon="trendingUp"
            href="/seo"
          />
        </div>
      )}

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="Choose a website page to open its editor."
        {...pagesTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={pagesTable.search}
              onChange={pagesTable.setSearch}
              placeholder="Search page title, slug, or type..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={pagesTable.setFilter}
              onResetFilters={pagesTable.resetAll}
              fields={[
                {
                  key: 'status',
                  label: 'Status',
                  value: pagesTable.filters.status,
                  options: Object.values(WebsiteContentStatus).map((st) => ({
                    value: st,
                    label: st.replace(/_/g, ' '),
                  })),
                },
              ]}
            />
          </div>
        }
      />

      {/* Create Page Modal */}
      <Modal
        open={createOpen}
        title="Choose a Website Page"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreatePage} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-lcw-navy">Website page</label>
              <select value={newSlug} onChange={e => {const t = CMS_TEMPLATES.find(x => x.slug === e.target.value)!; setNewSlug(t.slug); setNewTitle(t.title); setNewType(t.pageType);}} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                {CMS_TEMPLATES.map(t => <option value={t.slug} key={t.slug}>{t.title}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-lcw-navy">Page Title</label>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="submit"
              className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white"
            >
              Open Editor
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Page Modal */}
      <Modal
        open={Boolean(editing)}
        title={editing ? `Edit Page: /${editing.slug}` : ''}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <form onSubmit={handleUpdatePage} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-lcw-navy">Title</label>
              <input
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setEditing({...editing, sections: [...editing.sections, makeCustomSection(editing.sections)]})} className="rounded-lg bg-lcw-blue px-3 py-2 text-xs font-bold text-white">+ Add section</button>
              {['about','services','amc-services','products','contact'].includes(editing.slug) && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={editing.sections.some(s => s.key === 'layout' && s.body === 'replace')} onChange={e => setEditing({...editing, sections: [...editing.sections.filter(s => s.key !== 'layout'), ...(e.target.checked ? [{key:'layout',type:'CONTENT',body:'replace'}] : [])]})} /> Replace existing page layout (optional)</label>}
            </div>
            {editing.sections.map((sec, idx) => sec.key === 'layout' ? null : (
              <details key={sec.key || idx} className="space-y-2 rounded-xl border border-slate-200 bg-lcw-bg p-3">
                <summary className="cursor-pointer py-1 text-sm font-bold text-lcw-navy">{sec.heading || sec.key}</summary>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={idx === 0} onClick={() => {const next = [...editing.sections]; [next[idx-1],next[idx]] = [next[idx],next[idx-1]]; setEditing({...editing,sections:next});}} className="rounded border px-2 py-1 text-xs">↑ Move up</button>
                  <button type="button" disabled={idx === editing.sections.length-1} onClick={() => {const next = [...editing.sections]; [next[idx+1],next[idx]] = [next[idx],next[idx+1]]; setEditing({...editing,sections:next});}} className="rounded border px-2 py-1 text-xs">↓ Move down</button>
                  <button type="button" onClick={() => setEditing({...editing,sections:editing.sections.filter((_,i)=>i!==idx)})} className="rounded border border-rose-200 px-2 py-1 text-xs text-rose-700">{sec.key.startsWith('custom-') ? 'Remove section' : 'Reset to default'}</button>
                </div>
                <input
                  value={sec.subheading || ''}
                  onChange={(e) => {
                    const next = [...editing.sections];
                    next[idx] = { ...sec, subheading: e.target.value };
                    setEditing({ ...editing, sections: next });
                  }}
                  placeholder="Section Eyebrow / Subheading"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <input
                  value={sec.heading || ''}
                  onChange={(e) => {
                    const next = [...editing.sections];
                    next[idx] = { ...sec, heading: e.target.value };
                    setEditing({ ...editing, sections: next });
                  }}
                  placeholder="Section Heading"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <textarea
                  rows={2}
                  value={sec.body || ''}
                  onChange={(e) => {
                    const next = [...editing.sections];
                    next[idx] = { ...sec, body: e.target.value };
                    setEditing({ ...editing, sections: next });
                  }}
                  placeholder="Section Body Copy"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['ctaLabel','ctaHref','mediaAlt','videoUrl'] as const).map(field => <input key={field} value={sec[field] || ''} onChange={e => {const next = [...editing.sections]; next[idx] = {...sec, [field]: e.target.value}; setEditing({...editing,sections:next});}} placeholder={{ctaLabel:'Button label',ctaHref:'Button link',mediaAlt:'Image description',videoUrl:'YouTube or video URL'}[field]} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"/>)}
                </div>
                <div className="flex gap-2">
                  <input
                    value={sec.mediaUrl || ''}
                    onChange={(e) => {
                      const next = [...editing.sections];
                      next[idx] = { ...sec, mediaUrl: e.target.value };
                      setEditing({ ...editing, sections: next });
                    }}
                    placeholder="Media Library URL (image/video)"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => { setSectionMediaItemIndex(null); setSectionMediaIndex(idx); }}
                    className="shrink-0 rounded-lg bg-lcw-blue px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    Upload / Pick Media
                  </button>
                </div>
                {sec.items?.map((item, itemIndex) => (
                  <div key={itemIndex} className="space-y-1 rounded border bg-white p-2">
                    {(['label','value','description','href'] as const).map(field => <input key={field} value={item[field] || ''} onChange={e => {const items = [...(sec.items || [])]; items[itemIndex] = {...item,[field]:e.target.value}; const next = [...editing.sections]; next[idx] = {...sec,items};setEditing({...editing,sections:next});}} placeholder={field === 'label' ? 'Item / question' : field === 'description' ? 'Description / answer' : field === 'href' ? sec.key === 'gallery' ? 'Image URL' : 'Link' : sec.key === 'gallery' ? 'Division (lifts/cctv/electrical)' : 'Value'} className="w-full rounded border px-2 py-1 text-xs"/>)}
                    {sec.key === 'gallery' && <button type="button" className="mr-3 text-xs font-bold text-lcw-blue" onClick={() => {setSectionMediaItemIndex(itemIndex);setSectionMediaIndex(idx);}}>Upload / pick image</button>}
                    <button type="button" className="text-xs text-rose-700" onClick={() => {const next = [...editing.sections]; next[idx] = {...sec,items:sec.items?.filter((_,i)=>i!==itemIndex)};setEditing({...editing,sections:next});}}>Remove item</button>
                  </div>
                ))}
                <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => {const next=[...editing.sections];next[idx]={...sec,items:[...(sec.items || []),{label:''}]};setEditing({...editing,sections:next});}}>+ Add item</button>
              </details>
            ))}

            {canPublish && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3">
                <input
                  type="datetime-local"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    scheduleDate &&
                    changePublishStatus(
                      editing,
                      WebsiteContentStatus.SCHEDULED,
                      new Date(scheduleDate).toISOString(),
                    )
                  }
                  className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue"
                >
                  Schedule Publish
                </button>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setPreviewPage(editing)} className="rounded-xl border px-4 py-2 text-xs font-bold text-lcw-navy">Preview draft</button>
              {canPublish && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/cms/pages/${editing._id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ title: editing.title, pageType: editing.pageType, sections: editing.sections, status: WebsiteContentStatus.PUBLISHED, note: 'Saved and published from CRM' }),
                      });
                      showToast('Saved and published. Reload the website to view the change.', 'success');
                      setEditing(null);
                      await loadCms();
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Publish failed', 'error');
                    }
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Publish / Update Live
                </button>
              )}
              <button
                type="submit"
                className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white"
              >
                {editing.status === WebsiteContentStatus.PUBLISHED ? 'Update live page' : 'Save draft'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <MediaPickerModal
        open={sectionMediaIndex !== null}
        onClose={() => {setSectionMediaItemIndex(null); setSectionMediaIndex(null);}}
        defaultFolder={MediaFolder.GENERAL}
        defaultMimeGroup={sectionMediaItemIndex !== null ? 'image' : undefined}
        title="Upload or Pick Section Photo / Video"
        onSelect={(asset) => {
          if (editing && sectionMediaIndex !== null) {
            const next = [...editing.sections];
            const sec = next[sectionMediaIndex];
            if (sectionMediaItemIndex !== null && sec.items?.[sectionMediaItemIndex]) {
              const items = [...sec.items];
              items[sectionMediaItemIndex] = {...items[sectionMediaItemIndex],href:asset.publicUrl};
              next[sectionMediaIndex] = {...sec,items};
            } else {
              next[sectionMediaIndex] = {...sec,mediaUrl:asset.publicUrl};
            }
            setEditing({ ...editing, sections: next });
          }
          setSectionMediaItemIndex(null);
          setSectionMediaIndex(null);
        }}
      />

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewPage)}
        title={previewPage ? `Draft Preview: ${previewPage.title}` : ''}
        onClose={() => setPreviewPage(null)}
      >
        {previewPage && (
          <div className="space-y-4">
            <StatusBadge status={previewPage.status} />
            {previewPage.sections.map((sec, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-4">
                <p className="text-[10px] font-bold uppercase text-lcw-blue">{sec.type}</p>
                <h4 className="mt-1 text-base font-bold text-lcw-navy">{sec.heading}</h4>
                <p className="mt-1.5 text-xs text-slate-600 whitespace-pre-line">{sec.body}</p>
                {previewMedia(sec.mediaUrl) && !youtubeVideoId(sec.mediaUrl) && !/\.(mp4|webm|mov)(?:[?#]|$)/i.test(sec.mediaUrl || '') && <img src={previewMedia(sec.mediaUrl)} alt={sec.mediaAlt || sec.heading || ''} className="mt-3 max-h-48 rounded-lg object-contain" loading="lazy" />}
                {previewMedia(sec.videoUrl) && <a href={previewMedia(sec.videoUrl)} target="_blank" rel="noopener noreferrer" className="mt-3 block text-xs font-bold text-lcw-blue">Open video</a>}
                {sec.items?.map((item,i) => <p key={i} className="mt-1 text-xs text-slate-600">{item.label}{item.description ? ': '+item.description : ''}</p>)}
                {sec.ctaLabel && (
                  <span className="mt-2 inline-block rounded-full bg-lcw-blue px-3 py-1 text-[11px] font-bold text-white">
                    {sec.ctaLabel}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Revisions Modal */}
      <Modal
        open={Boolean(revModalPage)}
        title={revModalPage ? `Revision History: /${revModalPage.slug}` : ''}
        onClose={() => setRevModalPage(null)}
      >
        <div className="space-y-2.5">
          {revisions.map((rev) => (
            <div
              key={rev._id}
              className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
            >
              <div>
                <p className="font-bold text-lcw-navy">
                  Revision #{rev.revisionNumber} — {rev.note || 'Snapshot'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {rev.changedBy?.fullName || 'System'} &bull;{' '}
                  {new Date(rev.createdAt).toLocaleString()}
                </p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => handleRestoreRevision(rev._id)}
                  className="rounded-lg bg-lcw-navy px-3 py-1.5 text-[11px] font-bold text-white"
                >
                  Restore
                </button>
              )}
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete Website Page"
        message={`Permanently delete page '/${deleteTarget?.slug}'?`}
        confirmLabel="Delete Page"
        tone="danger"
        onConfirm={handleDeletePage}
        onCancel={() => setDeleteTarget(null)}
      />
    </CrmShell>
  );
}

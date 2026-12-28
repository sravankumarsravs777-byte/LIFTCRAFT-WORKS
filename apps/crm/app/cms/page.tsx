'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MediaFolder, WebsiteContentStatus } from '@lcw/shared';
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
import { apiFetch } from '../../modules/api-client';

interface WebsiteSection {
  key: string;
  type: string;
  heading?: string;
  subheading?: string;
  body?: string;
  ctaLabel?: string;
  ctaHref?: string;
  mediaUrl?: string;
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
  const [stats, setStats] = useState<CmsStats | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<WebsitePageRow | null>(null);
  const [revisions, setRevisions] = useState<RevisionRow[]>([]);
  const [revModalPage, setRevModalPage] = useState<WebsitePageRow | null>(null);
  const [previewPage, setPreviewPage] = useState<WebsitePageRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebsitePageRow | null>(null);
  const [sectionMediaIndex, setSectionMediaIndex] = useState<number | null>(null);

  const [newSlug, setNewSlug] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState('LANDING');
  const [heroHeading, setHeroHeading] = useState('');
  const [heroBody, setHeroBody] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Get a Free Quote');
  const [ctaHref, setCtaHref] = useState('/quote');
  const [scheduleDate, setScheduleDate] = useState('');

  const loadCms = useCallback(async () => {
    pagesTable.reload();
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

  useEffect(() => {
    loadCms();
  }, [loadCms]);

  async function handleCreatePage(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/cms/pages', {
        method: 'POST',
        body: JSON.stringify({
          slug: newSlug,
          title: newTitle,
          pageType: newType,
          sections: [
            {
              key: 'hero',
              type: 'HERO',
              heading: heroHeading || newTitle,
              body: heroBody,
              ctaLabel,
              ctaHref,
            },
          ],
          status: WebsiteContentStatus.DRAFT,
        }),
      });
      showToast('CMS page draft created', 'success');
      setCreateOpen(false);
      setNewSlug('');
      setNewTitle('');
      setHeroHeading('');
      setHeroBody('');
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
              onClick={() => setEditing(r)}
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
      subtitle="Manage Homepage sections, About, Services, Landing pages, Draft/Preview/Publish, Scheduling & Revisions"
      actions={
        canWrite && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-xl bg-lcw-orange px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#E67C00]"
          >
            + Create Website Page
          </button>
        )
      }
    >
      {stats && (
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard
            label="CMS Pages"
            value={stats.pages.total}
            hint={`${stats.pages.published} published`}
            icon="apps"
          />
          <StatCard
            label="Installation Gallery"
            value={stats.portfolio.total}
            hint={`${stats.portfolio.published} published`}
            icon="projects"
            href="/portfolio"
          />
          <StatCard
            label="Customer Stories"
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
        emptyMessage="No CMS pages created yet. Create 'home', 'about', or custom landing pages above."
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
        title="Create Website CMS Page"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreatePage} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-lcw-navy">Slug</label>
              <input
                required
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="home or elevator-landing"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-lcw-navy">Page Type</label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="HOME">HOME</option>
                <option value="ABOUT">ABOUT</option>
                <option value="SERVICE">SERVICE</option>
                <option value="LANDING">LANDING</option>
                <option value="CONTACT">CONTACT</option>
                <option value="CUSTOM">CUSTOM</option>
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
          <div>
            <label className="block text-xs font-semibold text-lcw-navy">Hero Heading</label>
            <input
              value={heroHeading}
              onChange={(e) => setHeroHeading(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-lcw-navy">Hero Description</label>
            <textarea
              rows={3}
              value={heroBody}
              onChange={(e) => setHeroBody(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="CTA Button Text"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              value={ctaHref}
              onChange={(e) => setCtaHref(e.target.value)}
              placeholder="CTA Target URL"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="submit"
              className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white"
            >
              Save Draft Page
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

            {editing.sections.map((sec, idx) => (
              <div key={sec.key || idx} className="space-y-2 rounded-xl border border-slate-200 bg-lcw-bg p-3">
                <p className="text-[11px] font-bold uppercase text-lcw-blue">
                  Section {idx + 1}: {sec.type} ({sec.key})
                </p>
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
                    onClick={() => setSectionMediaIndex(idx)}
                    className="shrink-0 rounded-lg bg-lcw-blue px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    Upload / Pick Media
                  </button>
                </div>
              </div>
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

            <div className="flex justify-end gap-2">
              {canPublish && editing.status !== WebsiteContentStatus.PUBLISHED && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/cms/pages/${editing._id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        title: editing.title,
                        pageType: editing.pageType,
                        sections: editing.sections,
                        status: WebsiteContentStatus.PUBLISHED,
                        note: 'Saved & published live from CRM',
                      }),
                    });
                    showToast('Front Page saved & published LIVE!', 'success');
                    setEditing(null);
                    await loadCms();
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Save &amp; Publish Live Now
                </button>
              )}
              <button
                type="submit"
                className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white"
              >
                Save &amp; Record Revision
              </button>
            </div>
          </form>
        )}
      </Modal>

      <MediaPickerModal
        open={sectionMediaIndex !== null}
        onClose={() => setSectionMediaIndex(null)}
        defaultFolder={MediaFolder.GENERAL}
        title="Upload or Pick Section Photo / Video"
        onSelect={(asset) => {
          if (editing && sectionMediaIndex !== null) {
            const next = [...editing.sections];
            next[sectionMediaIndex] = {
              ...next[sectionMediaIndex],
              mediaUrl: asset.publicUrl,
            };
            setEditing({ ...editing, sections: next });
          }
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
                <p className="mt-1.5 text-xs text-slate-600">{sec.body}</p>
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

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BusinessDivision, MediaFolder, WebsiteContentStatus } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { MediaPickerModal } from '../../components/blog/MediaPickerModal';
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useToast } from '../../components/ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import {
  apiFetch,
  authorizedFetch,
  getApiBaseUrl,
} from '../../modules/api-client';

interface PortfolioRow {
  _id: string;
  projectCode: string;
  title: string;
  slug: string;
  category: BusinessDivision;
  description: string;
  location: string;
  completionDate?: string;
  customerReference?: string;
  coverImageUrl?: string;
  galleryItems: Array<{ url: string; caption: string; sortOrder: number }>;
  videoItems: Array<{ url: string; thumbnailUrl?: string; caption: string }>;
  beforeAfterPairs: Array<{ label: string; beforeUrl: string; afterUrl: string }>;
  seoTitle?: string;
  metaDescription?: string;
  featured: boolean;
  status: WebsiteContentStatus;
}

type MediaPickerTarget = 'cover' | 'gallery' | 'video' | null;

function resolveMediaPreviewUrl(url: string, apiOrigin: string): string {
  if (!url) return '';
  return url.startsWith('/api/') ? `${apiOrigin}${url}` : url;
}

export default function PortfolioManagerPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canWrite = hasPermission('portfolio.write');
  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');

  const portfolioTable = useServerTable<
    PortfolioRow,
    { category: string; status: string }
  >({
    endpoint: '/cms/portfolio',
    initialSortBy: 'updatedAt',
    initialSortOrder: 'desc',
    initialFilters: { category: '', status: '' },
  });
  const rows = portfolioTable.rows;

  // Create / Edit modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [formCategory, setFormCategory] = useState<BusinessDivision>(
    BusinessDivision.LIFTS_ELEVATORS,
  );
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [galleryUrls, setGalleryUrls] = useState<
    Array<{ url: string; caption: string }>
  >([]);
  const [videoItems, setVideoItems] = useState<
    Array<{ url: string; thumbnailUrl?: string; caption: string }>
  >([]);
  const [newGalleryUrl, setNewGalleryUrl] = useState('');
  const [newGalleryCaption, setNewGalleryCaption] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [newVideoCaption, setNewVideoCaption] = useState('');
  const [featured, setFeatured] = useState(true);
  const [publishNow, setPublishNow] = useState(false);

  const [pickerTarget, setPickerTarget] = useState<MediaPickerTarget>(null);
  const [deleteTarget, setDeleteTarget] = useState<PortfolioRow | null>(null);

  const loadPortfolio = useCallback(async () => {
    portfolioTable.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreateModal() {
    setEditingId(null);
    setTitle('');
    setSlug('');
    setFormCategory(BusinessDivision.LIFTS_ELEVATORS);
    setLocation('');
    setDescription('');
    setCoverImageUrl('');
    setGalleryUrls([]);
    setVideoItems([]);
    setNewGalleryUrl('');
    setNewGalleryCaption('');
    setNewVideoUrl('');
    setNewVideoCaption('');
    setFeatured(true);
    setPublishNow(false);
    setModalOpen(true);
  }

  function openEditModal(row: PortfolioRow) {
    setEditingId(row._id);
    setTitle(row.title);
    setSlug(row.slug);
    setFormCategory(row.category);
    setLocation(row.location);
    setDescription(row.description);
    setCoverImageUrl(row.coverImageUrl || '');
    setGalleryUrls(
      (row.galleryItems || []).map((g) => ({
        url: g.url,
        caption: g.caption || '',
      })),
    );
    setVideoItems(
      (row.videoItems || []).map((v) => ({
        url: v.url,
        thumbnailUrl: v.thumbnailUrl,
        caption: v.caption || '',
      })),
    );
    setNewGalleryUrl('');
    setNewGalleryCaption('');
    setNewVideoUrl('');
    setNewVideoCaption('');
    setFeatured(Boolean(row.featured));
    setPublishNow(row.status === WebsiteContentStatus.PUBLISHED);
    setModalOpen(true);
  }

  const mediaKey = (url: string) => resolveMediaPreviewUrl(url.trim(), apiOrigin).split('#')[0];

  function addGalleryPhoto(url: string, caption: string) {
    const key = mediaKey(url);
    if (!key) return;
    if (key === mediaKey(coverImageUrl) || galleryUrls.some(item => mediaKey(item.url) === key)) {
      showToast('This photo is already attached to this project.', 'error');
      return;
    }
    setGalleryUrls(prev => [...prev, { url: url.trim(), caption }]);
  }

  async function uploadDirectFile(file: File, target: 'cover' | 'gallery' | 'video') {
    setUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', MediaFolder.PORTFOLIO);
      formData.append('rejectDuplicate', 'true');
      formData.append('title', title.trim() || file.name.replace(/\.[^.]+$/, ''));

      const res = await authorizedFetch('/media/upload', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        throw new Error(res.status === 409 ? 'This file already exists. Pick it from the Media Library.' : json?.message || 'Upload failed');
      }

      const publicUrl = json.data?.publicUrl as string;
      if (!publicUrl) throw new Error('Missing uploaded media URL');

      if (target === 'cover') {
        setCoverImageUrl(publicUrl);
        showToast('Cover photo uploaded & attached', 'success');
      } else if (target === 'gallery') {
        addGalleryPhoto(publicUrl, title.trim() || file.name.replace(/\.[^.]+$/, ''));
        showToast('Project photo uploaded to gallery', 'success');
      } else if (target === 'video') {
        setVideoItems((prev) => [
          ...prev,
          {
            url: publicUrl,
            thumbnailUrl: coverImageUrl || undefined,
            caption: title.trim() || file.name.replace(/\.[^.]+$/, ''),
          },
        ]);
        showToast('Project video uploaded & attached', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Media upload failed', 'error');
    } finally {
      setUploadingMedia(false);
    }
  }

  function moveGalleryItem(index: number, delta: -1 | 1) {
    const next = [...galleryUrls];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setGalleryUrls(next);
  }

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const nextStatus = publishNow
        ? WebsiteContentStatus.PUBLISHED
        : WebsiteContentStatus.DRAFT;
      const seen = new Set([mediaKey(coverImageUrl)]);
      const distinctGallery = galleryUrls.filter(g => {
        const key = mediaKey(g.url);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      const payload = {
        title,
        slug: editingId ? undefined : slug || undefined,
        category: formCategory,
        location,
        description,
        coverImageUrl: coverImageUrl.trim(),
        galleryItems: distinctGallery.map((g, idx) => ({
          url: g.url,
          caption: g.caption,
          sortOrder: idx,
        })),
        videoItems: videoItems.map((v) => ({
          url: v.url,
          thumbnailUrl: v.thumbnailUrl || coverImageUrl || undefined,
          caption: v.caption,
        })),
        featured,
        status: nextStatus,
      };

      if (editingId) {
        await apiFetch(`/cms/portfolio/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(
          publishNow
            ? 'Project updated & live on website Front Page!'
            : 'Project draft updated',
          'success',
        );
      } else {
        await apiFetch('/cms/portfolio', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(
          publishNow
            ? 'Project created & published live to Front Page!'
            : 'Portfolio project saved as draft',
          'success',
        );
      }

      setModalOpen(false);
      await loadPortfolio();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save project', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish(row: PortfolioRow) {
    try {
      const nextStatus =
        row.status === WebsiteContentStatus.PUBLISHED
          ? WebsiteContentStatus.UNPUBLISHED
          : WebsiteContentStatus.PUBLISHED;
      await apiFetch(`/cms/portfolio/${row._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(
        nextStatus === WebsiteContentStatus.PUBLISHED
          ? `${row.projectCode} is now LIVE on the Website Front Page`
          : `${row.projectCode} unpublished`,
        'success',
      );
      await loadPortfolio();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  async function toggleFeatured(row: PortfolioRow) {
    try {
      await apiFetch(`/cms/portfolio/${row._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ featured: !row.featured }),
      });
      await loadPortfolio();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/cms/portfolio/${deleteTarget._id}`, { method: 'DELETE' });
      showToast(`Deleted ${deleteTarget.projectCode}`, 'success');
      setDeleteTarget(null);
      await loadPortfolio();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }

  const columns: ColumnDef<PortfolioRow>[] = [
    {
      key: 'title',
      header: 'Project',
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.coverImageUrl && (
            <img
              src={resolveMediaPreviewUrl(r.coverImageUrl, apiOrigin)}
              alt={r.title}
              className="h-11 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
            />
          )}
          <div>
            <p className="font-bold text-lcw-navy">
              {r.projectCode} &bull; {r.title}
            </p>
            <p className="text-xs text-slate-500">
              /{r.slug} &bull; {r.location} &bull; {r.galleryItems?.length || 0} photos &bull;{' '}
              {r.videoItems?.length || 0} videos
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (r) => <StatusBadge status={r.category} />,
    },
    {
      key: 'featured',
      header: 'Homepage Spotlight',
      render: (r) =>
        canWrite ? (
          <button
            type="button"
            onClick={() => toggleFeatured(r)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
              r.featured
                ? 'bg-lcw-orange text-white'
                : 'border border-slate-200 text-slate-500'
            }`}
          >
            {r.featured ? 'Featured on Home' : 'Standard'}
          </button>
        ) : (
          <span className="text-xs">{r.featured ? 'Featured' : 'Standard'}</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) =>
        canWrite ? (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => openEditModal(r)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-lcw-navy hover:bg-slate-50"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => togglePublish(r)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold text-white ${
                r.status === WebsiteContentStatus.PUBLISHED
                  ? 'bg-amber-600'
                  : 'bg-emerald-600'
              }`}
            >
              {r.status === WebsiteContentStatus.PUBLISHED ? 'Unpublish' : 'Publish'}
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
            >
              Delete
            </button>
          </div>
        ) : null,
    },
  ];

  return (
    <CrmShell
      superAdminOnly
      title="Real-Time Web Portfolio & Gallery Manager"
      subtitle="Upload fresh site photos, videos (MP4/WebM), and project stories — published items appear immediately on the Website Front Page & Gallery"
      actions={
        canWrite && (
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-xl bg-lcw-orange px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#E67C00]"
          >
            + Add Portfolio Project
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No portfolio projects recorded yet. Click '+ Add Portfolio Project' to upload real site photos & videos directly."
        {...portfolioTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={portfolioTable.search}
              onChange={portfolioTable.setSearch}
              placeholder="Search project title, code, location..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={portfolioTable.setFilter}
              onResetFilters={portfolioTable.resetAll}
              fields={[
                {
                  key: 'category',
                  label: 'Division',
                  value: portfolioTable.filters.category,
                  options: Object.values(BusinessDivision).map((d) => ({
                    label: d.replace(/_/g, ' '),
                    value: d,
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: portfolioTable.filters.status,
                  options: Object.values(WebsiteContentStatus).map((s) => ({
                    label: s,
                    value: s,
                  })),
                },
              ]}
            />
          </div>
        }
      />

      <Modal
        open={modalOpen}
        title={editingId ? 'Edit Portfolio Project' : 'Add Live Portfolio Project'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveProject} className="space-y-3.5 text-xs">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Project Title (e.g., Cyberabad Corporate Tower — 4x Passenger Lifts)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value as BusinessDivision)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            >
              {Object.values(BusinessDivision).map((d) => (
                <option key={d} value={d}>
                  {d.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Location (e.g., HITEC City, Hyderabad)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <textarea
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Project scope, installed capacity, equipment & engineering summary"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />

          {/* Cover Photo Upload + Picker */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-lcw-navy">Cover Image (Displayed on Front Page)</p>
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer rounded-lg bg-lcw-blue px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90">
                  {uploadingMedia ? 'Uploading...' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingMedia}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadDirectFile(f, 'cover');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setPickerTarget('cover')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-lcw-navy"
                >
                  Choose from Media Library
                </button>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-3">
              {coverImageUrl && (
                <img
                  src={resolveMediaPreviewUrl(coverImageUrl, apiOrigin)}
                  alt="Cover preview"
                  className="h-14 w-20 rounded-lg border border-slate-200 object-cover"
                />
              )}
              <input
                value={coverImageUrl}
                onChange={(e) => setCoverImageUrl(e.target.value)}
                placeholder="Or paste /api/v1/public/media/... URL"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* Gallery Photos Upload + Ordering */}
          <div className="rounded-xl border border-slate-200 bg-lcw-bg p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-lcw-navy">
                Project Photo Gallery ({galleryUrls.length})
              </p>
              <div className="flex gap-2">
                <label className="cursor-pointer rounded-lg bg-lcw-navy px-3 py-1.5 text-[11px] font-bold text-white">
                  + Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingMedia}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadDirectFile(f, 'gallery');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setPickerTarget('gallery')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-lcw-navy"
                >
                  Pick Photo
                </button>
              </div>
            </div>

            <div className="mt-2 flex gap-2">
              <input
                value={newGalleryUrl}
                onChange={(e) => setNewGalleryUrl(e.target.value)}
                placeholder="Or paste image URL"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                value={newGalleryCaption}
                onChange={(e) => setNewGalleryCaption(e.target.value)}
                placeholder="Caption"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newGalleryUrl.trim()) return;
                  addGalleryPhoto(newGalleryUrl, newGalleryCaption.trim());
                  setNewGalleryUrl('');
                  setNewGalleryCaption('');
                }}
                className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white"
              >
                Add
              </button>
            </div>
            {galleryUrls.map((g, idx) => (
              <div
                key={`${g.url}-${idx}`}
                className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <img
                    src={resolveMediaPreviewUrl(g.url, apiOrigin)}
                    alt=""
                    className="h-8 w-10 rounded object-cover"
                  />
                  <input aria-label={`Photo ${idx + 1} caption`} value={g.caption} onChange={e => setGalleryUrls(prev => prev.map((item, i) => i === idx ? { ...item, caption: e.target.value } : item))} placeholder={`Photo ${idx + 1} caption`} className="min-w-0 rounded border border-slate-200 px-2 py-1 text-xs" />
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => moveGalleryItem(idx, -1)}
                    className="rounded border px-1.5 py-0.5"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => moveGalleryItem(idx, 1)}
                    className="rounded border px-1.5 py-0.5"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setGalleryUrls((p) => p.filter((_, i) => i !== idx))
                    }
                    className="rounded border border-rose-200 px-1.5 py-0.5 text-rose-600"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Site Videos Upload + Picker */}
          <div className="rounded-xl border border-slate-200 bg-lcw-bg p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-lcw-navy">
                Project Videos — MP4 / WebM ({videoItems.length})
              </p>
              <div className="flex gap-2">
                <label className="cursor-pointer rounded-lg bg-lcw-blue px-3 py-1.5 text-[11px] font-bold text-white">
                  + Upload Video
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    disabled={uploadingMedia}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadDirectFile(f, 'video');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setPickerTarget('video')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-lcw-navy"
                >
                  Pick Video
                </button>
              </div>
            </div>

            <div className="mt-2 flex gap-2">
              <input
                value={newVideoUrl}
                onChange={(e) => setNewVideoUrl(e.target.value)}
                placeholder="Or paste video URL (MP4/WebM)"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                value={newVideoCaption}
                onChange={(e) => setNewVideoCaption(e.target.value)}
                placeholder="Video caption"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newVideoUrl.trim()) return;
                  setVideoItems((p) => [
                    ...p,
                    {
                      url: newVideoUrl.trim(),
                      thumbnailUrl: coverImageUrl || undefined,
                      caption: newVideoCaption.trim(),
                    },
                  ]);
                  setNewVideoUrl('');
                  setNewVideoCaption('');
                }}
                className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white"
              >
                Add
              </button>
            </div>

            {videoItems.map((v, idx) => (
              <div
                key={`${v.url}-${idx}`}
                className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px]"
              >
                <span className="truncate font-medium">
                  🎬 {v.caption || v.url}
                </span>
                <button
                  type="button"
                  onClick={() => setVideoItems((p) => p.filter((_, i) => i !== idx))}
                  className="rounded border border-rose-200 px-1.5 py-0.5 text-rose-600"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-lcw-navy">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
              />
              Feature on Homepage Front Page
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <input
                type="checkbox"
                checked={publishNow}
                onChange={(e) => setPublishNow(e.target.checked)}
              />
              Publish Immediately (Live on Website)
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingMedia}
              className="rounded-xl bg-lcw-navy px-5 py-2 text-xs font-bold text-white hover:bg-lcw-blue disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : publishNow
                  ? 'Save & Publish Live'
                  : 'Save Draft'}
            </button>
          </div>
        </form>
      </Modal>

      <MediaPickerModal
        open={Boolean(pickerTarget)}
        onClose={() => setPickerTarget(null)}
        defaultFolder={MediaFolder.PORTFOLIO}
        rejectDuplicateUploads
        defaultMimeGroup={pickerTarget === 'video' ? 'video' : 'image'}
        title={
          pickerTarget === 'video'
            ? 'Select or Upload Project Video'
            : 'Select or Upload Project Photo'
        }
        onSelect={(asset) => {
          if (pickerTarget === 'cover') {
            setCoverImageUrl(asset.publicUrl);
          } else if (pickerTarget === 'gallery') {
            addGalleryPhoto(asset.publicUrl, asset.caption || asset.title);
          } else if (pickerTarget === 'video') {
            setVideoItems((p) => [
              ...p,
              {
                url: asset.publicUrl,
                thumbnailUrl: coverImageUrl || undefined,
                caption: asset.caption || asset.title,
              },
            ]);
          }
          setPickerTarget(null);
        }}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete Portfolio Project"
        message={`Delete '${deleteTarget?.title}' from portfolio?`}
        confirmLabel="Delete Project"
        tone="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </CrmShell>
  );
}

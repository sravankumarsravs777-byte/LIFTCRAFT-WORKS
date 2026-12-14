'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MediaFolder } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { Modal } from '../../components/Modal';
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog';
import { Pagination } from '../../components/ui/Pagination';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useToast } from '../../components/ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, getApiBaseUrl, getStoredTokens } from '../../modules/api-client';

interface MediaAssetRow {
  _id: string;
  mediaCode: string;
  folder: MediaFolder;
  title: string;
  originalName: string;
  altText: string;
  tags: string[];
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSeconds?: number;
  publicUrl: string;
  createdAt: string;
  uploadedBy?: { fullName: string };
}

const FOLDER_OPTIONS = Object.values(MediaFolder).map((f) => ({
  label: f.replace(/_/g, ' '),
  value: f,
}));

export default function MediaLibraryPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canWrite = hasPermission('media.write');
  const canDelete = hasPermission('media.delete');

  const mediaTable = useServerTable<
    MediaAssetRow,
    { folder: string; mimeGroup: string }
  >({
    endpoint: '/media',
    initialLimit: 25,
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { folder: '', mimeGroup: '' },
  });
  const items = mediaTable.rows;
  const total = mediaTable.totalRecords;
  const error = mediaTable.error;
  const setError = mediaTable.setError;

  // Upload states
  const [uploadFolder, setUploadFolder] = useState<MediaFolder>(MediaFolder.GENERAL);
  const [altText, setAltText] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [rejectDuplicate, setRejectDuplicate] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Preview & Edit states
  const [previewItem, setPreviewItem] = useState<MediaAssetRow | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAlt, setEditAlt] = useState('');
  const [editTags, setEditTags] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MediaAssetRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');

  const loadMedia = useCallback(async () => {
    mediaTable.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function uploadFiles(files: FileList | File[]) {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    setUploading(true);
    setUploadProgress(0);
    setError(null);

    try {
      const { accessToken } = getStoredTokens();
      for (let i = 0; i < fileArray.length; i++) {
        const file = fileArray[i];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folder', uploadFolder);
        formData.append('title', file.name.replace(/\.[^.]+$/, ''));
        if (altText.trim()) formData.append('altText', altText.trim());
        if (tagsInput.trim()) formData.append('tags', tagsInput.trim());
        if (rejectDuplicate) formData.append('rejectDuplicate', 'true');

        const res = await fetch(`${getApiBaseUrl()}/media/upload`, {
          method: 'POST',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
          body: formData,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          throw new Error(
            Array.isArray(json.message)
              ? json.message.join(', ')
              : json.message || `Upload failed for ${file.name}`,
          );
        }
        if (json.data?.duplicateDetected) {
          showToast(
            `${file.name} uploaded (matches checksum of ${json.data.duplicateDetected.mediaCode})`,
            'info',
          );
        } else {
          showToast(`Uploaded ${file.name}`, 'success');
        }
        setUploadProgress(Math.round(((i + 1) / fileArray.length) * 100));
      }
      setAltText('');
      setTagsInput('');
      await loadMedia();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!previewItem) return;
    try {
      await apiFetch(`/media/${previewItem._id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          altText: editAlt,
          tags: editTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      showToast('Media metadata updated', 'success');
      setPreviewItem(null);
      await loadMedia();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update media',
        'error',
      );
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/media/${deleteTarget._id}`, { method: 'DELETE' });
      showToast(`Deleted ${deleteTarget.mediaCode}`, 'success');
      setDeleteTarget(null);
      setPreviewItem(null);
      await loadMedia();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Cannot delete media asset',
        'error',
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <CrmShell
      superAdminOnly
      title="Media Library"
      subtitle="Centralized storage for Homepage, Services, Portfolio, Testimonials (MP4/WebM), Blogs, and Company Documents"
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Upload Dropzone */}
      {canWrite && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) {
              uploadFiles(e.dataTransfer.files);
            }
          }}
          className={`mb-6 rounded-xl border-2 border-dashed p-6 transition-colors ${
            dragging
              ? 'border-lcw-orange bg-lcw-orange/5'
              : 'border-slate-300 bg-lcw-white'
          }`}
        >
          <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <p className="text-sm font-bold text-lcw-navy">
                Drag &amp; Drop Images, Videos, or PDFs
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Supports JPG, JPEG, PNG, WebP, AVIF (up to 5 MB), MP4/WebM (up to 100 MB), and PDF (up to 10 MB) with magic-byte validation &amp; SHA-256 duplicate checks.
              </p>
              {uploading && (
                <div className="mt-3">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      style={{ width: `${uploadProgress}%` }}
                      className="h-full bg-lcw-orange transition-all"
                    />
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-lcw-navy">
                    Uploading... {uploadProgress}%
                  </p>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
              <select
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value as MediaFolder)}
                aria-label="Target folder"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-lcw-navy"
              >
                {FOLDER_OPTIONS.map((f) => (
                  <option key={f.value} value={f.value}>
                    Folder: {f.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Default Alt Text (SEO)"
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-lcw-navy"
              />
              <input
                type="text"
                placeholder="Tags (comma-separated)"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-lcw-navy"
              />
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={rejectDuplicate}
                  onChange={(e) => setRejectDuplicate(e.target.checked)}
                />
                Block exact duplicates
              </label>
            </div>

            <div className="lg:col-span-2 lg:text-right">
              <label className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-lcw-navy px-4 py-2.5 text-xs font-bold text-lcw-white hover:bg-lcw-dark">
                <span>Select Files</span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,application/pdf"
                  onChange={(e) => e.target.files && uploadFiles(e.target.files)}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-sm">
        <TableSearch
          value={mediaTable.search}
          onChange={mediaTable.setSearch}
          placeholder="Search media title, tags, code..."
          className="sm:max-w-xs"
        />
        <TableFilters
          onFilterChange={mediaTable.setFilter}
          onResetFilters={mediaTable.resetAll}
          fields={[
            {
              key: 'folder',
              label: 'Folder',
              value: mediaTable.filters.folder,
              options: FOLDER_OPTIONS,
              allLabel: 'All Folders',
            },
            {
              key: 'mimeGroup',
              label: 'Type',
              value: mediaTable.filters.mimeGroup,
              options: [
                { label: 'Images', value: 'image' },
                { label: 'Videos', value: 'video' },
                { label: 'PDFs', value: 'pdf' },
              ],
              allLabel: 'All Types',
            },
          ]}
        />
        <span className="text-xs font-semibold text-slate-500">
          {total} asset{total === 1 ? '' : 's'}
        </span>
      </div>

      {/* Media Grid */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-lcw-white p-10 text-center text-sm text-slate-500">
          No media assets uploaded for this filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => {
            const fullUrl = `${apiOrigin}${item.publicUrl}`;
            const isImage = item.mimeType.startsWith('image/');
            const isVideo = item.mimeType.startsWith('video/');
            return (
              <div
                key={item._id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-lcw-white shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => {
                    setPreviewItem(item);
                    setEditTitle(item.title);
                    setEditAlt(item.altText || '');
                    setEditTags((item.tags || []).join(', '));
                  }}
                  className="relative aspect-[4/3] w-full overflow-hidden bg-lcw-navy text-left"
                >
                  {isImage ? (
                    <img
                      src={fullUrl}
                      alt={item.altText || item.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : isVideo ? (
                    <div className="flex h-full w-full items-center justify-center text-xs font-bold uppercase tracking-wider text-lcw-orange">
                      Video ({item.mimeType.split('/')[1]})
                    </div>
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs font-bold uppercase tracking-wider text-slate-300">
                      PDF Document
                    </div>
                  )}
                  <span className="absolute left-2 top-2 rounded-md bg-lcw-navy/85 px-2 py-0.5 text-[10px] font-bold text-white">
                    {item.folder}
                  </span>
                </button>
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <p className="truncate text-xs font-bold text-lcw-navy">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {item.mediaCode} &bull; {Math.round(item.sizeBytes / 1024)} KB
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(fullUrl);
                        showToast('Public asset URL copied', 'info');
                      }}
                      className="text-[11px] font-semibold text-lcw-blue hover:underline"
                    >
                      Copy URL
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="text-[11px] font-semibold text-rose-600 hover:underline"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
          <Pagination
            page={mediaTable.page}
            limit={mediaTable.limit}
            totalRecords={mediaTable.totalRecords}
            totalPages={mediaTable.totalPages}
            hasNextPage={mediaTable.hasNextPage}
            hasPreviousPage={mediaTable.hasPreviousPage}
            onPageChange={mediaTable.setPage}
            onPageSizeChange={mediaTable.setLimit}
            disabled={mediaTable.loading}
          />
        </div>
      )}

      {/* Preview & Edit Modal */}
      <Modal
        open={Boolean(previewItem)}
        title={previewItem ? `${previewItem.mediaCode} — ${previewItem.title}` : ''}
        onClose={() => setPreviewItem(null)}
      >
        {previewItem && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl bg-lcw-navy">
              {previewItem.mimeType.startsWith('image/') ? (
                <img
                  src={`${apiOrigin}${previewItem.publicUrl}`}
                  alt={previewItem.altText || previewItem.title}
                  className="max-h-72 w-full object-contain"
                />
              ) : previewItem.mimeType.startsWith('video/') ? (
                <video
                  controls
                  preload="metadata"
                  src={`${apiOrigin}${previewItem.publicUrl}`}
                  className="max-h-72 w-full"
                />
              ) : (
                <div className="p-6 text-center text-xs text-white">
                  <a
                    href={`${apiOrigin}${previewItem.publicUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    Open PDF in new tab
                  </a>
                </div>
              )}
            </div>

            <p className="break-all rounded-lg bg-lcw-bg px-3 py-2 text-[11px] font-mono text-slate-600">
              {apiOrigin}
              {previewItem.publicUrl}
            </p>

            {canWrite && (
              <form onSubmit={handleSaveMeta} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-lcw-navy">
                    Title
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-lcw-navy">
                    Alt Text (SEO)
                  </label>
                  <input
                    type="text"
                    value={editAlt}
                    onChange={(e) => setEditAlt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-lcw-navy">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="submit"
                    className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white"
                  >
                    Save Metadata
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete Media Asset"
        message={`Delete ${deleteTarget?.mediaCode} (${deleteTarget?.title})? Deletion is blocked automatically if referenced by Portfolio, Testimonials, or Blog Posts.`}
        confirmLabel="Delete Asset"
        tone="danger"
        busy={deleting}
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />
    </CrmShell>
  );
}

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MediaFolder, UPLOAD_LIMITS } from '@lcw/shared';
import { apiFetch, authorizedFetch, getApiBaseUrl } from '../../modules/api-client';

export interface MediaAssetItem {
  _id: string;
  mediaCode: string;
  folder: MediaFolder;
  title: string;
  originalName: string;
  altText: string;
  caption?: string;
  credit?: string;
  cropPreset?: string;
  focalPoint?: { x: number; y: number };
  tags: string[];
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSeconds?: number;
  publicUrl: string;
  createdAt: string;
}

interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: MediaAssetItem) => void;
  defaultFolder?: MediaFolder;
  defaultMimeGroup?: '' | 'image' | 'video' | 'pdf';
  title?: string;
  rejectDuplicateUploads?: boolean;
}

function readImageDimensions(file: File): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/')) return resolve({});
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

function readVideoDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    if (!file.type.startsWith('video/')) return resolve(undefined);
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? Math.round(video.duration) : undefined;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    video.src = url;
  });
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
  defaultFolder = MediaFolder.BLOGS,
  defaultMimeGroup = '',
  title = 'Media Library Picker',
  rejectDuplicateUploads = false,
}: MediaPickerModalProps) {
  const [items, setItems] = useState<MediaAssetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState<string>('');
  const [mimeGroup, setMimeGroup] = useState<'' | 'image' | 'video' | 'pdf'>(defaultMimeGroup);
  const [selected, setSelected] = useState<MediaAssetItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadFolder, setUploadFolder] = useState<MediaFolder>(defaultFolder);
  const [dragActive, setDragActive] = useState(false);
  const [metaAlt, setMetaAlt] = useState('');
  const [metaCaption, setMetaCaption] = useState('');
  const [metaCredit, setMetaCredit] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');

  useEffect(() => {
    if (open) {
      setMimeGroup(defaultMimeGroup);
      setUploadFolder(defaultFolder);
      setUploadError(null);
    }
  }, [open, defaultMimeGroup, defaultFolder]);

  const loadMedia = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (folder) qs.set('folder', folder);
      if (mimeGroup) qs.set('mimeGroup', mimeGroup);
      if (search.trim()) qs.set('search', search.trim());
      qs.set('limit', '48');
      const res = await apiFetch<{ items: MediaAssetItem[] }>(`/media?${qs.toString()}`);
      setItems(res.items || []);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to fetch media');
    } finally {
      setLoading(false);
    }
  }, [open, folder, mimeGroup, search]);

  useEffect(() => {
    loadMedia();
  }, [loadMedia]);

  useEffect(() => {
    if (selected) {
      setMetaAlt(selected.altText || '');
      setMetaCaption(selected.caption || '');
      setMetaCredit(selected.credit || '');
    }
  }, [selected]);

  async function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    setUploadError(null);
    try {
      let lastUploaded: MediaAssetItem | null = null;
      for (const file of files) {
        if (file.size > UPLOAD_LIMITS.MAX_VIDEO_BYTES) {
          throw new Error(`${file.name} exceeds max upload size`);
        }
        const dims = await readImageDimensions(file);
        const durationSeconds = await readVideoDuration(file);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folder', uploadFolder);
        if (rejectDuplicateUploads) formData.append('rejectDuplicate', 'true');
        formData.append('title', file.name.replace(/\.[^.]+$/, ''));
        if (dims.width) formData.append('width', String(dims.width));
        if (dims.height) formData.append('height', String(dims.height));
        if (durationSeconds) formData.append('durationSeconds', String(durationSeconds));

        const res = await authorizedFetch('/media/upload', {
          method: 'POST',
          body: formData,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          if (res.status === 409) throw new Error('This file already exists. Select the existing media item instead.');
          throw new Error(
            Array.isArray(json.message)
              ? json.message.join(', ')
              : json.message || `Upload failed for ${file.name}`,
          );
        }
        if (json.data?.asset) {
          lastUploaded = {
            ...json.data.asset,
            publicUrl: json.data.publicUrl,
          };
        }
      }
      await loadMedia();
      if (lastUploaded) {
        setSelected(lastUploaded);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveMetaAndInsert() {
    if (!selected) return;
    if (
      metaAlt !== (selected.altText || '') ||
      metaCaption !== (selected.caption || '') ||
      metaCredit !== (selected.credit || '')
    ) {
      setSavingMeta(true);
      try {
        const updated = await apiFetch<MediaAssetItem>(`/media/${selected._id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            altText: metaAlt,
            caption: metaCaption,
            credit: metaCredit,
          }),
        });
        onSelect({ ...selected, ...updated });
        onClose();
        return;
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Metadata update failed');
        return;
      } finally {
        setSavingMeta(false);
      }
    }
    onSelect(selected);
    onClose();
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-lcw-navy/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-lcw-navy">{title}</h2>
            <p className="text-xs text-slate-500">
              Upload images/videos or select existing assets from configured LCW Media Storage
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        {/* Upload Dropzone */}
        <div className="border-b border-slate-200 bg-lcw-bg/60 px-6 py-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
            }}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition-colors ${
              dragActive ? 'border-lcw-blue bg-lcw-light/70' : 'border-slate-300 bg-white'
            }`}
          >
            <div className="text-xs text-slate-600">
              <p className="font-bold text-lcw-navy">
                {uploading
                  ? 'Uploading media to storage...'
                  : 'Drag & drop one or multiple images, videos, or PDFs here'}
              </p>
              <p className="text-[11px] text-slate-500">
                Supports JPG, JPEG, PNG, WebP, AVIF, MP4, WebM, PDF
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value as MediaFolder)}
                aria-label="Target Media Folder"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-lcw-navy"
              >
                {Object.values(MediaFolder).map((f) => (
                  <option key={f} value={f}>
                    Folder: {f.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,application/pdf"
                onChange={(e) => {
                  if (e.target.files?.length) handleFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
                className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {uploading ? 'Uploading...' : 'Upload Files'}
              </button>
            </div>
          </div>
          {uploadError && (
            <p className="mt-2 text-xs font-semibold text-red-600">{uploadError}</p>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-6 py-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, filename, tags..."
            className="w-64 rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-lcw-blue focus:outline-none"
          />
          <select
            value={mimeGroup}
            onChange={(e) => setMimeGroup(e.target.value as '' | 'image' | 'video' | 'pdf')}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-lcw-navy"
          >
            <option value="">All Media Types</option>
            <option value="image">Images Only</option>
            <option value="video">Videos Only</option>
            <option value="pdf">PDF Documents</option>
          </select>
          <select
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-lcw-navy"
          >
            <option value="">All Folders</option>
            {Object.values(MediaFolder).map((f) => (
              <option key={f} value={f}>
                {f.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>

        {/* Main Split: Grid Left, Details Right */}
        <div className="grid flex-1 overflow-hidden md:grid-cols-3">
          <div className="overflow-y-auto p-5 md:col-span-2">
            {loading ? (
              <p className="text-xs text-slate-500">Loading media library...</p>
            ) : items.length === 0 ? (
              <p className="text-xs text-slate-500">
                No matching media files found. Upload one above to add it cleanly.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {items.map((item) => {
                  const fullSrc = item.publicUrl.startsWith('/api/')
                    ? `${apiOrigin}${item.publicUrl}`
                    : item.publicUrl;
                  const isSel = selected?._id === item._id;
                  const isImg = item.mimeType.startsWith('image/');
                  const isVid = item.mimeType.startsWith('video/');
                  return (
                    <button
                      key={item._id}
                      type="button"
                      onClick={() => setSelected(item)}
                      className={`group overflow-hidden rounded-xl border text-left transition-all ${
                        isSel
                          ? 'border-lcw-blue ring-2 ring-lcw-blue/30'
                          : 'border-slate-200 hover:border-lcw-blue'
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                        {isImg ? (
                          <img
                            src={fullSrc}
                            alt={item.altText || item.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : isVid ? (
                          <div className="flex h-full flex-col items-center justify-center bg-lcw-navy text-white">
                            <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                              VIDEO
                            </span>
                            {item.durationSeconds && (
                              <span className="mt-1 text-[10px] text-slate-300">
                                {item.durationSeconds}s
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex h-full items-center justify-center bg-slate-200 text-xs font-bold text-lcw-navy">
                            PDF
                          </div>
                        )}
                      </div>
                      <div className="p-2">
                        <p className="truncate text-[11px] font-bold text-lcw-navy">
                          {item.title}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">
                          {item.mediaCode}
                          {item.width && item.height ? ` • ${item.width}x${item.height}` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Metadata Inspector */}
          <div className="overflow-y-auto border-t border-slate-200 bg-lcw-bg/50 p-5 md:border-t-0 md:border-l">
            {selected ? (
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                  Selected Asset Details
                </p>
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {selected.mimeType.startsWith('image/') ? (
                    <img
                      src={
                        selected.publicUrl.startsWith('/api/')
                          ? `${apiOrigin}${selected.publicUrl}`
                          : selected.publicUrl
                      }
                      alt={selected.altText || selected.title}
                      className="max-h-40 w-full object-cover"
                    />
                  ) : selected.mimeType.startsWith('video/') ? (
                    <video
                      controls
                      preload="metadata"
                      src={
                        selected.publicUrl.startsWith('/api/')
                          ? `${apiOrigin}${selected.publicUrl}`
                          : selected.publicUrl
                      }
                      className="max-h-40 w-full bg-black"
                    />
                  ) : (
                    <div className="p-6 text-center text-xs font-semibold text-lcw-navy">
                      {selected.originalName}
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-500">
                  <p>
                    <strong className="text-lcw-navy">{selected.mediaCode}</strong> •{' '}
                    {(selected.sizeBytes / 1024).toFixed(1)} KB
                  </p>
                  {selected.width && selected.height && (
                    <p>
                      Dimensions: {selected.width} &times; {selected.height}px
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-lcw-navy">
                    Alternative Text (Alt)
                  </label>
                  <input
                    value={metaAlt}
                    onChange={(e) => setMetaAlt(e.target.value)}
                    placeholder="Describe this image for SEO & accessibility"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-lcw-navy">
                    Caption
                  </label>
                  <input
                    value={metaCaption}
                    onChange={(e) => setMetaCaption(e.target.value)}
                    placeholder="Optional caption shown under image"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-lcw-navy">
                    Image Credit
                  </label>
                  <input
                    value={metaCredit}
                    onChange={(e) => setMetaCredit(e.target.value)}
                    placeholder="e.g., LCW Site Engineering Team"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={handleSaveMetaAndInsert}
                  className="w-full rounded-xl bg-lcw-blue px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingMeta ? 'Saving Details...' : 'Insert Selected Media'}
                </button>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-center text-xs text-slate-400">
                Select any item on the left or upload a new file to inspect and insert it.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

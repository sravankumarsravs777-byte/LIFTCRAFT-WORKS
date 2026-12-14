'use client';

import React, { useRef, useState } from 'react';
import { MediaFolder, UPLOAD_LIMITS } from '@lcw/shared';
import { getApiBaseUrl, getStoredTokens } from '../../modules/api-client';
import { MediaAssetItem, MediaPickerModal } from './MediaPickerModal';
import { LCWInlineLoader } from '../loaders/LcwLoaders';

export interface CoverImageState {
  coverMediaId?: string;
  coverImageUrl?: string;
  coverAlt: string;
  coverCaption: string;
  coverCredit: string;
  coverFocalPoint: { x: number; y: number };
  coverCropAspect: '16:9' | '4:3' | '21:9';
}

interface CoverImageUploaderProps {
  value: CoverImageState;
  onChange: (next: CoverImageState) => void;
}

const ACCEPTED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

function readNaturalDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 0, height: 0 });
    };
    img.src = url;
  });
}

export function CoverImageUploader({ value, onChange }: CoverImageUploaderProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dimWarning, setDimWarning] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');
  const resolvedSrc = value.coverImageUrl
    ? value.coverImageUrl.startsWith('/api/')
      ? `${apiOrigin}${value.coverImageUrl}`
      : value.coverImageUrl
    : '';

  async function handleFileUpload(file: File) {
    setError(null);
    setDimWarning(null);
    if (!ACCEPTED_TYPES.has(file.type)) {
      setError('Unsupported format. Please upload JPG, JPEG, PNG, WebP, or AVIF.');
      return;
    }
    if (file.size > UPLOAD_LIMITS.MAX_IMAGE_BYTES) {
      setError('Image exceeds maximum 10 MB limit.');
      return;
    }

    const dims = await readNaturalDimensions(file);
    if (dims.width > 0 && dims.width < 800) {
      setDimWarning(
        `Uploaded image is ${dims.width}x${dims.height}px. For crisp article hero display, at least 1200px width is recommended.`,
      );
    }

    setUploading(true);
    try {
      const { accessToken } = getStoredTokens();
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', MediaFolder.BLOGS);
      formData.append('title', file.name.replace(/\.[^.]+$/, ''));
      if (value.coverAlt) formData.append('altText', value.coverAlt);
      if (value.coverCaption) formData.append('caption', value.coverCaption);
      if (value.coverCredit) formData.append('credit', value.coverCredit);
      if (dims.width) formData.append('width', String(dims.width));
      if (dims.height) formData.append('height', String(dims.height));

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
            : json.message || 'Cover image upload failed',
        );
      }

      onChange({
        ...value,
        coverMediaId: json.data.asset?._id,
        coverImageUrl: json.data.publicUrl,
        coverAlt: value.coverAlt || json.data.asset?.altText || file.name.replace(/\.[^.]+$/, ''),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover upload failed');
    } finally {
      setUploading(false);
    }
  }

  function handleSelectFromLibrary(asset: MediaAssetItem) {
    setError(null);
    setDimWarning(null);
    onChange({
      ...value,
      coverMediaId: asset._id,
      coverImageUrl: asset.publicUrl,
      coverAlt: value.coverAlt || asset.altText || asset.title,
      coverCaption: value.coverCaption || asset.caption || '',
      coverCredit: value.coverCredit || asset.credit || '',
      coverFocalPoint: asset.focalPoint || value.coverFocalPoint,
    });
  }

  const aspectClass =
    value.coverCropAspect === '4:3'
      ? 'aspect-[4/3]'
      : value.coverCropAspect === '21:9'
        ? 'aspect-[21/9]'
        : 'aspect-[16/9]';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-lcw-navy">Cover Image &amp; Positioning</h3>
          <p className="text-xs text-slate-500">
            JPG, JPEG, PNG, WebP, or AVIF &bull; Stored in configured LCW object storage
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileUpload(f);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="rounded-lg bg-lcw-blue px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {uploading ? 'Uploading...' : resolvedSrc ? 'Replace Image' : 'Upload Image'}
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-lcw-navy hover:bg-slate-50"
          >
            Choose from Media Library
          </button>
          {resolvedSrc && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...value,
                  coverMediaId: undefined,
                  coverImageUrl: undefined,
                })
              }
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              Remove
            </button>
          )}
          {uploading && (
            <div className="mt-2">
              <LCWInlineLoader
                size="xs"
                message="Uploading and optimizing cover image..."
              />
            </div>
          )}
        </div>
      </div>

      {!resolvedSrc ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFileUpload(f);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragActive ? 'border-lcw-blue bg-lcw-light/60' : 'border-slate-300 bg-lcw-bg/60'
          }`}
        >
          <p className="text-sm font-bold text-lcw-navy">
            Drag and drop cover image here
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Recommended minimum width 1200px &bull; Max 10 MB
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
              const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
              onChange({
                ...value,
                coverFocalPoint: {
                  x: Math.max(0, Math.min(100, x)),
                  y: Math.max(0, Math.min(100, y)),
                },
              });
            }}
            title="Click anywhere on preview to set image focal point"
            className={`relative ${aspectClass} w-full cursor-crosshair overflow-hidden rounded-xl border border-slate-200 bg-lcw-navy`}
          >
            <img
              src={resolvedSrc}
              alt={value.coverAlt || 'Cover preview'}
              style={{
                objectPosition: `${value.coverFocalPoint.x}% ${value.coverFocalPoint.y}%`,
              }}
              className="h-full w-full object-cover"
            />
            <span
              style={{
                left: `${value.coverFocalPoint.x}%`,
                top: `${value.coverFocalPoint.y}%`,
              }}
              className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-lcw-blue/80 shadow"
            />
            <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-lcw-navy/80 px-2 py-0.5 text-[10px] font-semibold text-white">
              Click image to adjust focal point ({value.coverFocalPoint.x}%,{' '}
              {value.coverFocalPoint.y}%)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-lcw-navy">Crop Framing:</span>
            {(['16:9', '4:3', '21:9'] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => onChange({ ...value, coverCropAspect: ratio })}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  value.coverCropAspect === ratio
                    ? 'bg-lcw-blue text-white'
                    : 'border border-slate-200 bg-white text-lcw-navy hover:bg-slate-50'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
      {dimWarning && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {dimWarning}
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <label className="block text-[11px] font-bold text-lcw-navy">
            Alternative Text (Alt) *
          </label>
          <input
            value={value.coverAlt}
            onChange={(e) => onChange({ ...value, coverAlt: e.target.value })}
            placeholder="Describe image for screen readers & SEO"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-lcw-blue focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-lcw-navy">
            Cover Caption
          </label>
          <input
            value={value.coverCaption}
            onChange={(e) => onChange({ ...value, coverCaption: e.target.value })}
            placeholder="Caption displayed beneath cover"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-lcw-blue focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-lcw-navy">
            Image Credit
          </label>
          <input
            value={value.coverCredit}
            onChange={(e) => onChange({ ...value, coverCredit: e.target.value })}
            placeholder="Photographer / Engineering Team"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-lcw-blue focus:outline-none"
          />
          {uploading && (
            <div className="mt-2">
              <LCWInlineLoader
                size="xs"
                message="Uploading and optimizing cover image..."
              />
            </div>
          )}
        </div>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={handleSelectFromLibrary}
        defaultFolder={MediaFolder.BLOGS}
        defaultMimeGroup="image"
        title="Select Cover Image from Media Library"
      />
    </div>
  );
}

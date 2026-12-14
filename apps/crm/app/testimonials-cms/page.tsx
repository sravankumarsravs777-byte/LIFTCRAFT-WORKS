'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MediaFolder, TestimonialCategory, WebsiteContentStatus } from '@lcw/shared';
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
  getApiBaseUrl,
  getStoredTokens,
} from '../../modules/api-client';

interface TestimonialRow {
  _id: string;
  testimonialCode: string;
  category: TestimonialCategory;
  customerDisplayName: string;
  serviceCategory: string;
  projectReference?: string;
  projectLocation?: string;
  quote: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  captionsVtt?: string;
  consentApproved: boolean;
  featured: boolean;
  status: WebsiteContentStatus;
  approvedBy?: { fullName: string };
}

export default function TestimonialsCmsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canWrite = hasPermission('testimonials.write');
  const canApprove = hasPermission('testimonials.approve');
  const apiOrigin = getApiBaseUrl().replace(/\/api\/v1\/?$/, '');

  const testimonialsTable = useServerTable<
    TestimonialRow,
    { category: string; status: string }
  >({
    endpoint: '/cms/testimonials',
    initialSortBy: 'updatedAt',
    initialSortOrder: 'desc',
    initialFilters: { category: '', status: '' },
  });
  const rows = testimonialsTable.rows;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [category, setCategory] = useState<TestimonialCategory>(
    TestimonialCategory.LIFTS,
  );
  const [customerDisplayName, setCustomerDisplayName] = useState('');
  const [serviceCategory, setServiceCategory] = useState('');
  const [projectLocation, setProjectLocation] = useState('');
  const [projectReference, setProjectReference] = useState('');
  const [quote, setQuote] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [captionsVtt, setCaptionsVtt] = useState('');
  const [consentApproved, setConsentApproved] = useState(false);
  const [featured, setFeatured] = useState(true);
  const [publishNow, setPublishNow] = useState(false);

  const [pickerTarget, setPickerTarget] = useState<'video' | 'thumbnail' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TestimonialRow | null>(null);

  const loadRows = useCallback(async () => {
    testimonialsTable.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreateModal() {
    setEditingId(null);
    setCategory(TestimonialCategory.LIFTS);
    setCustomerDisplayName('');
    setServiceCategory('');
    setProjectLocation('');
    setProjectReference('');
    setQuote('');
    setVideoUrl('');
    setThumbnailUrl('');
    setCaptionsVtt('');
    setConsentApproved(false);
    setFeatured(true);
    setPublishNow(false);
    setModalOpen(true);
  }

  function openEditModal(row: TestimonialRow) {
    setEditingId(row._id);
    setCategory(row.category);
    setCustomerDisplayName(row.customerDisplayName);
    setServiceCategory(row.serviceCategory);
    setProjectLocation(row.projectLocation || '');
    setProjectReference(row.projectReference || '');
    setQuote(row.quote);
    setVideoUrl(row.videoUrl || '');
    setThumbnailUrl(row.thumbnailUrl || '');
    setCaptionsVtt(row.captionsVtt || '');
    setConsentApproved(Boolean(row.consentApproved));
    setFeatured(Boolean(row.featured));
    setPublishNow(row.status === WebsiteContentStatus.PUBLISHED);
    setModalOpen(true);
  }

  async function uploadDirectFile(file: File, target: 'video' | 'thumbnail') {
    setUploading(true);
    try {
      const { accessToken } = getStoredTokens();
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', MediaFolder.TESTIMONIALS);
      formData.append(
        'title',
        customerDisplayName.trim() || file.name.replace(/\.[^.]+$/, ''),
      );

      const res = await fetch(`${getApiBaseUrl()}/media/upload`, {
        method: 'POST',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        throw new Error(json?.message || 'Upload failed');
      }
      const publicUrl = json.data?.publicUrl as string;
      if (!publicUrl) throw new Error('Missing uploaded media URL');

      if (target === 'video') {
        setVideoUrl(publicUrl);
        showToast('Customer video uploaded & attached', 'success');
      } else {
        setThumbnailUrl(publicUrl);
        showToast('Thumbnail image uploaded & attached', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        category,
        customerDisplayName,
        serviceCategory,
        projectReference: projectReference || undefined,
        projectLocation: projectLocation || undefined,
        quote,
        videoUrl: videoUrl || undefined,
        thumbnailUrl: thumbnailUrl || undefined,
        captionsVtt: captionsVtt || undefined,
        consentApproved,
        featured,
      };

      let targetId = editingId;
      if (editingId) {
        await apiFetch(`/cms/testimonials/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiFetch<TestimonialRow>('/cms/testimonials', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        targetId = created._id;
      }

      if (canApprove && consentApproved && publishNow && targetId) {
        await apiFetch(`/cms/testimonials/${targetId}/approve`, {
          method: 'POST',
          body: JSON.stringify({
            consentApproved: true,
            publish: true,
            featured,
          }),
        });
        showToast('Testimonial saved & published LIVE to Website Front Page!', 'success');
      } else {
        showToast(
          editingId ? 'Testimonial updated' : 'Testimonial saved to review queue',
          'success',
        );
      }

      setModalOpen(false);
      await loadRows();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleApproval(row: TestimonialRow, publish: boolean) {
    try {
      await apiFetch(`/cms/testimonials/${row._id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          consentApproved: publish ? true : row.consentApproved,
          publish,
          featured: row.featured,
        }),
      });
      showToast(
        publish
          ? `${row.testimonialCode} approved & live on Website Front Page`
          : `${row.testimonialCode} unpublished`,
        'success',
      );
      await loadRows();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/cms/testimonials/${deleteTarget._id}`, { method: 'DELETE' });
      showToast(`Deleted ${deleteTarget.testimonialCode}`, 'success');
      setDeleteTarget(null);
      await loadRows();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }

  const columns: ColumnDef<TestimonialRow>[] = [
    {
      key: 'customer',
      header: 'Customer & Service',
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.thumbnailUrl && (
            <img
              src={
                r.thumbnailUrl.startsWith('/api/')
                  ? `${apiOrigin}${r.thumbnailUrl}`
                  : r.thumbnailUrl
              }
              alt=""
              className="h-11 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
            />
          )}
          <div>
            <p className="font-bold text-lcw-navy">
              {r.testimonialCode} &bull; {r.customerDisplayName}
            </p>
            <p className="text-xs text-slate-500">
              {r.serviceCategory} {r.projectLocation ? `• ${r.projectLocation}` : ''}{' '}
              {r.videoUrl ? '• Video Attached' : ''}
            </p>
            <p className="mt-1 line-clamp-1 text-xs text-slate-600">{r.quote}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Division',
      render: (r) => <StatusBadge status={r.category} />,
    },
    {
      key: 'consent',
      header: 'Consent',
      render: (r) => (
        <span
          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
            r.consentApproved
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-amber-50 text-amber-700'
          }`}
        >
          {r.consentApproved ? 'Consent Verified' : 'Consent Needed'}
        </span>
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
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {canWrite && (
            <button
              type="button"
              onClick={() => openEditModal(r)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-lcw-navy"
            >
              Edit
            </button>
          )}
          {canApprove &&
            (r.status !== WebsiteContentStatus.PUBLISHED ? (
              <button
                type="button"
                onClick={() => handleApproval(r, true)}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                Approve &amp; Publish
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleApproval(r, false)}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                Unpublish
              </button>
            ))}
          {canWrite && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-600"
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
      title="Video Testimonials Manager"
      subtitle="Upload real customer testimonial videos (MP4/WebM) & photos directly — approved stories update the Website Front Page in real time"
      actions={
        canWrite && (
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-xl bg-lcw-orange px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#E67C00]"
          >
            + Add Customer Testimonial
          </button>
        )
      }
    >
      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No customer testimonials added yet. Click '+ Add Customer Testimonial' to upload a video & publish live."
        {...testimonialsTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={testimonialsTable.search}
              onChange={testimonialsTable.setSearch}
              placeholder="Search testimonial code, customer, or location..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={testimonialsTable.setFilter}
              onResetFilters={testimonialsTable.resetAll}
              fields={[
                {
                  key: 'category',
                  label: 'Category',
                  value: testimonialsTable.filters.category,
                  options: Object.values(TestimonialCategory).map((c) => ({
                    label: c,
                    value: c,
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: testimonialsTable.filters.status,
                  options: Object.values(WebsiteContentStatus).map((s) => ({
                    label: s.replace(/_/g, ' '),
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
        title={editingId ? 'Edit Customer Testimonial' : 'Add Customer Testimonial'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TestimonialCategory)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            >
              <option value={TestimonialCategory.LIFTS}>Lift &amp; Elevator Testimonials</option>
              <option value={TestimonialCategory.CCTV}>CCTV &amp; Security Testimonials</option>
              <option value={TestimonialCategory.ELECTRICAL}>Electrical Service Testimonials</option>
            </select>
            <input
              required
              value={customerDisplayName}
              onChange={(e) => setCustomerDisplayName(e.target.value)}
              placeholder="Approved Customer Display Name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              value={serviceCategory}
              onChange={(e) => setServiceCategory(e.target.value)}
              placeholder="Service (e.g., 8-Pax Passenger Elevator)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              value={projectLocation}
              onChange={(e) => setProjectLocation(e.target.value)}
              placeholder="Approved Location (optional)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <input
            value={projectReference}
            onChange={(e) => setProjectReference(e.target.value)}
            placeholder="LCW Project ID / Reference (optional)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <textarea
            required
            rows={3}
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            placeholder="Authentic customer quote / feedback"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />

          {/* Video Upload + Media Picker */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-lcw-navy">Customer Video (MP4 / WebM)</p>
              <div className="flex gap-2">
                <label className="cursor-pointer rounded-lg bg-lcw-blue px-3 py-1.5 text-[11px] font-bold text-white">
                  {uploading ? 'Uploading...' : '+ Upload Video'}
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    disabled={uploading}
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
            <input
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="Video URL from Media Library (MP4/WebM)"
              className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
            />
          </div>

          {/* Thumbnail Upload + Picker */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-lcw-navy">Thumbnail / Poster Photo</p>
              <div className="flex gap-2">
                <label className="cursor-pointer rounded-lg bg-lcw-navy px-3 py-1.5 text-[11px] font-bold text-white">
                  + Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadDirectFile(f, 'thumbnail');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setPickerTarget('thumbnail')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-lcw-navy"
                >
                  Pick Photo
                </button>
              </div>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="Thumbnail Image URL"
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
              />
              <input
                value={captionsVtt}
                onChange={(e) => setCaptionsVtt(e.target.value)}
                placeholder="Captions .vtt URL (optional)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-lcw-bg px-3 py-2.5">
            <label className="flex items-center gap-2 font-semibold text-lcw-navy">
              <input
                type="checkbox"
                checked={consentApproved}
                onChange={(e) => setConsentApproved(e.target.checked)}
              />
              Customer gave explicit written/recorded consent to publish this testimonial
            </label>
            <label className="flex items-center gap-2 font-semibold text-lcw-navy">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
              />
              Feature on Homepage Front Page
            </label>
            {canApprove && (
              <label className="flex items-center gap-2 font-semibold text-emerald-700">
                <input
                  type="checkbox"
                  checked={publishNow}
                  disabled={!consentApproved}
                  onChange={(e) => setPublishNow(e.target.checked)}
                />
                Approve &amp; Publish LIVE Immediately (requires consent)
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="rounded-xl bg-lcw-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : publishNow ? 'Save & Publish Live' : 'Save Draft'}
            </button>
          </div>
        </form>
      </Modal>

      <MediaPickerModal
        open={Boolean(pickerTarget)}
        onClose={() => setPickerTarget(null)}
        defaultFolder={MediaFolder.TESTIMONIALS}
        defaultMimeGroup={pickerTarget === 'video' ? 'video' : 'image'}
        title={
          pickerTarget === 'video'
            ? 'Select or Upload Customer Video'
            : 'Select or Upload Thumbnail Photo'
        }
        onSelect={(asset) => {
          if (pickerTarget === 'video') {
            setVideoUrl(asset.publicUrl);
          } else {
            setThumbnailUrl(asset.publicUrl);
          }
          setPickerTarget(null);
        }}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete Testimonial"
        message={`Delete testimonial from '${deleteTarget?.customerDisplayName}'?`}
        confirmLabel="Delete Testimonial"
        tone="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </CrmShell>
  );
}

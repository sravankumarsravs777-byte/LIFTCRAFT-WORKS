'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BlogCategory, MediaFolder, WebsiteContentStatus, normalizePaginatedPayload } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { MediaPickerModal } from '../../components/blog/MediaPickerModal';
import { StatCard } from '../../components/ui/StatCard';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useToast } from '../../components/ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch } from '../../modules/api-client';

interface BlogRow {
  _id: string;
  postCode: string;
  title: string;
  slug: string;
  category: BlogCategory;
  categorySlug?: string;
  authorName: string;
  readingTimeMinutes?: number;
  wordCount?: number;
  viewCount?: number;
  featured?: boolean;
  status: WebsiteContentStatus;
  revisionNumber: number;
  publishedAt?: string;
  scheduledPublishAt?: string;
}

interface CategoryItem {
  _id: string;
  slug: string;
  name: string;
  enumKey?: BlogCategory;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

interface AuthorItem {
  _id: string;
  slug: string;
  name: string;
  roleTitle: string;
  bio: string;
  avatarMediaId?: string;
  avatarUrl?: string;
  isActive: boolean;
}

export default function BlogCmsPage() {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const canWrite = hasPermission('blog.write');
  const canPublish = hasPermission('blog.publish');
  const isSuperAdmin =
    user?.role === 'SUPER_ADMIN' || user?.permissions?.includes('*');

  const blogTable = useServerTable<BlogRow, { category: string; status: string }>({
    endpoint: '/cms/blog',
    initialSortBy: 'updatedAt',
    initialSortOrder: 'desc',
    initialFilters: { category: '', status: '' },
  });
  const rows = blogTable.rows;
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [authors, setAuthors] = useState<AuthorItem[]>([]);

  const [catsModalOpen, setCatsModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatEnum, setNewCatEnum] = useState<BlogCategory>(
    BlogCategory.INDUSTRY_UPDATES,
  );

  const [authorsModalOpen, setAuthorsModalOpen] = useState(false);
  const [authorNameInput, setAuthorNameInput] = useState('');
  const [authorRoleInput, setAuthorRoleInput] = useState('');
  const [authorBioInput, setAuthorBioInput] = useState('');
  const [authorAvatarUrl, setAuthorAvatarUrl] = useState('');
  const [authorAvatarMediaId, setAuthorAvatarMediaId] = useState<string | undefined>(
    undefined,
  );
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  const loadAll = useCallback(async () => {
    blogTable.reload();
    try {
      const [catsRes, authsRes] = await Promise.all([
        apiFetch<unknown>('/cms/blog/categories'),
        apiFetch<unknown>('/cms/blog/authors'),
      ]);
      setCategories(normalizePaginatedPayload<CategoryItem>(catsRes).data);
      setAuthors(normalizePaginatedPayload<AuthorItem>(authsRes).data);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load blog CMS',
        'error',
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function setStatus(row: BlogRow, status: WebsiteContentStatus) {
    try {
      await apiFetch(`/cms/blog/${row._id}/publish-status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      showToast(`${row.postCode} marked ${status}`, 'success');
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Status update failed',
        'error',
      );
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/cms/blog/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: newCatName,
          description: newCatDesc,
          enumKey: newCatEnum,
        }),
      });
      setNewCatName('');
      setNewCatDesc('');
      showToast('Blog category created', 'success');
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to add category',
        'error',
      );
    }
  }

  async function toggleCategoryActive(cat: CategoryItem) {
    try {
      await apiFetch(`/cms/blog/categories/${cat._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Category update failed',
        'error',
      );
    }
  }

  async function handleCreateAuthor(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/cms/blog/authors', {
        method: 'POST',
        body: JSON.stringify({
          name: authorNameInput,
          roleTitle: authorRoleInput,
          bio: authorBioInput,
          avatarMediaId: authorAvatarMediaId,
          avatarUrl: authorAvatarUrl || undefined,
        }),
      });
      setAuthorNameInput('');
      setAuthorRoleInput('');
      setAuthorBioInput('');
      setAuthorAvatarUrl('');
      setAuthorAvatarMediaId(undefined);
      showToast('Engineering author profile saved', 'success');
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to add author',
        'error',
      );
    }
  }

  const stats = useMemo(() => {
    const published = rows.filter(
      (r) => r.status === WebsiteContentStatus.PUBLISHED,
    ).length;
    const inReview = rows.filter(
      (r) => r.status === WebsiteContentStatus.REVIEW,
    ).length;
    const totalViews = rows.reduce((sum, r) => sum + (r.viewCount || 0), 0);
    return { total: rows.length, published, inReview, totalViews };
  }, [rows]);

  const columns: ColumnDef<BlogRow>[] = [
    {
      key: 'title',
      header: 'Article',
      render: (r) => (
        <div>
          <Link prefetch={false}
            href={`/blog-cms/editor?id=${r._id}`}
            className="font-bold text-lcw-navy hover:text-lcw-blue"
          >
            {r.postCode} &bull; {r.title}
          </Link>
          <p className="text-xs text-slate-500">
            /blog/{r.slug} &bull; {r.authorName} &bull;{' '}
            {r.readingTimeMinutes || 1} min read &bull; Rev #{r.revisionNumber}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (r) => <StatusBadge status={r.category} />,
    },
    {
      key: 'views',
      header: 'Views',
      render: (r) => (
        <span className="text-xs font-semibold text-lcw-navy">
          {r.viewCount || 0}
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
        <div className="flex flex-wrap items-center gap-1.5">
          {canWrite && (
            <Link prefetch={false}
              href={`/blog-cms/editor?id=${r._id}`}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-lcw-navy hover:border-lcw-blue"
            >
              Edit Studio
            </Link>
          )}
          {canPublish &&
            (r.status !== WebsiteContentStatus.PUBLISHED ? (
              <button
                type="button"
                onClick={() => setStatus(r, WebsiteContentStatus.PUBLISHED)}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                Publish
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStatus(r, WebsiteContentStatus.UNPUBLISHED)}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                Unpublish
              </button>
            ))}
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      superAdminOnly
      title="Blog & Knowledge CMS"
      subtitle="Full-page TipTap publishing platform with Media Library, Categories, Author Profiles, Workflow & SEO"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <button
              type="button"
              onClick={() => setAuthorsModalOpen(true)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              Authors ({authors.length})
            </button>
          )}
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setCatsModalOpen(true)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              Categories ({categories.length})
            </button>
          )}
          {canWrite && (
            <Link prefetch={false}
              href="/blog-cms/editor"
              className="rounded-xl bg-lcw-blue px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
            >
              + New Blog Article
            </Link>
          )}
        </div>
      }
    >
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Articles" value={stats.total} />
        <StatCard label="Published Live" value={stats.published} />
        <StatCard label="In Review Queue" value={stats.inReview} />
        <StatCard label="Tracked Article Views" value={stats.totalViews} />
      </div>

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No blog articles created yet. Click '+ New Blog Article' to launch the full-page studio."
        {...blogTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={blogTable.search}
              onChange={blogTable.setSearch}
              placeholder="Search title, focus keyword, tags..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={blogTable.setFilter}
              onResetFilters={blogTable.resetAll}
              fields={[
                {
                  key: 'category',
                  label: 'Category',
                  value: blogTable.filters.category,
                  options: Object.values(BlogCategory).map((c) => ({
                    label: c.replace(/_/g, ' '),
                    value: c,
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: blogTable.filters.status,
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

      {/* Super Admin Categories Modal */}
      <Modal
        open={catsModalOpen}
        title="Manage Blog Categories"
        onClose={() => setCatsModalOpen(false)}
      >
        <div className="space-y-4 text-xs">
          <form onSubmit={handleCreateCategory} className="space-y-2.5 rounded-xl bg-lcw-bg p-3.5">
            <p className="font-bold text-lcw-navy">Add New Category</p>
            <input
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Category Name (e.g. Lift Modernization Guides)"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            />
            <select
              value={newCatEnum}
              onChange={(e) => setNewCatEnum(e.target.value as BlogCategory)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            >
              {Object.values(BlogCategory).map((c) => (
                <option key={c} value={c}>
                  Maps to group: {c.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              placeholder="SEO Category Description"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            />
            <button
              type="submit"
              className="rounded-lg bg-lcw-blue px-4 py-1.5 font-bold text-white"
            >
              Create Category
            </button>
          </form>

          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
            {categories.map((cat) => (
              <div key={cat._id} className="flex items-center justify-between py-2">
                <div>
                  <p className="font-bold text-lcw-navy">{cat.name}</p>
                  <p className="text-[11px] text-slate-500">/{cat.slug}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleCategoryActive(cat)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    cat.isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {cat.isActive ? 'Active' : 'Hidden'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Author Management Modal */}
      <Modal
        open={authorsModalOpen}
        title="LCW Engineering Blog Authors"
        onClose={() => setAuthorsModalOpen(false)}
      >
        <div className="space-y-4 text-xs">
          <form onSubmit={handleCreateAuthor} className="space-y-2.5 rounded-xl bg-lcw-bg p-3.5">
            <p className="font-bold text-lcw-navy">Add Author Profile</p>
            <input
              required
              value={authorNameInput}
              onChange={(e) => setAuthorNameInput(e.target.value)}
              placeholder="Author Name"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            />
            <input
              required
              value={authorRoleInput}
              onChange={(e) => setAuthorRoleInput(e.target.value)}
              placeholder="Engineering Role (e.g. Senior Elevator Modernization Engineer)"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            />
            <textarea
              rows={2}
              value={authorBioInput}
              onChange={(e) => setAuthorBioInput(e.target.value)}
              placeholder="Short technical bio"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            />
            <div className="flex items-center gap-2">
              <input
                value={authorAvatarUrl}
                onChange={(e) => setAuthorAvatarUrl(e.target.value)}
                placeholder="Approved Profile Photo URL"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5"
              />
              <button
                type="button"
                onClick={() => setAvatarPickerOpen(true)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-lcw-navy"
              >
                Pick Photo
              </button>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-lcw-blue px-4 py-1.5 font-bold text-white"
            >
              Save Author Profile
            </button>
          </form>

          <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto">
            {authors.map((a) => (
              <div key={a._id} className="py-2">
                <p className="font-bold text-lcw-navy">{a.name}</p>
                <p className="text-[11px] text-slate-500">{a.roleTitle}</p>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <MediaPickerModal
        open={avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
        onSelect={(asset) => {
          setAuthorAvatarMediaId(asset._id);
          setAuthorAvatarUrl(asset.publicUrl);
        }}
        defaultFolder={MediaFolder.AUTHOR_PROFILES}
        defaultMimeGroup="image"
        title="Select Approved Author Profile Photo"
      />
    </CrmShell>
  );
}

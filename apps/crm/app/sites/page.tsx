'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { SiteStatus } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { GpsPoint, SiteMapView } from '../../components/SiteMapView';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, fetchPaginated } from '../../modules/api-client';

interface SiteRecord {
  _id: string;
  siteCode: string;
  siteName: string;
  registeredAddress: string;
  googleMapsUrl?: string;
  registeredCoordinates?: { lat: number; lng: number };
  contactPersonName?: string;
  contactPersonMobile?: string;
  progressPercent: number;
  status: SiteStatus;
  projectId?: { _id: string; projectCode: string; title: string };
}

interface ProjectOption {
  _id: string;
  projectCode: string;
  title: string;
}

interface SiteTimeline {
  progress: Array<{
    _id: string;
    progressStatus: string;
    notes?: string;
    recordedAt: string;
    technicianId?: { technicianCode: string; firstName: string; lastName: string };
  }>;
  reports: Array<{
    _id: string;
    reportType: string;
    summary: string;
    submittedAt: string;
  }>;
  gps: GpsPoint[];
}

export default function SitesPage() {
  const { hasPermission } = useAuth();
  const sitesTable = useServerTable<SiteRecord, { status: string }>({
    endpoint: '/sites',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '' },
  });
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<SiteRecord | null>(null);
  const [timeline, setTimeline] = useState<SiteTimeline | null>(null);
  const [progressInput, setProgressInput] = useState(0);
  const [mapsInput, setMapsInput] = useState('');
  const [statusInput, setStatusInput] = useState<SiteStatus>(SiteStatus.NOT_STARTED);
  const error = sitesTable.error;
  const setError = sitesTable.setError;
  const loadSites = sitesTable.reload;

  const [form, setForm] = useState({
    projectId: '',
    siteName: '',
    registeredAddress: '',
    googleMapsUrl: '',
    lat: '',
    lng: '',
    contactPersonName: '',
    contactPersonMobile: '',
  });

  useEffect(() => {
    if (!createOpen) return;
    fetchPaginated<ProjectOption>('/projects', { page: 1, limit: 100 })
      .then((projRes) => {
        setProjects(projRes.data);
        if (projRes.data[0]) {
          setForm((f) => ({ ...f, projectId: f.projectId || projRes.data[0]._id }));
        }
      })
      .catch(() => {});
  }, [createOpen]);

  async function openSiteDetail(site: SiteRecord) {
    setSelected(site);
    setProgressInput(site.progressPercent);
    setMapsInput(site.googleMapsUrl || '');
    setStatusInput(site.status);
    try {
      const tl = await apiFetch<SiteTimeline>(`/sites/${site._id}/timeline`);
      setTimeline(tl);
    } catch {
      setTimeline({ progress: [], reports: [], gps: [] });
    }
  }

  async function handleCreateSite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const coords =
        form.lat.trim() && form.lng.trim()
          ? { lat: Number(form.lat), lng: Number(form.lng) }
          : undefined;
      await apiFetch(`/projects/${form.projectId}/sites`, {
        method: 'POST',
        body: JSON.stringify({
          siteName: form.siteName,
          registeredAddress: form.registeredAddress,
          googleMapsUrl: form.googleMapsUrl.trim() || undefined,
          registeredCoordinates: coords,
          contactPersonName: form.contactPersonName || undefined,
          contactPersonMobile: form.contactPersonMobile || undefined,
        }),
      });
      setCreateOpen(false);
      setForm((f) => ({
        ...f,
        siteName: '',
        registeredAddress: '',
    googleMapsUrl: '',
        lat: '',
        lng: '',
        contactPersonName: '',
        contactPersonMobile: '',
      }));
      await loadSites();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create site');
    }
  }

  async function handleUpdateProgress(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    try {
      const updated = await apiFetch<SiteRecord>(`/sites/${selected._id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          progressPercent: progressInput,
          status: statusInput,
          googleMapsUrl: mapsInput.trim() || null,
        }),
      });
      setSelected(updated);
      await loadSites();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  const columns: ColumnDef<SiteRecord>[] = [
    {
      key: 'code',
      header: 'Site ID',
      render: (r) => (
        <span className="font-bold text-lcw-navy">{r.siteCode}</span>
      ),
    },
    {
      key: 'site',
      header: 'Site & Project',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.siteName}</p>
          <p className="text-xs text-slate-500">
            {r.projectId ? `${r.projectId.projectCode} — ${r.projectId.title}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'address',
      header: 'Registered Address & Contact',
      render: (r) => (
        <div className="text-xs">
          <p className="text-slate-700">{r.registeredAddress}</p>
          {r.contactPersonName && (
            <p className="text-slate-500">
              {r.contactPersonName} ({r.contactPersonMobile})
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Progress',
      render: (r) => (
        <div className="w-28">
          <div className="flex justify-between text-xs font-bold text-lcw-navy">
            <span>{r.progressPercent}%</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-lcw-blue"
              style={{ width: `${r.progressPercent}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Monitor',
      render: (r) => (
        <button
          type="button"
          onClick={() => openSiteDetail(r)}
          className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
        >
          Map &amp; Timeline
        </button>
      ),
    },
  ];

  return (
    <CrmShell
      title="Site Management"
      subtitle="Multi-site tracking, registered coordinates vs. field GPS check-ins, and independent timelines"
      actions={
        hasPermission('sites.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + Add Site
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        {...sitesTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={sitesTable.search}
              onChange={sitesTable.setSearch}
              placeholder="Search site code, name, or address..."
              className="sm:max-w-xs"
            />
            <TableFilters
              onFilterChange={sitesTable.setFilter}
              onResetFilters={sitesTable.resetAll}
              fields={[
                {
                  key: 'status',
                  label: 'Status',
                  value: sitesTable.filters.status,
                  options: Object.values(SiteStatus).map((st) => ({
                    value: st,
                    label: st.replace(/_/g, ' '),
                  })),
                },
              ]}
            />
          </div>
        }
      />

      <Modal
        open={createOpen}
        title="Add Site to Project"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateSite} className="space-y-3">
          <select
            required
            value={form.projectId}
            onChange={(e) =>
              setForm((f) => ({ ...f, projectId: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Select Project</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.projectCode} — {p.title}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Site Name (e.g., Tower A)"
            value={form.siteName}
            onChange={(e) =>
              setForm((f) => ({ ...f, siteName: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            required
            placeholder="Registered Site Address"
            value={form.registeredAddress}
            onChange={(e) =>
              setForm((f) => ({ ...f, registeredAddress: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input type="url" placeholder="Google Maps share link (optional)" aria-label="Google Maps share link" value={form.googleMapsUrl} onChange={(e) => setForm(f => ({ ...f, googleMapsUrl: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              step="any"
              placeholder="Latitude (optional)"
              value={form.lat}
              onChange={(e) => setForm((f) => ({ ...f, lat: e.target.value }))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              step="any"
              placeholder="Longitude (optional)"
              value={form.lng}
              onChange={(e) => setForm((f) => ({ ...f, lng: e.target.value }))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Contact Person"
              value={form.contactPersonName}
              onChange={(e) =>
                setForm((f) => ({ ...f, contactPersonName: e.target.value }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="tel"
              placeholder="Contact Mobile"
              value={form.contactPersonMobile}
              onChange={(e) =>
                setForm((f) => ({ ...f, contactPersonMobile: e.target.value }))
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Create Site
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        title={selected ? `${selected.siteCode} — ${selected.siteName}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-5">
            {selected.googleMapsUrl && <p className="break-all text-sm text-slate-700">Google Maps: {selected.googleMapsUrl}</p>}
            <SiteMapView
              siteName={selected.siteName}
              registeredAddress={selected.registeredAddress}
              registeredCoordinates={selected.registeredCoordinates}
              gpsEvents={timeline?.gps || []}
            />

            {hasPermission('sites.write') && (
              <form
                onSubmit={handleUpdateProgress}
                className="flex flex-wrap items-center gap-3 rounded-lg bg-lcw-bg p-3"
              >
                <input type="url" value={mapsInput} onChange={e => setMapsInput(e.target.value)} aria-label="Google Maps share link" placeholder="Google Maps share link (optional)" className="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
                <label className="text-xs font-bold text-lcw-navy">
                  Progress %:
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={progressInput}
                  onChange={(e) => setProgressInput(Number(e.target.value))}
                  className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                />
                <select
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value as SiteStatus)}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  {Object.values(SiteStatus).map((st) => (
                    <option key={st} value={st}>
                      {st.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="ml-auto rounded bg-lcw-navy px-3 py-1 text-xs font-bold text-lcw-white"
                >
                  Update Site Progress
                </button>
              </form>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Site Progress &amp; GPS Timeline
              </h4>
              <ul className="mt-2 space-y-2 text-xs">
                {(timeline?.progress || []).map((p) => (
                  <li key={p._id} className="rounded border border-slate-200 p-2.5">
                    <div className="flex justify-between">
                      <StatusBadge status={p.progressStatus} />
                      <span className="text-slate-400">
                        {new Date(p.recordedAt).toLocaleString()}
                      </span>
                    </div>
                    {p.notes && <p className="mt-1 text-slate-700">{p.notes}</p>}
                  </li>
                ))}
                {(timeline?.progress || []).length === 0 && (
                  <li className="text-slate-500">
                    No field progress updates recorded yet.
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}

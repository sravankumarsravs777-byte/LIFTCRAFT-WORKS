'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  EnquirySource,
  LeadStatus,
  ServiceCategory,
} from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../modules/api-client';

interface EnquiryRecord {
  _id: string;
  enquiryCode: string;
  source: EnquirySource;
  customerName: string;
  mobile: string;
  email?: string;
  serviceCategory: ServiceCategory;
  location: string;
  projectDescription: string;
  leadStatus: LeadStatus;
  sourcePage?: string;
  duplicateOfEnquiryId?: string;
  convertedCustomerId?: string;
  followUps: Array<{ note: string; nextFollowUpAt?: string; createdAt: string }>;
  createdAt: string;
}

export default function EnquiriesPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<EnquiryRecord[]>([]);
  const [sourceFilter, setSourceFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get('new') === '1' &&
      hasPermission('enquiries.write')
    ) {
      setCreateOpen(true);
    }
  }, [hasPermission]);
  const [selected, setSelected] = useState<EnquiryRecord | null>(null);
  const [followUpNote, setFollowUpNote] = useState('');
  const [nextFollowUpAt, setNextFollowUpAt] = useState('');

  const [form, setForm] = useState({
    customerName: '',
    mobile: '',
    email: '',
    serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
    location: '',
    projectDescription: '',
  });

  const loadEnquiries = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (sourceFilter) qs.set('source', sourceFilter);
      if (statusFilter) qs.set('leadStatus', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch<{ items: EnquiryRecord[] }>(
        `/enquiries?${qs.toString()}`,
      );
      setRows(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load enquiries');
    }
  }, [sourceFilter, statusFilter, search]);

  useEffect(() => {
    loadEnquiries();
  }, [loadEnquiries]);

  async function handleCreateManual(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          email: form.email || undefined,
        }),
      });
      setCreateOpen(false);
      setForm({
        customerName: '',
        mobile: '',
        email: '',
        serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
        location: '',
        projectDescription: '',
      });
      await loadEnquiries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  }

  async function handleStatusChange(id: string, leadStatus: LeadStatus) {
    try {
      const updated = await apiFetch<EnquiryRecord>(`/enquiries/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ leadStatus }),
      });
      setSelected(updated);
      await loadEnquiries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function handleAddFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !followUpNote.trim()) return;
    try {
      const updated = await apiFetch<EnquiryRecord>(
        `/enquiries/${selected._id}/follow-ups`,
        {
          method: 'POST',
          body: JSON.stringify({
            note: followUpNote.trim(),
            nextFollowUpAt: nextFollowUpAt || undefined,
          }),
        },
      );
      setSelected(updated);
      setFollowUpNote('');
      setNextFollowUpAt('');
      await loadEnquiries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Follow-up failed');
    }
  }

  async function handleConvert(id: string) {
    try {
      await apiFetch(`/enquiries/${id}/convert`, { method: 'POST' });
      setSelected(null);
      await loadEnquiries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    }
  }

  const columns: ColumnDef<EnquiryRecord>[] = [
    {
      key: 'code',
      header: 'Enquiry ID',
      render: (r) => (
        <span className="font-bold text-lcw-navy">{r.enquiryCode}</span>
      ),
    },
    {
      key: 'source',
      header: 'Source',
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge status={r.source} />
          {r.sourcePage && (
            <p className="text-[11px] text-slate-500">{r.sourcePage}</p>
          )}
          {r.duplicateOfEnquiryId && (
            <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              Duplicate Mobile
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.customerName}</p>
          <p className="text-xs text-slate-500">{r.mobile}</p>
        </div>
      ),
    },
    {
      key: 'service',
      header: 'Service & Location',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-lcw-blue">
            {r.serviceCategory.replace(/_/g, ' ')}
          </p>
          <p className="text-xs text-slate-500">{r.location}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Lead Status',
      render: (r) => <StatusBadge status={r.leadStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelected(r)}
          className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white hover:opacity-90"
        >
          Manage
        </button>
      ),
    },
  ];

  return (
    <CrmShell
      title="Enquiry Management"
      subtitle="Website and manual quote enquiries with follow-up tracking and customer conversion"
      actions={
        hasPermission('enquiries.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white hover:opacity-90"
          >
            + Manual Enquiry
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-lcw-white p-4 sm:grid-cols-3">
        <input
          type="text"
          placeholder="Search Enquiry ID, name, mobile, location..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-lcw-blue focus:outline-none"
        />
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-lcw-blue focus:outline-none"
        >
          <option value="">All Sources</option>
          <option value={EnquirySource.WEBSITE}>Website</option>
          <option value={EnquirySource.MANUAL_CRM}>Manual CRM</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-lcw-blue focus:outline-none"
        >
          <option value="">All Lead Statuses</option>
          {Object.values(LeadStatus).map((st) => (
            <option key={st} value={st}>
              {st.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        emptyMessage="No enquiries match the selected filters."
      />

      {/* Create Manual Enquiry Modal */}
      <Modal
        open={createOpen}
        title="Create Manual Enquiry"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateManual} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Customer Name"
            value={form.customerName}
            onChange={(e) =>
              setForm((f) => ({ ...f, customerName: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="tel"
            required
            placeholder="Mobile Number"
            value={form.mobile}
            onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            placeholder="Email (optional)"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={form.serviceCategory}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                serviceCategory: e.target.value as ServiceCategory,
              }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {Object.values(ServiceCategory).map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Location"
            value={form.location}
            onChange={(e) =>
              setForm((f) => ({ ...f, location: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            rows={3}
            required
            minLength={10}
            placeholder="Project Description (min 10 chars)"
            value={form.projectDescription}
            onChange={(e) =>
              setForm((f) => ({ ...f, projectDescription: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Save Enquiry
          </button>
        </form>
      </Modal>

      {/* Enquiry Detail & Follow-Up Modal */}
      <Modal
        open={Boolean(selected)}
        title={selected ? `Enquiry ${selected.enquiryCode}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="rounded-lg bg-lcw-bg p-4">
              <p className="font-bold text-lcw-navy">{selected.customerName}</p>
              <p className="text-xs text-slate-600">
                {selected.mobile} {selected.email ? `• ${selected.email}` : ''}
              </p>
              {selected.sourcePage && (
                <p className="mt-1 text-xs font-medium text-lcw-blue">
                  Source Page: {selected.sourcePage}
                </p>
              )}
              {selected.duplicateOfEnquiryId && (
                <p className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  Matches existing active enquiry on same mobile number
                </p>
              )}
              <p className="mt-2 text-slate-700">{selected.projectDescription}</p>
            </div>

            {hasPermission('enquiries.write') && (
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-bold uppercase text-lcw-navy">
                  Status:
                </label>
                <select
                  value={selected.leadStatus}
                  onChange={(e) =>
                    handleStatusChange(
                      selected._id,
                      e.target.value as LeadStatus,
                    )
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  {Object.values(LeadStatus).map((st) => (
                    <option key={st} value={st}>
                      {st.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>

                {!selected.convertedCustomerId &&
                  hasPermission('customers.write') && (
                    <button
                      type="button"
                      onClick={() => handleConvert(selected._id)}
                      className="ml-auto rounded-lg bg-lcw-navy px-4 py-1.5 text-xs font-bold text-lcw-white hover:opacity-95"
                    >
                      Convert to Customer
                    </button>
                  )}
              </div>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Follow-Up History
              </h4>
              <ul className="mt-2 space-y-2">
                {selected.followUps.length === 0 ? (
                  <li className="text-xs text-slate-500">No follow-ups yet.</li>
                ) : (
                  selected.followUps.map((f, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-slate-200 p-2.5 text-xs"
                    >
                      <p className="text-lcw-navy">{f.note}</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Logged {new Date(f.createdAt).toLocaleString()}
                        {f.nextFollowUpAt
                          ? ` • Next: ${new Date(f.nextFollowUpAt).toLocaleDateString()}`
                          : ''}
                      </p>
                    </li>
                  ))
                )}
              </ul>
            </div>

            {hasPermission('enquiries.write') && (
              <form onSubmit={handleAddFollowUp} className="space-y-2 border-t pt-3">
                <textarea
                  rows={2}
                  required
                  placeholder="Add customer follow-up note..."
                  value={followUpNote}
                  onChange={(e) => setFollowUpNote(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="date"
                    value={nextFollowUpAt}
                    onChange={(e) => setNextFollowUpAt(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Add Follow-Up
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}

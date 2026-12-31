'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  EnquirySource,
  IntegrationChannel,
  LeadMessageDirection,
  LeadPriority,
  LeadStatus,
  ServiceCategory,
} from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { StatCard } from '../../components/ui/StatCard';
import { TableFilters } from '../../components/ui/TableFilters';
import { useAuth } from '../../hooks/useAuth';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { apiFetch, fetchPaginated } from '../../modules/api-client';
import {
  buildFollowUpPayload,
  EnquiryFollowUpItem,
  formatFollowUpLoggedAt,
  formatNextFollowUpDate,
  getFollowUpDisplayNote,
} from '../../modules/follow-up-utils';

interface EnquiryRecord {
  _id: string;
  enquiryCode: string;
  source: EnquirySource;
  sourcePlatform?: string;
  customerName: string;
  mobile?: string;
  email?: string;
  serviceCategory: ServiceCategory;
  location: string;
  projectDescription: string;
  priority?: LeadPriority;
  leadStatus: LeadStatus;
  assignedTo?: { _id: string; fullName: string; department?: string };
  campaignId?: string;
  campaignName?: string;
  adId?: string;
  adName?: string;
  formId?: string;
  externalLeadId?: string;
  conversationId?: string;
  sourcePage?: string;
  websitePage?: string;
  landingPage?: string;
  enquiryForm?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  receivedAt?: string;
  nextFollowUpDate?: string;
  duplicateOfEnquiryId?: string;
  needsDuplicateReview?: boolean;
  duplicateMatchReasons?: string[];
  convertedCustomerId?: string;
  followUps: EnquiryFollowUpItem[];
  createdAt: string;
}

interface LeadStats {
  totalLeads: number;
  newLeads: number;
  websiteLeads: number;
  whatsappLeads: number;
  instagramLeads: number;
  metaAdsLeads: number;
  googleAdsLeads: number;
  manualLeads: number;
  followUpsDue: number;
  duplicateReviewCount: number;
}

interface LeadMessageRow {
  _id: string;
  channel: IntegrationChannel.WHATSAPP_BUSINESS | IntegrationChannel.INSTAGRAM;
  direction: LeadMessageDirection;
  body: string;
  templateName?: string;
  deliveryStatus: string;
  windowExpiresAt?: string;
  createdAt: string;
}

const SOURCE_LABELS: Record<string, string> = {
  WEBSITE: 'Website',
  WHATSAPP: 'WhatsApp',
  INSTAGRAM_DM: 'Instagram DM',
  FACEBOOK_LEAD_AD: 'Facebook Ad',
  INSTAGRAM_LEAD_AD: 'Instagram Ad',
  GOOGLE_ADS: 'Google Ads',
  PHONE: 'Phone Call',
  MANUAL_CRM: 'Manual CRM',
  REFERRAL: 'Referral',
};

function parseCsvText(raw: string): Array<{
  customerName: string;
  mobile?: string;
  email?: string;
  location?: string;
  campaignName?: string;
  projectDescription?: string;
  externalLeadId?: string;
}> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const startIdx = lines[0].toLowerCase().includes('name') ? 1 : 0;
  return lines.slice(startIdx).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    return {
      customerName: cols[0] || '',
      mobile: cols[1] || undefined,
      email: cols[2] || undefined,
      location: cols[3] || undefined,
      campaignName: cols[4] || undefined,
      projectDescription: cols[5] || undefined,
      externalLeadId: cols[6] || undefined,
    };
  });
}

export default function EnquiriesPage() {
  const { hasPermission, isSuperAdmin } = useAuth();
  const [rows, setRows] = useState<EnquiryRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [hasPreviousPage, setHasPreviousPage] = useState(false);
  const [loadingTable, setLoadingTable] = useState(false);
  const [stats, setStats] = useState<LeadStats | null>(null);
  const {
    page,
    limit,
    search,
    sortBy,
    sortOrder,
    filters,
    setPage,
    setLimit,
    setSearch,
    setFilter,
    setSort,
  } = usePaginatedQuery<{
    source: string;
    leadStatus: string;
    priority: string;
    campaign: string;
    dateFrom: string;
    followUpDue: string;
    needsDuplicateReview: string;
  }>({
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: {
      source: '',
      leadStatus: '',
      priority: '',
      campaign: '',
      dateFrom: '',
      followUpDue: '',
      needsDuplicateReview: '',
    },
  });
  const [error, setError] = useState<string | null>(null);
  const [draftSearch, setDraftSearch] = useState(search);
  const [draftFilters, setDraftFilters] = useState(filters);
  const listRequest = useRef(0);
  const [requested, setRequested] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [pipelineView, setPipelineView] = useState(false);
  const [showSources, setShowSources] = useState(false);

  function updateDraftFilter(key: string, value: string) {
    setDraftFilters(previous => ({ ...previous, [key]: value }));
  }

  function applyFilters() {
    setSearch(draftSearch.trim());
    Object.entries(draftFilters).forEach(([key, value]) => setFilter(key, value));
    setPage(1);
    setRequested(true);
    setRefreshTick(n => n + 1);
  }

  async function refreshStats() {
    setStatsLoading(true);
    setStatsError(null);
    try { setStats(await apiFetch<LeadStats>('/enquiries/stats')); }
    catch (err) { setStatsError(err instanceof Error ? err.message : 'Failed to load lead totals'); }
    finally { setStatsLoading(false); }
  }

  const [createOpen, setCreateOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvSource, setCsvSource] = useState<EnquirySource>(
    EnquirySource.GOOGLE_ADS,
  );
  const [csvText, setCsvText] = useState('');
  const [csvSummary, setCsvSummary] = useState<string | null>(null);

  const [selected, setSelected] = useState<EnquiryRecord | null>(null);
  const [messages, setMessages] = useState<LeadMessageRow[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [replyTemplate, setReplyTemplate] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState(false);

  const [followUpNote, setFollowUpNote] = useState('');
  const [nextFollowUpAt, setNextFollowUpAt] = useState('');
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  const [form, setForm] = useState({
    source: EnquirySource.MANUAL_CRM,
    priority: LeadPriority.MEDIUM,
    customerName: '',
    mobile: '',
    email: '',
    serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
    location: '',
    campaignName: '',
    projectDescription: '',
    nextFollowUpDate: '',
  });

  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get('new') === '1' &&
      hasPermission('enquiries.write')
    ) {
      setCreateOpen(true);
    }
  }, [hasPermission]);

  const loadMessages = useCallback(async (enquiryId: string) => {
    try {
      const list = await apiFetch<LeadMessageRow[]>(
        `/enquiries/${enquiryId}/messages`,
      );
      setMessages(Array.isArray(list) ? list : []);
    } catch {
      setMessages([]);
    }
  }, []);

  function openEnquiryModal(record: EnquiryRecord) {
    setSelected(record);
    setFollowUpNote('');
    setNextFollowUpAt('');
    setFollowUpError(null);
    setReplyBody('');
    setReplyTemplate('');
    setReplyError(null);
    if (
      record.source === EnquirySource.WHATSAPP ||
      record.source === EnquirySource.INSTAGRAM_DM ||
      record.conversationId
    ) {
      loadMessages(record._id);
    } else {
      setMessages([]);
    }
  }

  function closeEnquiryModal() {
    setSelected(null);
    setMessages([]);
    setFollowUpNote('');
    setNextFollowUpAt('');
    setFollowUpError(null);
    setReplyError(null);
  }

  const loadEnquiries = useCallback(async () => {
    const requestId = ++listRequest.current;
    setLoadingTable(true);
    setError(null);
    try {
      const res = await fetchPaginated<EnquiryRecord>('/enquiries', {
          page,
          limit,
          search,
          sortBy,
          sortOrder,
          filters: {
            source: filters.source,
            leadStatus: filters.leadStatus,
            priority: filters.priority,
            campaign: filters.campaign,
            dateFrom: filters.dateFrom,
            followUpDue: filters.followUpDue,
            needsDuplicateReview: filters.needsDuplicateReview,
          },
        });
      if (requestId !== listRequest.current) return;
      setRows(res.data);
      setTotalRecords(res.totalRecords);
      setTotalPages(res.totalPages);
      setHasNextPage(res.hasNextPage);
      setHasPreviousPage(res.hasPreviousPage);
    } catch (err) {
      if (requestId !== listRequest.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load leads');
    } finally {
      if (requestId === listRequest.current) setLoadingTable(false);
    }
  }, [page, limit, search, sortBy, sortOrder, filters]);

  useEffect(() => {
    if (requested) void loadEnquiries();
  }, [loadEnquiries, requested, refreshTick]);

  async function handleCreateManual(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          email: form.email || undefined,
          campaignName: form.campaignName || undefined,
          nextFollowUpDate: form.nextFollowUpDate || undefined,
        }),
      });
      setCreateOpen(false);
      setForm({
        source: EnquirySource.MANUAL_CRM,
        priority: LeadPriority.MEDIUM,
        customerName: '',
        mobile: '',
        email: '',
        serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
        location: '',
        campaignName: '',
        projectDescription: '',
        nextFollowUpDate: '',
      });
      setStats(null);
      setRequested(true);
      setRefreshTick(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  }

  async function handleCsvImport(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCsvSummary(null);
    const parsedRows = parseCsvText(csvText);
    if (parsedRows.length === 0) {
      setError('Paste at least one CSV lead row.');
      return;
    }
    try {
      const res = await apiFetch<{
        total: number;
        imported: number;
        duplicates: number;
        failed: number;
      }>('/enquiries/import-csv', {
        method: 'POST',
        body: JSON.stringify({ source: csvSource, rows: parsedRows }),
      });
      setCsvSummary(
        `Processed ${res.total}: ${res.imported} imported, ${res.duplicates} duplicates skipped, ${res.failed} failed.`,
      );
      setStats(null);
      setRequested(true);
      setRefreshTick(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed');
    }
  }

  async function handleStatusChange(id: string, leadStatus: LeadStatus) {
    try {
      const updated = await apiFetch<EnquiryRecord>(`/enquiries/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ leadStatus }),
      });
      setSelected(updated);
      setStats(null);
      setRequested(true);
      setRefreshTick(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function handleAddFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || savingFollowUp) return;
    setFollowUpError(null);

    let payload: ReturnType<typeof buildFollowUpPayload>;
    try {
      payload = buildFollowUpPayload(followUpNote, nextFollowUpAt);
    } catch (err) {
      setFollowUpError(
        err instanceof Error ? err.message : 'Invalid follow-up details.',
      );
      return;
    }

    setSavingFollowUp(true);
    try {
      const updated = await apiFetch<EnquiryRecord>(
        `/enquiries/${selected._id}/follow-ups`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      const mergedSelected: EnquiryRecord = {
        ...selected,
        ...updated,
        leadStatus: updated.leadStatus ?? selected.leadStatus,
        followUps: Array.isArray(updated.followUps)
          ? updated.followUps
          : selected.followUps,
      };
      setSelected(mergedSelected);
      setRows((prev) =>
        prev.map((item) =>
          item._id === mergedSelected._id ? mergedSelected : item,
        ),
      );
      setFollowUpNote('');
      setNextFollowUpAt('');
      setStats(null);
      setRequested(true);
      setRefreshTick(n => n + 1);
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : 'Follow-up failed');
    } finally {
      setSavingFollowUp(false);
    }
  }

  async function handleConvert(id: string) {
    try {
      const res = await apiFetch<{ enquiry: EnquiryRecord }>(
        `/enquiries/${id}/convert`,
        { method: 'POST' },
      );
      if (res?.enquiry) setSelected(res.enquiry);
      setStats(null);
      setRequested(true);
      setRefreshTick(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    }
  }

  async function handleDismissDuplicate(id: string) {
    try {
      const updated = await apiFetch<EnquiryRecord>(
        `/enquiries/${id}/resolve-duplicate`,
        {
          method: 'POST',
          body: JSON.stringify({ resolution: 'DISMISS_DUPLICATE' }),
        },
      );
      setSelected(updated);
      setStats(null);
      setRequested(true);
      setRefreshTick(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resolve failed');
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || sendingReply || !replyBody.trim()) return;
    setReplyError(null);
    setSendingReply(true);
    const channel =
      selected.source === EnquirySource.INSTAGRAM_DM
        ? IntegrationChannel.INSTAGRAM
        : IntegrationChannel.WHATSAPP_BUSINESS;

    try {
      await apiFetch(`/enquiries/${selected._id}/messages/reply`, {
        method: 'POST',
        body: JSON.stringify({
          channel,
          body: replyBody.trim(),
          templateName: replyTemplate.trim() || undefined,
        }),
      });
      setReplyBody('');
      await loadMessages(selected._id);
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Reply failed');
    } finally {
      setSendingReply(false);
    }
  }

  function handleExportCsv() {
    const header = [
      'Lead ID',
      'Customer',
      'Mobile',
      'Email',
      'Source',
      'Campaign',
      'Service',
      'Location',
      'Status',
      'Received Date',
    ];
    const csvRows = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.enquiryCode,
          `"${(r.customerName || '').replace(/"/g, '""')}"`,
          r.mobile || '',
          r.email || '',
          r.source,
          `"${(r.campaignName || r.utmCampaign || '').replace(/"/g, '""')}"`,
          r.serviceCategory,
          `"${(r.location || '').replace(/"/g, '""')}"`,
          r.leadStatus,
          r.receivedAt || r.createdAt,
        ].join(','),
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lcw-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const columns: ColumnDef<EnquiryRecord>[] = [
    {
      key: 'code',
      header: 'Lead ID',
      render: (r) => (
        <div>
          <span className="font-bold text-lcw-navy">{r.enquiryCode}</span>
          <p className="text-[10px] text-slate-400">
            {new Date(r.receivedAt || r.createdAt).toLocaleDateString('en-IN')}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.customerName}</p>
          <p className="text-xs text-slate-500">
            {r.mobile || r.email || r.conversationId || 'No contact yet'}
          </p>
        </div>
      ),
    },
    {
      key: 'source',
      header: 'Source',
      render: (r) => (
        <div className="space-y-1">
          <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-lcw-blue">
            {SOURCE_LABELS[r.source] || r.source}
          </span>
          {(r.needsDuplicateReview || r.duplicateOfEnquiryId) && (
            <span className="block w-fit rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              Duplicate Check
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'campaign',
      header: 'Campaign / Attribution',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-700">
            {r.campaignName || r.utmCampaign || r.websitePage || r.sourcePage || '—'}
          </p>
          {r.utmSource && (
            <p className="text-[11px] text-slate-500">
              {r.utmSource}
              {r.utmMedium ? ` / ${r.utmMedium}` : ''}
            </p>
          )}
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
      key: 'assignee',
      header: 'Assigned / Follow-Up',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-700">
            {r.assignedTo?.fullName || 'Unassigned'}
          </p>
          {r.nextFollowUpDate && (
            <p className="text-[11px] text-amber-700">
              Due {new Date(r.nextFollowUpDate).toLocaleDateString('en-IN')}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      sortKey: 'leadStatus',
      sortable: true,
      header: 'Status',
      render: (r) => <StatusBadge status={r.leadStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <button
          type="button"
          onClick={() => openEnquiryModal(r)}
          className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white hover:opacity-90"
        >
          Manage
        </button>
      ),
    },
  ];

  const showInboxSection =
    selected &&
    (selected.source === EnquirySource.WHATSAPP ||
      selected.source === EnquirySource.INSTAGRAM_DM ||
      Boolean(selected.conversationId) ||
      messages.length > 0);

  return (
    <CrmShell
      title="Leads & enquiries"
      subtitle="Manage incoming leads, follow-ups and sales opportunities."
      actions={
        <div className="flex flex-wrap gap-2">
          {isSuperAdmin && (
            <Link
              href="/settings/integrations"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-lcw-navy hover:bg-slate-50"
            >
              Lead Source Integrations
            </Link>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loadingTable || !rows.length}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-lcw-navy hover:bg-slate-50"
          >
            Export current page
          </button>
          {hasPermission('enquiries.write') && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCsvSummary(null);
                  setCsvOpen(true);
                }}
                className="rounded-lg border border-lcw-blue bg-white px-3 py-2 text-xs font-bold text-lcw-blue hover:bg-blue-50"
              >
                Import CSV
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white hover:opacity-90"
              >
                + Manual Lead
              </button>
            </>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-sm font-semibold text-lcw-navy">Sales overview</h2><p className="text-xs text-slate-500">Company-wide totals, loaded on demand.</p></div>
          <button type="button" disabled={statsLoading} onClick={refreshStats} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-lcw-navy disabled:opacity-50">{statsLoading ? 'Loading…' : 'Refresh totals'}</button>
        </div>
        {statsError && <p role="alert" className="mt-2 text-xs text-rose-700">{statsError}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <StatCard label="Total leads" value={stats?.totalLeads ?? '—'} icon="leads" />
          <StatCard label="New leads" value={stats?.newLeads ?? '—'} icon="alert" accent="blue" />
          <StatCard label="Follow-ups due" value={stats?.followUpsDue ?? '—'} icon="calendar" />
          <StatCard label="Duplicate review" value={stats?.duplicateReviewCount ?? '—'} icon="alert" />
        </div>
        {stats && <div className="mt-3"><button type="button" aria-expanded={showSources} onClick={() => setShowSources(!showSources)} className="text-xs font-semibold text-lcw-blue">{showSources ? 'Hide' : 'Show'} source breakdown</button>
          {showSources && <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">{[
            ['Website',stats.websiteLeads],['WhatsApp',stats.whatsappLeads],['Instagram',stats.instagramLeads],['Meta Ads',stats.metaAdsLeads],['Google Ads',stats.googleAdsLeads],['Manual / calls',stats.manualLeads]
          ].map(([label,value]) => <div key={label} className="flex justify-between rounded-lg bg-slate-50 p-2"><span>{label}</span><strong>{value}</strong></div>)}</div>}
        </div>}
      </section>
      <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-lcw-navy">Sales pipeline</h2>
          <div className="flex gap-2">
            <button type="button" aria-pressed={!pipelineView} onClick={() => setPipelineView(false)} className="rounded-md border px-3 py-1.5 text-xs font-medium">List</button>
            <button type="button" aria-pressed={pipelineView} onClick={() => setPipelineView(true)} className="rounded-md border px-3 py-1.5 text-xs font-medium">Pipeline</button>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500">Select a stage, then apply filters to load matching records.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(['', ...Object.values(LeadStatus)]).map((stage) => <button type="button" key={stage || 'all'} aria-pressed={draftFilters.leadStatus === stage} onClick={() => updateDraftFilter('leadStatus',stage)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${draftFilters.leadStatus === stage ? 'border-blue-300 bg-blue-50 text-lcw-blue' : 'border-slate-200 text-slate-600'}`}>{stage ? stage.replace(/_/g,' ') : 'All stages'}</button>)}
        </div>
        {pipelineView && <div className="mt-4">
          <p className="mb-2 text-xs text-slate-500">Current loaded page only • {rows.length} records. Use a card to manage stage or follow-up.</p>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {Object.values(LeadStatus).map((stage) => <div key={stage} className="w-56 shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex justify-between text-xs font-semibold text-lcw-navy"><span>{stage.replace(/_/g,' ')}</span><span>{rows.filter(r => r.leadStatus === stage).length}</span></div>
              {rows.filter(r => r.leadStatus === stage).map(r => <button type="button" key={r._id} onClick={() => openEnquiryModal(r)} className="mb-2 block w-full rounded-lg border border-slate-200 bg-white p-3 text-left hover:border-blue-300"><span className="block text-xs text-slate-500">{r.enquiryCode}</span><span className="block break-words text-sm font-semibold text-lcw-navy">{r.customerName}</span><span className="block text-xs text-slate-600">{r.serviceCategory.replace(/_/g,' ')}</span>{r.nextFollowUpDate && <span className="mt-1 block text-xs text-amber-700">Follow-up {new Date(r.nextFollowUpDate).toLocaleDateString('en-IN')}</span>}</button>)}
            </div>)}
          </div></div>}
      </section>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        loading={loadingTable}
        error={error}
        emptyMessage={requested ? "No leads match the selected filters." : "Select Apply / load leads to retrieve records."}
        serverSide
        page={page}
        pageSize={limit}
        totalRecords={totalRecords}
        totalPages={totalPages}
        hasNextPage={hasNextPage}
        hasPreviousPage={hasPreviousPage}
        onPageChange={setPage}
        onPageSizeChange={setLimit}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={setSort}
        toolbar={
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <input type="search" aria-label="Search leads" value={draftSearch} onChange={e => setDraftSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !loadingTable) applyFilters(); }} placeholder="Search ID, customer, phone, email..." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm sm:max-w-xs" />
              <TableFilters
                onFilterChange={updateDraftFilter}
                onResetFilters={() => { setDraftSearch(''); setDraftFilters({source:'', leadStatus:'', priority:'', campaign:'', dateFrom:'', followUpDue:'', needsDuplicateReview:''}); }}
                fields={[
                  {
                    key: 'source',
                    label: 'Source',
                    value: draftFilters.source,
                    options: Object.values(EnquirySource).map((src) => ({
                      value: src,
                      label: SOURCE_LABELS[src] || src,
                    })),
                  },
                  {
                    key: 'leadStatus',
                    label: 'Status',
                    value: draftFilters.leadStatus,
                    options: Object.values(LeadStatus).map((st) => ({
                      value: st,
                      label: st.replace(/_/g, ' '),
                    })),
                  },
                  {
                    key: 'priority',
                    label: 'Priority',
                    value: draftFilters.priority,
                    options: Object.values(LeadPriority).map((p) => ({
                      value: p,
                      label: p,
                    })),
                  },
                  {
                    key: 'dateFrom',
                    label: 'From',
                    type: 'date',
                    value: draftFilters.dateFrom,
                  },
                  {
                    key: 'campaign',
                    label: 'Campaign',
                    type: 'text',
                    placeholder: 'Filter campaign...',
                    value: draftFilters.campaign,
                  },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-lcw-navy">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draftFilters.followUpDue === 'true'}
                  onChange={(e) =>
                    updateDraftFilter('followUpDue', e.target.checked ? 'true' : '')
                  }
                />
                Due Only
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={draftFilters.needsDuplicateReview === 'true'}
                  onChange={(e) =>
                    updateDraftFilter('needsDuplicateReview', e.target.checked ? 'true' : '')
                  }
                />
                Duplicates Only
              </label>
              <button type="button" disabled={loadingTable} onClick={applyFilters} className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Apply / load leads</button>
              <button type="button" disabled={loadingTable || !requested} onClick={() => setRefreshTick(n => n + 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50">Refresh list</button>
            </div>
          </div>
        }
      />

      {/* Create Manual Lead Modal */}
      <Modal
        open={createOpen}
        title="Add Manual Lead"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreateManual} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={form.source}
              onChange={(e) =>
                setForm((f) => ({ ...f, source: e.target.value as EnquirySource }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
            >
              {Object.values(EnquirySource).map((src) => (
                <option key={src} value={src}>
                  {SOURCE_LABELS[src] || src}
                </option>
              ))}
            </select>
            <select
              value={form.priority}
              onChange={(e) =>
                setForm((f) => ({ ...f, priority: e.target.value as LeadPriority }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
            >
              {Object.values(LeadPriority).map((p) => (
                <option key={p} value={p}>
                  Priority: {p}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            required
            placeholder="Customer Name *"
            value={form.customerName}
            onChange={(e) =>
              setForm((f) => ({ ...f, customerName: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="tel"
              required
              placeholder="Mobile Number *"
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
          </div>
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
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Location *"
              value={form.location}
              onChange={(e) =>
                setForm((f) => ({ ...f, location: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Campaign Name (optional)"
              value={form.campaignName}
              onChange={(e) =>
                setForm((f) => ({ ...f, campaignName: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={3}
            required
            minLength={10}
            placeholder="Enquiry details (min 10 chars) *"
            value={form.projectDescription}
            onChange={(e) =>
              setForm((f) => ({ ...f, projectDescription: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Follow-Up Date (Optional)
            </label>
            <input
              type="date"
              value={form.nextFollowUpDate}
              onChange={(e) =>
                setForm((f) => ({ ...f, nextFollowUpDate: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Save Lead
          </button>
        </form>
      </Modal>

      {/* Manual CSV Lead Import Fallback Modal */}
      <Modal
        open={csvOpen}
        title="Import Leads via CSV"
        onClose={() => setCsvOpen(false)}
      >
        <form onSubmit={handleCsvImport} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Manual CSV fallback for Google Ads, Meta exports, or trade show sheets. Format columns:{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5">
              customerName,mobile,email,location,campaignName,description,externalLeadId
            </code>
          </p>
          <select
            value={csvSource}
            onChange={(e) => setCsvSource(e.target.value as EnquirySource)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-semibold"
          >
            {Object.values(EnquirySource).map((src) => (
              <option key={src} value={src}>
                {SOURCE_LABELS[src] || src}
              </option>
            ))}
          </select>
          <textarea
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="customerName,mobile,email,location,campaignName,description,externalLeadId"
            className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs"
          />
          {csvSummary && (
            <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 font-semibold text-emerald-800">
              {csvSummary}
            </p>
          )}
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 font-bold text-white"
          >
            Import CSV Leads
          </button>
        </form>
      </Modal>

      {/* Lead Detail, Attribution, Inbox & Workflow Modal */}
      <Modal
        open={Boolean(selected)}
        title={selected ? `Lead ${selected.enquiryCode}` : ''}
        onClose={closeEnquiryModal}
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="rounded-lg bg-lcw-bg p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-lcw-navy">{selected.customerName}</p>
                <span className="rounded bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-lcw-blue">
                  {SOURCE_LABELS[selected.source] || selected.source}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                {selected.mobile || 'No phone'}{' '}
                {selected.email ? `• ${selected.email}` : ''}
              </p>
              <p className="mt-2 text-slate-700">{selected.projectDescription}</p>

              {/* Verified Attribution Metadata */}
              {(selected.websitePage ||
                selected.landingPage ||
                selected.utmSource ||
                selected.utmCampaign ||
                selected.campaignName ||
                selected.externalLeadId) && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] text-slate-600">
                  <p className="font-bold text-lcw-navy">Source Attribution</p>
                  {selected.websitePage && <p>Page: {selected.websitePage}</p>}
                  {selected.landingPage && <p>Landing: {selected.landingPage}</p>}
                  {selected.enquiryForm && <p>Form: {selected.enquiryForm}</p>}
                  {selected.referrer && <p>Referrer: {selected.referrer}</p>}
                  {(selected.utmSource || selected.utmMedium || selected.utmCampaign) && (
                    <p>
                      UTM: {[selected.utmSource, selected.utmMedium, selected.utmCampaign].filter(Boolean).join(' / ')}
                    </p>
                  )}
                  {selected.campaignName && <p>Campaign: {selected.campaignName}</p>}
                  {selected.adName && <p>Ad: {selected.adName}</p>}
                  {selected.formId && <p>Form ID: {selected.formId}</p>}
                  {selected.externalLeadId && <p>External ID: {selected.externalLeadId}</p>}
                </div>
              )}

              {(selected.needsDuplicateReview || selected.duplicateOfEnquiryId) && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                  <span>
                    Duplicate review:{' '}
                    {(selected.duplicateMatchReasons || []).join(', ') ||
                      'Matched phone/email'}
                  </span>
                  {selected.needsDuplicateReview && hasPermission('enquiries.write') && (
                    <button
                      type="button"
                      onClick={() => handleDismissDuplicate(selected._id)}
                      className="rounded bg-amber-700 px-2 py-1 font-bold text-white"
                    >
                      Mark Reviewed
                    </button>
                  )}
                </div>
              )}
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

                <div className="ml-auto flex flex-wrap gap-2">
                  {!selected.convertedCustomerId &&
                    hasPermission('customers.write') && (
                      <button
                        type="button"
                        onClick={() => handleConvert(selected._id)}
                        className="rounded-lg bg-lcw-navy px-4 py-1.5 text-xs font-bold text-lcw-white hover:opacity-95"
                      >
                        Convert to Customer
                      </button>
                    )}
                  {selected.convertedCustomerId && (
                    <Link
                      href={`/quotations?new=1&customerId=${selected.convertedCustomerId}&enquiryId=${selected._id}`}
                      className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-white hover:opacity-95"
                    >
                      Create Manual Quotation &rarr;
                    </Link>
                  )}
                </div>
              </div>
            )}

            {/* Official WhatsApp / Instagram Conversation Inbox */}
            {showInboxSection && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                  Official {selected.source === EnquirySource.INSTAGRAM_DM ? 'Instagram DM' : 'WhatsApp Cloud'} Inbox
                </h4>
                <div className="mt-2 max-h-44 space-y-2 overflow-y-auto">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-500">No messages recorded.</p>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m._id}
                        className={`rounded-lg p-2 text-xs ${
                          m.direction === LeadMessageDirection.OUTBOUND
                            ? 'ml-6 bg-lcw-blue text-white'
                            : 'mr-6 border border-slate-200 bg-white text-lcw-navy'
                        }`}
                      >
                        <p>{m.body}</p>
                        <p className="mt-1 text-[10px] opacity-75">
                          {m.direction} &bull; {new Date(m.createdAt).toLocaleString()}
                        </p>
                      </div>
                    ))
                  )}
                </div>
                {hasPermission('enquiries.write') && (
                  <form onSubmit={handleSendReply} className="mt-3 space-y-2 border-t pt-2">
                    {replyError && (
                      <p className="text-xs font-semibold text-rose-700">
                        {replyError}
                      </p>
                    )}
                    <input
                      type="text"
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Reply via official Meta Cloud API..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      {selected.source !== EnquirySource.INSTAGRAM_DM && (
                        <input
                          type="text"
                          value={replyTemplate}
                          onChange={(e) => setReplyTemplate(e.target.value)}
                          placeholder="Template name (required outside 24h)"
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                      )}
                      <button
                        type="submit"
                        disabled={sendingReply || !replyBody.trim()}
                        className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {sendingReply ? 'Sending...' : 'Send Official Reply'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Follow-Up History
              </h4>
              <ul className="mt-2 space-y-2">
                {(selected.followUps || []).length === 0 ? (
                  <li className="text-xs text-slate-500">No follow-ups yet.</li>
                ) : (
                  (selected.followUps || []).map((f, idx) => {
                    const noteText = getFollowUpDisplayNote(f);
                    const nextDateLabel = formatNextFollowUpDate(f);
                    return (
                      <li
                        key={idx}
                        className="rounded-lg border border-slate-200 p-2.5 text-xs"
                      >
                        <p className="whitespace-pre-wrap break-words text-lcw-navy">
                          {noteText || 'No note provided'}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Logged {formatFollowUpLoggedAt(f)}
                          {nextDateLabel ? ` • Next: ${nextDateLabel}` : ''}
                        </p>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>

            {hasPermission('enquiries.write') && (
              <form onSubmit={handleAddFollowUp} className="space-y-2 border-t pt-3">
                {followUpError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                  >
                    {followUpError}
                  </p>
                )}
                <label
                  htmlFor="lcw-followup-note"
                  className="block text-[11px] font-bold uppercase tracking-wider text-lcw-navy"
                >
                  Follow-Up Note
                </label>
                <textarea
                  id="lcw-followup-note"
                  rows={2}
                  required
                  placeholder="Add customer follow-up note..."
                  value={followUpNote}
                  onChange={(e) => {
                    setFollowUpNote(e.target.value);
                    if (followUpError) setFollowUpError(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <label
                      htmlFor="lcw-next-followup-date"
                      className="mb-1 block text-[11px] font-semibold text-slate-600"
                    >
                      Next Follow-Up Date (Optional)
                    </label>
                    <input
                      id="lcw-next-followup-date"
                      type="date"
                      max="9999-12-31"
                      value={nextFollowUpAt}
                      onChange={(e) => {
                        setNextFollowUpAt(e.target.value);
                        if (followUpError) setFollowUpError(null);
                      }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingFollowUp}
                    className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-lcw-white disabled:opacity-60"
                  >
                    {savingFollowUp ? 'Saving...' : 'Add Follow-Up'}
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

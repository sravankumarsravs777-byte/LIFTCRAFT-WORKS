'use client';

import React, { useEffect, useState } from 'react';
import { BusinessDivision, SiteSurveyStatus } from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, downloadApiFile, fetchPaginated } from '../../modules/api-client';

interface SurveyRow {
  _id: string;
  surveyCode: string;
  title: string;
  division: BusinessDivision;
  siteAddress: string;
  googleMapsLink?: string;
  floors: number;
  stops: number;
  capacityPersons: number;
  powerSupply?: string;
  status: SiteSurveyStatus;
  quotationId?: string;
  customerId?: { _id: string; customerCode: string; name: string };
  createdAt: string;
}

interface CustomerOpt {
  _id: string;
  customerCode: string;
  name: string;
  billingAddress?: string;
}

export default function SiteSurveysPage() {
  const { hasPermission } = useAuth();
  const table = useServerTable<SurveyRow, { status: string; division: string }>({
    endpoint: '/site-surveys',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '', division: '' },
  });

  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<SurveyRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    customerId: '',
    title: 'Elevator Shaft & Electrical Technical Survey',
    division: BusinessDivision.LIFTS_ELEVATORS,
    siteAddress: '',
    googleMapsLink: '',
    floors: 4,
    stops: 4,
    capacityPersons: 6,
    shaftWidthMm: 1600,
    shaftDepthMm: 1600,
    pitDepthMm: 1500,
    headroomMm: 4200,
    powerSupply: '3 Phase, 415V, 50Hz',
    recommendations: '',
  });

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const divParam = sp.get('division') as BusinessDivision | null;
    if (divParam && Object.values(BusinessDivision).includes(divParam)) {
      table.setFilter('division', divParam);
      setForm((prev) => ({ ...prev, division: divParam }));
    }
  }, []);

  useEffect(() => {
    if (!hasPermission('customers.read')) return;
    fetchPaginated<CustomerOpt>('/customers', { page: 1, limit: 100 })
      .then((res) => {
        setCustomers(res.data);
        if (res.data[0]) {
          setForm((prev) => ({
            ...prev,
            customerId: prev.customerId || res.data[0]._id,
            siteAddress: prev.siteAddress || res.data[0].billingAddress || '',
          }));
        }
      })
      .catch(() => {});
  }, [hasPermission]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    table.setError(null);
    try {
      const created = await apiFetch<SurveyRow>('/site-surveys', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          floors: Number(form.floors) || 4,
          stops: Number(form.stops) || 4,
          capacityPersons: Number(form.capacityPersons) || 6,
          shaftWidthMm: Number(form.shaftWidthMm) || undefined,
          shaftDepthMm: Number(form.shaftDepthMm) || undefined,
          pitDepthMm: Number(form.pitDepthMm) || undefined,
          headroomMm: Number(form.headroomMm) || undefined,
        }),
      });
      setNotice(`Created Site Survey ${created.surveyCode}.`);
      setCreateOpen(false);
      table.reload();
    } catch (err) {
      table.setError(err instanceof Error ? err.message : 'Failed to create survey');
    } finally {
      setBusy(false);
    }
  }

  async function approveSurvey(row: SurveyRow) {
    setBusy(true);
    try {
      await apiFetch(`/site-surveys/${row._id}/approve`, { method: 'POST' });
      setNotice(`Approved Site Survey ${row.surveyCode}.`);
      table.reload();
    } catch (err) {
      table.setError(err instanceof Error ? err.message : 'Failed to approve survey');
    } finally {
      setBusy(false);
    }
  }

  async function convertToQuotation(row: SurveyRow) {
    setBusy(true);
    try {
      const res = await apiFetch<{ quotation: { quotationCode: string } }>(
        `/site-surveys/${row._id}/convert-to-quotation`,
        { method: 'POST' },
      );
      setNotice(
        `Created Draft Quotation ${res.quotation.quotationCode} pre-filled from ${row.surveyCode}.`,
      );
      table.reload();
    } catch (err) {
      table.setError(
        err instanceof Error ? err.message : 'Failed to convert survey to quotation',
      );
    } finally {
      setBusy(false);
    }
  }

  const columns: ColumnDef<SurveyRow>[] = [
    {
      key: 'code',
      header: 'Survey ID',
      render: (r) => <span className="font-bold text-lcw-navy">{r.surveyCode}</span>,
    },
    {
      key: 'title',
      header: 'Site & Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.customerId?.name || 'Customer'} • {r.siteAddress}
          </p>
        </div>
      ),
    },
    {
      key: 'specs',
      header: 'Configuration',
      render: (r) => (
        <span className="text-xs text-slate-700">
          G+{Math.max(0, (r.floors || 4) - 1)} ({r.stops} Stops) • {r.capacityPersons} Persons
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
          <button
            type="button"
            onClick={() => setPreviewTarget(r)}
            className="rounded bg-lcw-blue px-2.5 py-1 text-[11px] font-bold text-white"
          >
            Survey PDF
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(`/site-surveys/${r._id}/pdf`, `${r.surveyCode}.pdf`)
            }
            className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-bold text-lcw-navy"
          >
            Download
          </button>
          {r.status !== SiteSurveyStatus.APPROVED &&
            r.status !== SiteSurveyStatus.CONVERTED_TO_QUOTATION &&
            hasPermission('projects.write') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => approveSurvey(r)}
                className="rounded bg-lcw-navy px-2.5 py-1 text-[11px] font-bold text-white"
              >
                Approve
              </button>
            )}
          {!r.quotationId && hasPermission('quotations.write') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => convertToQuotation(r)}
              className="rounded border border-lcw-blue px-2.5 py-1 text-[11px] font-bold text-lcw-blue"
            >
              Convert to Quotation
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Site Surveys"
      subtitle="Field engineering inspections that auto-populate customer Quotations & Work Orders"
      actions={
        hasPermission('projects.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-white hover:bg-lcw-navy"
          >
            + New Site Survey
          </button>
        )
      }
    >
      {table.error && (
        <div className="mb-3 rounded-lg border border-slate-300 bg-slate-100 p-3 text-xs font-semibold text-lcw-navy">
          {table.error}
        </div>
      )}
      {notice && (
        <div className="mb-3 rounded-lg border border-lcw-blue/40 bg-lcw-blue/10 p-3 text-xs font-semibold text-lcw-navy">
          {notice}
        </div>
      )}

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No site surveys recorded yet."
        {...table.tableProps}
        toolbar={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TableSearch
              value={table.search}
              onChange={table.setSearch}
              placeholder="Search survey code, site address..."
            />
            <TableFilters
              onFilterChange={table.setFilter}
              onResetFilters={table.resetAll}
              fields={[
                {
                  key: 'division',
                  label: 'Division',
                  value: table.filters.division,
                  options: Object.values(BusinessDivision).map((d) => ({
                    value: d,
                    label: d.replace(/_/g, ' '),
                  })),
                },
                {
                  key: 'status',
                  label: 'Status',
                  value: table.filters.status,
                  options: Object.values(SiteSurveyStatus).map((s) => ({
                    value: s,
                    label: s,
                  })),
                },
              ]}
            />
          </div>
        }
      />

      <Modal open={createOpen} title="Record Site Survey" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3">
          <select
            required
            value={form.customerId}
            onChange={(e) => {
              const cid = e.target.value;
              const c = customers.find((x) => x._id === cid);
              setForm((prev) => ({
                ...prev,
                customerId: cid,
                siteAddress: c?.billingAddress || prev.siteAddress,
              }));
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="">Select Customer</option>
            {customers.map((c) => (
              <option key={c._id} value={c._id}>
                {c.customerCode} — {c.name}
              </option>
            ))}
          </select>
          <input
            required
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            placeholder="Survey Title"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            value={form.division}
            onChange={(e) =>
              setForm((p) => ({ ...p, division: e.target.value as BusinessDivision }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            {Object.values(BusinessDivision).map((d) => (
              <option key={d} value={d}>
                {d.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            required
            value={form.siteAddress}
            onChange={(e) => setForm((p) => ({ ...p, siteAddress: e.target.value }))}
            placeholder="Site Full Address"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            value={form.googleMapsLink}
            onChange={(e) => setForm((p) => ({ ...p, googleMapsLink: e.target.value }))}
            placeholder="Google Maps Location URL (Optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              value={form.floors}
              onChange={(e) => setForm((p) => ({ ...p, floors: Number(e.target.value) }))}
              placeholder="Floors"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
            <input
              type="number"
              value={form.stops}
              onChange={(e) => setForm((p) => ({ ...p, stops: Number(e.target.value) }))}
              placeholder="Stops"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
            <input
              type="number"
              value={form.capacityPersons}
              onChange={(e) =>
                setForm((p) => ({ ...p, capacityPersons: Number(e.target.value) }))
              }
              placeholder="Persons"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              value={form.shaftWidthMm}
              onChange={(e) =>
                setForm((p) => ({ ...p, shaftWidthMm: Number(e.target.value) }))
              }
              placeholder="Shaft Width (mm)"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
            <input
              type="number"
              value={form.pitDepthMm}
              onChange={(e) =>
                setForm((p) => ({ ...p, pitDepthMm: Number(e.target.value) }))
              }
              placeholder="Pit Depth (mm)"
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            />
          </div>
          <textarea
            rows={2}
            value={form.recommendations}
            onChange={(e) => setForm((p) => ({ ...p, recommendations: e.target.value }))}
            placeholder="Engineering notes & civil recommendations"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-lcw-navy py-2.5 text-xs font-bold text-white hover:bg-lcw-blue"
          >
            {busy ? 'Saving...' : 'Save Site Survey'}
          </button>
        </form>
      </Modal>

      <PdfPreviewModal
        open={Boolean(previewTarget)}
        title={previewTarget ? `Site Survey Report — ${previewTarget.surveyCode}` : ''}
        fileName={`${previewTarget?.surveyCode || 'survey'}.pdf`}
        pdfPath={
          previewTarget ? `/site-surveys/${previewTarget._id}/pdf?inline=true` : undefined
        }
        onClose={() => setPreviewTarget(null)}
      />
    </CrmShell>
  );
}

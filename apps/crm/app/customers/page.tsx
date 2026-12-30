'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { apiFetch, fetchPaginated } from '../../modules/api-client';

interface CustomerRecord {
  _id: string;
  customerCode: string;
  name: string;
  companyName?: string;
  primaryMobile: string;
  email?: string;
  billingAddress?: string;
  gstNumber?: string;
}

interface CustomerHistoryPayload {
  projects: ProjectSummary[];
  quotations: Array<{
    _id: string;
    quotationCode: string;
    title: string;
    grandTotal: number;
    status: string;
  }>;
  invoices: Array<{
    _id: string;
    invoiceCode: string;
    grandTotal: number;
    balanceDue: number;
    status: string;
  }>;
  serviceJobs: Array<{
    _id: string;
    jobCode: string;
    title: string;
    status: string;
  }>;
}

interface ProjectSummary {
  _id: string;
  projectCode: string;
  title: string;
  division: string;
  status: string;
}

export default function CustomersPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<CustomerRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [hasPreviousPage, setHasPreviousPage] = useState(false);
  const [loadingTable, setLoadingTable] = useState(false);
  const {
    page,
    limit,
    search,
    sortBy,
    sortOrder,
    setPage,
    setLimit,
    setSearch,
    setSort,
  } = usePaginatedQuery({ initialSortBy: 'createdAt', initialSortOrder: 'desc' });
  const [createOpen, setCreateOpen] = useState(false);
  const [draftSearch, setDraftSearch] = useState(search);
  const listRequest = useRef(0);
  const [requested, setRequested] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const historyRequest = useRef(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  function applySearch() {
    setSearch(draftSearch.trim());
    setPage(1);
    setRequested(true);
    setRefreshTick(n => n + 1);
  }

  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get('new') === '1' &&
      hasPermission('customers.write')
    ) {
      setCreateOpen(true);
    }
  }, [hasPermission]);
  const [selected, setSelected] = useState<CustomerRecord | null>(null);
  const [customerProjects, setCustomerProjects] = useState<ProjectSummary[]>([]);
  const [customerHistory, setCustomerHistory] =
    useState<CustomerHistoryPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    companyName: '',
    primaryMobile: '',
    email: '',
    billingAddress: '',
    gstNumber: '',
  });

  const loadCustomers = useCallback(async () => {
    const requestId = ++listRequest.current;
    setLoadingTable(true);
    setError(null);
    try {
      const res = await fetchPaginated<CustomerRecord>('/customers', {
        page,
        limit,
        search,
        sortBy,
        sortOrder,
      });
      if (requestId !== listRequest.current) return;
      setRows(res.data);
      setTotalRecords(res.totalRecords);
      setTotalPages(res.totalPages);
      setHasNextPage(res.hasNextPage);
      setHasPreviousPage(res.hasPreviousPage);
    } catch (err) {
      if (requestId !== listRequest.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load customers');
    } finally {
      if (requestId === listRequest.current) setLoadingTable(false);
    }
  }, [page, limit, search, sortBy, sortOrder]);

  useEffect(() => {
    if (requested) void loadCustomers();
  }, [loadCustomers, requested, refreshTick]);

  async function openDetails(customer: CustomerRecord) {
    const requestId = ++historyRequest.current;
    setSelected(customer);
    setCustomerHistory(null);
    setCustomerProjects([]);
    setHistoryError(null);
    setHistoryLoading(true);
    try {
      const res = await apiFetch<CustomerHistoryPayload>(
        `/customers/${customer._id}/history`,
      );
      if (requestId !== historyRequest.current) return;
      setCustomerProjects(res.projects);
      setCustomerHistory(res);
    } catch (err) {
      if (requestId !== historyRequest.current) return;
      setHistoryError(err instanceof Error ? err.message : 'Failed to load customer history');
    } finally { if (requestId === historyRequest.current) setHistoryLoading(false); }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/customers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          email: form.email || undefined,
        }),
      });
      setCreateOpen(false);
      setForm({
        name: '',
        companyName: '',
        primaryMobile: '',
        email: '',
        billingAddress: '',
        gstNumber: '',
      });
      setRequested(true);
      setRefreshTick(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create customer');
    }
  }

  const columns: ColumnDef<CustomerRecord>[] = [
    {
      key: 'code',
      header: 'Customer ID',
      render: (r) => (
        <span className="font-bold text-lcw-navy">{r.customerCode}</span>
      ),
    },
    {
      key: 'name',
      header: 'Name / Company',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.name}</p>
          {r.companyName && (
            <p className="text-xs text-slate-500">{r.companyName}</p>
          )}
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold text-lcw-navy">
            {r.primaryMobile}
          </p>
          {r.email && <p className="text-xs text-slate-500">{r.email}</p>}
        </div>
      ),
    },
    {
      key: 'address',
      header: 'Address',
      render: (r) => (
        <span className="text-xs text-slate-600">
          {r.billingAddress || '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <button
          type="button"
          onClick={() => openDetails(r)}
          className="rounded-md bg-lcw-blue px-3 py-1 text-xs font-semibold text-lcw-white"
        >
          Projects &amp; History
        </button>
      ),
    },
  ];

  return (
    <CrmShell
      title="Customers 360"
      subtitle="Customer directory and connected project, quotation and service history."
      actions={
        hasPermission('customers.write') && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
          >
            + New Customer
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div><h2 className="text-sm font-semibold text-lcw-navy">Customer directory</h2><p className="mt-1 text-xs text-slate-500">{requested && !loadingTable && !error ? `${totalRecords} matching records` : 'Load customers to retrieve records.'}</p></div>
        <button type="button" onClick={() => {setRequested(true);setRefreshTick(n => n + 1);}} disabled={loadingTable} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-lcw-navy disabled:opacity-50">Refresh customers</button>
      </section>
      <DataTable
        emptyMessage={requested ? "No customers match your search." : "Select Search / load customers to retrieve records."}
        columns={columns}
        rows={rows}
        rowKey={(r) => r._id}
        loading={loadingTable}
        error={error}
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input type="search" aria-label="Search customers" value={draftSearch} onChange={e => setDraftSearch(e.target.value)} onKeyDown={e => {if(e.key === 'Enter' && !loadingTable) applySearch();}} placeholder="Search ID, name, company or mobile..." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm sm:max-w-sm" />
            <button type="button" onClick={applySearch} disabled={loadingTable} className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Search / load customers</button>
          </div>
        }
      />

      <Modal
        open={createOpen}
        title="Add Customer"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Customer Name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Company Name (optional)"
            value={form.companyName}
            onChange={(e) =>
              setForm((f) => ({ ...f, companyName: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="tel"
            required
            placeholder="Primary Mobile"
            value={form.primaryMobile}
            onChange={(e) =>
              setForm((f) => ({ ...f, primaryMobile: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            placeholder="Email (optional)"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Billing Address"
            value={form.billingAddress}
            onChange={(e) =>
              setForm((f) => ({ ...f, billingAddress: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="GST Number (optional)"
            value={form.gstNumber}
            onChange={(e) =>
              setForm((f) => ({ ...f, gstNumber: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg bg-lcw-blue px-4 py-2 text-sm font-bold text-lcw-white"
          >
            Create Customer
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        title={selected ? `${selected.customerCode} — ${selected.name}` : ''}
        onClose={() => { historyRequest.current++; setSelected(null); }}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg bg-lcw-bg p-4 text-xs space-y-1">
              <p>
                <strong>Mobile:</strong> {selected.primaryMobile}
              </p>
              {selected.email && (
                <p>
                  <strong>Email:</strong> {selected.email}
                </p>
              )}
              {selected.billingAddress && (
                <p>
                  <strong>Address:</strong> {selected.billingAddress}
                </p>
              )}
              {selected.gstNumber && (
                <p>
                  <strong>GST:</strong> {selected.gstNumber}
                </p>
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-lcw-navy">
                Linked Projects ({customerProjects.length})
              </h4>
              {historyLoading ? <p className="mt-2 text-xs text-slate-500">Loading history…</p> : historyError ? <p role="alert" className="mt-2 text-xs text-rose-700">{historyError}</p> : customerProjects.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No projects linked yet.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {customerProjects.map((p) => (
                    <li
                      key={p._id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-lcw-navy">
                          {p.projectCode} — {p.title}
                        </p>
                        <p className="text-slate-500">{p.division}</p>
                      </div>
                      <StatusBadge status={p.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {customerHistory && (
              <div className="grid gap-3 border-t border-slate-200 pt-3 text-xs sm:grid-cols-3">
                <div className="rounded-lg bg-lcw-bg p-3">
                  <p className="font-bold text-lcw-navy">
                    Quotations ({customerHistory.quotations.length})
                  </p>
                  {customerHistory.quotations.slice(0, 3).map((q) => (
                    <p key={q._id} className="mt-1 text-slate-600">
                      {q.quotationCode} &bull; Rs.{' '}
                      {q.grandTotal.toLocaleString('en-IN')} ({q.status})
                    </p>
                  ))}
                </div>
                <div className="rounded-lg bg-lcw-bg p-3">
                  <p className="font-bold text-lcw-navy">
                    Invoices ({customerHistory.invoices.length})
                  </p>
                  {customerHistory.invoices.slice(0, 3).map((inv) => (
                    <p key={inv._id} className="mt-1 text-slate-600">
                      {inv.invoiceCode} &bull; Due Rs.{' '}
                      {inv.balanceDue.toLocaleString('en-IN')} ({inv.status})
                    </p>
                  ))}
                </div>
                <div className="rounded-lg bg-lcw-bg p-3">
                  <p className="font-bold text-lcw-navy">
                    Service Jobs ({customerHistory.serviceJobs.length})
                  </p>
                  {customerHistory.serviceJobs.slice(0, 3).map((j) => (
                    <p key={j._id} className="mt-1 text-slate-600">
                      {j.jobCode} &bull; {j.status}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}

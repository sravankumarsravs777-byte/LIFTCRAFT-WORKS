'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../modules/api-client';
import { CrmIcon, CrmIconName } from './CrmIcons';

export interface SearchableModule {
  href: string;
  label: string;
  group: string;
  icon: CrmIconName;
  permission?: string;
}

interface SearchHit {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  kind: string;
  icon: CrmIconName;
}

const RECORD_SCOPES = [
  { key: 'customers', label: 'Customers', href: '/customers', permission: 'customers.read' },
  { key: 'enquiries', label: 'Leads', href: '/enquiries', permission: 'enquiries.read' },
  { key: 'quotations', label: 'Quotations', href: '/quotations', permission: 'quotations.read' },
  { key: 'projects', label: 'Projects', href: '/projects', permission: 'projects.read' },
  { key: 'jobs', label: 'Service jobs', href: '/jobs', permission: 'jobs.read' },
  { key: 'finance', label: 'Invoices', href: '/finance?tab=invoices', permission: 'finance.read' },
] as const;
type RecordScope = typeof RECORD_SCOPES[number]['key'] | 'modules';

interface GlobalSearchProps {
  modules: SearchableModule[];
  hasPermission: (permission: string) => boolean;
}

export function GlobalSearch({ modules, hasPermission }: GlobalSearchProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [selectedScope, setSelectedScope] = useState<RecordScope>('modules');
  const scopes = RECORD_SCOPES.filter((item) => hasPermission(item.permission) && modules.some((m) => m.href === item.href));
  const scope = scopes.some((item) => item.key === selectedScope) ? selectedScope : 'modules';
  const [open, setOpen] = useState(false);
  const [remoteHits, setRemoteHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [submittedQuery, setSubmittedQuery] = useState('');
  const requestVersion = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    }
    function onOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onOutside);
    };
  }, []);

  async function searchRecords() {
    const trimmed = query.trim();
    if (scope === 'modules' || trimmed.length < 2 || searching) return;
    const version = ++requestVersion.current;
    setSubmittedQuery(trimmed);
    setRemoteHits([]);
    setSearching(true);
    try {
      const hits: SearchHit[] = [];
      const encoded = encodeURIComponent(trimmed);
      const tasks: Promise<void>[] = [];

      if (scope === 'customers' && hasPermission('customers.read')) {
        tasks.push(
          apiFetch<{
            items: Array<{
              _id: string;
              customerCode: string;
              name: string;
              companyName?: string;
            }>;
          }>(`/customers?search=${encoded}&limit=4`)
            .then((res) => {
              for (const c of res.items || []) {
                hits.push({
                  id: `cust-${c._id}`,
                  title: c.name,
                  subtitle: `${c.customerCode}${c.companyName ? ` • ${c.companyName}` : ''}`,
                  href: '/customers',
                  kind: 'Customer',
                  icon: 'customers',
                });
              }
            })
            .catch(() => {}),
        );
      }

      if (scope === 'enquiries' && hasPermission('enquiries.read')) {
        tasks.push(
          apiFetch<{
            items: Array<{
              _id: string;
              enquiryCode: string;
              customerName: string;
              location?: string;
            }>;
          }>(`/enquiries?search=${encoded}&limit=4`)
            .then((res) => {
              for (const enq of res.items || []) {
                hits.push({
                  id: `enq-${enq._id}`,
                  title: enq.customerName,
                  subtitle: `${enq.enquiryCode}${enq.location ? ` • ${enq.location}` : ''}`,
                  href: '/enquiries',
                  kind: 'Lead',
                  icon: 'leads',
                });
              }
            })
            .catch(() => {}),
        );
      }

      if (scope === 'quotations' && hasPermission('quotations.read')) {
        tasks.push(
          apiFetch<{
            items: Array<{
              _id: string;
              quotationCode: string;
              title: string;
            }>;
          }>(`/quotations?search=${encoded}&limit=4`)
            .then((res) => {
              for (const q of res.items || []) {
                hits.push({
                  id: `quot-${q._id}`,
                  title: q.title || q.quotationCode,
                  subtitle: q.quotationCode,
                  href: '/quotations',
                  kind: 'Quotation',
                  icon: 'quotations',
                });
              }
            })
            .catch(() => {}),
        );
      }

      if (scope === 'projects' && hasPermission('projects.read')) {
        tasks.push(
          apiFetch<{
            items: Array<{
              _id: string;
              projectCode: string;
              title: string;
            }>;
          }>(`/projects?search=${encoded}&limit=4`)
            .then((res) => {
              for (const p of res.items || []) {
                hits.push({
                  id: `proj-${p._id}`,
                  title: p.title,
                  subtitle: p.projectCode,
                  href: '/projects',
                  kind: 'Project',
                  icon: 'projects',
                });
              }
            })
            .catch(() => {}),
        );
      }

      if (scope === 'jobs' && hasPermission('jobs.read')) {
        tasks.push(
          apiFetch<{
            items: Array<{
              _id: string;
              jobCode: string;
              title: string;
            }>;
          }>(`/jobs?search=${encoded}&limit=4`)
            .then((res) => {
              for (const j of res.items || []) {
                hits.push({
                  id: `job-${j._id}`,
                  title: j.title,
                  subtitle: j.jobCode,
                  href: '/jobs',
                  kind: 'Service Job',
                  icon: 'services',
                });
              }
            })
            .catch(() => {}),
        );
      }

      if (scope === 'finance' && hasPermission('finance.read')) {
        tasks.push(
          apiFetch<{
            items: Array<{
              _id: string;
              invoiceCode: string;
              customerId?: { name: string };
            }>;
          }>(`/finance/invoices?search=${encoded}&limit=4`)
            .then((res) => {
              for (const inv of res.items || []) {
                hits.push({
                  id: `inv-${inv._id}`,
                  title: inv.invoiceCode,
                  subtitle: inv.customerId?.name || 'Invoice Record',
                  href: '/finance?tab=invoices',
                  kind: 'Invoice',
                  icon: 'invoices',
                });
              }
            })
            .catch(() => {}),
        );
      }

      await Promise.all(tasks);
      if (requestVersion.current === version) {
        setRemoteHits(hits);
        setActiveIndex(0);
      }
    } finally {
      if (requestVersion.current === version) setSearching(false);
    }
  }

  const moduleHits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? modules.filter(
          (m) =>
            m.label.toLowerCase().includes(q) ||
            m.group.toLowerCase().includes(q),
        )
      : modules.slice(0, 6);
    return filtered.slice(0, 6).map((m) => ({
      id: `mod-${m.href}-${m.label}`,
      title: m.label,
      subtitle: `${m.group} Module`,
      href: m.href,
      kind: 'Module',
      icon: m.icon,
    }));
  }, [modules, query]);

  const combinedHits = useMemo(
    () => scope === 'modules' ? moduleHits : remoteHits,
    [scope, moduleHits, remoteHits],
  );

  function navigateTo(hit: SearchHit) {
    requestVersion.current += 1;
    setOpen(false);
    setQuery('');
    setRemoteHits([]);
    setSubmittedQuery('');
    setSearching(false);
    router.push(hit.href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open) return;
    if (e.key === 'Enter' && scope !== 'modules' && query.trim().length >= 2 && submittedQuery !== query.trim()) {
      e.preventDefault();
      void searchRecords();
      return;
    }
    if (combinedHits.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % combinedHits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + combinedHits.length) % combinedHits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = combinedHits[activeIndex] || combinedHits[0];
      if (target) navigateTo(target);
    }
  }

  return (
    <div ref={containerRef} className="relative w-full max-w-xs sm:max-w-sm">
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 text-slate-400">
          <CrmIcon name="search" className="h-4 w-4" />
        </span>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            requestVersion.current += 1;
            setQuery(e.target.value);
            setRemoteHits([]);
            setSubmittedQuery('');
            setSearching(false);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={scope === 'modules' ? "Find module…" : "Search selected records…"}
          aria-label="Global CRM Search"
          className="h-9 w-full rounded-xl border border-slate-200 bg-lcw-bg/80 pl-9 pr-14 text-xs text-lcw-navy placeholder:text-slate-400 focus:border-lcw-orange focus:bg-lcw-white focus:outline-none focus:ring-2 focus:ring-lcw-orange/20"
        />
        <kbd className="pointer-events-none absolute right-2.5 hidden rounded border border-slate-200 bg-lcw-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 sm:inline-block">
          Ctrl K
        </kbd>
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-lcw-white p-1.5 shadow-2xl">
          <select aria-label="Search scope" value={scope}
            onChange={(event) => {
              requestVersion.current += 1;
              setSelectedScope(event.target.value as RecordScope);
              setRemoteHits([]);
              setSubmittedQuery('');
              setSearching(false);
              setActiveIndex(0);
            }}
            className="mb-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-semibold text-lcw-navy">
            <option value="modules">Modules (no API)</option>
            {scopes.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
          {scope !== 'modules' && query.trim().length >= 2 && (
            <button
              type="button"
              onClick={() => void searchRecords()}
              disabled={searching}
              className="mb-1 w-full rounded-lg bg-lcw-blue px-3 py-2 text-left text-xs font-semibold text-white disabled:opacity-50"
            >
              {searching ? 'Searching CRM records…' : 'Search selected records'}
            </button>
          )}
          {searching && (
            <div className="px-3 py-2 text-[11px] font-medium text-slate-400">
              Searching CRM records...
            </div>
          )}

          {combinedHits.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-slate-500">
              {submittedQuery === query.trim() && submittedQuery ? 'No matching modules or records found.' : scope === 'modules' ? 'No matching modules.' : 'Press Enter to search selected records.'}
            </div>
          ) : (
            combinedHits.map((hit, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => navigateTo(hit)}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                    active
                      ? 'bg-lcw-navy text-lcw-white'
                      : 'text-lcw-navy hover:bg-lcw-bg'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        active
                          ? 'bg-lcw-orange text-lcw-white'
                          : 'bg-lcw-bg text-lcw-navy'
                      }`}
                    >
                      <CrmIcon name={hit.icon} className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">
                        {hit.title}
                      </span>
                      <span
                        className={`block truncate text-[10px] ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {hit.subtitle}
                      </span>
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      active
                        ? 'bg-white/15 text-lcw-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {hit.kind}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

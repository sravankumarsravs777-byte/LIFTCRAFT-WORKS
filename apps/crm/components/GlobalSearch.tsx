'use client';

import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RECORD_SEARCH_PERMISSIONS, searchCrmRecords, type SearchHit } from '../modules/global-search';
import { CrmIcon, CrmIconName } from './CrmIcons';

export interface SearchableModule {
  href: string;
  label: string;
  group: string;
  icon: CrmIconName;
  permission?: string;
}

interface GlobalSearchProps {
  modules: SearchableModule[];
  hasPermission: (permission: string) => boolean;
}

export function GlobalSearch({ modules, hasPermission }: GlobalSearchProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [remoteHits, setRemoteHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [searchWarning, setSearchWarning] = useState('');
  const requestId = useRef(0);
  const inFlight = useRef(false);
  const canSearchRecords = RECORD_SEARCH_PERMISSIONS.some(hasPermission);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const resetRecordSearch = useCallback(() => {
    requestId.current += 1;
    inFlight.current = false;
    setRemoteHits([]);
    setSearching(false);
    setSearchedQuery('');
    setSearchWarning('');
    setActiveIndex(-1);
  }, []);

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
        resetRecordSearch();
        setOpen(false);
        inputRef.current?.blur();
      }
    }
    function onOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        resetRecordSearch();
        setOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [resetRecordSearch]);

  useEffect(() => () => {
    requestId.current += 1;
    inFlight.current = false;
  }, []);

  async function runRecordSearch() {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2 || !canSearchRecords || inFlight.current) return;
    const id = ++requestId.current;
    inFlight.current = true;
    setSearching(true);
    setRemoteHits([]);
    setSearchWarning('');
    setSearchedQuery('');
    setActiveIndex(-1);
    try {
      const result = await searchCrmRecords(trimmed, hasPermission);
      if (requestId.current !== id) return;
      setRemoteHits(result.hits);
      setSearchedQuery(trimmed);
      if (result.failedSources) setSearchWarning('Some records could not be searched. Try again.');
    } catch {
      if (requestId.current === id) setSearchWarning('Search unavailable. Try again.');
    } finally {
      if (requestId.current === id) {
        inFlight.current = false;
        setSearching(false);
      }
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
    () => [...moduleHits, ...remoteHits.filter((hit) => !hit.permission || hasPermission(hit.permission))],
    [moduleHits, remoteHits, hasPermission],
  );

  function navigateTo(hit: SearchHit) {
    resetRecordSearch();
    setOpen(false);
    setQuery('');
    router.push(hit.href);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open) return;
    if (e.key === 'ArrowDown' && combinedHits.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % combinedHits.length);
    } else if (e.key === 'ArrowUp' && combinedHits.length > 0) {
      e.preventDefault();
      setActiveIndex((i) => (i < 0 ? combinedHits.length - 1 : (i - 1 + combinedHits.length) % combinedHits.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = combinedHits[activeIndex];
      if (target) navigateTo(target);
      else if (canSearchRecords && query.trim().length >= 2) void runRecordSearch();
      else if (combinedHits[0]) navigateTo(combinedHits[0]);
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
            setQuery(e.target.value);
            setOpen(true);
            resetRecordSearch();
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search modules, leads, customers..."
          aria-label="Global CRM Search"
          className="h-9 w-full rounded-xl border border-slate-200 bg-lcw-bg/80 pl-9 pr-14 text-xs text-lcw-navy placeholder:text-slate-400 focus:border-lcw-orange focus:bg-lcw-white focus:outline-none focus:ring-2 focus:ring-lcw-orange/20"
        />
        <kbd className="pointer-events-none absolute right-2.5 hidden rounded border border-slate-200 bg-lcw-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 sm:inline-block">
          Ctrl K
        </kbd>
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-lcw-white p-1.5 shadow-2xl">
          {canSearchRecords && (
            <button
              type="button"
              disabled={query.trim().length < 2 || searching}
              onClick={() => void runRecordSearch()}
              className="mb-1 flex w-full items-center justify-center gap-2 rounded-lg bg-lcw-blue px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CrmIcon name="search" className="h-3.5 w-3.5" />
              {searching ? 'Searching records...' : 'Search records'}
            </button>
          )}
          {searchWarning && <p role="status" className="px-3 py-2 text-xs text-amber-700">{searchWarning}</p>}
          {searching && (
            <div className="px-3 py-2 text-[11px] font-medium text-slate-400">
              Searching CRM records...
            </div>
          )}

          {combinedHits.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-slate-500">
              {searching ? 'Searching…' : searchedQuery === query.trim() && searchedQuery
                ? (searchWarning ? 'No records returned.' : 'No matching modules or records found.')
                : canSearchRecords && query.trim().length >= 2
                  ? 'No matching modules. Select Search records to search CRM data.'
                  : 'No matching modules found.'}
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

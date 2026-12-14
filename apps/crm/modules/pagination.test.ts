import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  buildPaginatedResponse,
  buildPaginationQueryString,
  computePaginationRange,
  DEFAULT_PAGE_SIZE,
  normalizePaginatedPayload,
  PAGE_SIZE_OPTIONS,
} from '@lcw/shared';
import { resolveOutOfRangePage, useServerTable } from '../hooks/usePaginatedQuery';

describe('CRM global pagination contract & query builder', () => {
  test('uses 10 as default page size and standard 10/25/50/100 choices', () => {
    expect(DEFAULT_PAGE_SIZE).toBe(10);
    expect(PAGE_SIZE_OPTIONS).toEqual([10, 25, 50, 100]);
  });

  test('normalizes empty, single-page, and multi-page API payloads without undefined rows', () => {
    const empty = normalizePaginatedPayload(null);
    expect(empty.data).toEqual([]);
    expect(empty.totalRecords).toBe(0);
    expect(empty.totalPages).toBe(0);
    expect(empty.hasNextPage).toBe(false);
    expect(empty.hasPreviousPage).toBe(false);

    const single = normalizePaginatedPayload(
      buildPaginatedResponse([{ id: '1' }, { id: '2' }], 2, 1, 10),
    );
    expect(single.data).toHaveLength(2);
    expect(single.totalPages).toBe(1);
    expect(single.hasNextPage).toBe(false);
    expect(single.hasPreviousPage).toBe(false);

    const large = normalizePaginatedPayload({
      data: Array.from({ length: 10 }, (_, idx) => ({ id: String(idx + 11) })),
      page: 2,
      limit: 10,
      totalRecords: 145,
      totalPages: 15,
      hasNextPage: true,
      hasPreviousPage: true,
    });
    expect(large.page).toBe(2);
    expect(large.totalRecords).toBe(145);
    expect(large.totalPages).toBe(15);
    expect(large.hasNextPage).toBe(true);
    expect(large.hasPreviousPage).toBe(true);
  });

  test('preserves search, filters, and sortBy/sortOrder in query string and computes ellipsis', () => {
    const qs = buildPaginationQueryString({
      page: 3,
      limit: 25,
      search: 'Hyderabad',
      sortBy: 'customerName',
      sortOrder: 'asc',
      filters: { status: 'ACTIVE', division: 'LIFTS_ELEVATORS' },
    });
    expect(qs).toBe(
      'page=3&limit=25&search=Hyderabad&sortBy=customerName&sortOrder=asc&status=ACTIVE&division=LIFTS_ELEVATORS',
    );
    expect(computePaginationRange(6, 15, 1)).toEqual([
      1,
      'ellipsis-left',
      5,
      6,
      7,
      'ellipsis-right',
      15,
    ]);
  });

  test('normalizes NestJS legacy envelope, Worker envelope, and resolves out-of-range page recovery', () => {
    const nestLegacy = normalizePaginatedPayload({
      items: [{ _id: 'a1' }],
      meta: { page: 2, limit: 10, total: 25, totalPages: 3 },
    });
    expect(nestLegacy.data).toHaveLength(1);
    expect(nestLegacy.totalRecords).toBe(25);
    expect(nestLegacy.totalPages).toBe(3);
    expect(nestLegacy.hasNextPage).toBe(true);
    expect(nestLegacy.hasPreviousPage).toBe(true);

    expect(resolveOutOfRangePage(1, 0)).toBeNull();
    expect(resolveOutOfRangePage(4, 0)).toBe(1);
    expect(resolveOutOfRangePage(5, 3)).toBe(3);
    expect(resolveOutOfRangePage(3, 3)).toBeNull();
    expect(resolveOutOfRangePage(2, 5)).toBeNull();
  });
});

function installMinimalDom(initialSearch: string) {
  class FakeNode {
    nodeType: number;
    nodeName: string;
    tagName: string;
    children: FakeNode[] = [];
    parentNode: FakeNode | null = null;
    ownerDocument: unknown;
    textContent: string | null = '';
    nodeValue: string | null = '';
    style: Record<string, string> = {};
    listeners: Record<string, Array<() => void>> = {};
    constructor(type: number, name: string, ownerDoc: unknown) {
      this.nodeType = type;
      this.nodeName = name;
      this.tagName = name.toUpperCase();
      this.ownerDocument = ownerDoc;
    }
    get firstChild() {
      return this.children[0] ?? null;
    }
    get lastChild() {
      return this.children[this.children.length - 1] ?? null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentNode.children.length
        ? this.parentNode.children[idx + 1]
        : null;
    }
    appendChild(child: FakeNode) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child: FakeNode, ref: FakeNode | null) {
      if (!ref) return this.appendChild(child);
      child.parentNode = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, child);
      else this.children.push(child);
      return child;
    }
    removeChild(child: FakeNode) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    addEventListener(type: string, fn: () => void) {
      (this.listeners[type] ||= []).push(fn);
    }
    removeEventListener(type: string, fn: () => void) {
      this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
    }
    setAttribute() {}
    removeAttribute() {}
  }
  class FakeIframe {}

  const fakeDoc: Record<string, unknown> = {
    nodeType: 9,
    createElement: (tag: string) => new FakeNode(1, tag, fakeDoc),
    createElementNS: (_ns: string, tag: string) => new FakeNode(1, tag, fakeDoc),
    createTextNode: (text: string) => {
      const n = new FakeNode(3, '#text', fakeDoc);
      n.textContent = text;
      n.nodeValue = text;
      return n;
    },
    createComment: (text: string) => new FakeNode(8, '#comment', fakeDoc),
    addEventListener: () => {},
    removeEventListener: () => {},
    activeElement: null,
  };
  fakeDoc.documentElement = new FakeNode(1, 'html', fakeDoc);
  fakeDoc.body = new FakeNode(1, 'body', fakeDoc);

  const g = globalThis as Record<string, unknown>;
  const prev = {
    IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
    Node: g.Node,
    Element: g.Element,
    HTMLElement: g.HTMLElement,
    SVGElement: g.SVGElement,
    HTMLIFrameElement: g.HTMLIFrameElement,
    document: g.document,
    window: g.window,
    localStorage: g.localStorage,
    fetch: g.fetch,
  };

  const fakeWindow = {
    location: { search: initialSearch, pathname: '/seo' },
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        const qIndex = url.indexOf('?');
        fakeWindow.location.search = qIndex >= 0 ? url.slice(qIndex) : '';
      },
    },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: fakeDoc,
    HTMLIFrameElement: FakeIframe,
    HTMLElement: FakeNode,
    Element: FakeNode,
    Node: FakeNode,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  fakeDoc.defaultView = fakeWindow;

  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.Node = FakeNode;
  g.Element = FakeNode;
  g.HTMLElement = FakeNode;
  g.SVGElement = FakeNode;
  g.HTMLIFrameElement = FakeIframe;
  g.document = fakeDoc;
  g.window = fakeWindow;
  g.localStorage = fakeWindow.localStorage;

  return {
    fakeDoc,
    restore: () => {
      Object.assign(g, prev);
    },
  };
}

describe('useServerTable out-of-range page recovery integration', () => {
  test('recovers page 5 -> page 3 continuously in loading state without intermediate empty flicker', async () => {
    const dom = installMinimalDom('?page=5');
    const fetchCalls: string[] = [];
    const snapshots: Array<{
      page: number;
      totalPages: number;
      loading: boolean;
      rowIds: string[];
    }> = [];

    try {
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        fetchCalls.push(url);
        const reqPage = Number(new URL(url).searchParams.get('page') || '1');
        if (reqPage === 5) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                data: [],
                page: 5,
                limit: 10,
                totalRecords: 24,
                totalPages: 3,
                hasNextPage: false,
                hasPreviousPage: true,
              },
            }),
          } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              data: [{ _id: 'p3-1' }, { _id: 'p3-2' }, { _id: 'p3-3' }, { _id: 'p3-4' }],
              page: reqPage,
              limit: 10,
              totalRecords: 24,
              totalPages: 3,
              hasNextPage: false,
              hasPreviousPage: true,
            },
          }),
        } as Response;
      }) as typeof fetch;

      function Harness() {
        const table = useServerTable<{ _id: string }>({ endpoint: '/cms/seo' });
        snapshots.push({
          page: table.page,
          totalPages: table.totalPages,
          loading: table.loading,
          rowIds: table.rows.map((r) => r._id),
        });
        return null;
      }

      const container = (dom.fakeDoc.createElement as (t: string) => unknown)('div');
      let root: ReturnType<typeof createRoot>;
      await act(async () => {
        root = createRoot(container as unknown as Element);
        root.render(React.createElement(Harness));
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(fetchCalls.map((u) => new URL(u).searchParams.get('page'))).toEqual(['5', '3']);
      expect(snapshots.length).toBeGreaterThanOrEqual(2);
      // Every render before the final settled response stays loading=true (never flashes loading=false on empty rows)
      expect(snapshots.slice(0, -1).every((s) => s.loading === true)).toBe(true);
      const settled = snapshots[snapshots.length - 1];
      expect(settled).toEqual({
        page: 3,
        totalPages: 3,
        loading: false,
        rowIds: ['p3-1', 'p3-2', 'p3-3', 'p3-4'],
      });

      await act(async () => {
        root!.unmount();
      });
    } finally {
      dom.restore();
    }
  });

  test('recovers to page 1 on empty dataset without intermediate loading=false flicker or refetch loop', async () => {
    const dom = installMinimalDom('?page=5');
    const fetchCalls: string[] = [];
    const snapshots: Array<{
      page: number;
      totalPages: number;
      loading: boolean;
      rowIds: string[];
    }> = [];

    try {
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        fetchCalls.push(url);
        const reqPage = Number(new URL(url).searchParams.get('page') || '1');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              data: [],
              page: reqPage,
              limit: 10,
              totalRecords: 0,
              totalPages: 0,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          }),
        } as Response;
      }) as typeof fetch;

      function Harness() {
        const table = useServerTable<{ _id: string }>({ endpoint: '/cms/seo' });
        snapshots.push({
          page: table.page,
          totalPages: table.totalPages,
          loading: table.loading,
          rowIds: table.rows.map((r) => r._id),
        });
        return null;
      }

      const container = (dom.fakeDoc.createElement as (t: string) => unknown)('div');
      let root: ReturnType<typeof createRoot>;
      await act(async () => {
        root = createRoot(container as unknown as Element);
        root.render(React.createElement(Harness));
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(fetchCalls.map((u) => new URL(u).searchParams.get('page'))).toEqual(['5', '1']);
      expect(snapshots.slice(0, -1).every((s) => s.loading === true)).toBe(true);
      const settled = snapshots[snapshots.length - 1];
      expect(settled).toEqual({
        page: 1,
        totalPages: 0,
        loading: false,
        rowIds: [],
      });

      await act(async () => {
        root!.unmount();
      });
    } finally {
      dom.restore();
    }
  });
});

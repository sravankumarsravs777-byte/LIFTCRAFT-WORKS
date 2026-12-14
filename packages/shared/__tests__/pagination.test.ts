import {
  buildPaginatedResponse,
  buildPaginationQueryString,
  computePaginationRange,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  normalizePaginatedPayload,
  PAGE_SIZE_OPTIONS,
  parsePaginationQuery,
} from '../src';

describe('@lcw/shared pagination utilities', () => {
  it('exposes standard page sizes with default 10 and max 100', () => {
    expect(PAGE_SIZE_OPTIONS).toEqual([10, 25, 50, 100]);
    expect(DEFAULT_PAGE_SIZE).toBe(10);
    expect(MAX_PAGE_SIZE).toBe(100);
  });

  it('validates page, limit, sortBy, and sortOrder strictly', () => {
    const valid = parsePaginationQuery({
      page: '2',
      limit: '25',
      search: '  hyd ',
      sortBy: 'createdAt',
      sortOrder: 'asc',
    });
    expect(valid).toEqual({
      ok: true,
      page: 2,
      limit: 25,
      search: 'hyd',
      sortBy: 'createdAt',
      sortOrder: 'asc',
    });

    expect(parsePaginationQuery({ page: '0' }).ok).toBe(false);
    expect(parsePaginationQuery({ page: '-2' }).ok).toBe(false);
    expect(parsePaginationQuery({ page: 'abc' }).ok).toBe(false);
    expect(parsePaginationQuery({ limit: '101' }).ok).toBe(false);
    expect(parsePaginationQuery({ limit: '0' }).ok).toBe(false);
    expect(parsePaginationQuery({ sortOrder: 'random' }).ok).toBe(false);
  });

  it('builds consistent paginated metadata for empty, single-page, and large datasets', () => {
    const empty = buildPaginatedResponse([], 0, 1, 10);
    expect(empty.totalPages).toBe(0);
    expect(empty.hasNextPage).toBe(false);
    expect(empty.hasPreviousPage).toBe(false);
    expect(empty.totalRecords).toBe(0);

    const single = buildPaginatedResponse([{ id: 1 }], 1, 1, 10);
    expect(single.totalPages).toBe(1);
    expect(single.hasNextPage).toBe(false);
    expect(single.hasPreviousPage).toBe(false);

    const exactBoundary = buildPaginatedResponse(
      Array.from({ length: 10 }, (_, idx) => ({ id: idx + 1 })),
      10,
      1,
      10,
    );
    expect(exactBoundary.totalPages).toBe(1);
    expect(exactBoundary.totalRecords).toBe(10);
    expect(exactBoundary.hasNextPage).toBe(false);
    expect(exactBoundary.hasPreviousPage).toBe(false);

    const overHundred = buildPaginatedResponse([{ id: 101 }], 125, 2, 100);
    expect(overHundred.totalPages).toBe(2);
    expect(overHundred.hasNextPage).toBe(false);
    expect(overHundred.hasPreviousPage).toBe(true);

    const middle = buildPaginatedResponse([{ id: 11 }], 95, 2, 10);
    expect(middle.totalPages).toBe(10);
    expect(middle.hasNextPage).toBe(true);
    expect(middle.hasPreviousPage).toBe(true);
    expect(middle.items).toEqual(middle.data);
    expect(middle.total).toBe(95);
  });

  it('normalizes legacy arrays, {items, total}, and standard payloads safely', () => {
    const fromArray = normalizePaginatedPayload([{ a: 1 }, { a: 2 }]);
    expect(fromArray.data).toHaveLength(2);
    expect(fromArray.totalRecords).toBe(2);

    const fromLegacy = normalizePaginatedPayload({
      items: [{ a: 1 }],
      total: 42,
      page: 3,
      limit: 10,
    });
    expect(fromLegacy.data).toHaveLength(1);
    expect(fromLegacy.totalRecords).toBe(42);
    expect(fromLegacy.totalPages).toBe(5);
    expect(fromLegacy.hasNextPage).toBe(true);
    expect(fromLegacy.hasPreviousPage).toBe(true);
  });

  it('computes ellipsis page ranges and builds query strings deterministically', () => {
    expect(computePaginationRange(1, 0)).toEqual([]);
    expect(computePaginationRange(1, 3)).toEqual([1, 2, 3]);
    expect(computePaginationRange(5, 12)).toEqual([
      1,
      'ellipsis-left',
      4,
      5,
      6,
      'ellipsis-right',
      12,
    ]);

    const qs = buildPaginationQueryString({
      page: 2,
      limit: 25,
      search: 'lift',
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      filters: { status: 'ACTIVE', empty: '' },
    });
    expect(qs).toBe(
      'page=2&limit=25&search=lift&sortBy=updatedAt&sortOrder=desc&status=ACTIVE',
    );
  });
});

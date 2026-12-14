import {
  buildPaginatedResponse,
  buildPaginationQueryString,
  computePaginationRange,
  DEFAULT_PAGE_SIZE,
  normalizePaginatedPayload,
  PAGE_SIZE_OPTIONS,
} from '@lcw/shared';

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
});

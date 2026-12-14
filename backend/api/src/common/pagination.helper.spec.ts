import { BadRequestException } from '@nestjs/common';
import {
  buildSearchRegex,
  escapeRegex,
  formatNestPaginated,
  resolveNestPagination,
} from './pagination.helper';

describe('NestJS global pagination helper', () => {
  it('defaults limit to 10 and computes totalRecords, totalPages, hasNextPage, and hasPreviousPage', () => {
    const resolved = resolveNestPagination({});
    expect(resolved.page).toBe(1);
    expect(resolved.limit).toBe(10);
    expect(resolved.skip).toBe(0);

    const payload = formatNestPaginated([{ _id: '1' }], 45, 2, 10);
    expect(payload.data).toHaveLength(1);
    expect(payload.items).toHaveLength(1);
    expect(payload.totalRecords).toBe(45);
    expect(payload.totalPages).toBe(5);
    expect(payload.hasNextPage).toBe(true);
    expect(payload.hasPreviousPage).toBe(true);
    expect(payload.meta.totalRecords).toBe(45);
  });

  it('throws BadRequestException when limit > 100, page < 1, or sortBy is disallowed', () => {
    expect(() => resolveNestPagination({ limit: '101' })).toThrow(BadRequestException);
    expect(() => resolveNestPagination({ page: '0' })).toThrow(BadRequestException);
    expect(() =>
      resolveNestPagination(
        { sortBy: '__proto__' },
        { allowedSortFields: ['createdAt', 'name'] },
      ),
    ).toThrow(BadRequestException);
  });

  it('allows limit=100, defaults sortBy to first allowedSortField, and escapes search regex', () => {
    const maxLimit = resolveNestPagination(
      { page: '2', limit: '100', search: 'A+B (lift).*', sortOrder: 'asc' },
      { defaultSortBy: 'createdAt', allowedSortFields: ['updatedAt', 'title'] },
    );
    expect(maxLimit.page).toBe(2);
    expect(maxLimit.limit).toBe(100);
    expect(maxLimit.skip).toBe(100);
    expect(maxLimit.sortBy).toBe('updatedAt');
    expect(maxLimit.sort).toEqual({ updatedAt: 1, _id: 1 });

    expect(escapeRegex('Hyd+1 (Test).*')).toBe('Hyd\\+1 \\(Test\\)\\.\\*');
    expect(buildSearchRegex('   ')).toBeUndefined();
    expect(buildSearchRegex('  Lift [A]  ')).toEqual({
      $regex: 'Lift \\[A\\]',
      $options: 'i',
    });
  });
});

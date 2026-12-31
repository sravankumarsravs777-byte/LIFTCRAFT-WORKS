import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fetchPaginated } from './api-client';
import { searchCrmRecords } from './global-search';

jest.mock('./api-client', () => ({ fetchPaginated: jest.fn() }));
const fetchMock = jest.mocked(fetchPaginated);

describe('CRM record search', () => {
  beforeEach(() => fetchMock.mockReset());

  it('does not fetch for short queries or users with no record permissions', async () => {
    await searchCrmRecords('a', () => true);
    await searchCrmRecords('elevator', () => false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requests only explicitly permitted records with bounded pagination', async () => {
    fetchMock.mockResolvedValue({ data: [{ _id: '1', customerCode: 'LCW-01', name: 'Test customer' }], items: [], page: 1, limit: 4, total: 1, totalRecords: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false });
    const result = await searchCrmRecords('  elevator  ', p => p === 'customers.read');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/customers', { search: 'elevator', limit: 4 });
    expect(result.hits).toEqual([expect.objectContaining({ kind: 'Customer', permission: 'customers.read', title: 'Test customer' })]);
    expect(result.failedSources).toBe(0);
  });

  it('reports partial request failure without exposing unauthorized results', async () => {
    fetchMock.mockRejectedValue(new Error('Unavailable'));
    const result = await searchCrmRecords('test', p => p === 'jobs.read');
    expect(result).toEqual({ hits: [], failedSources: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps remote search tied to an explicit UI action, not a typing effect', () => {
    const component = readFileSync(resolve(__dirname, '../components/GlobalSearch.tsx'), 'utf8');
    expect(component).toContain('onClick={() => void runRecordSearch()}');
    expect(component).not.toContain('setTimeout(');
    expect(component).toContain('if (requestId.current !== id) return;');
  });
});

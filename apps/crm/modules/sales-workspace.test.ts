import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
describe('sales workspace manual request controls', () => {
  const enquiries = readFileSync(resolve(__dirname, '../app/enquiries/page.tsx'), 'utf8');
  const customers = readFileSync(resolve(__dirname, '../app/customers/page.tsx'), 'utf8');
  it('requires an explicit load before list effects can request records', () => {
    expect(enquiries).toContain('if (requested) void loadEnquiries()');
    expect(customers).toContain('if (requested) void loadCustomers()');
    expect(enquiries).toContain('useState(false)');
    expect(customers).toContain('useState(false)');
  });
  it('keeps filters drafted until apply, and totals independent of list refresh', () => {
    expect(enquiries).toContain('onFilterChange={updateDraftFilter}');
    expect(enquiries).toContain('onClick={applyFilters}');
    expect(enquiries).toContain('onClick={refreshStats}');
    expect(customers).toContain('onClick={applySearch}');
    expect(enquiries).toContain('Current loaded page only');
  });
});

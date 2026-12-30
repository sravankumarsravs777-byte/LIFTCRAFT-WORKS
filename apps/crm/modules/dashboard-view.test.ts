import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dashboardMetric, formatDashboardMoney } from './dashboard-view';
describe('dashboard presentation', () => {
  it('does not display missing data as zero', () => {
    expect(dashboardMetric(undefined)).toBe('—');
    expect(dashboardMetric(null)).toBe('—');
    expect(dashboardMetric(NaN)).toBe('—');
    expect(dashboardMetric(0)).toBe(0);
    expect(formatDashboardMoney(undefined)).toBe('—');
    expect(formatDashboardMoney(0)).toContain('0');
    expect(formatDashboardMoney(123456)).toContain('1,23,456');
    expect(formatDashboardMoney(123456.25)).toContain('1,23,456.25');
  });
  it('keeps dashboard requests behind explicit controls', () => {
    const source = readFileSync(resolve(__dirname, '../app/page.tsx'), 'utf8');
    expect(source).not.toMatch(/useEffect\s*\(/);
    expect(source).toContain('onClick={refreshOverview}');
    expect(source).toContain('onClick={loadLeads}');
    expect(source).toContain('onClick={loadQuotes}');
  });
});

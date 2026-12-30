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
  });
});

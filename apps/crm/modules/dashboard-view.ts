/** Presentation helpers: no API or storage access. */
export type DashboardLoadState = 'idle' | 'loading' | 'ready' | 'error';
export function dashboardMetric(value: number | null | undefined): number | string {
  return typeof value === 'number' && Number.isFinite(value) ? value : '—';
}
export function formatDashboardMoney(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value)
    : '—';
}

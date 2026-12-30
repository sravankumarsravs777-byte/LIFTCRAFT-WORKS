/** Static SEO navigation: never fetch or claim ranking data. */
export const SEO_KEYWORD_TARGETS = [
  { keyword: 'Lift company / elevator installation Hyderabad', path: '/services/elevator-installation' },
  { keyword: 'Home lifts / residential elevators', path: '/services/home-elevators' },
  { keyword: 'Passenger lifts / apartment elevators', path: '/services/passenger-elevators' },
  { keyword: 'Lift maintenance / elevator service', path: '/services/elevator-maintenance' },
  { keyword: 'Lift repair', path: '/services/elevator-repair-services' },
  { keyword: 'Lift AMC', path: '/services/elevator-amc-services' },
  { keyword: 'CCTV / CC camera installation', path: '/services/cctv-camera-installation' },
  { keyword: 'Electrical contractors', path: '/services/electrical-services' },
  { keyword: 'Industrial electrical contractors', path: '/services/industrial-electrical-services' },
  { keyword: 'Lift, CCTV, electrical Hyderabad / Kukatpally', path: '/service-areas/hyderabad' },
  { keyword: 'Lift, CCTV, electrical Telangana / Warangal', path: '/service-areas/telangana' },
  { keyword: 'Lift, CCTV, electrical Andhra Pradesh / Nandyal', path: '/service-areas/andhra-pradesh' },
] as const;

/** Apply the existing POST response without a second GET request. */
export function mergeSeoRow<T extends { _id: string; routePath: string }>(rows: readonly T[], saved: T): T[] {
  return [...rows.filter(row => row._id !== saved._id && row.routePath !== saved.routePath), saved]
    .sort((a, b) => a.routePath.localeCompare(b.routePath));
}

import { BusinessDivision } from '@lcw/shared';

// Registration labels are legacy public form values; the department is authoritative.
export function registrationDivision(value: unknown): BusinessDivision | undefined {
  if (typeof value !== 'string') return undefined;
  switch (value.trim().toLowerCase()) {
    case 'field operations': // Legacy LCW requests predate division selection.
    case 'lifts & elevators': case 'lifts_elevators': return BusinessDivision.LIFTS_ELEVATORS;
    case 'cctv & security': case 'cctv_security': return BusinessDivision.CCTV_SECURITY;
    case 'electrical services': case 'electrical': return BusinessDivision.ELECTRICAL;
    default: return undefined;
  }
}

export function technicianDivisions(tech: { department?: unknown; specializations?: unknown }): BusinessDivision[] {
  const assigned = registrationDivision(tech.department);
  if (assigned && !(typeof tech.department === 'string' && tech.department.trim().toLowerCase() === 'field operations' && Array.isArray(tech.specializations) && tech.specializations.length)) return [assigned];
  return Array.isArray(tech.specializations)
    ? Array.from(new Set(tech.specializations.filter((v): v is BusinessDivision =>
        Object.values(BusinessDivision).includes(v as BusinessDivision))))
    : [];
}

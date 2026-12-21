import { BusinessDivision, DepartmentWorkspace, UserRole } from '../enums';

export interface DepartmentWorkspaceConfig {
  id: DepartmentWorkspace;
  label: string;
  shortLabel: string;
  description: string;
  defaultRoute: string;
  divisions: BusinessDivision[];
  requiredPermissions: string[];
  superAdminOnly?: boolean;
}

export const DEPARTMENT_WORKSPACES: readonly DepartmentWorkspaceConfig[] = [
  {
    id: DepartmentWorkspace.ELEVATORS,
    label: 'Elevators Division',
    shortLabel: 'Elevators',
    description:
      'Passenger, Home, Hospital & Goods elevator sales, site surveys, installations, modernization & AMC.',
    defaultRoute: '/workspaces/elevators',
    divisions: [BusinessDivision.LIFTS_ELEVATORS],
    requiredPermissions: ['projects.read', 'quotations.read', 'jobs.read'],
  },
  {
    id: DepartmentWorkspace.CCTV_SECURITY,
    label: 'CCTV & Security',
    shortLabel: 'CCTV & Security',
    description:
      'IP cameras, NVR/DVR surveillance installations, access control, cabling & security AMC.',
    defaultRoute: '/workspaces/cctv',
    divisions: [BusinessDivision.CCTV_SECURITY],
    requiredPermissions: ['projects.read', 'quotations.read', 'jobs.read'],
  },
  {
    id: DepartmentWorkspace.ELECTRICAL,
    label: 'Electrical Services',
    shortLabel: 'Electrical',
    description:
      'LT/HT panels, 3-phase shaft power feeders, earthing, wiring, testing & maintenance.',
    defaultRoute: '/workspaces/electrical',
    divisions: [BusinessDivision.ELECTRICAL],
    requiredPermissions: ['projects.read', 'quotations.read', 'jobs.read'],
  },
  {
    id: DepartmentWorkspace.SALES_CRM,
    label: 'Sales & Customer Relations',
    shortLabel: 'Sales & CRM',
    description:
      'Enquiries, leads, customers, site surveys, quotations, agreements & work orders.',
    defaultRoute: '/workspaces/sales',
    divisions: [],
    requiredPermissions: ['enquiries.read', 'customers.read', 'quotations.read'],
  },
  {
    id: DepartmentWorkspace.FINANCE_ACCOUNTS,
    label: 'Finance & Accounts',
    shortLabel: 'Finance',
    description:
      'Invoices, advances, multi-invoice receipts, credit/debit notes, refunds, expenses & technician payouts.',
    defaultRoute: '/workspaces/finance',
    divisions: [],
    requiredPermissions: ['finance.read', 'technician_payments.read'],
  },
  {
    id: DepartmentWorkspace.EMPLOYEES_TECHNICIANS,
    label: 'Employees & Technicians',
    shortLabel: 'HR & Techs',
    description:
      'Staff permissions, technician registrations, KYC verification, attendance, leaves & assignments.',
    defaultRoute: '/workspaces/technicians',
    divisions: [],
    requiredPermissions: ['technicians.read', 'employees.read'],
  },
  {
    id: DepartmentWorkspace.INVENTORY_PROCUREMENT,
    label: 'Inventory & Procurement',
    shortLabel: 'Inventory',
    description:
      'Suppliers, purchase orders, MRNs, stock transfers, material issue/return & stock alerts.',
    defaultRoute: '/workspaces/inventory',
    divisions: [],
    requiredPermissions: ['materials.read', 'procurement.read'],
  },
  {
    id: DepartmentWorkspace.AMC_SERVICE,
    label: 'AMC & Service',
    shortLabel: 'AMC & Service',
    description:
      'AMC contracts, preventive maintenance schedules, breakdown jobs, warranties & spare quotes.',
    defaultRoute: '/workspaces/amc',
    divisions: [],
    requiredPermissions: ['jobs.read', 'projects.read'],
  },
  {
    id: DepartmentWorkspace.SUPER_ADMIN,
    label: 'Super Admin Command',
    shortLabel: 'Super Admin',
    description:
      'Cross-department command, Document Studio templates, company settings, CMS, integrations & audit logs.',
    defaultRoute: '/',
    divisions: [
      BusinessDivision.LIFTS_ELEVATORS,
      BusinessDivision.CCTV_SECURITY,
      BusinessDivision.ELECTRICAL,
    ],
    requiredPermissions: ['*'],
    superAdminOnly: true,
  },
] as const;

export function mapDepartmentStringToWorkspace(
  department?: string,
): DepartmentWorkspace | undefined {
  const normalized = String(department || '')
    .trim()
    .toUpperCase()
    .replace(/[\s&-]+/g, '_');
  if (!normalized || normalized === 'GENERAL' || normalized === 'OPERATIONS') {
    return undefined;
  }
  if (normalized.includes('ELEVATOR') || normalized.includes('LIFT')) {
    return DepartmentWorkspace.ELEVATORS;
  }
  if (normalized.includes('CCTV') || normalized.includes('SECURITY')) {
    return DepartmentWorkspace.CCTV_SECURITY;
  }
  if (normalized.includes('ELECTRICAL')) {
    return DepartmentWorkspace.ELECTRICAL;
  }
  if (normalized.includes('SALE') || normalized.includes('CRM')) {
    return DepartmentWorkspace.SALES_CRM;
  }
  if (normalized.includes('FINANCE') || normalized.includes('ACCOUNT')) {
    return DepartmentWorkspace.FINANCE_ACCOUNTS;
  }
  if (normalized.includes('HR') || normalized.includes('TECH') || normalized.includes('EMP')) {
    return DepartmentWorkspace.EMPLOYEES_TECHNICIANS;
  }
  if (normalized.includes('INVENT') || normalized.includes('PROCURE') || normalized.includes('PURCHASE')) {
    return DepartmentWorkspace.INVENTORY_PROCUREMENT;
  }
  if (normalized.includes('AMC') || normalized.includes('SERVICE')) {
    return DepartmentWorkspace.AMC_SERVICE;
  }
  if (normalized === 'SUPER_ADMIN') {
    return DepartmentWorkspace.SUPER_ADMIN;
  }
  return undefined;
}

export function resolveUserDepartmentWorkspaces(input: {
  role?: string;
  permissions?: string[];
  department?: string;
  allowedDepartments?: string[];
}): DepartmentWorkspace[] {
  if (
    input.role === UserRole.SUPER_ADMIN ||
    input.permissions?.includes('*')
  ) {
    return DEPARTMENT_WORKSPACES.map((w) => w.id);
  }

  const explicit = (input.allowedDepartments || [])
    .map((d) =>
      Object.values(DepartmentWorkspace).includes(d as DepartmentWorkspace)
        ? (d as DepartmentWorkspace)
        : mapDepartmentStringToWorkspace(d),
    )
    .filter((d): d is DepartmentWorkspace => Boolean(d));

  if (explicit.length > 0) {
    return Array.from(new Set(explicit));
  }

  const mapped = mapDepartmentStringToWorkspace(input.department);
  if (mapped) {
    return [mapped];
  }

  // Permission-based fallback for staff whose department is 'General'
  const perms = new Set(input.permissions || []);
  const matched = DEPARTMENT_WORKSPACES.filter(
    (w) =>
      !w.superAdminOnly &&
      w.requiredPermissions.some((perm) => perms.has(perm)),
  ).map((w) => w.id);

  return matched.length > 0 ? matched : [DepartmentWorkspace.SALES_CRM];
}

/**
 * Returns restricted BusinessDivision[] when a non-super-admin user is explicitly
 * scoped to technical division(s), or `null` when unrestricted across divisions.
 */
export function resolveAllowedDivisionsForUser(input: {
  role?: string;
  permissions?: string[];
  department?: string;
  allowedDepartments?: string[];
}): BusinessDivision[] | null {
  if (
    input.role === UserRole.SUPER_ADMIN ||
    input.permissions?.includes('*')
  ) {
    return null;
  }

  const explicit = (input.allowedDepartments || [])
    .map((d) =>
      Object.values(DepartmentWorkspace).includes(d as DepartmentWorkspace)
        ? (d as DepartmentWorkspace)
        : mapDepartmentStringToWorkspace(d),
    )
    .filter((d): d is DepartmentWorkspace => Boolean(d));

  const mapped = mapDepartmentStringToWorkspace(input.department);
  const candidates = explicit.length > 0 ? explicit : mapped ? [mapped] : [];

  // Cross-department staff roles (Sales/Finance/HR/Inventory/AMC/SuperAdmin) remain cross-division
  const hasCrossDivisionWorkspace = candidates.some((ws) =>
    [
      DepartmentWorkspace.SALES_CRM,
      DepartmentWorkspace.FINANCE_ACCOUNTS,
      DepartmentWorkspace.EMPLOYEES_TECHNICIANS,
      DepartmentWorkspace.INVENTORY_PROCUREMENT,
      DepartmentWorkspace.AMC_SERVICE,
      DepartmentWorkspace.SUPER_ADMIN,
    ].includes(ws),
  );
  if (candidates.length === 0 || hasCrossDivisionWorkspace) {
    return null;
  }

  const divisions = new Set<BusinessDivision>();
  for (const ws of candidates) {
    if (ws === DepartmentWorkspace.ELEVATORS) {
      divisions.add(BusinessDivision.LIFTS_ELEVATORS);
    } else if (ws === DepartmentWorkspace.CCTV_SECURITY) {
      divisions.add(BusinessDivision.CCTV_SECURITY);
    } else if (ws === DepartmentWorkspace.ELECTRICAL) {
      divisions.add(BusinessDivision.ELECTRICAL);
    }
  }
  return divisions.size > 0 ? Array.from(divisions) : null;
}

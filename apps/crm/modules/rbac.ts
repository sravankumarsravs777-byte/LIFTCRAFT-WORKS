import { UserRole } from '@lcw/shared';

export interface RbacUserLike {
  role?: string | null;
  permissions?: string[] | null;
}

export interface RbacNavItem {
  href: string;
  permission?: string;
  superAdminOnly?: boolean;
}

export function isSuperAdminUser(user: RbacUserLike | null | undefined): boolean {
  return Boolean(user && user.role === UserRole.SUPER_ADMIN);
}

export function isTechnicianOnlyUser(
  user: RbacUserLike | null | undefined,
): boolean {
  return Boolean(user && user.role === UserRole.TECHNICIAN);
}

export function canAccessCrmNavItem(
  user: RbacUserLike | null | undefined,
  item: RbacNavItem,
  hasPermission: (permission: string) => boolean,
): boolean {
  if (!user || isTechnicianOnlyUser(user)) {
    return false;
  }
  if (item.superAdminOnly && !isSuperAdminUser(user)) {
    return false;
  }
  if (!item.permission) {
    return true;
  }
  return hasPermission(item.permission);
}

/** Resolves safe landing route after CRM login without sending non-Super Admins to CMS. */
export function getFirstAllowedCrmRoute(
  user: RbacUserLike | null | undefined,
): string {
  if (!user || isTechnicianOnlyUser(user)) return '/login';
  const perms = user.permissions || [];
  if (
    isSuperAdminUser(user) ||
    perms.includes('*') ||
    perms.includes('dashboard.read')
  ) {
    return '/';
  }
  if (perms.includes('enquiries.read')) return '/enquiries';
  if (perms.includes('customers.read')) return '/customers';
  if (perms.includes('quotations.read')) return '/quotations';
  if (perms.includes('projects.read')) return '/projects';
  if (perms.includes('finance.read')) return '/finance';
  if (perms.includes('jobs.read')) return '/jobs';
  if (perms.includes('technicians.read')) return '/technicians';
  if (perms.includes('materials.read')) return '/materials';
  if (perms.includes('sites.read')) return '/sites';
  if (perms.includes('employees.read')) return '/employees';
  if (perms.includes('reports.read')) return '/reports';
  if (perms.includes('audit.read')) return '/audit-logs';
  if (perms.includes('settings.payment.manage')) return '/settings/payment';
  // Notifications are the only unrestricted authenticated workspace module.
  return '/notifications';
}

import { UserRole } from '@lcw/shared';
import {
  canAccessCrmNavItem,
  getFirstAllowedCrmRoute,
  isSuperAdminUser,
  isTechnicianOnlyUser,
} from './rbac';

describe('CRM Phase 1 RBAC rules', () => {
  test('isSuperAdminUser identifies strictly SUPER_ADMIN role', () => {
    expect(isSuperAdminUser({ role: UserRole.SUPER_ADMIN })).toBe(true);
    expect(isSuperAdminUser({ role: UserRole.MANAGER })).toBe(false);
    expect(isSuperAdminUser({ role: UserRole.TECHNICIAN })).toBe(false);
    expect(isSuperAdminUser(null)).toBe(false);
  });

  test('canAccessCrmNavItem blocks technicians from all CRM modules', () => {
    const techUser = { role: UserRole.TECHNICIAN, permissions: ['*'] };
    expect(isTechnicianOnlyUser(techUser)).toBe(true);
    expect(
      canAccessCrmNavItem(techUser, { href: '/', permission: 'dashboard.read' }, () => true),
    ).toBe(false);
  });

  test('canAccessCrmNavItem enforces Super Admin Only on Website CMS even if employee holds cms.read', () => {
    const staffWithCmsRead = {
      role: UserRole.WEBSITE_MANAGER,
      permissions: ['dashboard.read', 'cms.read', 'blog.read', 'enquiries.read'],
    };
    const superAdmin = {
      role: UserRole.SUPER_ADMIN,
      permissions: ['*'],
    };

    const hasPerm = (userPerms: string[]) => (p: string) =>
      userPerms.includes('*') || userPerms.includes(p);

    expect(
      canAccessCrmNavItem(
        staffWithCmsRead,
        { href: '/cms', permission: 'cms.read', superAdminOnly: true },
        hasPerm(staffWithCmsRead.permissions),
      ),
    ).toBe(false);

    expect(
      canAccessCrmNavItem(
        staffWithCmsRead,
        { href: '/enquiries', permission: 'enquiries.read' },
        hasPerm(staffWithCmsRead.permissions),
      ),
    ).toBe(true);

    expect(
      canAccessCrmNavItem(
        superAdmin,
        { href: '/cms', permission: 'cms.read', superAdminOnly: true },
        hasPerm(superAdmin.permissions),
      ),
    ).toBe(true);
  });

  test('getFirstAllowedCrmRoute never routes non-Super Admin staff into Website CMS', () => {
    const staffOnlyCmsAndLeads = {
      role: UserRole.EMPLOYEE,
      permissions: ['cms.read', 'blog.read', 'enquiries.read'],
    };
    expect(getFirstAllowedCrmRoute(staffOnlyCmsAndLeads)).toBe('/enquiries');
    expect(
      getFirstAllowedCrmRoute({ role: UserRole.SUPER_ADMIN, permissions: ['*'] }),
    ).toBe('/');
  });
  test('restricted staff land on an allowed module rather than dashboard', () => {
    const cases = [
      ['sites.read', '/sites'],
      ['employees.read', '/employees'],
      ['reports.read', '/reports'],
      ['audit.read', '/audit-logs'],
      ['settings.payment.manage', '/settings/payment'],
      ['cms.read', '/notifications'],
    ];
    for (const [permission, route] of cases) {
      expect(getFirstAllowedCrmRoute({ role: UserRole.EMPLOYEE, permissions: [permission] })).toBe(route);
    }
    expect(getFirstAllowedCrmRoute({ role: UserRole.EMPLOYEE, permissions: [] })).toBe('/notifications');
    expect(getFirstAllowedCrmRoute({ role: UserRole.TECHNICIAN, permissions: ['*'] })).toBe('/login');
    expect(getFirstAllowedCrmRoute(null)).toBe('/login');
  });
});

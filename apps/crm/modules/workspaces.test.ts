import { availableWorkspaces, isWorkspaceHref, preferredWorkspace, workspaceForHref } from './workspaces';

describe('department workspace navigation', () => {
  const financeUser = { role: 'EMPLOYEE', department: 'Finance', permissions: ['dashboard.read', 'finance.read'] };
  const check = (user: typeof financeUser) => (permission: string) => user.permissions.includes(permission);
  test('finance user sees finance workspace, not executive or CMS', () => {
    const choices = availableWorkspaces(financeUser, check(financeUser));
    expect(choices).toEqual(['finance', 'documents']);
    expect(preferredWorkspace(financeUser, choices)).toBe('finance');
    expect(isWorkspaceHref('finance', '/finance?tab=payments')).toBe(true);
    expect(isWorkspaceHref('finance', '/employees')).toBe(false);
    expect(isWorkspaceHref('finance', '/cms')).toBe(false);
    expect(workspaceForHref('/documents/studio?tab=templates')).toBe('documents');
    expect(isWorkspaceHref('documents', '/documents/studio')).toBe(true);
  });
  test('operations staff default to relevant department and only granted workspace choices', () => {
    const user = { role: 'EMPLOYEE', department: 'Elevators', permissions: ['projects.read', 'jobs.read', 'customers.read'] };
    const choices = availableWorkspaces(user, check(user));
    expect(choices).toEqual(['sales', 'operations', 'documents']);
    expect(preferredWorkspace(user, choices)).toBe('operations');
    expect(workspaceForHref('/agreements/editor?new=1')).toBe('operations');
    expect(isWorkspaceHref('operations', '/finance')).toBe(false);
  });
  test('super admin can select every granted workspace but opens overview only', () => {
    const user = { role: 'SUPER_ADMIN', department: 'Executive', permissions: ['*'] };
    const choices = availableWorkspaces(user, () => true);
    expect(choices).toHaveLength(10);
    expect(preferredWorkspace(user, choices)).toBe('overview');
    expect(isWorkspaceHref('overview', '/finance')).toBe(false);
    expect(isWorkspaceHref('overview', '/notifications')).toBe(true);
  });
  test('permissions are never expanded by department labels or UI preferences', () => {
    expect(availableWorkspaces({ role: 'EMPLOYEE', department: 'Finance' }, () => false)).toEqual([]);
    expect(availableWorkspaces({ role: 'TECHNICIAN', department: 'Operations' }, () => true)).toEqual([]);
  });
});

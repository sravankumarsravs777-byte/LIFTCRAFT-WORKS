import {
  BusinessDivision,
  DEPARTMENT_WORKSPACES,
  DepartmentWorkspace,
  PdfTemplateType,
  resolveAllowedDivisionsForUser,
  resolveDefaultDocumentTemplate,
  resolveUserDepartmentWorkspaces,
  UserRole,
} from '@lcw/shared';
import { describe, expect, it } from 'vitest';
import { REPORT_DEFINITIONS } from '../src/routes/reports-suite';

describe('Ecosystem Department Isolation, Workspaces & 12-Report Matrix', () => {
  it('defines all 9 department workspaces and restricts Super Admin workspace', () => {
    expect(DEPARTMENT_WORKSPACES.length).toBe(9);
    const superAdminWs = resolveUserDepartmentWorkspaces({
      role: UserRole.SUPER_ADMIN,
      permissions: ['*'],
      department: 'General',
      allowedDepartments: [],
    });
    expect(superAdminWs.length).toBe(9);

    const elevatorStaffWs = resolveUserDepartmentWorkspaces({
      role: UserRole.EMPLOYEE,
      permissions: ['projects.read', 'jobs.read'],
      department: 'Elevators',
      allowedDepartments: [BusinessDivision.LIFTS_ELEVATORS],
    });
    expect(elevatorStaffWs).toContain(DepartmentWorkspace.ELEVATORS);
    expect(elevatorStaffWs).not.toContain(DepartmentWorkspace.CCTV_SECURITY);
    expect(elevatorStaffWs).not.toContain(DepartmentWorkspace.SUPER_ADMIN);
    expect(elevatorStaffWs).not.toContain(DepartmentWorkspace.FINANCE_ACCOUNTS);
  });

  it('scopes allowed BusinessDivisions for non-admin staff without cross-division leak', () => {
    const divs = resolveAllowedDivisionsForUser({
      role: UserRole.EMPLOYEE,
      permissions: ['projects.read'],
      department: 'CCTV & Security',
      allowedDepartments: [BusinessDivision.CCTV_SECURITY],
    });
    expect(divs).toEqual([BusinessDivision.CCTV_SECURITY]);
    expect(divs).not.toContain(BusinessDivision.LIFTS_ELEVATORS);
  });

  it('exposes all 12 management reports with explicit permission gates', () => {
    expect(REPORT_DEFINITIONS.length).toBe(12);
    const financeGated = REPORT_DEFINITIONS.filter((r) => r.permission === 'finance.read');
    expect(financeGated.length).toBe(9);
    expect(REPORT_DEFINITIONS.some((r) => r.key === 'project-profitability')).toBe(true);
    expect(REPORT_DEFINITIONS.some((r) => r.key === 'monthly-summary')).toBe(true);
    expect(REPORT_DEFINITIONS.some((r) => r.key === 'inventory-stock')).toBe(true);
  });

  it('resolves division-specific default Document Studio templates without code edits', () => {
    const cctvTpl = resolveDefaultDocumentTemplate(
      PdfTemplateType.SITE_SURVEY_REPORT,
      BusinessDivision.CCTV_SECURITY,
    );
    expect(cctvTpl.templateKey).toBe('SITE_SURVEY_REPORT:CCTV_SECURITY');
    expect(cctvTpl.subheading).toContain('CCTV SECURITY');
  });
});

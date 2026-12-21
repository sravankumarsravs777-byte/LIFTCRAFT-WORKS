import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
} from '@nestjs/common';
import {
  DEPARTMENT_WORKSPACES,
  DepartmentWorkspace,
  resolveUserDepartmentWorkspaces,
} from '@lcw/shared';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/auth.decorators';

const SLUG_TO_WORKSPACE: Record<string, DepartmentWorkspace> = {
  elevators: DepartmentWorkspace.ELEVATORS,
  cctv: DepartmentWorkspace.CCTV_SECURITY,
  electrical: DepartmentWorkspace.ELECTRICAL,
  sales: DepartmentWorkspace.SALES_CRM,
  finance: DepartmentWorkspace.FINANCE_ACCOUNTS,
  technicians: DepartmentWorkspace.EMPLOYEES_TECHNICIANS,
  inventory: DepartmentWorkspace.INVENTORY_PROCUREMENT,
  amc: DepartmentWorkspace.AMC_SERVICE,
  'super-admin': DepartmentWorkspace.SUPER_ADMIN,
};

@Controller('workspaces')
export class WorkspacesController {
  @Get()
  listWorkspaces(@CurrentUser() user: AuthenticatedUser) {
    const allowedIds = resolveUserDepartmentWorkspaces(user);
    return {
      workspaces: DEPARTMENT_WORKSPACES.filter((w) => allowedIds.includes(w.id)),
    };
  }

  @Get(':slug/summary')
  getWorkspaceSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ) {
    const key = slug.trim().toLowerCase();
    const wsId =
      SLUG_TO_WORKSPACE[key] ||
      (Object.values(DepartmentWorkspace).includes(key.toUpperCase() as DepartmentWorkspace)
        ? (key.toUpperCase() as DepartmentWorkspace)
        : null);
    if (!wsId) throw new NotFoundException(`Unknown workspace: ${slug}`);

    const allowedIds = resolveUserDepartmentWorkspaces(user);
    if (!allowedIds.includes(wsId)) {
      throw new ForbiddenException(
        `Access denied: workspace ${wsId} is outside your assigned department permissions`,
      );
    }
    const config = DEPARTMENT_WORKSPACES.find((w) => w.id === wsId)!;
    return {
      workspace: config,
      metrics: [],
      recentItems: [],
    };
  }
}

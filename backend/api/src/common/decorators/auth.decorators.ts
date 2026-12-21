import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'lcw:isPublic';
export const PERMISSIONS_KEY = 'lcw:permissions';
export const REQUIRE_VERIFIED_TECH_KEY = 'lcw:requireVerifiedTech';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
export const RequireVerifiedTechnician = () =>
  SetMetadata(REQUIRE_VERIFIED_TECH_KEY, true);

export interface AuthenticatedUser {
  userId: string;
  role: string;
  userType: string;
  permissions: string[];
  fullName: string;
  mobile: string;
  department?: string;
  allowedDepartments?: string[];
  technicianId?: string;
  technicianCode?: string;
  verificationStatus?: string;
  isTechnicianActive?: boolean;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);

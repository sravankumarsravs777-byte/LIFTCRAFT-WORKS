import { ForbiddenException } from '@nestjs/common';
import { BusinessDivision, resolveAllowedDivisionsForUser } from '@lcw/shared';
import { AuthenticatedUser } from '../decorators/auth.decorators';

export function getAllowedDivisions(
  user?: Pick<
    AuthenticatedUser,
    'role' | 'permissions' | 'department' | 'allowedDepartments'
  >,
): BusinessDivision[] | null {
  if (!user) return null;
  return resolveAllowedDivisionsForUser(user);
}

export function assertDivisionAccess(
  user: AuthenticatedUser | undefined,
  division?: string | BusinessDivision,
): void {
  if (!user || !division) return;
  const allowed = getAllowedDivisions(user);
  if (!allowed) return;
  if (!allowed.includes(division as BusinessDivision)) {
    throw new ForbiddenException(
      `Access denied: division ${division} is outside your assigned department workspace`,
    );
  }
}

export function applyDivisionFilter(
  filter: Record<string, unknown>,
  user?: AuthenticatedUser,
  requestedDivision?: string,
): Record<string, unknown> {
  const allowed = getAllowedDivisions(user);
  if (requestedDivision) {
    assertDivisionAccess(user, requestedDivision);
    filter.division = requestedDivision;
    return filter;
  }
  if (allowed && allowed.length > 0) {
    filter.division = allowed.length === 1 ? allowed[0] : { $in: allowed };
  }
  return filter;
}

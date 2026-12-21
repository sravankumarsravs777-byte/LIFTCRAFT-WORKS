import {
  BusinessDivision,
  resolveAllowedDivisionsForUser,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import type { MiddlewareHandler } from 'hono';
import { verifyJwtHs256 } from '../lib/crypto';
import { COLLECTIONS, toObjectId, WorkerDb } from '../lib/db';
import { fail, getJwtAccessSecret } from '../lib/http';
import type { AppVariables, AuthenticatedWorkerUser, WorkerEnv } from '../types';

export const requireAuth: MiddlewareHandler<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}> = async (c, next) => {
  const authHeader = c.req.header('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return fail(c, 401, 'Missing bearer authentication token', 'UnauthorizedException');
  }

  const secret = getJwtAccessSecret(c.env);
  const payload = await verifyJwtHs256<{ sub?: string; userType?: string; sessionVersion?: string }>(
    match[1].trim(),
    secret,
  );
  if (!payload?.sub) {
    return fail(c, 401, 'Invalid or expired access token', 'UnauthorizedException');
  }

  const userOid = toObjectId(payload.sub);
  if (!userOid) {
    return fail(c, 401, 'Invalid account identifier', 'UnauthorizedException');
  }

  const db = new WorkerDb(c.env);
  const user = await db.findOne<{
    _id: unknown;
    fullName: string;
    mobile: string;
    email?: string;
    department?: string;
    allowedDepartments?: string[];
    userType: string;
    status: string;
    sessionVersion?: string;
    roleId?: unknown;
    extraPermissions?: string[];
  }>(COLLECTIONS.USERS, { _id: userOid });

  if (!user) {
    return fail(c, 401, 'Account not found', 'UnauthorizedException');
  }
  if (user.status !== UserStatus.ACTIVE) {
    return fail(c, 401, 'Account is inactive or suspended', 'UnauthorizedException');
  }

  if (user.sessionVersion && payload.sessionVersion !== user.sessionVersion) {
    return fail(c, 401, 'Session revoked', 'UnauthorizedException');
  }

  let roleName = 'EMPLOYEE';
  let rolePermissions: string[] = [];
  if (user.roleId) {
    const roleDoc = await db.findOne<{ name?: string; permissionKeys?: string[] }>(
      COLLECTIONS.ROLES,
      { _id: user.roleId },
    );
    if (roleDoc) {
      roleName = roleDoc.name || roleName;
      rolePermissions = Array.isArray(roleDoc.permissionKeys) ? roleDoc.permissionKeys : [];
    }
  }

  const permissions = Array.from(
    new Set([...rolePermissions, ...(user.extraPermissions || [])]),
  );

  const authUser: AuthenticatedWorkerUser = {
    userId: String(user._id),
    role: roleName,
    userType: user.userType,
    permissions,
    fullName: user.fullName,
    mobile: user.mobile,
    email: user.email,
    department: user.department,
    allowedDepartments: Array.isArray(user.allowedDepartments)
      ? user.allowedDepartments
      : [],
  };

  if (user.userType === UserType.TECHNICIAN) {
    const tech = await db.findOne<{
      _id: unknown;
      technicianCode?: string;
      verificationStatus?: string;
      isActive?: boolean;
    }>(COLLECTIONS.TECHNICIANS, { userId: user._id });
    if (tech) {
      authUser.technicianId = String(tech._id);
      authUser.technicianCode = tech.technicianCode;
      authUser.verificationStatus = tech.verificationStatus;
      authUser.isTechnicianActive = tech.isActive;
    }
  }

  c.set('user', authUser);
  await next();
};

export function getWorkerAllowedDivisions(
  user?: AuthenticatedWorkerUser,
): BusinessDivision[] | null {
  if (!user) return null;
  return resolveAllowedDivisionsForUser(user);
}

export function assertWorkerDivisionAccess(
  user: AuthenticatedWorkerUser | undefined,
  division?: string | BusinessDivision,
): string | null {
  if (!user || !division) return null;
  const allowed = getWorkerAllowedDivisions(user);
  if (!allowed) return null;
  if (!allowed.includes(division as BusinessDivision)) {
    return `Access denied: division ${division} is outside your assigned department workspace`;
  }
  return null;
}

export function applyWorkerDivisionFilter(
  filter: Record<string, unknown>,
  user?: AuthenticatedWorkerUser,
  requestedDivision?: string,
): { ok: true } | { ok: false; message: string } {
  const allowed = getWorkerAllowedDivisions(user);
  if (requestedDivision) {
    const err = assertWorkerDivisionAccess(user, requestedDivision);
    if (err) return { ok: false, message: err };
    filter.division = requestedDivision;
    return { ok: true };
  }
  if (allowed && allowed.length > 0) {
    filter.division = allowed.length === 1 ? allowed[0] : { $in: allowed };
  }
  return { ok: true };
}

export function requirePermissions(
  ...required: string[]
): MiddlewareHandler<{ Bindings: WorkerEnv; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) {
      return fail(c, 403, 'Authentication required', 'ForbiddenException');
    }

    if (user.role === UserRole.SUPER_ADMIN || user.permissions.includes('*')) {
      return next();
    }
    const hasAll = required.every((perm) => user.permissions.includes(perm));
    if (!hasAll) {
      return fail(
        c,
        403,
        'Insufficient permissions for this operation',
        'ForbiddenException',
      );
    }
    return next();
  };
}

export function requireVerifiedTechnician(
  ...required: string[]
): MiddlewareHandler<{ Bindings: WorkerEnv; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user || user.technicianId === undefined) {
      return fail(c, 403, 'Verified technician account required', 'ForbiddenException');
    }
    if (user.verificationStatus !== 'VERIFIED' || user.isTechnicianActive === false) {
      return fail(c, 403, 'Verified technician account required', 'ForbiddenException');
    }
    if (required.length === 0) return next();
    return requirePermissions(...required)(c, next);
  };
}

export function rateLimit(
  bucketPrefix: string,
  limit: number,
  windowMs = 60_000,
): MiddlewareHandler<{ Bindings: WorkerEnv; Variables: AppVariables }> {
  return async (c, next) => {
    const clientIp =
      c.req.header('CF-Connecting-IP') ||
      c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ||
      'unknown';
    const db = new WorkerDb(c.env);
    const result = await db.checkRateLimit(`${bucketPrefix}:${clientIp}`, limit, windowMs);
    c.header('X-RateLimit-Limit', String(limit));
    c.header('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      return fail(c, 429, 'Too many requests, please try again shortly.', 'ThrottlerException');
    }
    return next();
  };
}

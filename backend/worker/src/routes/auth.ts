import {
  normalizeIndianMobile,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { recordAuditLog } from '../lib/audit';
import { technicianDivisions } from '../lib/technician-department';
import {
  decryptTextCompat,
  hashPasswordPbkdf2,
  sha256Hex,
  signJwtHs256,
  signShortLivedToken,
  verifyJwtHs256,
  verifyPasswordHash,
  verifyShortLivedToken,
  verifyTotpCode,
} from '../lib/crypto';
import { COLLECTIONS, toObjectId, WorkerDb } from '../lib/db';
import {
  fail,
  getJwtAccessSecret,
  ok,
  parseExpiresInSeconds,
} from '../lib/http';
import { rateLimit, requireAuth } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

interface UserRecord {
  _id: unknown;
  fullName: string;
  mobile: string;
  email?: string;
  department?: string;
  passwordHash: string;
  credentialMode?: string;
  pinDeviceHash?: string;
  pinFailedAttempts?: number;
  userType: string;
  status: string;
  roleId?: unknown;
  extraPermissions?: string[];
  mfaEnabled?: boolean;
  mfaSecretEncrypted?: string;
  mfaRecoveryCodeHashes?: string[];
  sessionVersion?: string;
  refreshTokenHashes?: Array<{
    tokenHash: string;
    deviceId: string;
    expiresAt: Date | string;
  }>;
}

interface RoleRecord {
  _id: unknown;
  name: string;
  permissionKeys?: string[];
}

const crmLoginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
  mfaCode: z.string().optional(),
});

const mfaChallengeSchema = z.object({
  mfaChallengeToken: z.string().min(1),
  code: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const logoutSchema = z.object({
  refreshToken: z.string().optional(),
});

const technicianLoginSchema = z.object({
  mobile: z.string().trim().min(1),
  pin: z.string().regex(/^\d{6}$/).optional(),
  password: z.string().min(1).max(256).optional(),
  deviceId: z.string().optional(),
  pinDeviceSecret: z.string().min(32).max(128).optional(),
}).refine(v => !!(v.pin || v.password) && !(v.pin && v.password));

const passwordResetRequestSchema = z.object({
  mobile: z.string().trim().min(1),
});

const passwordResetConfirmSchema = z.object({
  mobile: z.string().trim().min(1),
  token: z.string().trim().min(4),
  newPassword: z.string().min(8).max(128),
});

interface TechnicianProfileRecord {
  department?: string;
  specializations?: string[];
  _id: unknown;
  technicianCode: string;
  userId: unknown;
  firstName: string;
  lastName: string;
  mobile: string;
  email?: string;
  verificationStatus: string;
  isActive: boolean;
}

function buildTechnicianPayload(tech: TechnicianProfileRecord) {
  return {
    id: String(tech._id),
    technicianCode: tech.technicianCode,
    firstName: tech.firstName,
    lastName: tech.lastName,
    mobile: tech.mobile,
    email: tech.email,
    verificationStatus: tech.verificationStatus,
    isActive: tech.isActive,
    specializations: technicianDivisions(tech),
  };
}

async function issueTokens(
  db: WorkerDb,
  env: WorkerEnv,
  user: UserRecord,
  deviceId = 'default',
  rotateTokenHash?: string,
) {
  const accessSecret = getJwtAccessSecret(env);
  const refreshSecret = env.JWT_REFRESH_SECRET?.trim();
  if (!refreshSecret) {
    throw new Error('JWT_REFRESH_SECRET is not configured');
  }

  const accessTtl = parseExpiresInSeconds(env.JWT_ACCESS_EXPIRES_IN, 900);
  const refreshTtl = parseExpiresInSeconds(env.JWT_REFRESH_EXPIRES_IN, 30 * 86400);
  const payload = { sub: String(user._id), userType: user.userType, sessionVersion: user.sessionVersion };

  const accessToken = await signJwtHs256(payload, accessSecret, accessTtl);
  const refreshToken = await signJwtHs256(
    { ...payload, jti: crypto.randomUUID() },
    refreshSecret,
    refreshTtl,
  );

  const tokenHash = await sha256Hex(refreshToken);
  const expiresAt = new Date(Date.now() + refreshTtl * 1000);
  const tokenRecord = { tokenHash, deviceId, expiresAt };

  if (rotateTokenHash) {
    const existing = user.refreshTokenHashes || [];
    const nextRefreshTokens = [
      ...existing.filter((token) => token.tokenHash !== rotateTokenHash),
      tokenRecord,
    ].slice(-5);
    const rotated = await db.updateOne(
      COLLECTIONS.USERS,
      { _id: user._id, refreshTokenHashes: existing },
      {
        $set: { refreshTokenHashes: nextRefreshTokens, lastLoginAt: new Date() },
      },
    );
    if (rotated.matchedCount !== 1) return null;
  } else {
    await db.updateOne(
      COLLECTIONS.USERS,
      { _id: user._id },
      {
        $push: {
          refreshTokenHashes: {
            $each: [tokenRecord],
            $slice: -5,
          },
        },
        $set: { lastLoginAt: new Date() },
      },
    );
  }

  return { accessToken, refreshToken };
}

function buildCrmUserPayload(user: UserRecord, roleDoc: RoleRecord | null) {
  return {
    id: String(user._id),
    fullName: user.fullName,
    mobile: user.mobile,
    email: user.email,
    role: roleDoc?.name,
    department: user.department,
    mfaEnabled: Boolean(user.mfaEnabled),
    permissions: Array.from(
      new Set([
        ...(roleDoc?.permissionKeys || []),
        ...(user.extraPermissions || []),
      ]),
    ),
  };
}

async function verifyAndConsumeMfaCode(
  db: WorkerDb,
  env: WorkerEnv,
  user: UserRecord,
  rawCode: string,
): Promise<boolean> {
  const code = rawCode.trim();
  if (!code) return false;

  if (user.mfaSecretEncrypted && env.KYC_ENCRYPTION_KEY) {
    const secret = await decryptTextCompat(
      user.mfaSecretEncrypted,
      env.KYC_ENCRYPTION_KEY,
    );
    if (await verifyTotpCode(secret, code)) {
      return true;
    }
  }

  const candidateHash = await sha256Hex(code.toUpperCase());
  const hashes = user.mfaRecoveryCodeHashes || [];
  if (hashes.includes(candidateHash)) {
    const consumed = await db.updateOne(
      COLLECTIONS.USERS,
      { _id: user._id, mfaRecoveryCodeHashes: candidateHash },
      { $pull: { mfaRecoveryCodeHashes: candidateHash } },
    );
    return consumed.matchedCount === 1;
  }

  return false;
}

export const authRoutes = new Hono<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}>();

authRoutes.post('/crm/login', rateLimit('auth-crm-login', 20, 60_000), async (c) => {
  const rawBody = await c.req.json().catch(() => null);
  const parsed = crmLoginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, 'Identifier and password are required', 'BadRequestException');
  }

  const { identifier, password, mfaCode } = parsed.data;
  const normalizedMobile = normalizeIndianMobile(identifier);
  const emailCandidate = identifier.trim().toLowerCase();
  const db = new WorkerDb(c.env);

  const user = await db.findOne<UserRecord>(COLLECTIONS.USERS, {
    $or: [
      ...(normalizedMobile ? [{ mobile: normalizedMobile }] : []),
      { email: emailCandidate },
    ],
  });

  if (!user) {
    return fail(c, 401, 'Invalid credentials', 'UnauthorizedException');
  }
  if (user.userType !== UserType.CRM_STAFF) {
    return fail(
      c,
      403,
      'Technicians must sign in through the Technician Android App',
      'ForbiddenException',
    );
  }
  if (user.status !== UserStatus.ACTIVE) {
    return fail(c, 403, 'Account is inactive or suspended', 'ForbiddenException');
  }

  const validPassword = await verifyPasswordHash(password, user.passwordHash);
  if (!validPassword) {
    return fail(c, 401, 'Invalid credentials', 'UnauthorizedException');
  }

  if (user.mfaEnabled) {
    if (!mfaCode) {
      const mfaChallengeToken = await signShortLivedToken(
        { purpose: 'mfa_challenge', userId: String(user._id) },
        getJwtAccessSecret(c.env),
        300,
      );
      return ok(c, { mfaRequired: true, mfaChallengeToken }, 201);
    }
    const mfaOk = await verifyAndConsumeMfaCode(db, c.env, user, mfaCode);
    if (!mfaOk) {
      return fail(c, 401, 'Invalid MFA verification code', 'UnauthorizedException');
    }
  }

  const roleDoc = user.roleId
    ? await db.findOne<RoleRecord>(COLLECTIONS.ROLES, { _id: user.roleId })
    : null;
  const tokens = await issueTokens(db, c.env, user, 'crm-web');

  await recordAuditLog(db, {
    actorUserId: String(user._id),
    actorRole: roleDoc?.name,
    action: user.mfaEnabled ? 'CRM_LOGIN_MFA' : 'CRM_LOGIN',
    entityType: 'User',
    entityId: String(user._id),
  });

  return ok(
    c,
    {
      ...tokens,
      user: buildCrmUserPayload(user, roleDoc),
    },
    201,
  );
});

authRoutes.post('/crm/mfa-verify', rateLimit('auth-crm-mfa', 20, 60_000), async (c) => {
  const rawBody = await c.req.json().catch(() => null);
  const parsed = mfaChallengeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, 'mfaChallengeToken and code are required', 'BadRequestException');
  }

  const challenge = await verifyShortLivedToken<{
    purpose?: string;
    userId?: string;
  }>(parsed.data.mfaChallengeToken, getJwtAccessSecret(c.env));
  if (!challenge || challenge.purpose !== 'mfa_challenge' || !challenge.userId) {
    return fail(c, 401, 'Invalid or expired MFA challenge', 'UnauthorizedException');
  }

  const userOid = toObjectId(challenge.userId);
  if (!userOid) {
    return fail(c, 401, 'Invalid MFA challenge user', 'UnauthorizedException');
  }

  const db = new WorkerDb(c.env);
  const user = await db.findOne<UserRecord>(COLLECTIONS.USERS, { _id: userOid });
  if (
    !user ||
    user.userType !== UserType.CRM_STAFF ||
    user.status !== UserStatus.ACTIVE ||
    !user.mfaEnabled
  ) {
    return fail(c, 401, 'MFA challenge cannot be completed', 'UnauthorizedException');
  }

  const mfaOk = await verifyAndConsumeMfaCode(db, c.env, user, parsed.data.code);
  if (!mfaOk) {
    return fail(c, 401, 'Invalid MFA verification code', 'UnauthorizedException');
  }

  const roleDoc = user.roleId
    ? await db.findOne<RoleRecord>(COLLECTIONS.ROLES, { _id: user.roleId })
    : null;
  const tokens = await issueTokens(db, c.env, user, 'crm-web');

  await recordAuditLog(db, {
    actorUserId: String(user._id),
    actorRole: roleDoc?.name,
    action: 'CRM_LOGIN_MFA',
    entityType: 'User',
    entityId: String(user._id),
  });

  return ok(
    c,
    {
      ...tokens,
      user: buildCrmUserPayload(user, roleDoc),
    },
    201,
  );
});

authRoutes.post('/refresh', rateLimit('auth-refresh', 20, 60_000), async (c) => {
  const rawBody = await c.req.json().catch(() => null);
  const parsed = refreshSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, 'refreshToken is required', 'BadRequestException');
  }

  const refreshSecret = c.env.JWT_REFRESH_SECRET?.trim();
  if (!refreshSecret) {
    return fail(c, 500, 'JWT_REFRESH_SECRET is not configured');
  }

  const decoded = await verifyJwtHs256<{ sub?: string }>(
    parsed.data.refreshToken,
    refreshSecret,
  );
  if (!decoded?.sub) {
    return fail(c, 401, 'Invalid or expired refresh token', 'UnauthorizedException');
  }

  const userOid = toObjectId(decoded.sub);
  if (!userOid) {
    return fail(c, 401, 'Invalid user identifier', 'UnauthorizedException');
  }

  const db = new WorkerDb(c.env);
  const user = await db.findOne<UserRecord>(COLLECTIONS.USERS, { _id: userOid });
  if (!user) {
    return fail(c, 401, 'User not found', 'UnauthorizedException');
  }
  if (user.status !== UserStatus.ACTIVE) {
    return fail(c, 403, 'Account is inactive or suspended', 'ForbiddenException');
  }

  const incomingHash = await sha256Hex(parsed.data.refreshToken);
  const now = new Date();
  const match = (user.refreshTokenHashes || []).find(
    (t) => t.tokenHash === incomingHash && new Date(t.expiresAt) > now,
  );
  if (!match) {
    return fail(c, 401, 'Refresh token revoked or expired', 'UnauthorizedException');
  }

  const tokens = await issueTokens(db, c.env, user, match.deviceId, incomingHash);
  if (!tokens) {
    return fail(c, 401, 'Refresh token revoked or expired', 'UnauthorizedException');
  }
  return ok(c, tokens, 201);
});

authRoutes.post('/logout', requireAuth, async (c) => {
  const authUser = c.get('user')!;
  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = logoutSchema.safeParse(rawBody);
  const refreshToken = parsed.success ? parsed.data.refreshToken : undefined;

  const userOid = toObjectId(authUser.userId);
  if (userOid) {
    const db = new WorkerDb(c.env);
    if (refreshToken) {
      const hash = await sha256Hex(refreshToken);
      await db.updateOne(
        COLLECTIONS.USERS,
        { _id: userOid },
        { $pull: { refreshTokenHashes: { tokenHash: hash } } },
      );
    } else {
      await db.updateOne(
        COLLECTIONS.USERS,
        { _id: userOid },
        { $set: { refreshTokenHashes: [] } },
      );
    }
  }

  return ok(c, { loggedOut: true }, 201);
});

authRoutes.get('/me', requireAuth, (c) => {
  return ok(c, c.get('user')!);
});

authRoutes.post('/technician/login', rateLimit('auth-tech-login', 20, 60_000), async (c) => {
  const rawBody = await c.req.json().catch(() => null);
  const parsed = technicianLoginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return fail(c, 400, 'Mobile number and six-digit PIN are required', 'BadRequestException');
  }

  const mobile = normalizeIndianMobile(parsed.data.mobile);
  if (!mobile) {
    return fail(c, 401, 'Invalid credentials', 'UnauthorizedException');
  }

  const db = new WorkerDb(c.env);
  const user = await db.findOne<UserRecord>(COLLECTIONS.USERS, { mobile });
  if (!user) {
    return fail(c, 401, 'Invalid credentials', 'UnauthorizedException');
  }
  if (user.userType !== UserType.TECHNICIAN) {
    return fail(
      c,
      403,
      'CRM staff must sign in via the CRM web portal',
      'ForbiddenException',
    );
  }
  if (user.status === UserStatus.INACTIVE || user.status === UserStatus.SUSPENDED) {
    return fail(c, 403, 'Account is inactive or suspended', 'ForbiddenException');
  }

  let credential = parsed.data.pin ?? parsed.data.password ?? '';
  if (user.credentialMode === 'DEVICE_PIN') {
    if (!user.pinDeviceHash) return fail(c, 403, 'PIN reset required. Contact LCW for an activation invitation.', 'ForbiddenException');
    const secret = parsed.data.pinDeviceSecret;
    if (!secret || !/^\d{6}$/.test(credential) || await sha256Hex(secret) !== user.pinDeviceHash) return fail(c, 401, 'Invalid credentials', 'UnauthorizedException');
    credential += ':' + secret;
    // Count only requests possessing the enrolled device secret. Atomic increment
    // enforces at most five attempts; CRM can reissue a one-time activation invite.
    const attempt = await db.updateOne(COLLECTIONS.USERS, { _id: user._id, passwordHash: user.passwordHash, pinFailedAttempts: { $lt: 5 } }, { $inc: { pinFailedAttempts: 1 } });
    if (attempt.matchedCount !== 1) return fail(c, 403, 'PIN locked. Contact LCW for a new activation invitation.', 'ForbiddenException');
  } else return fail(c, 403, 'PIN setup required. Contact LCW for an activation invitation.', 'ForbiddenException');
  const valid = await verifyPasswordHash(credential, user.passwordHash);
  if (!valid) return fail(c, 401, 'Invalid credentials', 'UnauthorizedException');
  if (user.credentialMode === 'DEVICE_PIN') await db.updateOne(COLLECTIONS.USERS, { _id: user._id, passwordHash: user.passwordHash }, { $set: { pinFailedAttempts: 0 } });

  const technician = await db.findOne<TechnicianProfileRecord>(COLLECTIONS.TECHNICIANS, {
    userId: user._id,
  });
  if (!technician) {
    return fail(c, 401, 'Technician profile missing', 'UnauthorizedException');
  }

  const tokens = await issueTokens(db, c.env, user, parsed.data.deviceId || 'android-app');
  await recordAuditLog(db, {
    actorUserId: String(user._id),
    actorRole: UserRole.TECHNICIAN,
    action: 'TECHNICIAN_LOGIN',
    entityType: 'Technician',
    entityId: String(technician._id),
  });

  return ok(
    c,
    {
      ...tokens,
      technician: buildTechnicianPayload(technician),
    },
    201,
  );
});

authRoutes.post(
  '/password-reset/request',
  rateLimit('auth-pwd-reset-request', 10, 60_000),
  async (c) => {
    const parsed = passwordResetRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(c, 400, 'Mobile number is required', 'BadRequestException');
    }

    const mobile = normalizeIndianMobile(parsed.data.mobile);
    if (!mobile) {
      return ok(c, { accepted: true }, 201);
    }

    const db = new WorkerDb(c.env);
    const user = await db.findOne<UserRecord>(COLLECTIONS.USERS, { mobile });
    if (!user || user.userType === UserType.TECHNICIAN || user.credentialMode === 'DEVICE_PIN') {
      return ok(c, { accepted: true }, 201);
    }

    const buf = crypto.getRandomValues(new Uint32Array(1));
    const rawToken = String(100000 + (buf[0] % 900000));
    const tokenHash = await sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 15 * 60_000);

    await db.updateOne(
      COLLECTIONS.USERS,
      { _id: user._id },
      {
        $set: {
          resetTokenHash: tokenHash,
          resetTokenExpiresAt: expiresAt,
          updatedAt: new Date(),
        },
      },
    );
    await recordAuditLog(db, {
      actorUserId: String(user._id),
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: String(user._id),
    });

    return ok(
      c,
      {
        accepted: true,
        ...(c.env.NODE_ENV === 'test' ? { devResetOtp: rawToken } : {}),
      },
      201,
    );
  },
);

authRoutes.post(
  '/password-reset/confirm',
  rateLimit('auth-pwd-reset-confirm', 10, 60_000),
  async (c) => {
    const parsed = passwordResetConfirmSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return fail(
        c,
        400,
        'Valid mobile, reset token, and 8+ character password are required',
        'BadRequestException',
      );
    }

    const mobile = normalizeIndianMobile(parsed.data.mobile);
    if (!mobile) {
      return fail(c, 400, 'Invalid mobile number', 'BadRequestException');
    }

    const db = new WorkerDb(c.env);
    const user = await db.findOne<
      UserRecord & { resetTokenHash?: string; resetTokenExpiresAt?: Date | string }
    >(COLLECTIONS.USERS, { mobile });

    if (
      !user ||
      user.userType === UserType.TECHNICIAN ||
      user.credentialMode === 'DEVICE_PIN' ||
      !user.resetTokenHash ||
      !user.resetTokenExpiresAt ||
      new Date(user.resetTokenExpiresAt).getTime() < Date.now()
    ) {
      return fail(c, 400, 'Invalid or expired reset token', 'BadRequestException');
    }

    const incomingHash = await sha256Hex(parsed.data.token);
    if (incomingHash !== user.resetTokenHash) {
      return fail(c, 400, 'Invalid reset token', 'BadRequestException');
    }

    const passwordHash = await hashPasswordPbkdf2(parsed.data.newPassword);
    await db.updateOne(
      COLLECTIONS.USERS,
      { _id: user._id },
      {
        $set: {
          passwordHash,
          refreshTokenHashes: [],
          updatedAt: new Date(),
        },
        $unset: {
          resetTokenHash: '',
          resetTokenExpiresAt: '',
        },
      },
    );

    await recordAuditLog(db, {
      actorUserId: String(user._id),
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: String(user._id),
    });

    return ok(c, { reset: true }, 201);
  },
);


import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import {
  BusinessDivision,
  isValidOptionalEmail,
  LCW_ID_PREFIXES,
  normalizeIndianMobile,
  NotificationType,
  UserRole,
  UserStatus,
  UserType,
  VerificationStatus,
} from '@lcw/shared';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EncryptionService } from '../common/crypto/encryption.service';
import { verifyCompatPasswordHash } from '../common/crypto/password-hash.util';
import { getAppConfig } from '../config/env.config';
import { CounterService } from '../database/counter.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';
import { TechniciansService } from '../technicians/technicians.service';
import { Role, RoleDocument } from '../users/schemas/role.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import {
  buildOtpAuthUri,
  generateBase32Secret,
  generateRecoveryCodes,
  verifyTotpCode,
} from './totp';

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
    private readonly jwtService: JwtService,
    private readonly counterService: CounterService,
    private readonly encryptionService: EncryptionService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly techniciansService: TechniciansService,
  ) {}

  private async issueTokens(user: UserDocument, deviceId = 'default') {
    const cfg = getAppConfig();
    const payload = { sub: user._id.toString(), userType: user.userType };

    const accessToken = await this.jwtService.signAsync(
      { ...payload, type: 'access' },
      {
        secret: cfg.jwtAccessSecret,
        expiresIn: cfg.jwtAccessExpiresIn,
      },
    );
    const refreshToken = await this.jwtService.signAsync(
      { ...payload, type: 'refresh', jti: crypto.randomUUID() },
      {
        secret: cfg.jwtRefreshSecret,
        expiresIn: cfg.jwtRefreshExpiresIn,
      },
    );

    const tokenHash = this.encryptionService.hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 30 * 86400 * 1000);

    const existing = (user.refreshTokenHashes || []).slice(-4);
    user.refreshTokenHashes = [...existing, { tokenHash, deviceId, expiresAt }];
    user.lastLoginAt = new Date();
    await user.save();

    return { accessToken, refreshToken };
  }

  private buildCrmUserResponse(user: UserDocument, roleDoc: RoleDocument) {
    return {
      id: user._id,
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

  private verifyAndConsumeMfaCode(user: UserDocument, rawCode: string): boolean {
    const code = rawCode.trim();
    if (!code) return false;

    if (user.mfaSecretEncrypted) {
      const secret = this.encryptionService.decryptText(user.mfaSecretEncrypted);
      if (verifyTotpCode(secret, code)) {
        return true;
      }
    }

    const normalizedRecovery = code.toUpperCase();
    const candidateHash = this.encryptionService.hashToken(normalizedRecovery);
    const hashes = user.mfaRecoveryCodeHashes || [];
    const idx = hashes.indexOf(candidateHash);
    if (idx !== -1) {
      user.mfaRecoveryCodeHashes = [
        ...hashes.slice(0, idx),
        ...hashes.slice(idx + 1),
      ];
      return true;
    }

    return false;
  }

  async crmLogin(dto: { identifier: string; password: string; mfaCode?: string }) {
    const normalizedMobile = normalizeIndianMobile(dto.identifier);
    const emailCandidate = dto.identifier.trim().toLowerCase();

    const user = await this.userModel
      .findOne({
        $or: [
          ...(normalizedMobile ? [{ mobile: normalizedMobile }] : []),
          { email: emailCandidate },
        ],
      })
      .select(
        '+passwordHash +refreshTokenHashes +mfaSecretEncrypted +mfaRecoveryCodeHashes',
      )
      .populate('roleId');

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.userType !== UserType.CRM_STAFF) {
      throw new ForbiddenException(
        'Technicians must sign in through the Technician Android App',
      );
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive or suspended');
    }

    const valid = await verifyCompatPasswordHash(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.mfaEnabled) {
      if (!dto.mfaCode) {
        const mfaChallengeToken = this.encryptionService.signShortLivedToken(
          { purpose: 'mfa_challenge', userId: user._id.toString() },
          300,
        );
        return {
          mfaRequired: true,
          mfaChallengeToken,
        };
      }
      if (!this.verifyAndConsumeMfaCode(user, dto.mfaCode)) {
        throw new UnauthorizedException('Invalid MFA verification code');
      }
    }

    const tokens = await this.issueTokens(user, 'crm-web');
    const roleDoc = user.roleId as unknown as RoleDocument;

    await this.auditLogsService.log({
      actorUserId: user._id.toString(),
      actorRole: roleDoc?.name,
      action: user.mfaEnabled ? 'CRM_LOGIN_MFA' : 'CRM_LOGIN',
      entityType: 'User',
      entityId: user._id.toString(),
    });

    return {
      ...tokens,
      user: this.buildCrmUserResponse(user, roleDoc),
    };
  }

  async verifyCrmMfaChallenge(dto: { mfaChallengeToken: string; code: string }) {
    const payload = this.encryptionService.verifyShortLivedToken<{
      purpose?: string;
      userId?: string;
    }>(dto.mfaChallengeToken);
    if (!payload || payload.purpose !== 'mfa_challenge' || !payload.userId) {
      throw new UnauthorizedException('Invalid or expired MFA challenge');
    }

    const user = await this.userModel
      .findById(payload.userId)
      .select(
        '+refreshTokenHashes +mfaSecretEncrypted +mfaRecoveryCodeHashes',
      )
      .populate('roleId');
    if (
      !user ||
      user.userType !== UserType.CRM_STAFF ||
      user.status !== UserStatus.ACTIVE ||
      !user.mfaEnabled
    ) {
      throw new UnauthorizedException('MFA challenge cannot be completed');
    }

    if (!this.verifyAndConsumeMfaCode(user, dto.code)) {
      throw new UnauthorizedException('Invalid MFA verification code');
    }

    const tokens = await this.issueTokens(user, 'crm-web');
    const roleDoc = user.roleId as unknown as RoleDocument;

    await this.auditLogsService.log({
      actorUserId: user._id.toString(),
      actorRole: roleDoc?.name,
      action: 'CRM_LOGIN_MFA',
      entityType: 'User',
      entityId: user._id.toString(),
    });

    return {
      ...tokens,
      user: this.buildCrmUserResponse(user, roleDoc),
    };
  }

  async setupMfa(actor: AuthenticatedUser) {
    if (actor.userType !== UserType.CRM_STAFF) {
      throw new ForbiddenException('MFA setup is restricted to CRM staff accounts');
    }
    const user = await this.userModel
      .findById(actor.userId)
      .select('+mfaPendingSecretEncrypted');
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive or unavailable');
    }

    const secret = generateBase32Secret();
    user.mfaPendingSecretEncrypted = this.encryptionService.encryptText(secret);
    await user.save();

    const accountName = user.email || user.mobile;
    return {
      secret,
      issuer: 'LIFTCRAFT WORKS',
      otpauthUri: buildOtpAuthUri({ secret, accountName }),
    };
  }

  async enableMfa(actor: AuthenticatedUser, code: string) {
    if (actor.userType !== UserType.CRM_STAFF) {
      throw new ForbiddenException('MFA setup is restricted to CRM staff accounts');
    }
    const user = await this.userModel
      .findById(actor.userId)
      .select(
        '+mfaPendingSecretEncrypted +mfaSecretEncrypted +mfaRecoveryCodeHashes',
      );
    if (!user || !user.mfaPendingSecretEncrypted) {
      throw new BadRequestException(
        'Initiate MFA setup before verifying an authenticator code',
      );
    }

    const pendingSecret = this.encryptionService.decryptText(
      user.mfaPendingSecretEncrypted,
    );
    if (!verifyTotpCode(pendingSecret, code)) {
      throw new BadRequestException('Invalid authenticator verification code');
    }

    const recoveryCodes = generateRecoveryCodes(8);
    user.mfaEnabled = true;
    user.mfaSecretEncrypted = user.mfaPendingSecretEncrypted;
    user.mfaPendingSecretEncrypted = undefined;
    user.mfaRecoveryCodeHashes = recoveryCodes.map((rc) =>
      this.encryptionService.hashToken(rc),
    );
    await user.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MFA_ENABLED',
      entityType: 'User',
      entityId: actor.userId,
    });

    return {
      mfaEnabled: true,
      recoveryCodes,
    };
  }

  async disableMfa(
    actor: AuthenticatedUser,
    dto: { currentPassword: string; code: string },
  ) {
    if (actor.userType !== UserType.CRM_STAFF) {
      throw new ForbiddenException('MFA management is restricted to CRM staff');
    }
    const user = await this.userModel
      .findById(actor.userId)
      .select('+passwordHash +mfaSecretEncrypted +mfaRecoveryCodeHashes');
    if (!user || !user.mfaEnabled) {
      throw new BadRequestException('MFA is not enabled on this account');
    }

    const passwordValid = await verifyCompatPasswordHash(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (!this.verifyAndConsumeMfaCode(user, dto.code)) {
      throw new UnauthorizedException('Invalid MFA verification code');
    }

    user.mfaEnabled = false;
    user.mfaSecretEncrypted = undefined;
    user.mfaPendingSecretEncrypted = undefined;
    user.mfaRecoveryCodeHashes = [];
    await user.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'MFA_DISABLED',
      entityType: 'User',
      entityId: actor.userId,
    });

    return { mfaEnabled: false };
  }

  async registerTechnician(dto: {
    firstName?: string;
    lastName?: string;
    fullName?: string;
    mobile: string;
    email?: string;
    pin?: string;
    confirmPin?: string;
    password?: string;
    address?: string;
    emergencyContact?: string | null;
    experienceYears?: number;
    skills?: string[];
    preferredDepartment?: string;
    specializations?: BusinessDivision[];
    consentAccepted: boolean;
  }) {
    if (!dto.consentAccepted) {
      throw new BadRequestException(
        'Informed privacy consent must be accepted to register',
      );
    }

    if (dto.password === undefined) {
      return this.techniciansService.submitRegistrationRequest(dto);
    }

    if (
      !dto.firstName?.trim() ||
      dto.firstName.trim().length < 2 ||
      !dto.lastName?.trim() ||
      dto.password.length < 8
    ) {
      throw new BadRequestException(
        'First name, last name, and password (8+ chars) are required',
      );
    }

    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
      throw new BadRequestException('Valid Indian mobile number is required');
    }
    if (!isValidOptionalEmail(dto.email)) {
      throw new BadRequestException('Invalid email address');
    }

    const emailNormalized = dto.email?.trim()
      ? dto.email.trim().toLowerCase()
      : undefined;

    const existing = await this.userModel.findOne({
      $or: [
        { mobile },
        ...(emailNormalized ? [{ email: emailNormalized }] : []),
      ],
    });
    if (existing) {
      throw new ConflictException(
        'Mobile number or email is already registered',
      );
    }

    const techRole = await this.roleModel.findOne({ name: UserRole.TECHNICIAN });
    if (!techRole) {
      throw new Error('Technician role missing');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const fullName = `${dto.firstName.trim()} ${dto.lastName.trim()}`;

    const user = await this.userModel.create({
      fullName,
      mobile,
      email: emailNormalized,
      passwordHash,
      userType: UserType.TECHNICIAN,
      roleId: techRole._id,
      department: 'Field Operations',
      status: UserStatus.PENDING_VERIFICATION,
    });

    const technicianCode = await this.counterService.nextCode(
      'TECH',
      LCW_ID_PREFIXES.TECHNICIAN,
    );

    const technician = await this.technicianModel.create({
      technicianCode,
      userId: user._id,
      firstName: dto.firstName.trim(),
      lastName: dto.lastName.trim(),
      mobile,
      email: emailNormalized,
      specializations: dto.specializations?.length
        ? dto.specializations
        : [BusinessDivision.LIFTS_ELEVATORS],
      verificationStatus: VerificationStatus.PENDING,
      consentAccepted: true,
      consentAcceptedAt: new Date(),
      consentVersion: '1.0',
      isActive: false,
    });

    const tokens = await this.issueTokens(user, 'android-app');

    await this.auditLogsService.log({
      actorUserId: user._id.toString(),
      actorRole: UserRole.TECHNICIAN,
      action: 'TECHNICIAN_REGISTERED',
      entityType: 'Technician',
      entityId: technician._id.toString(),
      afterState: {
        technicianCode,
        mobile,
        verificationStatus: technician.verificationStatus,
      },
    });

    await this.notificationsService.notifyCrmAdmins({
      type: NotificationType.NEW_TECHNICIAN_REGISTRATION,
      title: 'New Technician Registration',
      message: `${fullName} (${technicianCode}) registered and awaits KYC verification.`,
      entityType: 'Technician',
      entityId: technician._id.toString(),
    });

    return {
      ...tokens,
      technician: {
        id: technician._id,
        technicianCode: technician.technicianCode,
        firstName: technician.firstName,
        lastName: technician.lastName,
        mobile: technician.mobile,
        email: technician.email,
        verificationStatus: technician.verificationStatus,
        isActive: technician.isActive,
      },
    };
  }

  async technicianLogin(dto: {
    mobile: string;
    pin?: string;
    password?: string;
    deviceId?: string;
  }) {
    const mobile = normalizeIndianMobile(dto.mobile);
    const secret = (dto.pin ?? dto.password ?? '').trim();
    if (!mobile || !secret) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const user = await this.userModel
      .findOne({ mobile })
      .select('+passwordHash +refreshTokenHashes');
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (user.userType !== UserType.TECHNICIAN) {
      throw new ForbiddenException(
        'CRM staff must sign in via the CRM web portal',
      );
    }
    if (
      user.status === UserStatus.INACTIVE ||
      user.status === UserStatus.SUSPENDED
    ) {
      throw new ForbiddenException('Account is inactive or suspended');
    }

    const valid = await verifyCompatPasswordHash(secret, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const technician = await this.technicianModel.findOne({ userId: user._id });
    if (!technician) {
      throw new UnauthorizedException('Technician profile missing');
    }

    const tokens = await this.issueTokens(user, dto.deviceId || 'android-app');

    return {
      ...tokens,
      technician: {
        id: technician._id,
        technicianCode: technician.technicianCode,
        firstName: technician.firstName,
        lastName: technician.lastName,
        mobile: technician.mobile,
        email: technician.email,
        verificationStatus: technician.verificationStatus,
        isActive: technician.isActive,
      },
    };
  }

  async refresh(refreshToken: string) {
    const cfg = getAppConfig();
    let decoded: { sub: string };
    try {
      decoded = await this.jwtService.verifyAsync<{ sub: string }>(
        refreshToken,
        { secret: cfg.jwtRefreshSecret },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.userModel
      .findById(decoded.sub)
      .select('+refreshTokenHashes');
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    if (
      user.status === UserStatus.INACTIVE ||
      user.status === UserStatus.SUSPENDED
    ) {
      throw new ForbiddenException('Account is inactive or suspended');
    }

    const incomingHash = this.encryptionService.hashToken(refreshToken);
    const match = (user.refreshTokenHashes || []).find(
      (t) => t.tokenHash === incomingHash && t.expiresAt > new Date(),
    );
    if (!match) {
      throw new UnauthorizedException('Refresh token revoked or expired');
    }

    // Rotate out the used refresh token
    user.refreshTokenHashes = user.refreshTokenHashes.filter(
      (t) => t.tokenHash !== incomingHash,
    );
    return this.issueTokens(user, match.deviceId);
  }

  async logout(userId: string, refreshToken?: string) {
    const user = await this.userModel
      .findById(userId)
      .select('+refreshTokenHashes');
    if (!user) return { loggedOut: true };

    if (refreshToken) {
      const hash = this.encryptionService.hashToken(refreshToken);
      user.refreshTokenHashes = (user.refreshTokenHashes || []).filter(
        (t) => t.tokenHash !== hash,
      );
    } else {
      user.refreshTokenHashes = [];
    }
    await user.save();
    return { loggedOut: true };
  }

  async recoverSuperAdminCredentials(
    actor: AuthenticatedUser,
    dto: { userId: string; newPassword: string },
  ) {
    if (
      actor.role !== UserRole.SUPER_ADMIN ||
      actor.userType !== UserType.CRM_STAFF
    ) {
      throw new ForbiddenException(
        'Only an authenticated Super Admin can recover Super Admin credentials',
      );
    }
    if (!Types.ObjectId.isValid(dto.userId)) {
      throw new BadRequestException('Invalid Super Admin user ID');
    }

    const superAdminRole = await this.roleModel.findOne({
      name: UserRole.SUPER_ADMIN,
    });
    if (!superAdminRole) {
      throw new Error('Super Admin role missing during credential recovery');
    }

    const user = await this.userModel
      .findOne({
        _id: new Types.ObjectId(dto.userId),
        roleId: superAdminRole._id,
        userType: UserType.CRM_STAFF,
      })
      .select(
        '+refreshTokenHashes +resetTokenHash +resetTokenExpiresAt',
      );
    if (!user) {
      throw new NotFoundException('Super Admin account not found');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 12);
    user.refreshTokenHashes = [];
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    await user.save();

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUPER_ADMIN_CREDENTIALS_RECOVERED',
      entityType: 'User',
      entityId: user._id.toString(),
    });

    return { updated: true };
  }

  async updateSuperAdminMobile(
    actor: AuthenticatedUser,
    dto: { currentPassword: string; newMobile: string },
  ) {
    if (
      actor.role !== UserRole.SUPER_ADMIN ||
      actor.userType !== UserType.CRM_STAFF
    ) {
      throw new ForbiddenException(
        'Only an authenticated Super Admin can update the Super Admin mobile number',
      );
    }

    const user = await this.userModel
      .findById(actor.userId)
      .select('+passwordHash');
    if (!user || user.userType !== UserType.CRM_STAFF) {
      throw new NotFoundException('Super Admin account not found');
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive or suspended');
    }

    if (!(await verifyCompatPasswordHash(dto.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const newMobile = normalizeIndianMobile(dto.newMobile);
    if (!newMobile) {
      throw new BadRequestException('Invalid mobile number');
    }

    const existing = await this.userModel.exists({
      mobile: newMobile,
      _id: { $ne: user._id },
    });
    if (existing) {
      throw new ConflictException('Mobile number is already registered');
    }

    user.mobile = newMobile;
    try {
      await user.save();
    } catch (error: unknown) {
      if ((error as { code?: number })?.code === 11000) {
        throw new ConflictException('Mobile number is already registered');
      }
      throw error;
    }

    await this.auditLogsService.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUPER_ADMIN_MOBILE_UPDATED',
      entityType: 'User',
      entityId: user._id.toString(),
      beforeState: { mobile: '[REDACTED]' },
      afterState: { mobile: '[REDACTED]' },
    });

    return { updated: true, mobile: newMobile };
  }

  async requestPasswordReset(mobileInput: string) {
    const mobile = normalizeIndianMobile(mobileInput);
    if (!mobile) {
      return { accepted: true };
    }
    const user = await this.userModel.findOne({ mobile });
    if (!user) {
      return { accepted: true };
    }
    const rawToken = crypto.randomInt(100000, 999999).toString();
    user.resetTokenHash = this.encryptionService.hashToken(rawToken);
    user.resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    await this.auditLogsService.log({
      actorUserId: user._id.toString(),
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: user._id.toString(),
    });

    return {
      accepted: true,
      ...(getAppConfig().nodeEnv === 'test' ? { devResetOtp: rawToken } : {}),
    };
  }

  async confirmPasswordReset(dto: {
    mobile: string;
    token: string;
    newPassword: string;
  }) {
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) throw new BadRequestException('Invalid mobile number');

    const user = await this.userModel
      .findOne({ mobile })
      .select('+resetTokenHash +resetTokenExpiresAt +refreshTokenHashes');
    if (
      !user ||
      !user.resetTokenHash ||
      !user.resetTokenExpiresAt ||
      user.resetTokenExpiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    if (this.encryptionService.hashToken(dto.token) !== user.resetTokenHash) {
      throw new BadRequestException('Invalid reset token');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 12);
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    user.refreshTokenHashes = [];
    await user.save();

    return { reset: true };
  }
}

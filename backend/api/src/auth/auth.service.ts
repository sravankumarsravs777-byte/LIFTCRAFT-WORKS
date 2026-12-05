import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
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
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { Model } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EncryptionService } from '../common/crypto/encryption.service';
import { getAppConfig } from '../config/env.config';
import { CounterService } from '../database/counter.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';
import { Role, RoleDocument } from '../users/schemas/role.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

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
  ) {}

  private async issueTokens(user: UserDocument, deviceId = 'default') {
    const cfg = getAppConfig();
    const payload = { sub: user._id.toString(), userType: user.userType };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: cfg.jwtAccessSecret,
      expiresIn: cfg.jwtAccessExpiresIn,
    });
    const refreshToken = await this.jwtService.signAsync(
      { ...payload, jti: crypto.randomUUID() },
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

  async crmLogin(dto: { identifier: string; password: string }) {
    const normalizedMobile = normalizeIndianMobile(dto.identifier);
    const emailCandidate = dto.identifier.trim().toLowerCase();

    const user = await this.userModel
      .findOne({
        $or: [
          ...(normalizedMobile ? [{ mobile: normalizedMobile }] : []),
          { email: emailCandidate },
        ],
      })
      .select('+passwordHash +refreshTokenHashes')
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

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.issueTokens(user, 'crm-web');
    const roleDoc = user.roleId as unknown as RoleDocument;

    await this.auditLogsService.log({
      actorUserId: user._id.toString(),
      actorRole: roleDoc?.name,
      action: 'CRM_LOGIN',
      entityType: 'User',
      entityId: user._id.toString(),
    });

    return {
      ...tokens,
      user: {
        id: user._id,
        fullName: user.fullName,
        mobile: user.mobile,
        email: user.email,
        role: roleDoc?.name,
        department: user.department,
        permissions: Array.from(
          new Set([
            ...(roleDoc?.permissionKeys || []),
            ...(user.extraPermissions || []),
          ]),
        ),
      },
    };
  }

  async registerTechnician(dto: {
    firstName: string;
    lastName: string;
    mobile: string;
    email?: string;
    password: string;
    specializations?: BusinessDivision[];
    consentAccepted: boolean;
  }) {
    if (!dto.consentAccepted) {
      throw new BadRequestException(
        'Informed privacy consent must be accepted to register',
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
    password: string;
    deviceId?: string;
  }) {
    const mobile = normalizeIndianMobile(dto.mobile);
    if (!mobile) {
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

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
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

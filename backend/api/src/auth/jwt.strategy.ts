import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';
import { UserStatus, UserType } from '@lcw/shared';
import { Model } from 'mongoose';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthenticatedUser } from '../common/decorators/auth.decorators';
import { getAppConfig } from '../config/env.config';
import {
  Technician,
  TechnicianDocument,
} from '../technicians/technician.schema';
import { RoleDocument } from '../users/schemas/role.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Technician.name)
    private readonly technicianModel: Model<TechnicianDocument>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getAppConfig().jwtAccessSecret,
    });
  }

  async validate(payload: {
    sub: string;
    type?: string;
  }): Promise<AuthenticatedUser> {
    if (payload.type === 'refresh') {
      throw new UnauthorizedException('Invalid access token');
    }
    const user = await this.userModel
      .findById(payload.sub)
      .populate('roleId')
      .lean();
    if (!user) {
      throw new UnauthorizedException('Account not found');
    }
    if (
      user.status === UserStatus.INACTIVE ||
      user.status === UserStatus.SUSPENDED
    ) {
      throw new UnauthorizedException('Account is inactive or suspended');
    }

    const roleDoc = user.roleId as unknown as RoleDocument;
    const permissions = Array.from(
      new Set([
        ...(roleDoc?.permissionKeys || []),
        ...(user.extraPermissions || []),
      ]),
    );

    const authUser: AuthenticatedUser = {
      userId: user._id.toString(),
      role: roleDoc?.name || 'EMPLOYEE',
      userType: user.userType,
      permissions,
      fullName: user.fullName,
      mobile: user.mobile,
      department: user.department,
      allowedDepartments: Array.isArray(
        (user as { allowedDepartments?: string[] }).allowedDepartments,
      )
        ? (user as { allowedDepartments?: string[] }).allowedDepartments
        : [],
    };

    if (user.userType === UserType.TECHNICIAN) {
      const tech = await this.technicianModel
        .findOne({ userId: user._id })
        .lean();
      if (tech) {
        authUser.technicianId = tech._id.toString();
        authUser.technicianCode = tech.technicianCode;
        authUser.verificationStatus = tech.verificationStatus;
        authUser.isTechnicianActive = tech.isActive;
      }
    }

    return authUser;
  }
}

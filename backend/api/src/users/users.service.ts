import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  normalizeIndianMobile,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import * as bcrypt from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { Permission, PermissionDocument } from './schemas/permission.schema';
import { Role, RoleDocument } from './schemas/role.schema';
import { User, UserDocument } from './schemas/user.schema';

export const DEFAULT_PERMISSIONS: Array<{
  key: string;
  module: string;
  description: string;
}> = [
  { key: 'dashboard.read', module: 'Dashboard', description: 'View CRM dashboard metrics' },
  { key: 'enquiries.read', module: 'Enquiries', description: 'View enquiries' },
  { key: 'enquiries.write', module: 'Enquiries', description: 'Create/update enquiries and follow-ups' },
  { key: 'customers.read', module: 'Customers', description: 'View customers' },
  { key: 'customers.write', module: 'Customers', description: 'Create/update customers' },
  { key: 'projects.read', module: 'Projects', description: 'View projects' },
  { key: 'projects.write', module: 'Projects', description: 'Create/update projects & docs' },
  { key: 'sites.read', module: 'Sites', description: 'View sites & maps' },
  { key: 'sites.write', module: 'Sites', description: 'Create/update sites' },
  { key: 'jobs.read', module: 'Jobs', description: 'View jobs & assignments' },
  { key: 'jobs.write', module: 'Jobs', description: 'Create/update jobs' },
  { key: 'jobs.assign', module: 'Jobs', description: 'Assign & reassign technicians' },
  { key: 'technicians.read', module: 'Technicians', description: 'View technician list & history' },
  { key: 'technicians.verify', module: 'Technicians', description: 'View KYC docs & verify/reject technicians' },
  { key: 'materials.read', module: 'Materials', description: 'View materials & requests' },
  { key: 'materials.approve', module: 'Materials', description: 'Approve, reject & dispatch materials' },
  { key: 'reports.read', module: 'Reports', description: 'View operational reports' },
  { key: 'employees.read', module: 'Employees', description: 'View employees & roles' },
  { key: 'employees.write', module: 'Employees', description: 'Manage employees & permissions' },
  { key: 'audit.read', module: 'Audit Logs', description: 'View audit logs' },
];

const ROLE_DEFAULTS: Record<string, { description: string; permissions: string[] }> = {
  [UserRole.SUPER_ADMIN]: {
    description: 'Full unrestricted platform administrator',
    permissions: ['*'],
  },
  [UserRole.ADMIN]: {
    description: 'Operations administrator',
    permissions: DEFAULT_PERMISSIONS.filter((p) => p.key !== 'employees.write').map(
      (p) => p.key,
    ),
  },
  [UserRole.EMPLOYEE]: {
    description: 'Standard CRM employee with configurable department permissions',
    permissions: [
      'dashboard.read',
      'enquiries.read',
      'enquiries.write',
      'customers.read',
      'projects.read',
      'sites.read',
      'jobs.read',
      'materials.read',
      'reports.read',
    ],
  },
  [UserRole.TECHNICIAN]: {
    description: 'Field technician mobile app user',
    permissions: ['mobile.self'],
  },
};

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async onModuleInit() {
    await this.seedDefaults();
  }

  async seedDefaults() {
    for (const perm of DEFAULT_PERMISSIONS) {
      await this.permissionModel.updateOne(
        { key: perm.key },
        { $setOnInsert: perm },
        { upsert: true },
      );
    }
    for (const [name, def] of Object.entries(ROLE_DEFAULTS)) {
      await this.roleModel.updateOne(
        { name },
        {
          $setOnInsert: {
            name,
            description: def.description,
            permissionKeys: def.permissions,
            isSystem: true,
          },
        },
        { upsert: true },
      );
    }

    // Optional initial Super Admin bootstrap ONLY when explicitly configured via env
    const bootstrapMobile = process.env.INITIAL_SUPER_ADMIN_MOBILE?.trim();
    const bootstrapPassword = process.env.INITIAL_SUPER_ADMIN_PASSWORD?.trim();
    if (Boolean(bootstrapMobile) !== Boolean(bootstrapPassword)) {
      throw new Error(
        'INITIAL_SUPER_ADMIN_MOBILE and INITIAL_SUPER_ADMIN_PASSWORD must both be configured together',
      );
    }
    if (bootstrapMobile && bootstrapPassword) {
      const normalized = normalizeIndianMobile(bootstrapMobile);
      if (!normalized) {
        throw new Error('Invalid INITIAL_SUPER_ADMIN_MOBILE format');
      }
      if (bootstrapPassword.length < 8) {
        throw new Error(
          'INITIAL_SUPER_ADMIN_PASSWORD must be at least 8 characters',
        );
      }

      const superRole = await this.roleModel.findOne({
        name: UserRole.SUPER_ADMIN,
      });
      if (!superRole) {
        return;
      }

      const emailNormalized = process.env.INITIAL_SUPER_ADMIN_EMAIL?.trim()
        ? process.env.INITIAL_SUPER_ADMIN_EMAIL.trim().toLowerCase()
        : undefined;

      const existingSuperAdmin = await this.userModel.exists({
        roleId: superRole._id,
      });
      const existingByIdentity = await this.userModel.exists({
        $or: [
          { mobile: normalized },
          ...(emailNormalized ? [{ email: emailNormalized }] : []),
        ],
      });

      if (!existingSuperAdmin && !existingByIdentity) {
        const passwordHash = await bcrypt.hash(bootstrapPassword, 12);
        try {
          const created = await this.userModel.create({
            fullName:
              process.env.INITIAL_SUPER_ADMIN_NAME?.trim() || 'Super Admin',
            mobile: normalized,
            email: emailNormalized,
            passwordHash,
            userType: UserType.CRM_STAFF,
            roleId: superRole._id,
            department: 'Executive',
            status: UserStatus.ACTIVE,
          });
          await this.auditLogsService.log({
            actorUserId: created._id.toString(),
            actorRole: UserRole.SUPER_ADMIN,
            action: 'INITIAL_SUPER_ADMIN_BOOTSTRAPPED',
            entityType: 'User',
            entityId: created._id.toString(),
            afterState: {
              role: UserRole.SUPER_ADMIN,
              department: 'Executive',
            },
          });
        } catch (err: unknown) {
          // Idempotent against concurrent initialization races on unique indexes
          if ((err as { code?: number })?.code !== 11000) {
            throw err;
          }
        }
      }
    }
  }

  async findRoleByName(name: string) {
    return this.roleModel.findOne({ name });
  }

  async listRoles() {
    return this.roleModel.find().sort({ name: 1 }).lean();
  }

  async listPermissions() {
    return this.permissionModel.find().sort({ key: 1 }).lean();
  }

  async listEmployees(query: { page?: number; limit?: number; search?: string }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: Record<string, unknown> = { userType: UserType.CRM_STAFF };
    if (query.search) {
      filter.$or = [
        { fullName: { $regex: query.search, $options: 'i' } },
        { mobile: { $regex: query.search, $options: 'i' } },
        { email: { $regex: query.search, $options: 'i' } },
        { department: { $regex: query.search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.userModel
        .find(filter)
        .populate('roleId', 'name permissionKeys')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.userModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async createEmployee(
    dto: {
      fullName: string;
      mobile: string;
      email?: string;
      password: string;
      roleName: UserRole.SUPER_ADMIN | UserRole.ADMIN | UserRole.EMPLOYEE;
      department: string;
      extraPermissions?: string[];
    },
    actorId: string,
    actorRole: string,
  ) {
    const normalizedMobile = normalizeIndianMobile(dto.mobile);
    if (!normalizedMobile) {
      throw new BadRequestException('Invalid mobile number');
    }

    const role = await this.roleModel.findOne({ name: dto.roleName });
    if (!role) {
      throw new BadRequestException('Invalid role');
    }

    const existing = await this.userModel.findOne({
      $or: [
        { mobile: normalizedMobile },
        ...(dto.email ? [{ email: dto.email.toLowerCase().trim() }] : []),
      ],
    });
    if (existing) {
      throw new ConflictException('Mobile or email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const created = await this.userModel.create({
      fullName: dto.fullName.trim(),
      mobile: normalizedMobile,
      email: dto.email ? dto.email.toLowerCase().trim() : undefined,
      passwordHash,
      userType: UserType.CRM_STAFF,
      roleId: role._id,
      department: dto.department.trim(),
      extraPermissions: dto.extraPermissions || [],
      status: UserStatus.ACTIVE,
    });

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'EMPLOYEE_CREATED',
      entityType: 'User',
      entityId: created._id.toString(),
      afterState: {
        fullName: created.fullName,
        mobile: created.mobile,
        role: dto.roleName,
        department: created.department,
      },
    });

    return this.userModel
      .findById(created._id)
      .populate('roleId', 'name permissionKeys')
      .lean();
  }

  async updateEmployeePermissions(
    id: string,
    dto: {
      roleName?: UserRole.SUPER_ADMIN | UserRole.ADMIN | UserRole.EMPLOYEE;
      department?: string;
      status?: UserStatus;
      extraPermissions?: string[];
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Employee not found');
    }
    const user = await this.userModel.findById(id);
    if (!user || user.userType !== UserType.CRM_STAFF) {
      throw new NotFoundException('Employee not found');
    }

    const beforeState = {
      roleId: user.roleId.toString(),
      department: user.department,
      status: user.status,
      extraPermissions: user.extraPermissions,
    };

    if (dto.roleName) {
      const role = await this.roleModel.findOne({ name: dto.roleName });
      if (!role) throw new BadRequestException('Invalid role');
      user.roleId = role._id;
    }
    if (dto.department !== undefined) user.department = dto.department;
    if (dto.status !== undefined) user.status = dto.status;
    if (dto.extraPermissions !== undefined) {
      user.extraPermissions = dto.extraPermissions;
    }

    await user.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'User',
      entityId: user._id.toString(),
      beforeState,
      afterState: {
        roleId: user.roleId.toString(),
        department: user.department,
        status: user.status,
        extraPermissions: user.extraPermissions,
      },
    });

    return this.userModel
      .findById(user._id)
      .populate('roleId', 'name permissionKeys')
      .lean();
  }
}

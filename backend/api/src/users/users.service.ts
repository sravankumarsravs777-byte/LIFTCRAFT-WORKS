import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  AttendanceStatus,
  LCW_ID_PREFIXES,
  LeaveStatus,
  normalizeIndianMobile,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import * as bcrypt from 'bcryptjs';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { getInitialSuperAdminBootstrap } from '../config/env.config';
import { CounterService } from '../database/counter.service';
import {
  AttendanceDocument,
  AttendanceRecord,
} from './schemas/attendance.schema';
import {
  LeaveRequest,
  LeaveRequestDocument,
} from './schemas/leave-request.schema';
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
  { key: 'quotations.read', module: 'Quotations', description: 'View quotations & PDF exports' },
  { key: 'quotations.write', module: 'Quotations', description: 'Create, edit & send quotations' },
  { key: 'quotations.approve', module: 'Quotations', description: 'Approve or reject quotations' },
  { key: 'finance.read', module: 'Finance', description: 'View invoices, payments, expenses & GST reports' },
  { key: 'finance.write', module: 'Finance', description: 'Issue invoices, record payments & expenses' },
  { key: 'customers.read', module: 'Customers', description: 'View customers' },
  { key: 'customers.write', module: 'Customers', description: 'Create/update customers' },
  { key: 'projects.read', module: 'Projects', description: 'View projects' },
  { key: 'projects.write', module: 'Projects', description: 'Create/update projects & docs' },
  { key: 'agreements.read', module: 'Agreements', description: 'View agreements & generated PDFs' },
  { key: 'agreements.write', module: 'Agreements', description: 'Create, edit & manage agreements' },
  { key: 'agreements.approve', module: 'Agreements', description: 'Approve agreements for issue & signature' },
  { key: 'agreements.templates.manage', module: 'Agreements', description: 'Manage global agreement templates & defaults' },
  { key: 'sites.read', module: 'Sites', description: 'View sites & maps' },
  { key: 'sites.write', module: 'Sites', description: 'Create/update sites' },
  { key: 'jobs.read', module: 'Jobs', description: 'View jobs & assignments' },
  { key: 'jobs.write', module: 'Jobs', description: 'Create/update jobs' },
  { key: 'jobs.assign', module: 'Jobs', description: 'Assign & reassign technicians' },
  { key: 'technicians.read', module: 'Technicians', description: 'View technician list & history' },
  { key: 'technicians.write', module: 'Technicians', description: 'Create & edit technician profiles' },
  { key: 'technicians.verify', module: 'Technicians', description: 'View KYC docs & verify/reject technicians' },
  { key: 'materials.read', module: 'Materials', description: 'View materials & requests' },
  { key: 'materials.write', module: 'Materials', description: 'Manage materials catalog, returns & stock adjustments' },
  { key: 'materials.approve', module: 'Materials', description: 'Approve, reject & dispatch materials' },
  { key: 'surveys.read', module: 'Site Surveys', description: 'View site survey reports' },
  { key: 'surveys.write', module: 'Site Surveys', description: 'Create, complete & convert site surveys' },
  { key: 'workorders.read', module: 'Work Orders', description: 'View project work orders' },
  { key: 'workorders.write', module: 'Work Orders', description: 'Issue & manage project work orders' },
  { key: 'procurement.read', module: 'Procurement', description: 'View suppliers, POs, MRNs & stock transfers' },
  { key: 'procurement.write', module: 'Procurement', description: 'Create suppliers, purchase orders, MRNs & stock transfers' },
  { key: 'procurement.approve', module: 'Procurement', description: 'Approve purchase orders & supplier payments' },
  { key: 'technician_payments.read', module: 'Technician Payments', description: 'View technician payout ledgers & slips' },
  { key: 'technician_payments.write', module: 'Technician Payments', description: 'Record technician work payouts, advances & claims' },
  { key: 'technician_payments.approve', module: 'Technician Payments', description: 'Approve technician payments & expense vouchers' },
  { key: 'templates.manage', module: 'Document Studio', description: 'Configure Document Studio templates, headings & fields' },
  { key: 'departments.read', module: 'Workspaces', description: 'Access assigned department workspaces' },
  { key: 'reports.read', module: 'Reports', description: 'View operational reports' },
  { key: 'employees.read', module: 'Employees', description: 'View employees & roles' },
  { key: 'employees.write', module: 'Employees', description: 'Manage employees & permissions' },
  { key: 'audit.read', module: 'Audit Logs', description: 'View audit logs' },
  {
    key: 'settings.payment.manage',
    module: 'Settings',
    description: 'Configure Payment Settings, UPI QR, Bank Details & PDF Signatures',
  },
  { key: 'cms.read', module: 'Website CMS', description: 'View website pages, navigation & CMS content' },
  { key: 'cms.write', module: 'Website CMS', description: 'Create & edit website pages, hero & services' },
  { key: 'cms.publish', module: 'Website CMS', description: 'Publish, unpublish & schedule website pages' },
  { key: 'media.read', module: 'Media Library', description: 'Browse & search centralized media library' },
  { key: 'media.write', module: 'Media Library', description: 'Upload & update images, videos & media metadata' },
  { key: 'media.delete', module: 'Media Library', description: 'Delete unreferenced media assets' },
  { key: 'portfolio.read', module: 'Portfolio', description: 'View portfolio projects' },
  { key: 'portfolio.write', module: 'Portfolio', description: 'Create, edit & publish portfolio projects' },
  { key: 'testimonials.read', module: 'Testimonials', description: 'View customer testimonials & videos' },
  { key: 'testimonials.write', module: 'Testimonials', description: 'Create & edit customer testimonials' },
  { key: 'testimonials.approve', module: 'Testimonials', description: 'Approve & publish customer testimonials' },
  { key: 'blog.read', module: 'Blog CMS', description: 'View blog posts & categories' },
  { key: 'blog.write', module: 'Blog CMS', description: 'Create & edit blog posts' },
  { key: 'blog.publish', module: 'Blog CMS', description: 'Publish, unpublish & schedule blog posts' },
  { key: 'seo.read', module: 'SEO Manager', description: 'View SEO metadata & sitemap settings' },
  { key: 'seo.write', module: 'SEO Manager', description: 'Edit SEO metadata, canonical URLs & indexation' },
];

const ROLE_DEFAULTS: Record<string, { description: string; permissions: string[] }> = {
  [UserRole.SUPER_ADMIN]: {
    description: 'Full unrestricted platform administrator',
    permissions: ['*'],
  },
  [UserRole.ADMIN]: {
    description: 'Operations administrator',
    permissions: DEFAULT_PERMISSIONS.filter(
      (p) => p.key !== 'employees.write' && p.key !== 'settings.payment.manage',
    ).map((p) => p.key),
  },
  [UserRole.MANAGER]: {
    description:
      'Department manager with operational management and technician assignment access',
    permissions: [
      'dashboard.read',
      'enquiries.read',
      'enquiries.write',
      'quotations.read',
      'quotations.write',
      'quotations.approve',
      'finance.read',
      'customers.read',
      'customers.write',
      'projects.read',
      'projects.write',
      'agreements.read',
      'agreements.write',
      'agreements.approve',
      'sites.read',
      'sites.write',
      'jobs.read',
      'jobs.write',
      'jobs.assign',
      'technicians.read',
      'technicians.write',
      'surveys.read',
      'surveys.write',
      'workorders.read',
      'workorders.write',
      'materials.read',
      'materials.write',
      'materials.approve',
      'procurement.read',
      'technician_payments.read',
      'technician_payments.write',
      'reports.read',
      'employees.read',
      'departments.read',
    ],
  },
  [UserRole.WEBSITE_MANAGER]: {
    description: 'Website CMS, navigation, services, portfolio, and publishing manager',
    permissions: [
      'dashboard.read',
      'cms.read',
      'cms.write',
      'cms.publish',
      'media.read',
      'media.write',
      'media.delete',
      'portfolio.read',
      'portfolio.write',
      'testimonials.read',
      'testimonials.write',
      'testimonials.approve',
      'blog.read',
      'blog.write',
      'blog.publish',
      'seo.read',
      'seo.write',
      'enquiries.read',
    ],
  },
  [UserRole.CONTENT_EDITOR]: {
    description: 'Blog posts, media library, and testimonial content editor',
    permissions: [
      'dashboard.read',
      'cms.read',
      'media.read',
      'media.write',
      'testimonials.read',
      'testimonials.write',
      'blog.read',
      'blog.write',
      'portfolio.read',
    ],
  },
  [UserRole.MARKETING_MANAGER]: {
    description: 'SEO, testimonials approval, portfolio, blog publishing, and leads analytics',
    permissions: [
      'dashboard.read',
      'enquiries.read',
      'reports.read',
      'portfolio.read',
      'portfolio.write',
      'testimonials.read',
      'testimonials.write',
      'testimonials.approve',
      'blog.read',
      'blog.write',
      'blog.publish',
      'seo.read',
      'seo.write',
      'media.read',
      'media.write',
    ],
  },
  [UserRole.PROJECT_MANAGER]: {
    description: 'Portfolio, projects, sites, and field job execution manager',
    permissions: [
      'dashboard.read',
      'projects.read',
      'projects.write',
      'agreements.read',
      'agreements.write',
      'agreements.approve',
      'sites.read',
      'sites.write',
      'jobs.read',
      'jobs.write',
      'jobs.assign',
      'portfolio.read',
      'portfolio.write',
      'media.read',
      'media.write',
    ],
  },
  [UserRole.EMPLOYEE]: {
    description: 'Standard CRM employee with configurable department permissions',
    permissions: [
      'dashboard.read',
      'enquiries.read',
      'enquiries.write',
      'quotations.read',
      'quotations.write',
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
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    @InjectModel(AttendanceRecord.name)
    private readonly attendanceModel: Model<AttendanceDocument>,
    @InjectModel(LeaveRequest.name)
    private readonly leaveModel: Model<LeaveRequestDocument>,
    private readonly counterService: CounterService,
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
      if (name !== UserRole.SUPER_ADMIN && name !== UserRole.TECHNICIAN) {
        const upgradeKeys = def.permissions.filter(
          (k) => k.startsWith('quotations.') || k.startsWith('finance.'),
        );
        if (upgradeKeys.length > 0) {
          await this.roleModel.updateOne(
            { name, isSystem: true, permissionKeys: { $nin: ['quotations.read'] } },
            { $addToSet: { permissionKeys: { $each: upgradeKeys } } },
          );
        }
      }
    }

    const bootstrap = getInitialSuperAdminBootstrap(process.env);
    if (!bootstrap) {
      this.logger.log(
        'Initial Super Admin bootstrap is not configured; no account was created.',
      );
      return;
    }

    const superRole = await this.roleModel.findOne({
      name: UserRole.SUPER_ADMIN,
    });
    if (!superRole) {
      throw new Error('Super Admin role missing during initial bootstrap');
    }

    const existingSuperAdmin = await this.userModel.exists({
      roleId: superRole._id,
    });
    const existingByIdentity = await this.userModel.exists({
      $or: [{ mobile: bootstrap.mobile }, { email: bootstrap.email }],
    });

    if (existingSuperAdmin) {
      this.logger.warn(
        'Initial Super Admin bootstrap skipped because a Super Admin already exists; no user records were changed.',
      );
      return;
    }
    if (existingByIdentity) {
      this.logger.warn(
        'Initial Super Admin bootstrap skipped because the configured identity already exists; no user records were changed.',
      );
      return;
    }

    const passwordHash = await bcrypt.hash(bootstrap.password, 12);
    try {
      const created = await this.userModel.create({
        fullName: bootstrap.name,
        mobile: bootstrap.mobile,
        email: bootstrap.email,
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
      this.logger.log('Initial Super Admin bootstrap created one account.');
    } catch (err: unknown) {
      // Idempotent against concurrent initialization races on unique indexes
      if ((err as { code?: number })?.code === 11000) {
        this.logger.warn(
          'Initial Super Admin bootstrap skipped after a conflicting account was created concurrently.',
        );
      } else {
        throw err;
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
      roleName: Exclude<UserRole, UserRole.TECHNICIAN>;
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

    const employeeCode = await this.counterService.nextCode(
      'EMP',
      LCW_ID_PREFIXES.EMPLOYEE,
    );
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const created = await this.userModel.create({
      fullName: dto.fullName.trim(),
      employeeCode,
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
      roleName?: Exclude<UserRole, UserRole.TECHNICIAN>;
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

  async markAttendance(
    dto: {
      userId: string;
      date: string;
      status: AttendanceStatus;
      checkInNote?: string;
    },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(dto.userId)) {
      throw new NotFoundException('Employee not found');
    }
    const staff = await this.userModel
      .findOne({ _id: dto.userId, userType: UserType.CRM_STAFF })
      .lean();
    if (!staff) throw new NotFoundException('Employee not found');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.date)) {
      throw new BadRequestException('Date must follow YYYY-MM-DD format');
    }

    const record = await this.attendanceModel
      .findOneAndUpdate(
        { userId: new Types.ObjectId(dto.userId), date: dto.date },
        {
          $set: {
            status: dto.status,
            checkInNote: dto.checkInNote?.trim(),
            markedBy: new Types.ObjectId(actorId),
          },
        },
        { upsert: true, new: true },
      )
      .populate('userId', 'fullName employeeCode department')
      .lean();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'ATTENDANCE_MARKED',
      entityType: 'AttendanceRecord',
      entityId: String(record._id),
      afterState: { userId: dto.userId, date: dto.date, status: dto.status },
    });

    return record;
  }

  async listAttendance(query: { date?: string; userId?: string }) {
    const filter: FilterQuery<AttendanceDocument> = {};
    if (query.date) filter.date = query.date;
    if (query.userId && Types.ObjectId.isValid(query.userId)) {
      filter.userId = new Types.ObjectId(query.userId);
    }
    return this.attendanceModel
      .find(filter)
      .populate('userId', 'fullName employeeCode department')
      .sort({ date: -1, createdAt: -1 })
      .limit(100)
      .lean();
  }

  async requestLeave(
    dto: { startDate: string; endDate: string; reason: string },
    actorId: string,
  ) {
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end < start) {
      throw new BadRequestException('Leave endDate cannot precede startDate');
    }

    return this.leaveModel.create({
      userId: new Types.ObjectId(actorId),
      startDate: start,
      endDate: end,
      reason: dto.reason.trim(),
      status: LeaveStatus.PENDING,
    });
  }

  async listLeaves(status?: LeaveStatus) {
    const filter: FilterQuery<LeaveRequestDocument> = {};
    if (status) filter.status = status;
    return this.leaveModel
      .find(filter)
      .populate('userId', 'fullName employeeCode department')
      .populate('reviewedBy', 'fullName')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }

  async decideLeave(
    id: string,
    dto: { status: LeaveStatus.APPROVED | LeaveStatus.REJECTED; reviewNote?: string },
    actorId: string,
    actorRole: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Leave request not found');
    }
    const leave = await this.leaveModel.findById(id);
    if (!leave) throw new NotFoundException('Leave request not found');

    leave.status = dto.status;
    leave.reviewedBy = new Types.ObjectId(actorId);
    leave.reviewedAt = new Date();
    if (dto.reviewNote !== undefined) leave.reviewNote = dto.reviewNote.trim();
    await leave.save();

    await this.auditLogsService.log({
      actorUserId: actorId,
      actorRole,
      action: 'LEAVE_DECISION_RECORDED',
      entityType: 'LeaveRequest',
      entityId: leave._id.toString(),
      afterState: { status: dto.status },
    });

    return this.leaveModel
      .findById(leave._id)
      .populate('userId', 'fullName employeeCode department')
      .populate('reviewedBy', 'fullName')
      .lean();
  }
}

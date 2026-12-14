import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { NotificationType, UserRole, UserStatus, UserType } from '@lcw/shared';
import { Model, Types } from 'mongoose';
import {
  buildSearchRegex,
  formatNestPaginated,
  resolveNestPagination,
} from '../common/pagination.helper';
import { Role, RoleDocument } from '../users/schemas/role.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { Notification, NotificationDocument } from './notification.schema';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
  ) {}

  async notifyUser(input: {
    recipientUserId: string;
    type: NotificationType;
    title: string;
    message: string;
    entityType?: string;
    entityId?: string;
  }) {
    return this.notificationModel.create({
      recipientUserId: new Types.ObjectId(input.recipientUserId),
      type: input.type,
      title: input.title,
      message: input.message,
      entityType: input.entityType,
      entityId: input.entityId,
    });
  }

  async notifyCrmAdmins(input: {
    type: NotificationType;
    title: string;
    message: string;
    entityType?: string;
    entityId?: string;
  }) {
    const roles = await this.roleModel
      .find({ name: { $in: [UserRole.SUPER_ADMIN, UserRole.ADMIN] } })
      .select('_id')
      .lean();
    const roleIds = roles.map((r) => r._id);
    if (roleIds.length === 0) return [];

    const admins = await this.userModel
      .find({
        userType: UserType.CRM_STAFF,
        roleId: { $in: roleIds },
        status: UserStatus.ACTIVE,
      })
      .select('_id')
      .lean();

    if (admins.length === 0) return [];
    return this.notificationModel.insertMany(
      admins.map((admin) => ({
        recipientUserId: admin._id,
        type: input.type,
        title: input.title,
        message: input.message,
        entityType: input.entityType,
        entityId: input.entityId,
      })),
    );
  }

  async listForUser(
    userId: string,
    pageOrQuery:
      | number
      | string
      | {
          page?: number | string;
          limit?: number | string;
          search?: string;
          sortBy?: string;
          sortOrder?: string;
          isRead?: string | boolean;
        } = 1,
    limitArg?: number | string,
  ) {
    const queryObj: Record<string, unknown> =
      typeof pageOrQuery === 'object' && pageOrQuery !== null
        ? { ...pageOrQuery }
        : { page: pageOrQuery, limit: limitArg };

    const pagination = resolveNestPagination(queryObj, {
      defaultLimit: 10,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
      allowedSortFields: ['createdAt', 'isRead', 'title', 'type'],
    });

    const baseFilter = { recipientUserId: new Types.ObjectId(userId) };
    const filter: Record<string, unknown> = { ...baseFilter };

    if (queryObj.isRead === 'true' || queryObj.isRead === true) {
      filter.isRead = true;
    } else if (queryObj.isRead === 'false' || queryObj.isRead === false) {
      filter.isRead = false;
    }

    const rx = buildSearchRegex(pagination.search);
    if (rx) {
      filter.$or = [{ title: rx }, { message: rx }, { type: rx }];
    }

    const [items, total, unreadCount] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort(pagination.sort)
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      this.notificationModel.countDocuments(filter),
      this.notificationModel.countDocuments({ ...baseFilter, isRead: false }),
    ]);

    return {
      ...formatNestPaginated(items, total, pagination.page, pagination.limit),
      unreadCount,
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    if (!Types.ObjectId.isValid(notificationId)) {
      throw new NotFoundException('Notification not found');
    }
    const updated = await this.notificationModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(notificationId),
        recipientUserId: new Types.ObjectId(userId),
      },
      { $set: { isRead: true } },
      { new: true },
    );
    if (!updated) throw new NotFoundException('Notification not found');
    return updated;
  }
}

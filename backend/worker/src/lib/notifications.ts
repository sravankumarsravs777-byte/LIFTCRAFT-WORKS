import { NotificationType, UserRole, UserStatus, UserType } from '@lcw/shared';
import { COLLECTIONS, toObjectId, WorkerDb } from './db';

export async function notifyUser(
  db: WorkerDb,
  input: {
    recipientUserId: unknown;
    type: NotificationType | string;
    title: string;
    message: string;
    entityType?: string;
    entityId?: string;
  },
): Promise<void> {
  const oid =
    typeof input.recipientUserId === 'string'
      ? toObjectId(input.recipientUserId)
      : input.recipientUserId;
  if (!oid) return;
  const now = new Date();
  await db.insertOne(COLLECTIONS.NOTIFICATIONS, {
    recipientUserId: oid,
    type: input.type,
    title: input.title,
    message: input.message,
    entityType: input.entityType,
    entityId: input.entityId,
    isRead: false,
    createdAt: now,
    updatedAt: now,
  });
}

export async function notifyCrmAdmins(
  db: WorkerDb,
  input: {
    type: NotificationType | string;
    title: string;
    message: string;
    entityType?: string;
    entityId?: string;
  },
): Promise<void> {
  const adminRoles = await db.find<{ _id: unknown }>(COLLECTIONS.ROLES, {
    name: { $in: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  });
  const roleIds = adminRoles.map((r) => r._id);
  if (roleIds.length === 0) return;

  const admins = await db.find<{ _id: unknown }>(COLLECTIONS.USERS, {
    userType: UserType.CRM_STAFF,
    roleId: { $in: roleIds },
    status: UserStatus.ACTIVE,
  });
  if (admins.length === 0) return;

  const now = new Date();
  await Promise.all(
    admins.map((admin) =>
      db.insertOne(COLLECTIONS.NOTIFICATIONS, {
        recipientUserId: admin._id,
        type: input.type,
        title: input.title,
        message: input.message,
        entityType: input.entityType,
        entityId: input.entityId,
        isRead: false,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  );
}

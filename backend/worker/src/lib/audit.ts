import { COLLECTIONS, toObjectId, WorkerDb } from './db';

export async function recordAuditLog(
  db: WorkerDb,
  entry: {
    actorUserId?: string;
    actorRole?: string;
    action: string;
    entityType: string;
    entityId?: string;
    afterState?: Record<string, unknown>;
    beforeState?: Record<string, unknown>;
  },
): Promise<void> {
  const actorOid = entry.actorUserId ? toObjectId(entry.actorUserId) : null;
  await db.insertOne(COLLECTIONS.AUDIT_LOGS, {
    ...(actorOid ? { actorUserId: actorOid } : {}),
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    beforeState: entry.beforeState,
    afterState: entry.afterState,
    createdAt: new Date(),
  });
}

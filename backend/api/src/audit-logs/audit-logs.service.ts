import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import { AuditLog, AuditLogDocument } from './audit-log.schema';

export interface CreateAuditLogInput {
  actorUserId?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'refreshToken',
  'refreshTokenHashes',
  'encryptedMetadata',
  'aadhaarNumber',
]);

function sanitizeState(
  state?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!state) return undefined;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(state)) {
    copy[k] = SENSITIVE_KEYS.has(k) ? '[REDACTED]' : v;
  }
  return copy;
}

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditModel: Model<AuditLogDocument>,
  ) {}

  async log(input: CreateAuditLogInput, session?: ClientSession) {
    const doc = new this.auditModel({
      actorUserId: input.actorUserId
        ? new Types.ObjectId(input.actorUserId)
        : undefined,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeState: sanitizeState(input.beforeState),
      afterState: sanitizeState(input.afterState),
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
    return doc.save({ session });
  }

  async findAll(query: {
    page?: number;
    limit?: number;
    action?: string;
    entityType?: string;
    entityId?: string;
    actorUserId?: string;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: FilterQuery<AuditLogDocument> = {};
    if (query.action) filter.action = query.action;
    if (query.entityType) filter.entityType = query.entityType;
    if (query.entityId) filter.entityId = query.entityId;
    if (query.actorUserId && Types.ObjectId.isValid(query.actorUserId)) {
      filter.actorUserId = new Types.ObjectId(query.actorUserId);
    }

    const [items, total] = await Promise.all([
      this.auditModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('actorUserId', 'fullName mobile email')
        .lean(),
      this.auditModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

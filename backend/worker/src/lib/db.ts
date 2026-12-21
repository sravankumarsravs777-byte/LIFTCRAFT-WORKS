import { EJSON, ObjectId } from 'bson';
import type { FindQueryOptions } from '../do/mongo-pool.do';
import type { WorkerEnv } from '../types';

export const COLLECTIONS = {
  USERS: 'users',
  ROLES: 'roles',
  PERMISSIONS: 'permissions',
  TECHNICIANS: 'technicians',
  TECHNICIAN_REGISTRATION_REQUESTS: 'technicianRegistrationRequests',
  AUDIT_LOGS: 'auditLogs',
  NOTIFICATIONS: 'notifications',
  CUSTOMERS: 'customers',
  ENQUIRIES: 'enquiries',
  QUOTATIONS: 'quotations',
  SITE_SURVEYS: 'site_surveys',
  WORK_ORDERS: 'work_orders',
  PROJECTS: 'projects',
  SITES: 'sites',
  JOBS: 'jobs',
  ASSIGNMENTS: 'assignments',
  GPS_EVENTS: 'gpsCheckins',
  MATERIALS: 'materials',
  MATERIAL_REQUESTS: 'materialRequests',
  INVENTORY_TRANSACTIONS: 'inventoryTransactions',
  SUPPLIERS: 'suppliers',
  PURCHASE_ORDERS: 'purchase_orders',
  SUPPLIER_QUOTATIONS: 'supplier_quotations',
  SUPPLIER_INVOICES: 'supplier_invoices',
  MATERIAL_RECEIPT_NOTES: 'material_receipt_notes',
  STOCK_TRANSFERS: 'stock_transfers',
  AMC_CONTRACTS: 'amcContracts',
  AGREEMENTS: 'agreements',
  AGREEMENT_TEMPLATES: 'agreement_templates',
  DOCUMENTS: 'documentRecords',
  DOCUMENT_TEMPLATES: 'document_templates',
  STUDIO_DOCUMENTS: 'studio_documents',
  VERIFICATION_DOCUMENTS: 'verificationDocuments',
  ADVANCES: 'advances',
  INVOICES: 'invoices',
  PAYMENTS: 'payments',
  TECHNICIAN_PAYMENTS: 'technician_payments',
  CREDIT_NOTES: 'credit_notes',
  EXPENSES: 'expenses',
  SETTINGS: 'paymentSettings',
  EMPLOYEE_ATTENDANCE: 'attendanceRecords',
  EMPLOYEE_LEAVES: 'leaveRequests',
  SYNC_OPERATIONS: 'syncOperations',
  MOBILE_PROGRESS: 'siteProgress',
  MOBILE_REPORTS: 'siteReports',
  MEDIA_ASSETS: 'media_assets',
  WEBSITE_PAGES: 'website_pages',
  PORTFOLIO_PROJECTS: 'portfolio_projects',
  TESTIMONIALS: 'testimonials',
  BLOG_POSTS: 'blog_posts',
  BLOG_CATEGORIES: 'blog_categories',
  BLOG_AUTHORS: 'blog_authors',
  SEO_SETTINGS: 'seo_settings',
  CONTENT_REVISIONS: 'content_revisions',
} as const;

export function toObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

export class WorkerDb {
  private readonly pool;

  constructor(env: WorkerEnv) {
    const id = env.MONGO_POOL.idFromName('lcw-primary-pool');
    this.pool = env.MONGO_POOL.get(id);
  }

  ping(): Promise<{ ok: boolean; dbName: string }> {
    return this.pool.ping();
  }

  checkRateLimit(bucketKey: string, limit: number, windowMs: number) {
    return this.pool.checkRateLimit(bucketKey, limit, windowMs);
  }

  ensureTechnicianOnboardingIndexes(): Promise<void> {
    return this.pool.ensureTechnicianOnboardingIndexes();
  }

  ensureCoreIndexes(): Promise<void> {
    return this.pool.ensureCoreIndexes();
  }

  async find<T = Record<string, unknown>>(
    collection: string,
    filter: Record<string, unknown> = {},
    options?: FindQueryOptions,
  ): Promise<T[]> {
    const raw = await this.pool.find(collection, EJSON.stringify(filter), options);
    return EJSON.parse(raw) as T[];
  }

  async findOne<T = Record<string, unknown>>(
    collection: string,
    filter: Record<string, unknown>,
    options?: { projection?: Record<string, 0 | 1>; sort?: Record<string, 1 | -1> },
  ): Promise<T | null> {
    const raw = await this.pool.findOne(collection, EJSON.stringify(filter), options);
    return raw ? (EJSON.parse(raw) as T) : null;
  }

  count(collection: string, filter: Record<string, unknown> = {}): Promise<number> {
    return this.pool.count(collection, EJSON.stringify(filter));
  }

  async aggregate<T = Record<string, unknown>>(
    collection: string,
    pipeline: Record<string, unknown>[],
  ): Promise<T[]> {
    const raw = await this.pool.aggregate(collection, EJSON.stringify(pipeline));
    return EJSON.parse(raw) as T[];
  }

  async insertOne(
    collection: string,
    doc: Record<string, unknown>,
  ): Promise<{ insertedId: ObjectId; acknowledged: boolean }> {
    const raw = await this.pool.insertOne(collection, EJSON.stringify(doc));
    return EJSON.parse(raw) as { insertedId: ObjectId; acknowledged: boolean };
  }

  updateOne(
    collection: string,
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    upsert = false,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    return this.pool.updateOne(
      collection,
      EJSON.stringify(filter),
      EJSON.stringify(update),
      upsert,
    );
  }

  updateMany(
    collection: string,
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    return this.pool.updateMany(
      collection,
      EJSON.stringify(filter),
      EJSON.stringify(update),
    );
  }

  async findOneAndUpdate<T = Record<string, unknown>>(
    collection: string,
    filter: Record<string, unknown>,
    update: Record<string, unknown>,
    upsert = false,
  ): Promise<T | null> {
    const raw = await this.pool.findOneAndUpdate(
      collection,
      EJSON.stringify(filter),
      EJSON.stringify(update),
      upsert,
    );
    return raw ? (EJSON.parse(raw) as T) : null;
  }

  deleteOne(
    collection: string,
    filter: Record<string, unknown>,
  ): Promise<{ deletedCount: number }> {
    return this.pool.deleteOne(collection, EJSON.stringify(filter));
  }

  nextCode(key: string, prefix: string): Promise<string> {
    return this.pool.nextCode(key, prefix);
  }
}

export function serializeDoc<T extends Record<string, unknown>>(doc: T): Record<string, unknown> {
  return JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
}

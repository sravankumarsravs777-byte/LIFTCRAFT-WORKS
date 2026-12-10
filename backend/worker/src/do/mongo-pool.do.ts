import { DurableObject } from 'cloudflare:workers';
import { EJSON } from 'bson';
import { formatLcwCode } from '@lcw/shared';
import { Db, MongoClient } from 'mongodb';
import type { WorkerEnv } from '../types';

export interface FindQueryOptions {
  sort?: Record<string, 1 | -1>;
  limit?: number;
  skip?: number;
  projection?: Record<string, 0 | 1>;
}

/**
 * SQLite-backed Durable Object maintaining a persistent warm MongoClient connection
 * across Cloudflare Worker invocations (supported on Workers Free) plus fast SQLite rate limiting.
 */
export class MongoPoolDO extends DurableObject<WorkerEnv> {
  private client: MongoClient | null = null;
  private connectPromise: Promise<MongoClient> | null = null;
  private rateLimitInitialized = false;

  private ensureRateLimitTable(): void {
    if (this.rateLimitInitialized) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS rate_limits (
        bucket_key TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        reset_at INTEGER NOT NULL
      );
    `);
    this.rateLimitInitialized = true;
  }

  private async getDb(): Promise<Db> {
    const uri = this.env.MONGODB_URI?.trim();
    if (!uri) {
      throw new Error('MONGODB_URI secret is not configured in Worker environment');
    }

    if (!this.client) {
      if (!this.connectPromise) {
        const nextClient = new MongoClient(uri, {
          serverSelectionTimeoutMS: 8000,
          connectTimeoutMS: 8000,
          maxPoolSize: 3,
          minPoolSize: 0,
        });
        this.connectPromise = nextClient
          .connect()
          .then(() => {
            this.client = nextClient;
            return nextClient;
          })
          .catch((err) => {
            this.connectPromise = null;
            this.client = null;
            throw err;
          });
      }
      await this.connectPromise;
    }

    const dbName = this.env.MONGODB_DB_NAME?.trim();
    if (!dbName) {
      throw new Error('MONGODB_DB_NAME is not configured in Worker environment');
    }
    return this.client!.db(dbName);
  }

  private resetClient(): void {
    try {
      void this.client?.close();
    } catch {
      // ignore close errors
    }
    this.client = null;
    this.connectPromise = null;
  }

  private parsePayload(raw?: string): Record<string, unknown> {
    if (!raw) return {};
    return EJSON.parse(raw) as Record<string, unknown>;
  }

  private stringifyResult(value: unknown): string {
    return EJSON.stringify(value);
  }

  async checkRateLimit(
    bucketKey: string,
    limit: number,
    windowMs: number,
  ): Promise<{ allowed: boolean; remaining: number; resetAt: number }> {
    this.ensureRateLimitTable();
    const now = Date.now();
    const rows = this.ctx.storage.sql
      .exec<{ count: number; reset_at: number }>(
        'SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?',
        bucketKey,
      )
      .toArray();

    const current = rows[0];
    if (!current || current.reset_at <= now) {
      const resetAt = now + windowMs;
      this.ctx.storage.sql.exec(
        `INSERT INTO rate_limits (bucket_key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
        bucketKey,
        resetAt,
      );
      return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
    }

    if (current.count >= limit) {
      return { allowed: false, remaining: 0, resetAt: current.reset_at };
    }

    const nextCount = current.count + 1;
    this.ctx.storage.sql.exec(
      'UPDATE rate_limits SET count = ? WHERE bucket_key = ?',
      nextCount,
      bucketKey,
    );
    return {
      allowed: true,
      remaining: Math.max(0, limit - nextCount),
      resetAt: current.reset_at,
    };
  }

  async ping(): Promise<{ ok: boolean; dbName: string }> {
    try {
      const db = await this.getDb();
      await db.admin().ping();
      return { ok: true, dbName: db.databaseName };
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async find(
    collectionName: string,
    filterEjson?: string,
    options?: FindQueryOptions,
  ): Promise<string> {
    try {
      const db = await this.getDb();
      const filter = this.parsePayload(filterEjson);
      let cursor = db.collection(collectionName).find(filter, {
        projection: options?.projection,
      });
      if (options?.sort) cursor = cursor.sort(options.sort);
      if (options?.skip && options.skip > 0) cursor = cursor.skip(options.skip);
      if (options?.limit && options.limit > 0) cursor = cursor.limit(options.limit);
      const docs = await cursor.toArray();
      return this.stringifyResult(docs);
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async findOne(
    collectionName: string,
    filterEjson: string,
    options?: { projection?: Record<string, 0 | 1>; sort?: Record<string, 1 | -1> },
  ): Promise<string | null> {
    try {
      const db = await this.getDb();
      const filter = this.parsePayload(filterEjson);
      const doc = await db.collection(collectionName).findOne(filter, {
        projection: options?.projection,
        sort: options?.sort,
      });
      return doc ? this.stringifyResult(doc) : null;
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async count(collectionName: string, filterEjson?: string): Promise<number> {
    try {
      const db = await this.getDb();
      const filter = this.parsePayload(filterEjson);
      return await db.collection(collectionName).countDocuments(filter);
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async insertOne(collectionName: string, docEjson: string): Promise<string> {
    try {
      const db = await this.getDb();
      const doc = this.parsePayload(docEjson);
      const result = await db.collection(collectionName).insertOne(doc);
      return this.stringifyResult({
        insertedId: result.insertedId,
        acknowledged: result.acknowledged,
      });
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async updateOne(
    collectionName: string,
    filterEjson: string,
    updateEjson: string,
    upsert = false,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    try {
      const db = await this.getDb();
      const filter = this.parsePayload(filterEjson);
      const update = this.parsePayload(updateEjson);
      const res = await db
        .collection(collectionName)
        .updateOne(filter, update, { upsert });
      return {
        matchedCount: res.matchedCount,
        modifiedCount: res.modifiedCount,
      };
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async updateMany(
    collectionName: string,
    filterEjson: string,
    updateEjson: string,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    try {
      const db = await this.getDb();
      const filter = this.parsePayload(filterEjson);
      const update = this.parsePayload(updateEjson);
      const res = await db.collection(collectionName).updateMany(filter, update);
      return {
        matchedCount: res.matchedCount,
        modifiedCount: res.modifiedCount,
      };
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async findOneAndUpdate(
    collectionName: string,
    filterEjson: string,
    updateEjson: string,
    upsert = false,
  ): Promise<string | null> {
    try {
      const db = await this.getDb();
      const filter = this.parsePayload(filterEjson);
      const update = this.parsePayload(updateEjson);
      const doc = await db.collection(collectionName).findOneAndUpdate(filter, update, {
        upsert,
        returnDocument: 'after',
      });
      return doc ? this.stringifyResult(doc) : null;
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async deleteOne(
    collectionName: string,
    filterEjson: string,
  ): Promise<{ deletedCount: number }> {
    try {
      const db = await this.getDb();
      const filter = this.parsePayload(filterEjson);
      const res = await db.collection(collectionName).deleteOne(filter);
      return { deletedCount: res.deletedCount };
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }

  async nextCode(key: string, prefix: string): Promise<string> {
    try {
      const db = await this.getDb();
      const doc = await db.collection<{ _id: string; seq: number }>('counters').findOneAndUpdate(
        { _id: key },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      );
      const seq = typeof doc?.seq === 'number' ? doc.seq : 1;
      return formatLcwCode(prefix, seq);
    } catch (err) {
      this.resetClient();
      throw err;
    }
  }
}

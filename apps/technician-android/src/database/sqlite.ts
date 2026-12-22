import { NativeModules } from 'react-native';
import { SyncStatus } from '@lcw/shared';

interface LcwSqliteNative {
  persistQueuedMedia?(uri: string): Promise<string>;
  removeQueuedMedia?(uri: string): Promise<boolean>;
  executeSql(
    sql: string,
    params?: Array<string | number | boolean | null>,
  ): Promise<{ rows: Array<Record<string, unknown>> }>;
}

const nativeSqlite = NativeModules.LcwSqlite as LcwSqliteNative | undefined;

export interface CachedSessionRecord {
  userId: string;
  technicianId: string;
  technicianCode: string;
  firstName: string;
  lastName: string;
  mobile: string;
  email?: string;
  verificationStatus: string;
  isActive: boolean;
  preferredLanguage?: string;
  specializations?: string[];
  lastSyncedAt?: string;
}

export interface SyncOperationRow {
  operation_id: string;
  entity_type: string;
  payload_json: string;
  sync_status: SyncStatus;
  retry_count: number;
  last_error: string | null;
  created_at: string;
  synced_at: string | null;
}

export interface SyncMediaRow {
  media_id: string;
  operation_id: string;
  local_file_path: string;
  file_name: string;
  mime_type: string;
  tag: string;
  remote_storage_key: string | null;
  sync_status: SyncStatus;
  retry_count: number;
  last_error: string | null;
}

export interface CachedJobRow {
  id: string;
  job_code: string;
  site_id: string;
  project_id: string;
  project_code: string;
  division?: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  completion_review_status?: string | null;
  completion_review_note?: string | null;
  checklist_json: string;
  updated_at: string;
}

export interface CachedSiteRow {
  id: string;
  site_code: string;
  site_name: string;
  registered_address: string;
  google_maps_url?: string | null;
  lat: number | null;
  lng: number | null;
  contact_name: string | null;
  contact_mobile: string | null;
  progress_percent: number;
  status: string;
}

export interface CachedMaterialRequestRow {
  id: string;
  request_code: string;
  job_id: string;
  site_id: string;
  material_name: string;
  unit: string;
  requested_qty: number;
  approved_qty: number;
  dispatched_qty: number;
  received_qty: number;
  used_qty: number;
  remaining_qty: number;
  returned_qty?: number;
  return_status?: string | null;
  workflow_status: string;
}

export interface CachedNotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface CachedAssetRow {
  id: string;
  asset_code: string;
  division: string;
  customer_name: string;
  site_id: string;
  site_address: string;
  asset_type: string;
  capacity_or_rating: string;
  floors_or_channels: string;
  installation_date: string;
  maintenance_schedule: string;
  notes: string;
  updated_at: string;
}

class OfflineDatabase {
  private migrated = false;

  private async exec<T = Record<string, unknown>>(
    sql: string,
    params: Array<string | number | boolean | null> = [],
  ): Promise<T[]> {
    if (!nativeSqlite?.executeSql) {
      return [];
    }
    const res = await nativeSqlite.executeSql(sql, params);
    return (res?.rows || []) as T[];
  }

  async ensureReady(): Promise<void> {
    if (this.migrated) return;
    this.migrated = true;

    const statements = [
      `CREATE TABLE IF NOT EXISTS cached_session (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        user_id TEXT NOT NULL,
        technician_id TEXT NOT NULL,
        technician_code TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        mobile TEXT NOT NULL,
        email TEXT,
        verification_status TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0,
        preferred_language TEXT,
        specializations_json TEXT,
        last_synced_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS cached_sites (
        id TEXT PRIMARY KEY,
        site_code TEXT NOT NULL,
        site_name TEXT NOT NULL,
        registered_address TEXT NOT NULL,
        lat REAL,
        lng REAL,
        contact_name TEXT,
        contact_mobile TEXT,
        progress_percent INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS cached_jobs (
        id TEXT PRIMARY KEY,
        job_code TEXT NOT NULL,
        site_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        project_code TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL,
        status TEXT NOT NULL,
        checklist_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS cached_material_requests (
        id TEXT PRIMARY KEY,
        request_code TEXT NOT NULL,
        job_id TEXT NOT NULL,
        site_id TEXT NOT NULL,
        material_name TEXT NOT NULL,
        unit TEXT NOT NULL,
        requested_qty REAL NOT NULL,
        approved_qty REAL NOT NULL DEFAULT 0,
        dispatched_qty REAL NOT NULL DEFAULT 0,
        received_qty REAL NOT NULL DEFAULT 0,
        used_qty REAL NOT NULL DEFAULT 0,
        remaining_qty REAL NOT NULL DEFAULT 0,
        workflow_status TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS cached_notifications (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS sync_operations (
        operation_id TEXT PRIMARY KEY,
        owner_technician_id TEXT,
        entity_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        sync_status TEXT NOT NULL,
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL,
        synced_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS sync_media_queue (
        media_id TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL,
        local_file_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        tag TEXT NOT NULL DEFAULT 'SITE',
        remote_storage_key TEXT,
        sync_status TEXT NOT NULL,
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS cached_assets (
        id TEXT PRIMARY KEY,
        asset_code TEXT NOT NULL,
        owner_technician_id TEXT,
        division TEXT NOT NULL,
        customer_name TEXT NOT NULL DEFAULT '',
        site_id TEXT NOT NULL DEFAULT '',
        site_address TEXT NOT NULL DEFAULT '',
        asset_type TEXT NOT NULL DEFAULT '',
        capacity_or_rating TEXT NOT NULL DEFAULT '',
        floors_or_channels TEXT NOT NULL DEFAULT '',
        installation_date TEXT NOT NULL DEFAULT '',
        maintenance_schedule TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );`,
    ];

    for (const sql of statements) {
      await this.exec(sql);
    }
    for (const sql of ['ALTER TABLE cached_jobs ADD COLUMN completion_review_status TEXT;', 'ALTER TABLE cached_jobs ADD COLUMN completion_review_note TEXT;', 'ALTER TABLE cached_material_requests ADD COLUMN returned_qty REAL DEFAULT 0;', 'ALTER TABLE cached_material_requests ADD COLUMN return_status TEXT;']) { try { await this.exec(sql); } catch { /* already migrated */ } }
    try {
      await this.exec(`ALTER TABLE cached_session ADD COLUMN preferred_language TEXT;`);
    } catch {
      // Column already exists on initialized databases
    }
    try { await this.exec(`ALTER TABLE cached_session ADD COLUMN specializations_json TEXT;`); } catch { /* existing column */ }
    try { await this.exec(`ALTER TABLE cached_sites ADD COLUMN google_maps_url TEXT;`); } catch { /* existing column */ }
    try { await this.exec(`ALTER TABLE cached_jobs ADD COLUMN division TEXT;`); } catch { /* existing column */ }
    try { await this.exec(`ALTER TABLE sync_operations ADD COLUMN owner_technician_id TEXT;`); } catch { /* existing column */ }
    try { await this.exec(`ALTER TABLE cached_assets ADD COLUMN owner_technician_id TEXT;`); } catch { /* existing column */ }
  }

  async saveSession(session: CachedSessionRecord): Promise<void> {
    await this.ensureReady();
    await this.exec(
      `INSERT OR REPLACE INTO cached_session
        (id, user_id, technician_id, technician_code, first_name, last_name, mobile, email, verification_status, is_active, preferred_language, specializations_json, last_synced_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        session.userId,
        session.technicianId,
        session.technicianCode,
        session.firstName,
        session.lastName,
        session.mobile,
        session.email || null,
        session.verificationStatus,
        session.isActive ? 1 : 0,
        session.preferredLanguage || null,
        JSON.stringify(session.specializations || []),
        session.lastSyncedAt || null,
      ],
    );
  }

  async getSession(): Promise<CachedSessionRecord | null> {
    await this.ensureReady();
    const rows = await this.exec<Record<string, unknown>>(
      `SELECT * FROM cached_session WHERE id = 1;`,
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      userId: String(row.user_id),
      technicianId: String(row.technician_id),
      technicianCode: String(row.technician_code),
      firstName: String(row.first_name),
      lastName: String(row.last_name),
      mobile: String(row.mobile),
      email: row.email ? String(row.email) : undefined,
      verificationStatus: String(row.verification_status),
      isActive: Number(row.is_active) === 1,
      preferredLanguage: row.preferred_language
        ? String(row.preferred_language)
        : undefined,
      specializations: (() => { try { const value = JSON.parse(String(row.specializations_json || '[]')); return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []; } catch { return []; } })(),
      lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : undefined,
    };
  }

  async clearAll(): Promise<void> {
    await this.ensureReady();
    await this.exec(`DELETE FROM cached_session;`);
    await this.exec(`DELETE FROM cached_jobs;`);
    await this.exec(`DELETE FROM cached_sites;`);
    await this.exec(`DELETE FROM cached_material_requests;`);
    await this.exec(`DELETE FROM cached_notifications;`);
  }

  async savePulledDelta(delta: {
    serverTimestamp: string;
    technician?: {
      verificationStatus: string;
      isActive: boolean;
      preferredLanguage?: string;
      specializations?: string[];
    };
    jobs?: Array<Record<string, unknown>>;
    materialRequests?: Array<Record<string, unknown>>;
    notifications?: Array<Record<string, unknown>>;
  }, updateWatermark = true, replaceJobs = false): Promise<void> {
    await this.ensureReady();

    if (delta.technician) {
      await this.exec(
        `UPDATE cached_session SET verification_status = ?, is_active = ?, preferred_language = COALESCE(?, preferred_language), specializations_json = COALESCE(?, specializations_json), last_synced_at = CASE WHEN ? = 1 THEN ? ELSE last_synced_at END WHERE id = 1;`,
        [
          delta.technician.verificationStatus,
          delta.technician.isActive ? 1 : 0,
          delta.technician.preferredLanguage || null,
          delta.technician.specializations ? JSON.stringify(delta.technician.specializations) : null,
          updateWatermark ? 1 : 0,
          delta.serverTimestamp,
        ],
      );
    }

    if (replaceJobs && Array.isArray(delta.jobs)) {
      // Remove only obsolete cached assignments; pending write/media queues remain intact.
      const keep = new Set(delta.jobs.map(job => String(job._id)));
      const cached = await this.getCachedJobs();
      for (const row of cached) if (!keep.has(row.id)) await this.exec(`DELETE FROM cached_jobs WHERE id = ?;`, [row.id]);
      const sites = new Set(delta.jobs.map(job => String((job.siteId as Record<string, unknown>)?._id || job.siteId || '')));
      const cachedSites = await this.getCachedSites();
      for (const site of cachedSites) if (!sites.has(site.id)) await this.exec(`DELETE FROM cached_sites WHERE id = ?;`,[site.id]);
    }
    for (const j of delta.jobs || []) {
      const site = (j.siteId || {}) as Record<string, unknown>;
      const proj = (j.projectId || {}) as Record<string, unknown>;
      const coords = (site.registeredCoordinates || {}) as {
        lat?: number;
        lng?: number;
      };
      if (site._id) {
        await this.exec(
          `INSERT OR REPLACE INTO cached_sites
            (id, site_code, site_name, registered_address, google_maps_url, lat, lng, contact_name, contact_mobile, progress_percent, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            String(site._id),
            String(site.siteCode || ''),
            String(site.siteName || ''),
            String(site.registeredAddress || ''),
            typeof site.googleMapsUrl === 'string' ? site.googleMapsUrl : null,
            typeof coords.lat === 'number' ? coords.lat : null,
            typeof coords.lng === 'number' ? coords.lng : null,
            (site.contactPersonName as string) || null,
            (site.contactPersonMobile as string) || null,
            Number(site.progressPercent || 0),
            String(site.status || 'ACTIVE'),
          ],
        );
      }

      await this.exec(
        `INSERT OR REPLACE INTO cached_jobs
          (id, job_code, site_id, project_id, project_code, division, title, description, priority, status, checklist_json, updated_at, completion_review_status, completion_review_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          String(j._id),
          String(j.jobCode || ''),
          String(site._id || j.siteId || ''),
          String(proj._id || j.projectId || ''),
          String(proj.projectCode || ''),
          typeof j.division === 'string' ? j.division : null,
          String(j.title || ''),
          String(j.description || ''),
          String(j.priority || 'MEDIUM'),
          String(j.status || 'ASSIGNED'),
          JSON.stringify(j.checklistTemplate || []),
          String(j.updatedAt || delta.serverTimestamp),
          j.completionReviewStatus ? String(j.completionReviewStatus) : null,
          j.completionReviewNote ? String(j.completionReviewNote) : null,
        ],
      );
    }

    for (const m of delta.materialRequests || []) {
      await this.exec(
        `INSERT OR REPLACE INTO cached_material_requests
          (id, request_code, job_id, site_id, material_name, unit, requested_qty, approved_qty, dispatched_qty, received_qty, used_qty, remaining_qty, workflow_status, returned_qty, return_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          String(m._id),
          String(m.requestCode || ''),
          String(m.jobId || ''),
          String(m.siteId || ''),
          String(m.materialName || ''),
          String(m.unit || 'pcs'),
          Number(m.requestedQty || 0),
          Number(m.approvedQty || 0),
          Number(m.dispatchedQty || 0),
          Number(m.receivedQty || 0),
          Number(m.usedQty || 0),
          Number(m.remainingQty || 0),
          String(m.workflowStatus || 'REQUESTED'),
          Number(m.returnedQty || 0),
          m.returnStatus ? String(m.returnStatus) : null,
        ],
      );
    }

    for (const n of delta.notifications || []) {
      await this.exec(
        `INSERT OR REPLACE INTO cached_notifications
          (id, type, title, message, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [
          String(n._id),
          String(n.type || ''),
          String(n.title || ''),
          String(n.message || ''),
          n.isRead ? 1 : 0,
          String(n.createdAt || delta.serverTimestamp),
        ],
      );
    }
  }

  async getCachedJobs(): Promise<CachedJobRow[]> {
    await this.ensureReady();
    return this.exec<CachedJobRow>(
      `SELECT * FROM cached_jobs ORDER BY updated_at DESC;`,
    );
  }

  async getCachedJobById(jobId: string): Promise<CachedJobRow | null> {
    await this.ensureReady();
    const rows = await this.exec<CachedJobRow>(
      `SELECT * FROM cached_jobs WHERE id = ?;`,
      [jobId],
    );
    return rows[0] || null;
  }

  async getCachedSiteById(siteId: string): Promise<CachedSiteRow | null> {
    await this.ensureReady();
    const rows = await this.exec<CachedSiteRow>(
      `SELECT * FROM cached_sites WHERE id = ?;`,
      [siteId],
    );
    return rows[0] || null;
  }

  async getCachedSites(): Promise<CachedSiteRow[]> {
    await this.ensureReady();
    return this.exec<CachedSiteRow>(
      `SELECT * FROM cached_sites ORDER BY site_name ASC;`,
    );
  }

  async markJobReviewPending(jobId: string): Promise<void> { await this.ensureReady(); await this.exec('UPDATE cached_jobs SET completion_review_status = ?, completion_review_note = NULL WHERE id = ?;', ['PENDING', jobId]); }
  async markMaterialReturnPending(id: string): Promise<void> { await this.ensureReady(); await this.exec('UPDATE cached_material_requests SET return_status = ? WHERE id = ?;', ['PENDING', id]); }

  async updateJobStatusLocally(jobId: string, status: string): Promise<void> {
    await this.ensureReady();
    await this.exec(
      `UPDATE cached_jobs SET status = ?, updated_at = ? WHERE id = ?;`,
      [status, new Date().toISOString(), jobId],
    );
  }

  async saveLocalAsset(asset: CachedAssetRow): Promise<void> {
    await this.ensureReady();
    await this.exec(
      `INSERT OR REPLACE INTO cached_assets
        (id, asset_code, owner_technician_id, division, customer_name, site_id, site_address, asset_type, capacity_or_rating, floors_or_channels, installation_date, maintenance_schedule, notes, updated_at)
       VALUES (?, ?, (SELECT technician_id FROM cached_session WHERE id = 1), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        asset.id,
        asset.asset_code,
        asset.division,
        asset.customer_name,
        asset.site_id,
        asset.site_address,
        asset.asset_type,
        asset.capacity_or_rating,
        asset.floors_or_channels,
        asset.installation_date,
        asset.maintenance_schedule,
        asset.notes,
        asset.updated_at,
      ],
    );
  }

  async getCachedAssets(division?: string): Promise<CachedAssetRow[]> {
    await this.ensureReady();
    if (division) {
      return this.exec<CachedAssetRow>(
        `SELECT * FROM cached_assets WHERE owner_technician_id = (SELECT technician_id FROM cached_session WHERE id = 1) AND division = ? ORDER BY updated_at DESC;`,
        [division],
      );
    }
    return this.exec<CachedAssetRow>(
      `SELECT * FROM cached_assets WHERE owner_technician_id = (SELECT technician_id FROM cached_session WHERE id = 1) ORDER BY updated_at DESC;`,
    );
  }

  async getCachedAssetByCode(code: string): Promise<CachedAssetRow | null> {
    await this.ensureReady();
    const rows = await this.exec<CachedAssetRow>(
      `SELECT * FROM cached_assets WHERE owner_technician_id = (SELECT technician_id FROM cached_session WHERE id = 1) AND UPPER(asset_code) = UPPER(?);`,
      [code],
    );
    return rows[0] || null;
  }

  async markNotificationRead(id: string): Promise<void> {
    await this.ensureReady();
    await this.exec(
      `UPDATE cached_notifications SET is_read = 1 WHERE id = ?;`,
      [id],
    );
  }

  async getCachedMaterialRequests(): Promise<CachedMaterialRequestRow[]> {
    await this.ensureReady();
    return this.exec<CachedMaterialRequestRow>(
      `SELECT * FROM cached_material_requests ORDER BY request_code DESC;`,
    );
  }

  async getCachedNotifications(): Promise<CachedNotificationRow[]> {
    await this.ensureReady();
    return this.exec<CachedNotificationRow>(
      `SELECT * FROM cached_notifications ORDER BY created_at DESC;`,
    );
  }

  async enqueueOperation(input: {
    operationId: string;
    entityType: string;
    payload: Record<string, unknown>;
    media?: Array<{
      mediaId: string;
      localFilePath: string;
      fileName: string;
      mimeType: string;
      tag?: string;
    }>;
  }): Promise<void> {
    await this.ensureReady();
    const now = new Date().toISOString();
    const persistedMedia = await Promise.all((input.media || []).map(async media => ({ ...media, localFilePath: nativeSqlite?.persistQueuedMedia ? await nativeSqlite.persistQueuedMedia(media.localFilePath) : media.localFilePath })));
    await this.exec(
      `INSERT INTO sync_operations
        (operation_id, owner_technician_id, entity_type, payload_json, sync_status, retry_count, created_at)
       VALUES (?, (SELECT technician_id FROM cached_session WHERE id = 1), ?, ?, ?, 0, ?);`,
      [
        input.operationId,
        input.entityType,
        JSON.stringify(input.payload),
        SyncStatus.PENDING,
        now,
      ],
    );

    for (const m of persistedMedia) {
      await this.exec(
        `INSERT INTO sync_media_queue
          (media_id, operation_id, local_file_path, file_name, mime_type, tag, sync_status, retry_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0);`,
        [
          m.mediaId,
          input.operationId,
          m.localFilePath,
          m.fileName,
          m.mimeType,
          m.tag || 'SITE',
          SyncStatus.PENDING,
        ],
      );
    }
  }

  async getAllSyncOperations(): Promise<SyncOperationRow[]> {
    await this.ensureReady();
    return this.exec<SyncOperationRow>(
      `SELECT * FROM sync_operations WHERE owner_technician_id = (SELECT technician_id FROM cached_session WHERE id = 1) ORDER BY created_at ASC;`,
    );
  }

  async getPendingMediaForOperation(
    operationId: string,
  ): Promise<SyncMediaRow[]> {
    await this.ensureReady();
    return this.exec<SyncMediaRow>(
      `SELECT * FROM sync_media_queue WHERE operation_id = ? AND operation_id IN (SELECT operation_id FROM sync_operations WHERE owner_technician_id = (SELECT technician_id FROM cached_session WHERE id = 1));`,
      [operationId],
    );
  }

  async updateMediaStatus(
    mediaId: string,
    status: SyncStatus,
    remoteStorageKey?: string,
    lastError?: string,
  ): Promise<void> {
    await this.ensureReady();
    await this.exec(
      `UPDATE sync_media_queue
       SET sync_status = ?, remote_storage_key = COALESCE(?, remote_storage_key), last_error = ?,
           retry_count = CASE WHEN ? IN ('FAILED', 'RETRY_REQUIRED') THEN retry_count + 1 ELSE retry_count END
       WHERE media_id = ?;`,
      [status, remoteStorageKey || null, lastError || null, status, mediaId],
    );
  }

  async updateOperationStatus(
    operationId: string,
    status: SyncStatus,
    lastError?: string,
    updatedPayloadJson?: string,
  ): Promise<void> {
    await this.ensureReady();
    const syncedAt =
      status === SyncStatus.SYNCED ? new Date().toISOString() : null;
    await this.exec(
      `UPDATE sync_operations
       SET sync_status = ?,
           last_error = ?,
           synced_at = COALESCE(?, synced_at),
           payload_json = COALESCE(?, payload_json),
           retry_count = CASE WHEN ? IN ('FAILED', 'RETRY_REQUIRED') THEN retry_count + 1 ELSE retry_count END
       WHERE operation_id = ?;`,
      [
        status,
        lastError || null,
        syncedAt,
        updatedPayloadJson || null,
        status,
        operationId,
      ],
    );
  }

  async getAllSyncMedia(): Promise<SyncMediaRow[]> {
    await this.ensureReady();
    return this.exec<SyncMediaRow>(
      `SELECT * FROM sync_media_queue WHERE operation_id IN (SELECT operation_id FROM sync_operations WHERE owner_technician_id = (SELECT technician_id FROM cached_session WHERE id = 1)) ORDER BY operation_id DESC;`,
    );
  }

  async releaseSyncedMedia(uri: string): Promise<void> { await nativeSqlite?.removeQueuedMedia?.(uri).catch(() => false); }

  async getUnownedPendingCount(): Promise<number> {
    await this.ensureReady();
    const rows = await this.exec<{count: number}>(`SELECT COUNT(*) AS count FROM sync_operations WHERE owner_technician_id IS NULL AND sync_status != 'SYNCED';`);
    return Number(rows[0]?.count || 0);
  }

  async retryOperation(operationId: string): Promise<void> {
    await this.ensureReady();
    await this.exec(
      `UPDATE sync_operations SET sync_status = ?, last_error = NULL WHERE operation_id = ? AND owner_technician_id = (SELECT technician_id FROM cached_session WHERE id = 1);`,
      [SyncStatus.PENDING, operationId],
    );
    await this.exec(
      `UPDATE sync_media_queue SET sync_status = ?, last_error = NULL WHERE operation_id = ? AND sync_status != ?;`,
      [SyncStatus.PENDING, operationId, SyncStatus.SYNCED],
    );
  }

  async getDashboardCounts(): Promise<{
    assignedJobs: number;
    pendingJobs: number;
    inProgressJobs: number;
    completedJobs: number;
    materialRequests: number;
    pendingSync: number;
    failedSync: number;
    unreadNotifications: number;
  }> {
    const [jobs, mats, ops, notifs] = await Promise.all([
      this.getCachedJobs(),
      this.getCachedMaterialRequests(),
      this.getAllSyncOperations(),
      this.getCachedNotifications(),
    ]);
    const pendingSync = ops.filter(
      (o) => o.sync_status !== SyncStatus.SYNCED,
    ).length;
    const failedSync = ops.filter((o) =>
      [SyncStatus.FAILED, SyncStatus.RETRY_REQUIRED].includes(o.sync_status),
    ).length;
    const unreadNotifications = notifs.filter((n) => Number(n.is_read) === 0).length;

    return {
      assignedJobs: jobs.length,
      pendingJobs: jobs.filter((j) =>
        ['OPEN', 'ASSIGNED'].includes(j.status),
      ).length,
      inProgressJobs: jobs.filter((j) =>
        ['IN_PROGRESS', 'PAUSED', 'WAITING_MATERIAL'].includes(j.status),
      ).length,
      completedJobs: jobs.filter((j) => j.status === 'COMPLETED').length,
      materialRequests: mats.length,
      pendingSync,
      failedSync,
      unreadNotifications,
    };
  }
}

export const offlineDb = new OfflineDatabase();

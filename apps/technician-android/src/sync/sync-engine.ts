import NetInfo from '@react-native-community/netinfo';
import { SyncOperationResult, SyncStatus } from '@lcw/shared';
import { NativeModules } from 'react-native';
import { offlineDb, SyncMediaRow } from '../database/sqlite';
import { mobileApiFetch } from '../services/api-client';

interface LcwWorkManagerNative {
  cancelScheduledSync?(): Promise<boolean>;
}

const workManager = NativeModules.LcwWorkManager as
  | LcwWorkManagerNative
  | undefined;

export function generateOperationId(prefix = 'op'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function uploadMediaItem(media: SyncMediaRow): Promise<string> {
  if (media.remote_storage_key) {
    return media.remote_storage_key;
  }
  await offlineDb.updateMediaStatus(media.media_id, SyncStatus.UPLOADING);

  const formData = new FormData();
  formData.append('file', {
    uri: media.local_file_path,
    name: media.file_name,
    type: media.mime_type,
  } as unknown as Blob);

  const uploaded = await mobileApiFetch<{ storageKey: string }>(
    '/mobile/uploads/media',
    {
      method: 'POST',
      body: formData,
    },
  );
  await offlineDb.updateMediaStatus(
    media.media_id,
    SyncStatus.SYNCED,
    uploaded.storageKey,
  );
  return uploaded.storageKey;
}

class SyncEngine {
  private isSyncing = false;
  private listeners = new Set<() => void>();
  private initialized = false;

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((cb) => cb());
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    // Cancel jobs persisted by older APKs. Never register background/reconnect sync.
    await workManager?.cancelScheduledSync?.().catch(() => {});
  }

  async syncNow(options: { pull?: boolean; push?: boolean; operationIds?: readonly string[]; scope?: 'all' | 'jobs' | 'materials' | 'notifications' } = {}): Promise<{
    synced: number;
    failed: number;
    skippedOffline: boolean;
  }> {
    if (this.isSyncing) {
      return { synced: 0, failed: 0, skippedOffline: false };
    }

    // Lock before the first await to prevent simultaneous taps duplicating requests.
    this.isSyncing = true;
    this.notify();
    let synced = 0;
    let failed = 0;

    try {
      const net = await NetInfo.fetch();
      if (!net.isConnected || net.isInternetReachable === false) {
        // Retain the queue for the next explicit refresh or sync.
        return { synced: 0, failed: 0, skippedOffline: true };
      }
      const session = await offlineDb.getSession();
      if (!session) {
        return { synced: 0, failed: 0, skippedOffline: false };
      }

      const allOps = options.push === false ? [] : await offlineDb.getAllSyncOperations();
      const pendingOps = allOps.filter((op) =>
        [SyncStatus.PENDING, SyncStatus.FAILED].includes(op.sync_status) &&
        (!options.operationIds || options.operationIds.includes(op.operation_id)),
      );

      for (const op of pendingOps) {
        await offlineDb.updateOperationStatus(
          op.operation_id,
          SyncStatus.UPLOADING,
        );
        this.notify();

        try {
          const payload = JSON.parse(op.payload_json) as Record<
            string,
            unknown
          >;
          const mediaItems = await offlineDb.getPendingMediaForOperation(
            op.operation_id,
          );

          if (mediaItems.length > 0) {
            const uploadedRefs: Array<{ storageKey: string; tag: string }> = [];
            for (const media of mediaItems) {
              const key = await uploadMediaItem(media);
              uploadedRefs.push({ storageKey: key, tag: media.tag });
            }
            if (op.entity_type === 'SITE_PROGRESS') {
              payload.photoKeys = uploadedRefs;
            } else if (op.entity_type === 'SITE_REPORT') {
              payload.photoKeys = uploadedRefs.map((r) => r.storageKey);
            } else if (op.entity_type === 'MATERIAL_REQUEST') {
              payload.photoKey = uploadedRefs[0]?.storageKey;
            }
          }

          const pushRes = await mobileApiFetch<{
            results: SyncOperationResult[];
          }>('/sync/push', {
            method: 'POST',
            body: JSON.stringify({
              operations: [
                {
                  operationId: op.operation_id,
                  entityType: op.entity_type,
                  deviceTimestamp: op.created_at,
                  payload,
                },
              ],
            }),
          });

          const outcome = pushRes.results[0];
          if (outcome?.status === 'SYNCED') {
            if (op.entity_type === 'SITE_REPORT' && payload.reportType === 'COMPLETION_REPORT') await offlineDb.markJobReviewPending(String(payload.jobId));
            if (op.entity_type === 'MATERIAL_RETURN') await offlineDb.markMaterialReturnPending(String(payload.materialRequestId));
            await offlineDb.updateOperationStatus(
              op.operation_id,
              SyncStatus.SYNCED,
              undefined,
              JSON.stringify(payload),
            );
            for (const media of mediaItems) await offlineDb.releaseSyncedMedia?.(media.local_file_path);
            synced += 1;
          } else {
            await offlineDb.updateOperationStatus(
              op.operation_id,
              SyncStatus.RETRY_REQUIRED,
              outcome?.error || `Server returned ${outcome?.status}`,
            );
            failed += 1;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Network error';
          const statusCode = (err as { statusCode?: number }).statusCode;
          const nextStatus =
            statusCode === 401 || op.retry_count + 1 >= 3
              ? SyncStatus.RETRY_REQUIRED
              : SyncStatus.FAILED;
          await offlineDb.updateOperationStatus(op.operation_id, nextStatus, msg);
          failed += 1;
        }
        this.notify();
      }

      // Save actions push only; unrelated downloads require explicit refresh.
      if (options.pull === false) {
        return { synced, failed, skippedOffline: false };
      }

      // Pull fresh assignments/materials/notifications on manual refresh.
      if (session.verificationStatus === 'VERIFIED' && session.isActive) {
        const scope = options.scope || 'all';
        const qs = scope !== 'all' ? `?scope=${scope}` : session.lastSyncedAt
          ? `?since=${encodeURIComponent(session.lastSyncedAt)}`
          : '';
        const delta = await mobileApiFetch<{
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
        }>(`/sync/pull${qs}`);
        await offlineDb.savePulledDelta(delta, scope === 'all', scope === 'jobs');
      } else {
        const verifyStatus = await mobileApiFetch<{
          verificationStatus: string;
          isActive: boolean;
        }>('/verification/my-status');
        await offlineDb.saveSession({
          ...session,
          verificationStatus: verifyStatus.verificationStatus,
          isActive: verifyStatus.isActive,
          lastSyncedAt: new Date().toISOString(),
        });
      }
    } finally {
      this.isSyncing = false;
      this.notify();
    }

    return { synced, failed, skippedOffline: false };
  }
}

export const syncEngine = new SyncEngine();

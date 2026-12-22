import { SyncStatus } from '@lcw/shared';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwBottomNav,
  LcwButton,
  LcwCard,
  LcwOnlineStatusBanner,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import {
  offlineDb,
  SyncMediaRow,
  SyncOperationRow,
} from '../../database/sqlite';
import { LCWSyncLoader } from '../../components/LcwLoaders';
import { useTechnicianAuth } from '../../services/auth-context';
import { syncEngine } from '../../sync/sync-engine';

export function OfflineSyncStatusScreen({ navigation }: { navigation?: any }) {
  const { t } = useTranslation();
  const { contentWidth, gutter } = useLcwResponsiveLayout();
  const { session } = useTechnicianAuth();
  const [ops, setOps] = useState<SyncOperationRow[]>([]);
  const [mediaQueue, setMediaQueue] = useState<SyncMediaRow[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [queueTab, setQueueTab] = useState<'PENDING'|'FAILED'|'SYNCED'>('PENDING');
  const [legacyDrafts, setLegacyDrafts] = useState(0);

  const loadQueue = useCallback(async () => {
    const [allOps, allMedia] = await Promise.all([
      offlineDb.getAllSyncOperations(),
      offlineDb.getAllSyncMedia(),
    ]);
    setOps([...allOps].reverse());
    setMediaQueue(allMedia);
    setLegacyDrafts(await offlineDb.getUnownedPendingCount());
  }, []);

  useEffect(() => {
    loadQueue();
    const unsub = syncEngine.subscribe(() => {
      loadQueue();
    });
    return () => {
      unsub();
    };
  }, [loadQueue]);

  async function handleSyncNow(operationIds?: string[]) {
    if (syncing) return;
    setSyncing(true);
    setLastResult(null);
    const res = await syncEngine.syncNow({ pull: false, operationIds }).catch(() => null);
    await loadQueue();
    if (res?.skippedOffline) {
      setLastResult(t('account.sync.offlineResult'));
    } else if (res) {
      setLastResult(
        t('account.sync.completeResult', {
          synced: res.synced,
          failed: res.failed,
        }),
      );
    }
    if (!res) setLastResult('Sync could not complete. Your saved submissions are retained.');
    setSyncing(false);
  }

  async function handleRetryOne(operationId: string) {
    await offlineDb.retryOperation(operationId);
    await handleSyncNow([operationId]);
  }

  const failed = (o: SyncOperationRow) => [SyncStatus.FAILED, SyncStatus.RETRY_REQUIRED].includes(o.sync_status);
  const pendingOpsCount = ops.filter((o) => o.sync_status !== SyncStatus.SYNCED).length;
  const failedCount = ops.filter(failed).length;
  const completedCount = ops.filter(o => o.sync_status === SyncStatus.SYNCED).length;
  const visibleOps = ops.filter(o => queueTab === 'SYNCED' ? o.sync_status === SyncStatus.SYNCED : queueTab === 'FAILED' ? failed(o) : o.sync_status !== SyncStatus.SYNCED && !failed(o));
  const pendingMediaCount = mediaQueue.filter((m) => m.sync_status !== SyncStatus.SYNCED).length;

  return (
    <View style={styles.container}>
      <FlatList
        data={visibleOps}
        keyExtractor={(item) => item.operation_id}
        contentContainerStyle={[
          styles.list,
          {
            width: '100%',
            maxWidth: contentWidth,
            alignSelf: 'center',
            padding: gutter,
          },
        ]}
        ListHeaderComponent={
          <View>
            <LcwOnlineStatusBanner pendingSyncCount={pendingOpsCount} />
            <LcwCard>
              <Text style={styles.title}>{t('account.sync.title')}</Text>
              {legacyDrafts > 0 && <Text style={styles.sub}>{legacyDrafts} older drafts are preserved but need LCW recovery to confirm their owner.</Text>}
              <Text style={styles.sub}>
                {t('account.sync.lastSynced', {
                  value: session?.lastSyncedAt
                    ? new Date(session.lastSyncedAt).toLocaleString()
                    : t('common.notYetSynced'),
                })}
              </Text>
              <View style={styles.summaryRow}>
                {([['PENDING','Pending',pendingOpsCount-failedCount],['FAILED','Retry',failedCount],['SYNCED','Synced',completedCount]] as const).map(([key,label,count]) => <TouchableOpacity accessibilityRole="tab" accessibilityState={{selected:queueTab===key}} key={key} onPress={() => setQueueTab(key)} style={[styles.summaryTile,queueTab===key && styles.summarySelected]}><Text style={styles.summaryCount}>{count}</Text><Text style={styles.summaryLabel}>{label}</Text></TouchableOpacity>)}
              </View>
              <Text style={styles.queueStats}>
                {t('account.sync.stats', {
                  ops: pendingOpsCount,
                  media: pendingMediaCount,
                })}
              </Text>
              <Text style={styles.note}>{t('account.sync.note')}</Text>
              {lastResult && <Text style={styles.resultNotice}>{lastResult}</Text>}
              {syncing && (
                <View style={styles.syncLoaderWrap}>
                  <LCWSyncLoader
                    backgroundMode="white"
                    message={t('field.uploadHub.retrying')}
                  />
                </View>
              )}
              <LcwButton
                title={t('account.sync.syncNowBtn')}
                onPress={() => handleSyncNow()}
                loading={syncing}
                disabled={pendingOpsCount === 0}
                variant="blue"
              />
            </LcwCard>
          </View>
        }
        ListEmptyComponent={
          <LcwCard>
            <Text style={styles.empty}>{t('account.sync.empty')}</Text>
          </LcwCard>
        }
        renderItem={({ item }) => {
          const itemMedia = mediaQueue.filter(
            (m) => m.operation_id === item.operation_id,
          );
          const canRetry = [
            SyncStatus.FAILED,
            SyncStatus.RETRY_REQUIRED,
          ].includes(item.sync_status);

          return (
            <LcwCard>
              <View style={styles.rowBetween}>
                <Text style={styles.opType}>
                  {item.entity_type.replace(/_/g, ' ')}
                </Text>
                <LcwBadge text={item.sync_status} />
              </View>
              <Text style={styles.opId}>
                {t('account.sync.opId', { id: item.operation_id })}
              </Text>
              <Text style={styles.date}>
                {t('account.sync.created', {
                  date: new Date(item.created_at).toLocaleString(),
                })}
                {item.synced_at
                  ? t('account.sync.syncedAt', {
                      date: new Date(item.synced_at).toLocaleString(),
                    })
                  : ''}
              </Text>
              {itemMedia.length > 0 && (
                <Text style={styles.mediaSummary}>
                  {t('account.sync.mediaSummary', {
                    total: itemMedia.length,
                    uploaded: itemMedia.filter(
                      (m) => m.sync_status === SyncStatus.SYNCED,
                    ).length,
                  })}
                </Text>
              )}
              {item.last_error && (
                <Text style={styles.err}>
                  {t('account.sync.error', { error: item.last_error })}
                </Text>
              )}
              {canRetry && (
                <TouchableOpacity
                  disabled={syncing}
                  onPress={() => handleRetryOne(item.operation_id)}
                  style={styles.retryBtn}
                >
                  <Text style={styles.retryText}>{t('account.sync.retryBtn')}</Text>
                </TouchableOpacity>
              )}
            </LcwCard>
          );
        }}
      />

      {navigation && (
        <LcwBottomNav
          activeTab="SYNC"
          navigation={navigation}
          pendingSyncCount={pendingOpsCount}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  summaryRow:{flexDirection:'row',gap:7,marginVertical:12},
  summaryTile:{flex:1,borderRadius:10,backgroundColor:'#F0F5F8',padding:11,alignItems:'center',borderWidth:1,borderColor:'#DDE8EF'},
  summarySelected:{borderColor:colors.SECONDARY_BLUE,backgroundColor:'#E5F4FB'},
  summaryCount:{fontSize:22,fontWeight:'800',color:colors.PRIMARY_NAVY},
  summaryLabel:{fontSize:12,color:colors.TEXT_MUTED,fontWeight:'600'},
  container: { flex: 1, backgroundColor: colors.LIGHT_BACKGROUND },
  list: { flexGrow: 1 },
  title: { fontSize: 18, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
    marginTop: 4,
  },
  queueStats: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginTop: 6,
  },
  note: {
    fontSize: 12,
    color: colors.TEXT_MUTED,
    marginVertical: 8,
    lineHeight: 18,
  },
  resultNotice: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
    marginBottom: 4,
  },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  opType: { fontSize: 14, fontWeight: '800', color: colors.PRIMARY_NAVY },
  opId: { fontSize: 11, color: colors.TEXT_MUTED, marginTop: 4 },
  date: { fontSize: 11, color: colors.TEXT_BODY, marginTop: 4 },
  mediaSummary: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
    marginTop: 4,
  },
  err: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ACCENT_RED,
    marginTop: 6,
  },
  retryBtn: {
    marginTop: 8,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.SECONDARY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncLoaderWrap: {
    marginBottom: 10,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
  },
});


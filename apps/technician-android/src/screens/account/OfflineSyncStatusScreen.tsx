import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
} from '../../components/LcwUi';
import { offlineDb, SyncOperationRow } from '../../database/sqlite';
import { useTechnicianAuth } from '../../services/auth-context';
import { syncEngine } from '../../sync/sync-engine';

export function OfflineSyncStatusScreen() {
  const { session } = useTechnicianAuth();
  const [ops, setOps] = useState<SyncOperationRow[]>([]);
  const [syncing, setSyncing] = useState(false);

  const loadQueue = useCallback(async () => {
    const all = await offlineDb.getAllSyncOperations();
    setOps([...all].reverse());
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

  async function handleSyncNow() {
    setSyncing(true);
    await syncEngine.syncNow().catch(() => {});
    await loadQueue();
    setSyncing(false);
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={ops}
        keyExtractor={(item) => item.operation_id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <LcwCard>
            <Text style={styles.title}>Offline Synchronization Queue</Text>
            <Text style={styles.sub}>
              Last Synced:{' '}
              {session?.lastSyncedAt
                ? new Date(session.lastSyncedAt).toLocaleString()
                : 'Not yet synced'}
            </Text>
            <Text style={styles.note}>
              Android WorkManager schedules background sync when connected,
              subject to Android battery optimization rules. Local unsynced data
              is never deleted before server confirmation.
            </Text>
            <LcwButton
              title="Sync Now"
              onPress={handleSyncNow}
              loading={syncing}
              variant="blue"
            />
          </LcwCard>
        }
        ListEmptyComponent={
          <LcwCard>
            <Text style={styles.empty}>All caught up — no sync operations recorded.</Text>
          </LcwCard>
        }
        renderItem={({ item }) => (
          <LcwCard>
            <View style={styles.rowBetween}>
              <Text style={styles.opType}>{item.entity_type.replace(/_/g, ' ')}</Text>
              <LcwBadge text={item.sync_status} />
            </View>
            <Text style={styles.opId}>Op ID: {item.operation_id}</Text>
            <Text style={styles.date}>
              Created: {new Date(item.created_at).toLocaleString()}
              {item.synced_at
                ? ` • Synced: ${new Date(item.synced_at).toLocaleString()}`
                : ''}
            </Text>
            {item.last_error && (
              <Text style={styles.err}>Error: {item.last_error}</Text>
            )}
          </LcwCard>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.LIGHT_BACKGROUND },
  list: { padding: 16 },
  title: { fontSize: 18, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE, marginTop: 4 },
  note: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 8, lineHeight: 17 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  opType: { fontSize: 14, fontWeight: '700', color: colors.PRIMARY_NAVY },
  opId: { fontSize: 11, color: colors.TEXT_MUTED, marginTop: 4 },
  date: { fontSize: 11, color: colors.TEXT_BODY, marginTop: 4 },
  err: { fontSize: 12, color: colors.PRIMARY_NAVY, fontWeight: '600', marginTop: 6 },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
});

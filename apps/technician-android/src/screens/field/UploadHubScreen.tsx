import { SyncStatus } from '@lcw/shared';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwScreenContainer,
} from '../../components/LcwUi';
import {
  CachedJobRow,
  offlineDb,
  SyncMediaRow,
} from '../../database/sqlite';
import { LCWSyncLoader } from '../../components/LcwLoaders';
import { syncEngine } from '../../sync/sync-engine';

export function UploadHubScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [mediaQueue, setMediaQueue] = useState<SyncMediaRow[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    const [j, m] = await Promise.all([
      offlineDb.getCachedJobs(),
      offlineDb.getAllSyncMedia(),
    ]);
    setJobs(j.filter((row) => row.status !== 'COMPLETED'));
    if (j.length > 0 && !selectedJobId) {
      setSelectedJobId(j[0].id);
    }
    setMediaQueue([...m].reverse());
  }, [selectedJobId]);

  useEffect(() => {
    load();
    const unsub = syncEngine.subscribe(() => {
      load();
    });
    return () => {
      unsub();
    };
  }, [load]);

  async function handleRetryFailed() {
    setSyncing(true);
    const failedOps = mediaQueue
      .filter((m) => [SyncStatus.FAILED, SyncStatus.RETRY_REQUIRED].includes(m.sync_status))
      .map((m) => m.operation_id);
    for (const opId of new Set(failedOps)) {
      await offlineDb.retryOperation(opId);
    }
    await syncEngine.syncNow({ pull: false, operationIds: [...new Set(failedOps)] }).catch(() => {});
    await load();
    setSyncing(false);
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.title}>{t('field.uploadHub.title')}</Text>
        <Text style={styles.sub}>{t('field.uploadHub.sub')}</Text>

        {jobs.length === 0 ? (
          <Text style={styles.empty}>{t('field.uploadHub.noActiveJobs')}</Text>
        ) : (
          <>
            <Text style={styles.label}>
              {t('field.uploadHub.selectTargetJob')}
            </Text>
            <View style={styles.chips}>
              {jobs.slice(0, 6).map((j) => (
                <TouchableOpacity
                  key={j.id}
                  onPress={() => setSelectedJobId(j.id)}
                  style={[
                    styles.chip,
                    selectedJobId === j.id ? styles.chipActive : styles.chipInactive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selectedJobId === j.id
                        ? styles.chipTextActive
                        : styles.chipTextInactive,
                    ]}
                  >
                    {j.job_code}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <LcwButton
              title={t('field.uploadHub.openCapture')}
              disabled={!selectedJobId}
              onPress={() =>
                navigation.navigate('PhotoUpload', { jobId: selectedJobId })
              }
              variant="blue"
            />
          </>
        )}
      </LcwCard>

      <LcwCard>
        <View style={styles.rowBetween}>
          <Text style={styles.sectionHeading}>
            {t('field.uploadHub.queueTitle', { count: mediaQueue.length })}
          </Text>
          {mediaQueue.some((m) =>
            [SyncStatus.FAILED, SyncStatus.RETRY_REQUIRED].includes(m.sync_status),
          ) && (
            <TouchableOpacity onPress={handleRetryFailed}>
              <Text style={styles.retryLink}>
                {syncing
                  ? t('field.uploadHub.retrying')
                  : t('field.uploadHub.retryFailed')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        {syncing && (
          <View style={styles.syncBanner}>
            <LCWSyncLoader
              backgroundMode="white"
              message={t('field.uploadHub.retrying')}
            />
          </View>
        )}
        {mediaQueue.length === 0 ? (
          <Text style={styles.empty}>{t('field.uploadHub.emptyQueue')}</Text>
        ) : (
          mediaQueue.slice(0, 15).map((item) => (
            <View key={item.media_id} style={styles.queueRow}>
              <View style={styles.queueInfo}>
                <Text style={styles.fileName} numberOfLines={1}>
                  {item.file_name}
                </Text>
                <Text style={styles.meta}>
                  {t('field.uploadHub.itemMeta', {
                    tag: item.tag,
                    retries: item.retry_count,
                  })}
                </Text>
                {item.last_error && (
                  <Text style={styles.err}>{item.last_error}</Text>
                )}
              </View>
              <LcwBadge text={item.sync_status} />
            </View>
          ))
        )}
      </LcwCard>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 8, lineHeight: 18 },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 8,
  },
  chipActive: { backgroundColor: colors.SECONDARY_BLUE },
  chipInactive: { backgroundColor: colors.LIGHT_BACKGROUND },
  chipText: { fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: colors.WHITE },
  chipTextInactive: { color: colors.PRIMARY_NAVY },
  empty: { fontSize: 13, color: colors.TEXT_MUTED },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionHeading: { fontSize: 15, fontWeight: '800', color: colors.PRIMARY_NAVY },
  syncBanner: { marginBottom: 10 },
  retryLink: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
  queueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER_SUBTLE,
    gap: 8,
  },
  queueInfo: { flex: 1 },
  fileName: { fontSize: 13, fontWeight: '700', color: colors.PRIMARY_NAVY },
  meta: { fontSize: 11, color: colors.TEXT_MUTED, marginTop: 2 },
  err: { fontSize: 11, color: colors.ACCENT_RED, marginTop: 2 },
});

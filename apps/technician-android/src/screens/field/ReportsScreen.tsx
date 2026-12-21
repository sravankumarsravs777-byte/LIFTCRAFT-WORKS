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
  SyncOperationRow,
} from '../../database/sqlite';
import { syncEngine } from '../../sync/sync-engine';

export function ReportsScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [reportOps, setReportOps] = useState<SyncOperationRow[]>([]);
  const [activeJobs, setActiveJobs] = useState<CachedJobRow[]>([]);

  const load = useCallback(async () => {
    const [ops, jobs] = await Promise.all([
      offlineDb.getAllSyncOperations(),
      offlineDb.getCachedJobs(),
    ]);
    setReportOps(
      ops.filter((o) => o.entity_type === 'SITE_REPORT').reverse(),
    );
    setActiveJobs(jobs.filter((j) => j.status !== 'COMPLETED'));
  }, []);

  useEffect(() => {
    load();
    const unsub = syncEngine.subscribe(() => {
      load();
    });
    return () => {
      unsub();
    };
  }, [load]);

  async function handleRetry(operationId: string) {
    await offlineDb.retryOperation(operationId);
    await syncEngine.syncNow({ pull: false, operationIds: [operationId] }).catch(() => {});
    await load();
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.title}>{t('field.reports.title')}</Text>
        <Text style={styles.sub}>{t('field.reports.sub')}</Text>
        {activeJobs.length > 0 && (
          <LcwButton
            title={t('field.reports.newReportBtn', {
              jobCode: activeJobs[0].job_code,
            })}
            onPress={() =>
              navigation.navigate('SiteReport', { jobId: activeJobs[0].id })
            }
            variant="blue"
          />
        )}
      </LcwCard>

      {reportOps.length === 0 ? (
        <LcwCard>
          <Text style={styles.empty}>{t('field.reports.empty')}</Text>
        </LcwCard>
      ) : (
        reportOps.map((op) => {
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(op.payload_json) as Record<string, unknown>;
          } catch {
            // Ignore malformed payload
          }
          const canRetry = [
            SyncStatus.FAILED,
            SyncStatus.RETRY_REQUIRED,
          ].includes(op.sync_status);

          return (
            <LcwCard key={op.operation_id}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>
                  {parsed.reportType
                    ? t(`field.siteReport.types.${String(parsed.reportType)}`, {
                        defaultValue: String(parsed.reportType).replace(/_/g, ' '),
                      })
                    : t('nav.siteReport')}
                </Text>
                <LcwBadge text={op.sync_status} />
              </View>
              <Text style={styles.summary}>
                {String(parsed.summary || t('field.reports.noSummary'))}
              </Text>
              {parsed.customerSignOffName ? (
                <Text style={styles.meta}>
                  {t('field.reports.signedBy', {
                    name: String(parsed.customerSignOffName),
                  })}
                </Text>
              ) : null}
              <Text style={styles.meta}>
                {t('field.reports.createdAt', {
                  date: new Date(op.created_at).toLocaleString(),
                })}
              </Text>
              {op.last_error && (
                <Text style={styles.err}>
                  {t('field.reports.errorPrefix', { error: op.last_error })}
                </Text>
              )}
              {canRetry && (
                <TouchableOpacity
                  style={styles.retryBtn}
                  onPress={() => handleRetry(op.operation_id)}
                >
                  <Text style={styles.retryText}>
                    {t('field.reports.retryUpload')}
                  </Text>
                </TouchableOpacity>
              )}
            </LcwCard>
          );
        })
      )}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 6, lineHeight: 18 },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  summary: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginVertical: 6,
  },
  meta: { fontSize: 11, color: colors.TEXT_MUTED },
  err: { fontSize: 12, color: colors.ACCENT_RED, marginTop: 4 },
  retryBtn: {
    marginTop: 8,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.SECONDARY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
});

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { colors, LcwButton, LcwCard } from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { captureSingleGpsFix } from '../../services/gps';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

export function GpsCheckInScreen({
  route,
  navigation,
}: {
  route: { params: { jobId: string; jobCode: string } };
  navigation: any;
}) {
  const { t } = useTranslation();
  const { jobId, jobCode } = route.params;
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [failureReason, setFailureReason] = useState<string | null>(null);

  async function handleCheckIn() {
    setBusy(true);
    setStatusMsg(null);
    setFailureReason(null);

    const fix = await captureSingleGpsFix();
    if (fix.ok) {
      const operationId = generateOperationId('gps-in');
      await offlineDb.enqueueOperation({
        operationId,
        entityType: 'GPS_CHECKIN',
        payload: {
          jobId,
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracyMeters: fix.accuracyMeters,
        },
      });
      await syncEngine.syncNow({ pull: false, operationIds: [operationId] }).catch(() => {});
      setStatusMsg(
        t('field.gps.checkInRecorded', {
          lat: fix.latitude.toFixed(5),
          lng: fix.longitude.toFixed(5),
          accuracy: fix.accuracyMeters,
        }),
      );
    } else {
      setFailureReason(fix.failureReason);
      setStatusMsg(fix.message);
    }
    setBusy(false);
  }

  async function handleReportFailure() {
    if (!failureReason) return;
    setBusy(true);
    const operationId = generateOperationId('gps-fail');
    await offlineDb.enqueueOperation({
      operationId,
      entityType: 'GPS_FAILURE',
      payload: { jobId, failureReason },
    });
    await syncEngine.syncNow({ pull: false, operationIds: [operationId] }).catch(() => {});
    setBusy(false);
    navigation.goBack();
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.title}>{t('field.gps.checkInTitle')}</Text>
        <Text style={styles.sub}>
          {t('field.gps.checkInSub', { jobCode })}
        </Text>

        {statusMsg && <Text style={styles.info}>{statusMsg}</Text>}

        <LcwButton
          title={t('field.gps.captureCheckInBtn')}
          onPress={handleCheckIn}
          loading={busy}
          variant="blue"
        />

        {failureReason && (
          <LcwButton
            title={t('field.gps.logFailureBtn', { reason: failureReason })}
            onPress={handleReportFailure}
            variant="outline"
          />
        )}
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  title: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 13, color: colors.TEXT_MUTED, marginVertical: 8 },
  info: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    padding: 12,
    borderRadius: 8,
    marginVertical: 10,
    fontSize: 13,
    fontWeight: '600',
    color: colors.PRIMARY_NAVY,
  },
});

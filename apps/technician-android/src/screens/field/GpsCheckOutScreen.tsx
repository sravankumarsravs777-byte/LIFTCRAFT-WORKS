import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, LcwButton, LcwCard } from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { captureSingleGpsFix } from '../../services/gps';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

export function GpsCheckOutScreen({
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

  async function handleCheckOut() {
    if(busy)return;
    setBusy(true);
    setStatusMsg(null);
    setFailureReason(null);

    const fix = await captureSingleGpsFix();
    if (fix.ok) {
      const opId = generateOperationId('gps-out');
      await offlineDb.enqueueOperation({
        operationId: opId,
        entityType: 'GPS_CHECKOUT',
        payload: {
          jobId,
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracyMeters: fix.accuracyMeters,
        },
      });
      const result=await syncEngine.syncNow({pull:false,operationIds:[opId]}).catch(()=>null);
      setStatusMsg(
        (!result || result.skippedOffline || result.failed>0 || result.synced===0 ? 'Saved locally. Open Sync Center to send this record. ' : '') + t('field.gps.checkOutRecorded', {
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
    const opId = generateOperationId('gps-fail');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'GPS_FAILURE',
      payload: { jobId, failureReason },
    });
    await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    setBusy(false);
    navigation.goBack();
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={{backgroundColor:'#E4F2F8',padding:18,borderRadius:16,marginBottom:14}}><Text style={{fontSize:12,fontWeight:'700',color:colors.SECONDARY_BLUE}}>SITE ATTENDANCE</Text><Text style={{fontSize:21,fontWeight:'800',color:colors.PRIMARY_NAVY,marginTop:6}}>{jobCode}</Text><Text style={{fontSize:13,color:colors.TEXT_BODY,marginTop:6}}>Location is captured only when you confirm.</Text></View>
      <LcwCard>
        <Text style={styles.title}>{t('field.gps.checkOutTitle')}</Text>
        <Text style={styles.sub}>
          {t('field.gps.checkOutSub', { jobCode })}
        </Text>

        {statusMsg && <Text style={styles.info}>{statusMsg}</Text>}

        <LcwButton
          title={t('field.gps.captureCheckOutBtn')}
          onPress={handleCheckOut}
          loading={busy}
          variant="navy"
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


import { BusinessDivision } from '@lcw/shared';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, Text, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwBottomNav,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { parseScannedAssetPayload } from '../../services/job-lifecycle';
import { pickFromCamera, PickedImageFile } from '../../services/media';

export function QrScannerScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [scanInput, setScanInput] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<PickedImageFile | null>(null);
  const [matchMsg, setMatchMsg] = useState<string | null>(null);

  async function handleLookup() {
    setMatchMsg(null);
    const parsed = parseScannedAssetPayload(scanInput);
    if (!parsed.code) {
      setMatchMsg(t('field.qrScanner.invalidCode'));
      return;
    }

    const [jobs, sites, asset] = await Promise.all([
      offlineDb.getCachedJobs(),
      offlineDb.getCachedSites(),
      offlineDb.getCachedAssetByCode(parsed.code),
    ]);

    const matchedJob = jobs.find(
      (j) =>
        j.job_code.toUpperCase() === parsed.code.toUpperCase() ||
        j.id === parsed.code,
    );
    if (matchedJob) {
      navigation.navigate('JobDetails', { jobId: matchedJob.id });
      return;
    }

    const matchedSite = sites.find(
      (s) =>
        s.site_code.toUpperCase() === parsed.code.toUpperCase() ||
        s.id === parsed.code,
    );
    if (matchedSite) {
      navigation.navigate('SiteDetails', { siteId: matchedSite.id });
      return;
    }

    if (asset) {
      if (asset.division === BusinessDivision.CCTV_SECURITY) {
        navigation.navigate('CctvSecurityModule');
      } else if (asset.division === BusinessDivision.ELECTRICAL) {
        navigation.navigate('ElectricalModule');
      } else {
        navigation.navigate('ElevatorsModule');
      }
      return;
    }

    setMatchMsg(
      t('field.qrScanner.noMatch', {
        code: parsed.code,
        kind: parsed.kind,
      }),
    );
  }

  async function handleCaptureTagPhoto() {
    const photo = await pickFromCamera();
    if (photo) {
      setCapturedPhoto(photo);
      setMatchMsg(t('field.qrScanner.photoCaptured'));
    }
  }

  return (
    <LcwScreenContainer
      footer={<LcwBottomNav activeTab="SCAN" navigation={navigation} />}
    >
      <LcwCard>
        <Text style={styles.title}>{t('field.qrScanner.title')}</Text>
        <Text style={styles.sub}>{t('field.qrScanner.sub')}</Text>

        <View style={styles.badgeRow}>
          <LcwBadge text="LCW-JOB-..." />
          <LcwBadge text="ELV-..." />
          <LcwBadge text="CCTV-..." />
          <LcwBadge text="ELEC-..." />
        </View>

        <LcwButton
          title={t('field.qrScanner.captureBtn')}
          onPress={handleCaptureTagPhoto}
          variant="blue"
        />

        {capturedPhoto && (
          <View style={styles.previewWrap}>
            <Image
              source={{ uri: capturedPhoto.uri }}
              style={styles.previewImg}
              resizeMode="cover"
            />
          </View>
        )}

        <LcwInput
          label={t('field.qrScanner.inputLabel')}
          value={scanInput}
          onChangeText={setScanInput}
          autoCapitalize="characters"
          placeholder={t('field.qrScanner.inputPlaceholder')}
        />

        {matchMsg && <Text style={styles.info}>{matchMsg}</Text>}

        <LcwButton
          title={t('field.qrScanner.openWorkflowBtn')}
          onPress={handleLookup}
          variant="navy"
        />
      </LcwCard>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 8, lineHeight: 18 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  previewWrap: { marginVertical: 10, alignItems: 'center' },
  previewImg: { width: 140, height: 140, borderRadius: 12 },
  info: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
    marginBottom: 8,
  },
});

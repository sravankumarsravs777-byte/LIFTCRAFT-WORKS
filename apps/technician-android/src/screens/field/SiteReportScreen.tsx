import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
  LcwSignaturePad,
  SignatureCaptureValue,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

const REPORT_TYPES = [
  'PROGRESS_REPORT',
  'COMPLETION_REPORT',
  'ADDITIONAL_WORK_REQUEST',
] as const;

export function SiteReportScreen({
  route,
  navigation,
}: {
  route: { params: { jobId: string } };
  navigation: any;
}) {
  const { t } = useTranslation();
  const { jobId } = route.params;
  const [reportType, setReportType] =
    useState<(typeof REPORT_TYPES)[number]>('PROGRESS_REPORT');
  const [summary, setSummary] = useState('');
  const [customerSignOffName, setCustomerSignOffName] = useState('');
  const [customerSignOffMobile, setCustomerSignOffMobile] = useState('');
  const [customerSignatureNote, setCustomerSignatureNote] = useState('');
  const [signature, setSignature] = useState<SignatureCaptureValue | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if(saving)return;
    setErrorMsg(null);
    if (!summary.trim()) {
      setErrorMsg(t('field.siteReport.missingSummary'));
      return;
    }
    if (reportType === 'COMPLETION_REPORT' && (!signature || !customerSignOffName.trim())) {
      setErrorMsg(t('field.siteReport.missingCompletionProof'));
      return;
    }

    setSaving(true);
    const sigSummary = signature
      ? `Touch signature captured (${signature.strokeCount} strokes, ${signature.pointCount} pts @ ${signature.capturedAt})${
          customerSignatureNote.trim() ? ` — ${customerSignatureNote.trim()}` : ''
        }`
      : customerSignatureNote.trim() || undefined;

    const opId = generateOperationId('rep');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'SITE_REPORT',
      payload: {
        jobId,
        reportType,
        summary: summary.trim(),
        customerSignOffName: customerSignOffName.trim() || undefined,
        customerSignOffMobile: customerSignOffMobile.trim() || undefined,
        customerSignatureNote: sigSummary,
        customerSignatureJson: signature?.strokesJson,
      },
    });


    await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    setSaving(false);
    navigation.goBack();
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.title}>{t('field.siteReport.title')}</Text>
        <View style={styles.chips}>
          {REPORT_TYPES.map((typeKey) => (
            <TouchableOpacity
              key={typeKey}
              onPress={() => setReportType(typeKey)}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    reportType === typeKey
                      ? colors.SECONDARY_BLUE
                      : colors.LIGHT_BACKGROUND,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipLabel,
                  reportType === typeKey
                    ? styles.chipLabelActive
                    : styles.chipLabelInactive,
                ]}
              >
                {t(`field.siteReport.types.${typeKey}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {errorMsg && <Text style={styles.err}>{errorMsg}</Text>}

        <LcwInput
          label={t('field.siteReport.summaryLabel')}
          multiline
          numberOfLines={5}
          value={summary}
          onChangeText={setSummary}
          placeholder={t('field.siteReport.summaryPlaceholder')}
        />

        <LcwInput
          label={t('field.siteReport.signatoryNameLabel')}
          value={customerSignOffName}
          onChangeText={setCustomerSignOffName}
          placeholder={t('field.siteReport.signatoryNamePlaceholder')}
        />

        <LcwInput
          label={t('field.siteReport.signatoryMobileLabel')}
          keyboardType="phone-pad"
          value={customerSignOffMobile}
          onChangeText={setCustomerSignOffMobile}
          placeholder={t('field.siteReport.signatoryMobilePlaceholder')}
        />

        {reportType === 'COMPLETION_REPORT' && <View style={{backgroundColor:'#E4F2F8',borderRadius:12,padding:12,marginBottom:14}}><Text style={{fontWeight:'800',color:colors.PRIMARY_NAVY,fontSize:16}}>Customer sign-off</Text><Text style={{color:colors.TEXT_BODY,fontSize:13,marginTop:4}}>Customer confirms work; supervisor reviews before completion.</Text></View>}
        <LcwSignaturePad onSignatureChange={setSignature} />

        <LcwInput
          label={t('field.siteReport.signOffNoteLabel')}
          value={customerSignatureNote}
          onChangeText={setCustomerSignatureNote}
          placeholder={t('field.siteReport.signOffNotePlaceholder')}
        />

        <LcwButton
          title={t('field.siteReport.saveBtn')}
          onPress={handleSubmit}
          loading={saving}
          variant="blue"
        />
      </LcwCard>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginBottom: 12,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 8,
  },
  chipLabel: { fontSize: 11, fontWeight: '700' },
  chipLabelActive: { color: colors.WHITE },
  chipLabelInactive: { color: colors.PRIMARY_NAVY },
  err: {
    backgroundColor: '#FEF2F2',
    color: colors.ACCENT_RED,
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    fontSize: 12,
    fontWeight: '700',
  },
});


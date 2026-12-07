import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, LcwButton, LcwCard, LcwInput } from '../../components/LcwUi';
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
  const { jobId } = route.params;
  const [reportType, setReportType] =
    useState<(typeof REPORT_TYPES)[number]>('PROGRESS_REPORT');
  const [summary, setSummary] = useState('');
  const [customerSignOffName, setCustomerSignOffName] = useState('');
  const [customerSignOffMobile, setCustomerSignOffMobile] = useState('');
  const [customerSignatureNote, setCustomerSignatureNote] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if (!summary.trim()) return;
    setSaving(true);
    await offlineDb.enqueueOperation({
      operationId: generateOperationId('rep'),
      entityType: 'SITE_REPORT',
      payload: {
        jobId,
        reportType,
        summary: summary.trim(),
        customerSignOffName: customerSignOffName.trim() || undefined,
        customerSignOffMobile: customerSignOffMobile.trim() || undefined,
        customerSignatureNote: customerSignatureNote.trim() || undefined,
      },
    });
    await syncEngine.syncNow().catch(() => {});
    setSaving(false);
    navigation.goBack();
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.title}>Submit Site Report</Text>
        <View style={styles.chips}>
          {REPORT_TYPES.map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setReportType(t)}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    reportType === t
                      ? colors.SECONDARY_BLUE
                      : colors.LIGHT_BACKGROUND,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipLabel,
                  reportType === t
                    ? styles.chipLabelActive
                    : styles.chipLabelInactive,
                ]}
              >
                {t.replace(/_/g, ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <LcwInput
          label="Report Summary *"
          multiline
          numberOfLines={5}
          value={summary}
          onChangeText={setSummary}
          placeholder="Work completed, client remarks, or additional work details..."
        />

        <LcwInput
          label="Customer Signatory Name (Optional)"
          value={customerSignOffName}
          onChangeText={setCustomerSignOffName}
          placeholder="Name of site representative confirming work"
        />

        <LcwInput
          label="Customer Signatory Mobile (Optional)"
          keyboardType="phone-pad"
          value={customerSignOffMobile}
          onChangeText={setCustomerSignOffMobile}
          placeholder="10-digit mobile number"
        />

        <LcwInput
          label="Customer Confirmation / Signature Note"
          value={customerSignatureNote}
          onChangeText={setCustomerSignatureNote}
          placeholder="e.g., Inspected & verified satisfied by site supervisor"
        />

        <LcwButton
          title="Save Site Report"
          onPress={handleSubmit}
          loading={saving}
          variant="blue"
        />
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  title: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  chipLabel: { fontSize: 11, fontWeight: '700' },
  chipLabelActive: { color: colors.WHITE },
  chipLabelInactive: { color: colors.PRIMARY_NAVY },
});

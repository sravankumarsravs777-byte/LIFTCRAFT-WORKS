import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProgressStatus } from '@lcw/shared';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { formatStatusLabel } from '../../i18n';
import { captureSingleGpsFix } from '../../services/gps';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

const PROGRESS_OPTIONS = Object.values(ProgressStatus).filter((status) => status !== ProgressStatus.WORK_COMPLETED);

export function WorkProgressScreen({
  route,
  navigation,
}: {
  route: { params: { jobId: string; jobCode: string } };
  navigation: any;
}) {
  const { t } = useTranslation();
  const { jobId, jobCode } = route.params;
  const [selected, setSelected] = useState<ProgressStatus>(
    ProgressStatus.WORK_IN_PROGRESS,
  );
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    const fix = await captureSingleGpsFix().catch(() => null);
    const opId = generateOperationId('prog');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'SITE_PROGRESS',
      payload: {
        jobId,
        progressStatus: selected,
        notes: notes.trim() || undefined,
        gpsSnapshot:
          fix && fix.ok
            ? {
                lat: fix.latitude,
                lng: fix.longitude,
                accuracyMeters: fix.accuracyMeters,
                capturedAt: fix.capturedAt,
              }
            : undefined,
      },
    });
    await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    setSaving(false);
    navigation.goBack();
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.title}>{t('field.workProgress.title')}</Text>
        <Text style={styles.sub}>
          {t('field.workProgress.sub', { jobCode })}
        </Text>

        <View style={styles.options}>
          {PROGRESS_OPTIONS.map((st) => {
            const active = selected === st;
            return (
              <TouchableOpacity
                key={st}
                onPress={() => setSelected(st)}
                style={[
                  styles.option,
                  {
                    backgroundColor: active
                      ? colors.SECONDARY_BLUE
                      : colors.LIGHT_BACKGROUND,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.optionLabel,
                    active ? styles.optionLabelActive : styles.optionLabelInactive,
                  ]}
                >
                  {formatStatusLabel(st, t)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <LcwInput
          label={t('field.workProgress.notesLabel')}
          multiline
          numberOfLines={4}
          value={notes}
          onChangeText={setNotes}
          placeholder={t('field.workProgress.notesPlaceholder')}
        />

        <LcwButton
          title={t('field.workProgress.saveBtn')}
          onPress={handleSave}
          loading={saving}
          variant="blue"
        />
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  title: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  option: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  optionLabel: { fontSize: 12, fontWeight: '700' },
  optionLabelActive: { color: colors.WHITE },
  optionLabelInactive: { color: colors.PRIMARY_NAVY },
});

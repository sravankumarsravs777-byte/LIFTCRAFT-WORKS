import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, LcwButton, LcwCard, LcwInput } from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

const DEFAULT_CHECKLIST = [
  { itemId: 'chk-1', label: 'Main isolator & power supply voltage checked' },
  { itemId: 'chk-2', label: 'Door interlocks & infrared curtain verified' },
  { itemId: 'chk-3', label: 'Emergency alarm & ARD lowering tested' },
  { itemId: 'chk-4', label: 'Guide rails, ropes / wiring & earthing inspected' },
];

export function MaintenanceChecklistScreen({
  route,
  navigation,
}: {
  route: { params: { jobId: string; checklistJson?: string } };
  navigation: any;
}) {
  const { jobId, checklistJson } = route.params;
  const items = useMemo(() => {
    try {
      const parsed = checklistJson ? JSON.parse(checklistJson) : [];
      return Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : DEFAULT_CHECKLIST;
    } catch {
      return DEFAULT_CHECKLIST;
    }
  }, [checklistJson]);

  const [answers, setAnswers] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map((i: { itemId: string }) => [i.itemId, true])),
  );
  const [summary, setSummary] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    setSaving(true);
    await offlineDb.enqueueOperation({
      operationId: generateOperationId('chk'),
      entityType: 'SITE_REPORT',
      payload: {
        jobId,
        reportType: 'MAINTENANCE_CHECKLIST',
        summary: summary.trim() || 'Maintenance checklist completed on site',
        checklistResponses: items.map((i: { itemId: string; label: string }) => ({
          itemId: i.itemId,
          label: i.label,
          passed: Boolean(answers[i.itemId]),
        })),
      },
    });
    await syncEngine.syncNow().catch(() => {});
    setSaving(false);
    navigation.goBack();
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.title}>Maintenance Checklist</Text>
        {items.map((item: { itemId: string; label: string }) => (
          <View key={item.itemId} style={styles.row}>
            <Text style={styles.itemLabel}>{item.label}</Text>
            <Switch
              value={Boolean(answers[item.itemId])}
              onValueChange={(v) =>
                setAnswers((prev) => ({ ...prev, [item.itemId]: v }))
              }
              trackColor={{ false: '#CBD5E1', true: colors.SECONDARY_BLUE }}
            />
          </View>
        ))}

        <LcwInput
          label="Checklist Summary / Observations"
          multiline
          numberOfLines={3}
          value={summary}
          onChangeText={setSummary}
          placeholder="Any observations or follow-up notes..."
        />

        <LcwButton
          title="Save Checklist Offline / Sync"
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
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER_SUBTLE,
    gap: 10,
  },
  itemLabel: { flex: 1, fontSize: 13, color: colors.PRIMARY_NAVY },
});

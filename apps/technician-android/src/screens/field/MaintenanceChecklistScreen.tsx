import { BusinessDivision } from '@lcw/shared';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, Text, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import {
  DIVISION_CHECKLISTS,
  DivisionChecklistItem,
} from '../../services/job-lifecycle';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

export function MaintenanceChecklistScreen({
  route,
  navigation,
}: {
  route: {
    params: {
      jobId: string;
      division?: BusinessDivision;
      checklistJson?: string;
    };
  };
  navigation: any;
}) {
  const { t } = useTranslation();
  const { jobId, division = BusinessDivision.LIFTS_ELEVATORS, checklistJson } =
    route.params;

  const items: DivisionChecklistItem[] = useMemo(() => {
    try {
      const parsed = checklistJson ? JSON.parse(checklistJson) : [];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as DivisionChecklistItem[];
      }
    } catch {
      // Fall back to division standard checklist
    }
    return DIVISION_CHECKLISTS[division] || DIVISION_CHECKLISTS[BusinessDivision.LIFTS_ELEVATORS];
  }, [checklistJson, division]);

  const [answers, setAnswers] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map((i) => [i.itemId, !i.critical])),
  );
  const [summary, setSummary] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    setErrorMsg(null);
    const missingCritical = items.filter((i) => i.critical && !answers[i.itemId]);
    if (missingCritical.length > 0) {
      setErrorMsg(
        t('field.checklist.missingCriticalError', {
          count: missingCritical.length,
        }),
      );
      return;
    }

    setSaving(true);
    const operationId = generateOperationId('chk');
    await offlineDb.enqueueOperation({
      operationId,
      entityType: 'SITE_REPORT',
      payload: {
        jobId,
        reportType: 'MAINTENANCE_CHECKLIST',
        summary:
          summary.trim() ||
          `${division.replace(/_/g, ' ')} checklist completed on site`,
        checklistResponses: items.map((i) => ({
          itemId: i.itemId,
          label: i.label,
          passed: Boolean(answers[i.itemId]),
        })),
      },
    });
    await syncEngine.syncNow({ pull: false, operationIds: [operationId] }).catch(() => {});
    setSaving(false);
    navigation.goBack();
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <View style={styles.headerRow}>
          <Text style={styles.title}>{t('field.checklist.title')}</Text>
          <LcwBadge text={division} />
        </View>

        {errorMsg && <Text style={styles.err}>{errorMsg}</Text>}

        {items.map((item) => (
          <View key={item.itemId} style={styles.row}>
            <View style={styles.labelCol}>
              {item.critical && (
                <Text style={styles.mandatory}>
                  {t('field.checklist.mandatoryBadge')}
                </Text>
              )}
              <Text style={styles.itemLabel}>
                {t(`field.checklist.items.${item.itemId}`, {
                  defaultValue: item.label,
                })}
              </Text>
            </View>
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
          label={t('field.checklist.summaryLabel')}
          multiline
          numberOfLines={3}
          value={summary}
          onChangeText={setSummary}
          placeholder={t('field.checklist.summaryPlaceholder')}
        />

        <LcwButton
          title={t('field.checklist.saveBtn')}
          onPress={handleSubmit}
          loading={saving}
          variant="blue"
        />
      </LcwCard>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
  },
  err: {
    backgroundColor: '#FEF2F2',
    color: colors.ACCENT_RED,
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    fontSize: 12,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER_SUBTLE,
  },
  labelCol: { flex: 1, paddingRight: 10 },
  mandatory: {
    fontSize: 9,
    fontWeight: '900',
    color: colors.ACCENT_RED,
    marginBottom: 2,
  },
  itemLabel: { fontSize: 13, color: colors.PRIMARY_NAVY },
});

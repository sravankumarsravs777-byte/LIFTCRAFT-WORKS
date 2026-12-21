import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialStockReportStatus } from '@lcw/shared';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import {
  CachedJobRow,
  CachedMaterialRequestRow,
  offlineDb,
} from '../../database/sqlite';
import { formatStatusLabel } from '../../i18n';
import { pickFromGallery, PickedImageFile } from '../../services/media';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

const STOCK_STATES = Object.values(MaterialStockReportStatus);

export function MaterialRequestScreen({
  route,
}: {
  route: { params?: { jobId?: string; siteId?: string } };
}) {
  const { t } = useTranslation();
  const initialJobId = route?.params?.jobId || '';
  const [mode, setMode] = useState<'REQUEST' | 'RETURN'>('REQUEST');
  const [selectedJobId, setSelectedJobId] = useState(initialJobId);
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [stockState, setStockState] = useState<MaterialStockReportStatus>(
    MaterialStockReportStatus.REQUIRED,
  );
  const [materialName, setMaterialName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<PickedImageFile | null>(null);
  const [requests, setRequests] = useState<CachedMaterialRequestRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    const [reqs, cachedJobs] = await Promise.all([
      offlineDb.getCachedMaterialRequests(),
      offlineDb.getCachedJobs(),
    ]);
    setRequests(reqs);
    setJobs(cachedJobs);
    if (cachedJobs.length > 0) {
      setSelectedJobId((prev) => prev || cachedJobs[0].id);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function queueAction(syncImmediately: boolean) {
    if (!selectedJobId || !materialName.trim() || Number(quantity) <= 0) return;
    setSaving(true);
    setNotice(null);
    const opId = generateOperationId(mode === 'RETURN' ? 'matret' : 'mat');

    if (mode === 'RETURN') {
      await offlineDb.enqueueOperation({
        operationId: opId,
        entityType: 'MATERIAL_RETURN',
        payload: {
          jobId: selectedJobId,
          materialName: materialName.trim(),
          unit: unit.trim() || 'pcs',
          returnedQty: Number(quantity),
          remarks: description.trim() || 'Unused site material returned',
        },
      });
    } else {
      await offlineDb.enqueueOperation({
        operationId: opId,
        entityType: 'MATERIAL_REQUEST',
        payload: {
          jobId: selectedJobId,
          materialName: materialName.trim(),
          unit: unit.trim() || 'pcs',
          requestedQty: Number(quantity),
          stockStatusReported: stockState,
          description: description.trim() || undefined,
        },
        media: photo
          ? [
              {
                mediaId: `${opId}-img`,
                localFilePath: photo.uri,
                fileName: photo.fileName,
                mimeType: photo.mimeType,
                tag: 'SITE',
              },
            ]
          : [],
      });
    }

    let submitted = false;
    if (syncImmediately) {
      const result = await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => null);
      submitted = result?.synced === 1;
    }
    setNotice(
      submitted
        ? `${mode === 'RETURN' ? 'Material return' : 'Material request'} submitted.`
        : 'Saved as offline draft. Use Manual Sync when ready.',
    );
    setMaterialName('');
    setQuantity('1');
    setDescription('');
    setPhoto(null);
    setSaving(false);
    await loadRequests();
  }

  return (
    <LcwScreenContainer>
      <View style={styles.modeSwitchRow}>
        {(['REQUEST', 'RETURN'] as const).map((m) => (
          <TouchableOpacity
            key={m}
            onPress={() => setMode(m)}
            style={[styles.modeBtn, mode === m && styles.modeBtnActive]}
          >
            <Text style={[styles.modeBtnText, mode === m && styles.modeBtnTextActive]}>
              {m === 'REQUEST' ? 'Request Material' : 'Return Unused Material'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {notice && (
        <LcwCard>
          <Text style={styles.notice}>{notice}</Text>
        </LcwCard>
      )}

      <LcwCard>
        <Text style={styles.title}>
          {mode === 'RETURN' ? 'Log Material Return' : t('materials.title')}
        </Text>

        {jobs.length > 0 && (
          <View style={styles.chipRow}>
            {jobs.slice(0, 6).map((j) => (
              <TouchableOpacity
                key={j.id}
                onPress={() => setSelectedJobId(j.id)}
                style={[styles.chip, selectedJobId === j.id && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    selectedJobId === j.id && styles.chipTextActive,
                  ]}
                >
                  {j.job_code}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {mode === 'REQUEST' && (
          <View style={styles.chipRow}>
            {STOCK_STATES.map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => setStockState(st)}
                style={[styles.chip, stockState === st && styles.chipActive]}
              >
                <Text
                  style={[
                    styles.chipText,
                    stockState === st && styles.chipTextActive,
                  ]}
                >
                  {formatStatusLabel(st)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <LcwInput
          label={t('materials.materialName')}
          value={materialName}
          onChangeText={setMaterialName}
          placeholder="e.g., SS304 Push Button / Wire Rope"
        />
        <View style={styles.row}>
          <View style={styles.half}>
            <LcwInput
              label={mode === 'RETURN' ? 'Returned Qty' : t('materials.qty')}
              value={quantity}
              onChangeText={setQuantity}
              keyboardType="numeric"
            />
          </View>
          <View style={styles.half}>
            <LcwInput
              label={t('materials.unit')}
              value={unit}
              onChangeText={setUnit}
              placeholder="pcs / mtrs"
            />
          </View>
        </View>
        <LcwInput
          label={mode === 'RETURN' ? 'Return Remarks / Condition' : t('materials.remarks')}
          value={description}
          onChangeText={setDescription}
          multiline
          placeholder="Notes..."
        />

        {mode === 'REQUEST' && (
          <View style={styles.photoRow}>
            <LcwButton
              title={
                photo ? `${t('materials.attachedPrefix')} ${photo.fileName}` : t('materials.attachPhoto')
              }
              variant="outline"
              onPress={async () => {
                const picked = await pickFromGallery();
                if (picked) setPhoto(picked);
              }}
            />
          </View>
        )}

        <View style={styles.btnCol}>
          <LcwButton
            title={mode === 'RETURN' ? 'Save Return Offline Draft' : 'Save Request Offline Draft'}
            variant="outline"
            disabled={saving || !materialName.trim()}
            onPress={() => queueAction(false)}
          />
          <LcwButton
            title={saving ? t('materials.submitting') : mode === 'RETURN' ? 'Submit Return & Sync Now' : t('materials.submit')}
            disabled={saving || !materialName.trim()}
            onPress={() => queueAction(true)}
          />
        </View>
      </LcwCard>

      <Text style={styles.section}>{t('materials.recentRequests')}</Text>
      {requests.map((r) => (
        <LcwCard key={r.id}>
          <View style={styles.reqHead}>
            <Text style={styles.reqCode}>{r.request_code}</Text>
            <LcwBadge text={formatStatusLabel(r.workflow_status)} />
          </View>
          <Text style={styles.reqName}>
            {r.material_name} — {r.requested_qty} {r.unit}
          </Text>
          <Text style={styles.reqSub}>
            Used: {r.used_qty} • Remaining: {r.remaining_qty}
          </Text>
        </LcwCard>
      ))}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  modeSwitchRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  modeBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    backgroundColor: colors.WHITE,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: colors.PRIMARY_NAVY, borderColor: colors.PRIMARY_NAVY },
  modeBtnText: { fontSize: 12, fontWeight: '700', color: colors.PRIMARY_NAVY },
  modeBtnTextActive: { color: colors.WHITE },
  notice: { color: colors.SECONDARY_BLUE, fontSize: 12, fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '700', color: colors.PRIMARY_NAVY, marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.WHITE,
  },
  chipActive: { backgroundColor: colors.SECONDARY_BLUE, borderColor: colors.SECONDARY_BLUE },
  chipText: { fontSize: 11, fontWeight: '600', color: colors.PRIMARY_NAVY },
  chipTextActive: { color: colors.WHITE },
  row: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  photoRow: { marginBottom: 10 },
  btnCol: { gap: 8 },
  section: { fontSize: 14, fontWeight: '700', color: colors.PRIMARY_NAVY, marginVertical: 10 },
  reqHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  reqCode: { fontWeight: '800', color: colors.SECONDARY_BLUE, fontSize: 13 },
  reqName: { fontWeight: '700', color: colors.PRIMARY_NAVY, fontSize: 14 },
  reqSub: { fontSize: 12, color: colors.TEXT_MUTED, marginTop: 2 },
});

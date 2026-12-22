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
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  const loadRequests = useCallback(async () => {
    const [reqs, cachedJobs] = await Promise.all([
      offlineDb.getCachedMaterialRequests(),
      offlineDb.getCachedJobs(),
    ]);
    setRequests(reqs);
    setJobs(cachedJobs);
    setSelectedJobId(prev => cachedJobs.some(job => job.id === prev) ? prev : '');
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function refreshMaterials() {
    if (refreshing) return;
    setRefreshing(true); setRefreshError('');
    try { const result = await syncEngine.syncNow({ scope: 'materials', push: false }); if (result.skippedOffline) setRefreshError('Offline. Showing saved requests.'); await loadRequests(); }
    catch { setRefreshError('Unable to refresh material requests.'); }
    finally { setRefreshing(false); }
  }

  async function handleSubmit() {
    if (!jobs.some(job => job.id === selectedJobId) || !materialName.trim() || !unit.trim() || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0 || saving) return;
    setSaving(true);
    const opId = generateOperationId('mat');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'MATERIAL_REQUEST',
      payload: {
        jobId: selectedJobId,
        materialName: materialName.trim(),
        unit: unit.trim(),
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
    await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    setMaterialName('');
    setQuantity('1');
    setDescription('');
    setPhoto(null);
    await loadRequests();
    setSaving(false);
  }

  async function handleConfirmReceipt(req: CachedMaterialRequestRow) {
    const opId = generateOperationId('mat-rec');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'MATERIAL_RECEIPT',
      payload: {
        materialRequestId: req.id,
        receivedQty: req.dispatched_qty,
      },
    });
    await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    await loadRequests();
  }

  async function handleReturn(req: CachedMaterialRequestRow) {
    if (saving || req.remaining_qty <= 0) return;
    setSaving(true);
    try {
      const opId = generateOperationId('mat-return');
      await offlineDb.enqueueOperation({ operationId: opId, entityType: 'MATERIAL_RETURN', payload: { materialRequestId: req.id, quantity: req.remaining_qty } });
      await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
      await loadRequests();
    } finally { setSaving(false); }
  }

  async function handleLogUsage(req: CachedMaterialRequestRow) {
    if (req.remaining_qty <= 0) return;
    const opId = generateOperationId('mat-use');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'MATERIAL_USAGE',
      payload: {
        materialRequestId: req.id,
        usedQty: 1,
      },
    });
    await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    await loadRequests();
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.title}>{t('materials.title')}</Text>
        {!initialJobId && jobs.length > 0 && (
          <View style={styles.chips}>
            {jobs.map((j) => (
              <TouchableOpacity
                key={j.id}
                onPress={() => setSelectedJobId(j.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor:
                      selectedJobId === j.id
                        ? colors.PRIMARY_NAVY
                        : colors.LIGHT_BACKGROUND,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipLabel,
                    selectedJobId === j.id
                      ? styles.chipLabelActive
                      : styles.chipLabelInactive,
                  ]}
                >
                  {j.job_code}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={styles.chips}>
          {STOCK_STATES.map((st) => (
            <TouchableOpacity
              key={st}
              onPress={() => setStockState(st)}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    stockState === st
                      ? colors.SECONDARY_BLUE
                      : colors.LIGHT_BACKGROUND,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipLabel,
                  stockState === st
                    ? styles.chipLabelActive
                    : styles.chipLabelInactive,
                ]}
              >
                {formatStatusLabel(st, t)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <LcwInput
          label={t('materials.nameLabel')}
          value={materialName}
          onChangeText={setMaterialName}
          placeholder={t('materials.namePlaceholder')}
        />
        <LcwInput
          label={t('materials.qtyLabel')}
          keyboardType="numeric"
          value={quantity}
          onChangeText={setQuantity}
        />
        <LcwInput label={t('materials.unitLabel')} value={unit} onChangeText={setUnit} />
        <LcwInput
          label={t('materials.descLabel')}
          value={description}
          onChangeText={setDescription}
          placeholder={t('materials.descPlaceholder')}
        />
        <LcwButton
          title={
            photo
              ? t('materials.attachedPhoto', { name: photo.fileName })
              : t('materials.attachPhoto')
          }
          onPress={async () => {
            const p = await pickFromGallery();
            if (p) setPhoto(p);
          }}
          variant="outline"
        />
        <LcwButton
          title={t('materials.submitBtn')}
          onPress={handleSubmit}
          loading={saving}
          variant="blue"
        />
      </LcwCard>

      <Text style={[styles.title,{marginVertical:12}]}>Issue and return history</Text>
      <LcwCard><LcwButton title="Refresh material requests" onPress={refreshMaterials} loading={refreshing} variant="outline" />{refreshError ? <Text accessibilityRole="alert">{refreshError}</Text> : null}</LcwCard>
      {requests.filter(r => !initialJobId || r.job_id === initialJobId).map((r) => (
        <LcwCard key={r.id}>
          <View style={styles.rowBetween}>
            <Text style={styles.code}>{r.request_code}</Text>
            <LcwBadge text={r.workflow_status} />
          </View>
          <Text style={styles.matName}>
            {r.material_name} ({r.unit})
          </Text>
          <Text style={styles.qtyText}>
            {t('materials.qtySummary', {
              req: r.requested_qty,
              disp: r.dispatched_qty,
              rec: r.received_qty,
              used: r.used_qty,
              rem: r.remaining_qty,
            })}
          </Text>
          {!!r.returned_qty && <Text style={styles.qtyText}>Returned: {r.returned_qty}</Text>}
          {!!r.return_status && <LcwBadge text={'RETURN ' + r.return_status} />}
          {r.workflow_status === 'DISPATCHED' && (
            <LcwButton
              title={t('materials.confirmReceiptBtn', {
                qty: r.dispatched_qty,
                unit: r.unit,
              })}
              onPress={() => handleConfirmReceipt(r)}
              variant="navy"
            />
          )}
          {['RECEIVED', 'PARTIALLY_USED'].includes(r.workflow_status) &&
            r.remaining_qty > 0 && !['PENDING','PROCESSING'].includes(r.return_status || '') && (
              <><LcwButton
                title={t('materials.logUsageBtn', { unit: r.unit })}
                onPress={() => handleLogUsage(r)}
                variant="outline"
              /><LcwButton title={'Request return of ' + r.remaining_qty + ' ' + r.unit} onPress={() => handleReturn(r)} loading={saving} variant="outline" /></>
            )}
        </LcwCard>
      ))}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: 'center', borderRadius: 8 },
  chipLabel: { fontSize: 11, fontWeight: '700' },
  chipLabelActive: { color: colors.WHITE },
  chipLabelInactive: { color: colors.PRIMARY_NAVY },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  matName: { fontSize: 15, fontWeight: '700', color: colors.PRIMARY_NAVY, marginVertical: 6 },
  qtyText: { fontSize: 12, color: colors.TEXT_BODY },
});


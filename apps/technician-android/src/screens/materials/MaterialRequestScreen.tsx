import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialStockReportStatus } from '@lcw/shared';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwInput,
} from '../../components/LcwUi';
import { CachedMaterialRequestRow, offlineDb } from '../../database/sqlite';
import { pickFromGallery, PickedImageFile } from '../../services/media';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

const STOCK_STATES = Object.values(MaterialStockReportStatus);

export function MaterialRequestScreen({
  route,
}: {
  route: { params: { jobId: string; siteId: string } };
}) {
  const { jobId } = route.params;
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

  async function loadRequests() {
    setRequests(await offlineDb.getCachedMaterialRequests());
  }

  useEffect(() => {
    loadRequests();
  }, []);

  async function handleSubmit() {
    if (!materialName.trim() || !unit.trim() || Number(quantity) <= 0) return;
    setSaving(true);
    const opId = generateOperationId('mat');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'MATERIAL_REQUEST',
      payload: {
        jobId,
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
    await syncEngine.syncNow().catch(() => {});
    setMaterialName('');
    setQuantity('1');
    setDescription('');
    setPhoto(null);
    await loadRequests();
    setSaving(false);
  }

  async function handleConfirmReceipt(req: CachedMaterialRequestRow) {
    await offlineDb.enqueueOperation({
      operationId: generateOperationId('mat-rec'),
      entityType: 'MATERIAL_RECEIPT',
      payload: {
        materialRequestId: req.id,
        receivedQty: req.dispatched_qty,
      },
    });
    await syncEngine.syncNow().catch(() => {});
    await loadRequests();
  }

  async function handleLogUsage(req: CachedMaterialRequestRow) {
    if (req.remaining_qty <= 0) return;
    await offlineDb.enqueueOperation({
      operationId: generateOperationId('mat-use'),
      entityType: 'MATERIAL_USAGE',
      payload: {
        materialRequestId: req.id,
        usedQty: 1,
      },
    });
    await syncEngine.syncNow().catch(() => {});
    await loadRequests();
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.title}>Material Request &amp; Stock Report</Text>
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
                {st.replace(/_/g, ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <LcwInput
          label="Material Name *"
          value={materialName}
          onChangeText={setMaterialName}
          placeholder="e.g., T89 Guide Rail / Cat6 Cable"
        />
        <LcwInput
          label="Quantity *"
          keyboardType="numeric"
          value={quantity}
          onChangeText={setQuantity}
        />
        <LcwInput label="Unit *" value={unit} onChangeText={setUnit} />
        <LcwInput
          label="Description"
          value={description}
          onChangeText={setDescription}
          placeholder="Optional specification..."
        />
        <LcwButton
          title={photo ? `Photo: ${photo.fileName}` : 'Attach Optional Photo'}
          onPress={async () => {
            const p = await pickFromGallery();
            if (p) setPhoto(p);
          }}
          variant="outline"
        />
        <LcwButton
          title="Submit Material Request"
          onPress={handleSubmit}
          loading={saving}
          variant="blue"
        />
      </LcwCard>

      {requests.map((r) => (
        <LcwCard key={r.id}>
          <View style={styles.rowBetween}>
            <Text style={styles.code}>{r.request_code}</Text>
            <LcwBadge text={r.workflow_status} />
          </View>
          <Text style={styles.matName}>
            {r.material_name} ({r.unit})
          </Text>
          <Text style={styles.qtyText}>
            Req: {r.requested_qty} | Disp: {r.dispatched_qty} | Rec: {r.received_qty} |
            Used: {r.used_qty} | Rem: {r.remaining_qty}
          </Text>
          {r.workflow_status === 'DISPATCHED' && (
            <LcwButton
              title={`Confirm Receipt (${r.dispatched_qty} ${r.unit})`}
              onPress={() => handleConfirmReceipt(r)}
              variant="navy"
            />
          )}
          {['RECEIVED', 'PARTIALLY_USED'].includes(r.workflow_status) &&
            r.remaining_qty > 0 && (
              <LcwButton
                title={`Log 1 ${r.unit} Used`}
                onPress={() => handleLogUsage(r)}
                variant="outline"
              />
            )}
        </LcwCard>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  title: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  chipLabel: { fontSize: 11, fontWeight: '700' },
  chipLabelActive: { color: colors.WHITE },
  chipLabelInactive: { color: colors.PRIMARY_NAVY },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  matName: { fontSize: 15, fontWeight: '700', color: colors.PRIMARY_NAVY, marginVertical: 6 },
  qtyText: { fontSize: 12, color: colors.TEXT_BODY },
});

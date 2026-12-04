import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProgressStatus } from '@lcw/shared';
import { colors, LcwButton, LcwCard, LcwInput } from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import {
  pickFromCamera,
  pickFromGallery,
  PickedImageFile,
} from '../../services/media';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

export function PhotoUploadScreen({
  route,
  navigation,
}: {
  route: { params: { jobId: string } };
  navigation: any;
}) {
  const { jobId } = route.params;
  const [tag, setTag] = useState<'SITE' | 'BEFORE' | 'AFTER'>('SITE');
  const [photos, setPhotos] = useState<PickedImageFile[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (photos.length === 0) return;
    setSaving(true);
    const opId = generateOperationId('photo');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'SITE_PROGRESS',
      payload: {
        jobId,
        progressStatus: ProgressStatus.WORK_IN_PROGRESS,
        notes: notes.trim() || `${tag} photo upload`,
      },
      media: photos.map((p, idx) => ({
        mediaId: `${opId}-m${idx}`,
        localFilePath: p.uri,
        fileName: p.fileName,
        mimeType: p.mimeType,
        tag,
      })),
    });
    await syncEngine.syncNow().catch(() => {});
    setSaving(false);
    navigation.goBack();
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.title}>Site Photo Upload</Text>
        <Text style={styles.sub}>
          Photos are queued locally in SQLite and never deleted until confirmed synced.
        </Text>

        <View style={styles.tags}>
          {(['SITE', 'BEFORE', 'AFTER'] as const).map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setTag(t)}
              style={[
                styles.tagBtn,
                {
                  backgroundColor:
                    tag === t ? colors.SECONDARY_BLUE : colors.LIGHT_BACKGROUND,
                },
              ]}
            >
              <Text
                style={[
                  styles.tagLabel,
                  tag === t ? styles.tagLabelActive : styles.tagLabelInactive,
                ]}
              >
                {t} PHOTO
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.previewRow}>
          {photos.map((p, idx) => (
            <Image key={idx} source={{ uri: p.uri }} style={styles.thumb} />
          ))}
        </View>

        <LcwButton
          title="Capture with Camera"
          onPress={async () => {
            const img = await pickFromCamera();
            if (img) setPhotos((prev) => [...prev, img]);
          }}
          variant="outline"
        />
        <LcwButton
          title="Choose from Gallery"
          onPress={async () => {
            const img = await pickFromGallery();
            if (img) setPhotos((prev) => [...prev, img]);
          }}
          variant="outline"
        />

        <LcwInput
          label="Photo Caption / Notes"
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional description..."
        />

        <LcwButton
          title={`Queue ${photos.length} Photo(s) & Sync`}
          onPress={handleSave}
          disabled={photos.length === 0}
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
  tags: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tagBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  tagLabel: { fontSize: 12, fontWeight: '700' },
  tagLabelActive: { color: colors.WHITE },
  tagLabelInactive: { color: colors.PRIMARY_NAVY },
  previewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 },
  thumb: { width: 72, height: 72, borderRadius: 8 },
});

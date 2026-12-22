import { ProgressStatus } from '@lcw/shared';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import {
  pickFromCamera,
  pickMultipleFromGallery,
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
  const { t } = useTranslation();
  const { jobId } = route.params;
  const [tag, setTag] = useState<'SITE' | 'BEFORE' | 'AFTER'>('SITE');
  const [photos, setPhotos] = useState<PickedImageFile[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave(sendNow = true) {
    if (saving || photos.length === 0) return;
    setSaving(true);
    const opId = generateOperationId('photo');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'SITE_PROGRESS',
      payload: {
        jobId,
        progressStatus: ProgressStatus.WORK_IN_PROGRESS,
        notes: notes.trim() || `${tag} photo upload (${photos.length} files)`,
      },
      media: photos.map((p, idx) => ({
        mediaId: `${opId}-m${idx}`,
        localFilePath: p.uri,
        fileName: p.fileName,
        mimeType: p.mimeType,
        tag,
      })),
    });
    if (sendNow) await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    setSaving(false);
    navigation.goBack();
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.title}>{t('field.photoUpload.title')}</Text>
        <Text style={styles.sub}>{t('field.photoUpload.sub')}</Text>

        <View style={styles.tags}>
          {(['SITE', 'BEFORE', 'AFTER'] as const).map((tKey) => (
            <TouchableOpacity
              key={tKey}
              onPress={() => setTag(tKey)}
              style={[
                styles.tagBtn,
                {
                  backgroundColor:
                    tag === tKey ? colors.SECONDARY_BLUE : colors.LIGHT_BACKGROUND,
                },
              ]}
            >
              <Text
                style={[
                  styles.tagLabel,
                  tag === tKey ? styles.tagLabelActive : styles.tagLabelInactive,
                ]}
              >
                {t(`field.photoUpload.tags.${tKey}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {photos.length > 0 && (
          <View style={styles.previewRow}>
            {photos.map((p, idx) => (
              <TouchableOpacity
                key={`${p.uri}-${idx}`}
                onPress={() =>
                  setPhotos((prev) => prev.filter((_, i) => i !== idx))
                }
              >
                <Image source={{ uri: p.uri }} style={styles.thumb} />
                <Text style={styles.removeHint}>
                  {t('field.photoUpload.tapRemove')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <LcwButton
          title={t('field.photoUpload.captureCamera')}
          onPress={async () => {
            const img = await pickFromCamera();
            if (img) setPhotos((prev) => [...prev, img]);
          }}
          variant="outline"
        />
        <LcwButton
          title={t('field.photoUpload.chooseGallery')}
          onPress={async () => {
            const imgs = await pickMultipleFromGallery(5);
            if (imgs.length > 0) setPhotos((prev) => [...prev, ...imgs]);
          }}
          variant="outline"
        />

        <LcwInput
          label={t('field.photoUpload.captionLabel')}
          value={notes}
          onChangeText={setNotes}
          placeholder={t('field.photoUpload.captionPlaceholder')}
        />

        <LcwButton
          title={t('field.photoUpload.queueSyncBtn', { count: photos.length })}
          onPress={() => handleSave(true)}
          disabled={photos.length === 0}
          loading={saving}
          variant="blue"
        />
        <LcwButton title="Save offline" onPress={() => handleSave(false)} variant="outline" disabled={saving || photos.length===0}/>
      </LcwCard>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 8 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  tagBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 8,
  },
  tagLabel: { fontSize: 12, fontWeight: '700' },
  tagLabelActive: { color: colors.WHITE },
  tagLabelInactive: { color: colors.PRIMARY_NAVY },
  previewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 10 },
  thumb: { width: 76, height: 76, borderRadius: 8 },
  removeHint: {
    fontSize: 9,
    color: colors.TEXT_MUTED,
    textAlign: 'center',
    marginTop: 2,
  },
});


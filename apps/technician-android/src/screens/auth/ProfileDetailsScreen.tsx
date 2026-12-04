import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, LcwButton, LcwCard } from '../../components/LcwUi';
import { mobileApiFetch } from '../../services/api-client';
import { useTechnicianAuth } from '../../services/auth-context';
import { pickFromCamera, pickFromGallery, PickedImageFile } from '../../services/media';

export function ProfileDetailsScreen({ navigation }: { navigation: any }) {
  const { session } = useTechnicianAuth();
  const [photo, setPhoto] = useState<PickedImageFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload() {
    if (!photo) {
      setError('Please capture or choose your profile photo.');
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', {
        uri: photo.uri,
        name: photo.fileName,
        type: photo.mimeType,
      } as unknown as Blob);
      await mobileApiFetch('/verification/profile-photo', {
        method: 'POST',
        body: fd,
      });
      navigation.navigate('DocumentUpload');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.heading}>Profile Photo &amp; Details</Text>
        <Text style={styles.sub}>
          Technician ID: {session?.technicianCode || 'Pending'} • Step 2 of 3
        </Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Name: {session?.firstName} {session?.lastName}
          </Text>
          <Text style={styles.infoText}>Mobile: {session?.mobile}</Text>
        </View>

        {photo && (
          <Image source={{ uri: photo.uri }} style={styles.preview} />
        )}

        <LcwButton
          title="Capture Profile Photo (Camera)"
          onPress={async () => {
            const p = await pickFromCamera();
            if (p) setPhoto(p);
          }}
          variant="outline"
        />
        <LcwButton
          title="Select from Gallery"
          onPress={async () => {
            const p = await pickFromGallery();
            if (p) setPhoto(p);
          }}
          variant="outline"
        />
        <LcwButton
          title="Upload Profile Photo & Continue"
          onPress={handleUpload}
          loading={uploading}
          variant="blue"
        />
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  heading: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 13, color: colors.TEXT_MUTED, marginBottom: 14 },
  error: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    color: colors.PRIMARY_NAVY,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  infoBox: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  infoText: { fontSize: 13, fontWeight: '600', color: colors.PRIMARY_NAVY },
  preview: {
    width: 140,
    height: 140,
    borderRadius: 70,
    alignSelf: 'center',
    marginVertical: 12,
  },
});

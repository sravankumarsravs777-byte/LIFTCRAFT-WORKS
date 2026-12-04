import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AddressDocumentType,
  IdentityDocumentType,
  identityDocUsuallyHasAddress,
} from '@lcw/shared';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
} from '../../components/LcwUi';
import { mobileApiFetch } from '../../services/api-client';
import {
  pickFromCamera,
  pickFromGallery,
  PickedImageFile,
} from '../../services/media';

const ID_TYPES = [
  { key: IdentityDocumentType.AADHAAR, label: 'Aadhaar (Masked/VID)' },
  { key: IdentityDocumentType.PAN, label: 'PAN Card' },
  { key: IdentityDocumentType.VOTER_ID, label: 'Voter ID' },
  { key: IdentityDocumentType.DRIVING_LICENCE, label: 'Driving Licence' },
  { key: IdentityDocumentType.PASSPORT, label: 'Passport' },
];

const ADDRESS_TYPES = [
  { key: AddressDocumentType.UTILITY_BILL, label: 'Utility Bill' },
  { key: AddressDocumentType.BANK_STATEMENT, label: 'Bank Statement' },
  { key: AddressDocumentType.RENT_AGREEMENT, label: 'Rent Agreement' },
  { key: AddressDocumentType.VOTER_ID, label: 'Voter ID' },
  { key: AddressDocumentType.PASSPORT, label: 'Passport' },
  { key: AddressDocumentType.DRIVING_LICENCE, label: 'Driving Licence' },
  { key: AddressDocumentType.AADHAAR, label: 'Aadhaar' },
];

export function DocumentUploadScreen({ navigation }: { navigation: any }) {
  const [idType, setIdType] = useState<IdentityDocumentType>(
    IdentityDocumentType.AADHAAR,
  );
  const [idContainsAddress, setIdContainsAddress] = useState(true);
  const [idNumber, setIdNumber] = useState('');
  const [idFile, setIdFile] = useState<PickedImageFile | null>(null);

  const [addrType, setAddrType] = useState<AddressDocumentType>(
    AddressDocumentType.UTILITY_BILL,
  );
  const [addrFile, setAddrFile] = useState<PickedImageFile | null>(null);

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsSeparateAddress =
    idType === IdentityDocumentType.PAN || !idContainsAddress;

  async function uploadSingle(
    category: 'IDENTITY_PROOF' | 'ADDRESS_PROOF',
    docType: string,
    containsAddress: boolean,
    file: PickedImageFile,
    docNum?: string,
  ) {
    const fd = new FormData();
    fd.append('documentCategory', category);
    fd.append('documentType', docType);
    fd.append('documentContainsAddress', String(containsAddress));
    if (docNum) fd.append('documentNumber', docNum);
    fd.append('file', {
      uri: file.uri,
      name: file.fileName,
      type: file.mimeType,
    } as unknown as Blob);

    await mobileApiFetch('/verification/documents', {
      method: 'POST',
      body: fd,
    });
  }

  async function handleSubmit() {
    setError(null);
    if (!idFile) {
      setError('Please capture or select your Identity Proof document.');
      return;
    }
    if (needsSeparateAddress && !addrFile) {
      setError(
        'Your selected Identity Proof does not contain a valid address. Please upload a separate Address Proof.',
      );
      return;
    }

    setUploading(true);
    try {
      await uploadSingle(
        'IDENTITY_PROOF',
        idType,
        !needsSeparateAddress,
        idFile,
        idNumber.trim() || undefined,
      );
      if (addrFile) {
        await uploadSingle('ADDRESS_PROOF', addrType, true, addrFile);
      }
      navigation.replace('VerificationStatus');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setUploading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.heading}>Identity &amp; Address Proof Upload</Text>
        <Text style={styles.sub}>
          Step 3 of 3: Stored encrypted in private storage (no public URLs).
        </Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <Text style={styles.label}>Select Identity Document Type *</Text>
        <View style={styles.chips}>
          {ID_TYPES.map((t) => {
            const active = idType === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => {
                  setIdType(t.key);
                  setIdContainsAddress(identityDocUsuallyHasAddress(t.key));
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active
                      ? colors.SECONDARY_BLUE
                      : colors.LIGHT_BACKGROUND,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipLabel,
                    active ? styles.chipLabelActive : styles.chipLabelInactive,
                  ]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <LcwInput
          label="Document Last 4 Digits / Reference (Optional)"
          value={idNumber}
          onChangeText={setIdNumber}
          placeholder="Stored masked & encrypted"
        />

        {idType !== IdentityDocumentType.PAN && (
          <View style={styles.switchRow}>
            <Switch
              value={idContainsAddress}
              onValueChange={setIdContainsAddress}
              trackColor={{ false: '#CBD5E1', true: colors.SECONDARY_BLUE }}
            />
            <Text style={styles.switchText}>
              This Identity Proof includes my current residential address
            </Text>
          </View>
        )}

        <Text style={styles.fileText}>
          Identity File: {idFile ? idFile.fileName : 'Not selected'}
        </Text>
        <LcwButton
          title="Capture Identity Proof"
          onPress={async () => {
            const f = await pickFromCamera();
            if (f) setIdFile(f);
          }}
          variant="outline"
        />
        <LcwButton
          title="Choose Identity Proof from Gallery"
          onPress={async () => {
            const f = await pickFromGallery();
            if (f) setIdFile(f);
          }}
          variant="outline"
        />

        {needsSeparateAddress && (
          <View style={styles.addrSection}>
            <Text style={styles.label}>Separate Address Proof Required *</Text>
            <View style={styles.chips}>
              {ADDRESS_TYPES.map((t) => {
                const active = addrType === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    onPress={() => setAddrType(t.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? colors.PRIMARY_NAVY
                          : colors.LIGHT_BACKGROUND,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.addressChipLabel,
                        active
                          ? styles.chipLabelActive
                          : styles.chipLabelInactive,
                      ]}
                    >
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.fileText}>
              Address Proof File: {addrFile ? addrFile.fileName : 'Not selected'}
            </Text>
            <LcwButton
              title="Capture / Choose Address Proof"
              onPress={async () => {
                const f = await pickFromGallery();
                if (f) setAddrFile(f);
              }}
              variant="outline"
            />
          </View>
        )}

        <LcwButton
          title="Submit KYC Documents for Admin Review"
          onPress={handleSubmit}
          loading={uploading}
          variant="blue"
        />
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  heading: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginBottom: 14 },
  error: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    color: colors.PRIMARY_NAVY,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    fontWeight: '600',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  chipLabel: { fontSize: 12, fontWeight: '700' },
  addressChipLabel: { fontSize: 11, fontWeight: '700' },
  chipLabelActive: { color: colors.WHITE },
  chipLabelInactive: { color: colors.PRIMARY_NAVY },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  switchText: { flex: 1, fontSize: 12, color: colors.TEXT_BODY },
  fileText: { fontSize: 12, fontWeight: '600', color: colors.SECONDARY_BLUE, marginTop: 6 },
  addrSection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.BORDER_SUBTLE,
  },
});

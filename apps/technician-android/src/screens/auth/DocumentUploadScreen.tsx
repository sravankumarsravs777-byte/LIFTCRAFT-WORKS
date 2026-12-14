import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
      setError(t('auth.kycUpload.missingIdError'));
      return;
    }
    if (needsSeparateAddress && !addrFile) {
      setError(t('auth.kycUpload.missingAddressError'));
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
      setError(
        err instanceof Error ? err.message : t('auth.kycUpload.uploadFailed'),
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.heading}>{t('auth.kycUpload.heading')}</Text>
        <Text style={styles.sub}>{t('auth.kycUpload.sub')}</Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <Text style={styles.label}>{t('auth.kycUpload.selectIdType')}</Text>
        <View style={styles.chips}>
          {ID_TYPES.map((item) => {
            const active = idType === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => {
                  setIdType(item.key);
                  setIdContainsAddress(identityDocUsuallyHasAddress(item.key));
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
                  {t(`auth.kycUpload.idTypes.${item.key}`, {
                    defaultValue: item.label,
                  })}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <LcwInput
          label={t('auth.kycUpload.idNumberLabel')}
          value={idNumber}
          onChangeText={setIdNumber}
          placeholder="XXXX-XXXX-1234"
        />

        {idType !== IdentityDocumentType.PAN && (
          <View style={styles.switchRow}>
            <Switch
              value={idContainsAddress}
              onValueChange={setIdContainsAddress}
              trackColor={{ false: '#CBD5E1', true: colors.SECONDARY_BLUE }}
            />
            <Text style={styles.switchText}>
              {t('auth.kycUpload.idContainsAddress')}
            </Text>
          </View>
        )}

        <Text style={styles.fileText}>
          {idFile ? idFile.fileName : t('auth.verification.missing')}
        </Text>
        <LcwButton
          title={t('auth.kycUpload.captureId')}
          onPress={async () => {
            const f = await pickFromCamera();
            if (f) setIdFile(f);
          }}
          variant="outline"
        />
        <LcwButton
          title={t('auth.kycUpload.chooseIdGallery')}
          onPress={async () => {
            const f = await pickFromGallery();
            if (f) setIdFile(f);
          }}
          variant="outline"
        />

        {needsSeparateAddress && (
          <View style={styles.addrSection}>
            <Text style={styles.label}>{t('auth.kycUpload.addressSection')}</Text>
            <View style={styles.chips}>
              {ADDRESS_TYPES.map((item) => {
                const active = addrType === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() => setAddrType(item.key)}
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
                      {t(`auth.kycUpload.addressTypes.${item.key}`, {
                        defaultValue: item.label,
                      })}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.fileText}>
              {addrFile ? addrFile.fileName : t('auth.verification.missing')}
            </Text>
            <LcwButton
              title={t('auth.kycUpload.chooseAddressGallery')}
              onPress={async () => {
                const f = await pickFromGallery();
                if (f) setAddrFile(f);
              }}
              variant="outline"
            />
          </View>
        )}

        <LcwButton
          title={t('auth.kycUpload.submitKyc')}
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

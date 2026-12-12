import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { IdentityDocumentType } from '@lcw/shared';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import { mobileApiFetch } from '../../services/api-client';
import {
  pickFromCamera,
  pickFromGallery,
  PickedImageFile,
} from '../../services/media';

const ID_TYPES = [
  { key: IdentityDocumentType.AADHAAR, label: 'Aadhaar' },
  { key: IdentityDocumentType.PAN, label: 'PAN Card' },
  { key: IdentityDocumentType.VOTER_ID, label: 'Voter ID' },
  { key: IdentityDocumentType.DRIVING_LICENCE, label: 'Driving Licence' },
  { key: IdentityDocumentType.PASSPORT, label: 'Passport' },
];

interface RegistrationResponse {
  request: {
    _id: string;
    requestCode: string;
    status: string;
  };
  duplicate?: boolean;
}

export function RegistrationScreen({ navigation }: { navigation: any }) {
  const { contentWidth, gutter, isTablet } = useLcwResponsiveLayout();
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [skills, setSkills] = useState('');
  const [department, setDepartment] = useState('Field Operations');
  const [documentType, setDocumentType] = useState<IdentityDocumentType>(
    IdentityDocumentType.AADHAAR,
  );
  const [documentFile, setDocumentFile] = useState<PickedImageFile | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function uploadDocument(requestId: string) {
    if (!documentFile) {
      throw new Error('Please select your identity document.');
    }
    const form = new FormData();
    form.append('requestId', requestId);
    form.append('mobile', mobile.trim());
    form.append('documentType', documentType);
    form.append('file', {
      uri: documentFile.uri,
      name: documentFile.fileName,
      type: documentFile.mimeType,
    } as unknown as Blob);
    await mobileApiFetch('/auth/technician/registration/document', {
      method: 'POST',
      body: form,
    });
  }

  async function handleSubmit() {
    setError(null);
    const experience = Number(experienceYears);
    const skillItems = skills
      .split(',')
      .map((skill) => skill.trim())
      .filter(Boolean);
    if (
      !fullName.trim() ||
      !mobile.trim() ||
      !email.trim() ||
      !address.trim() ||
      !emergencyContact.trim() ||
      !Number.isInteger(experience) ||
      experience < 0 ||
      skillItems.length === 0 ||
      !department.trim()
    ) {
      setError('Complete every required field and enter valid experience and skills.');
      return;
    }
    if (!consentAccepted) {
      setError('Please accept the privacy and KYC consent.');
      return;
    }

    setLoading(true);
    try {
      let requestId = pendingRequestId;
      if (!requestId) {
        const response = await mobileApiFetch<RegistrationResponse>(
          '/auth/technician/register',
          {
            method: 'POST',
            body: JSON.stringify({
              fullName: fullName.trim(),
              mobile: mobile.trim(),
              email: email.trim(),
              address: address.trim(),
              emergencyContact: emergencyContact.trim(),
              experienceYears: experience,
              skills: skillItems,
              preferredDepartment: department.trim(),
              consentAccepted: true,
            }),
          },
        );
        requestId = response.request._id;
        setPendingRequestId(requestId);
      }
      await uploadDocument(requestId);
      navigation.replace('RegistrationConfirmation', {
        requestId,
        mobile: mobile.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        { paddingHorizontal: gutter, paddingVertical: isTablet ? 32 : 16 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ width: contentWidth, alignSelf: 'center' }}>
      <LcwCard>
        <Text style={styles.heading}>Technician Self-Registration</Text>
        <Text style={styles.sub}>
          Submit your details for CRM approval. No login account is created until
          an administrator approves your request.
        </Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <LcwInput label="Full Name *" value={fullName} onChangeText={setFullName} />
        <LcwInput
          label="Mobile Number *"
          keyboardType="phone-pad"
          value={mobile}
          onChangeText={setMobile}
          placeholder="10-digit Indian mobile"
        />
        <LcwInput
          label="Email *"
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
        />
        <LcwInput
          label="Residential Address *"
          multiline
          value={address}
          onChangeText={setAddress}
        />
        <LcwInput
          label="Emergency Contact *"
          keyboardType="phone-pad"
          value={emergencyContact}
          onChangeText={setEmergencyContact}
        />
        <LcwInput
          label="Experience (Years) *"
          keyboardType="numeric"
          value={experienceYears}
          onChangeText={setExperienceYears}
        />
        <LcwInput
          label="Skills (comma separated) *"
          value={skills}
          onChangeText={setSkills}
          placeholder="Elevator maintenance, electrical..."
        />
        <LcwInput
          label="Preferred Department *"
          value={department}
          onChangeText={setDepartment}
        />

        <Text style={styles.sectionLabel}>Identity Document Type *</Text>
        <View style={styles.chips}>
          {ID_TYPES.map((item) => {
            const active = documentType === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => setDocumentType(item.key)}
                style={[
                  styles.chip,
                  active ? styles.chipActive : styles.chipInactive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    active ? styles.chipTextActive : styles.chipTextInactive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.fileText}>
          Identity Document:{' '}
          {documentFile ? documentFile.fileName : 'Not selected'}
        </Text>
        <LcwButton
          title="Capture Identity Document"
          onPress={async () => {
            const file = await pickFromCamera();
            if (file) setDocumentFile(file);
          }}
          variant="outline"
        />
        <LcwButton
          title="Choose Identity Document"
          onPress={async () => {
            const file = await pickFromGallery();
            if (file) setDocumentFile(file);
          }}
          variant="outline"
        />

        <View style={styles.consentRow}>
          <Switch
            value={consentAccepted}
            onValueChange={setConsentAccepted}
            trackColor={{ false: '#CBD5E1', true: colors.SECONDARY_BLUE }}
          />
          <Text style={styles.consentText}>
            I consent to secure processing of my details and identity document
            for technician employment verification.
          </Text>
        </View>

        <LcwButton
          title={
            pendingRequestId
              ? 'Retry Document Upload'
              : 'Submit Registration Request'
          }
          onPress={handleSubmit}
          loading={loading}
          variant="blue"
        />
      </LcwCard>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
  },
  heading: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 13, color: colors.TEXT_MUTED, marginBottom: 14 },
  error: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    color: colors.PRIMARY_NAVY,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  chipActive: { backgroundColor: colors.SECONDARY_BLUE },
  chipInactive: { backgroundColor: colors.LIGHT_BACKGROUND },
  chipText: { fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: colors.WHITE },
  chipTextInactive: { color: colors.PRIMARY_NAVY },
  fileText: {
    fontSize: 12,
    color: colors.TEXT_BODY,
    marginBottom: 6,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginVertical: 10,
  },
  consentText: {
    flex: 1,
    fontSize: 12,
    color: colors.TEXT_BODY,
    lineHeight: 17,
  },
});

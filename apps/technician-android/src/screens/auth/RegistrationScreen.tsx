import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { BusinessDivision } from '@lcw/shared';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
} from '../../components/LcwUi';
import { useTechnicianAuth } from '../../services/auth-context';

const DIVISIONS: Array<{ key: BusinessDivision; label: string }> = [
  { key: BusinessDivision.LIFTS_ELEVATORS, label: 'Lifts & Elevators' },
  { key: BusinessDivision.CCTV_SECURITY, label: 'CCTV & Security' },
  { key: BusinessDivision.ELECTRICAL, label: 'Electrical Services' },
];

export function RegistrationScreen({ navigation }: { navigation: any }) {
  const { register } = useTechnicianAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [specializations, setSpecializations] = useState<BusinessDivision[]>([
    BusinessDivision.LIFTS_ELEVATORS,
  ]);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleDivision(div: BusinessDivision) {
    setSpecializations((prev) =>
      prev.includes(div) ? prev.filter((d) => d !== div) : [...prev, div],
    );
  }

  async function handleSubmit() {
    setError(null);
    if (!firstName.trim() || !lastName.trim() || !mobile.trim() || password.length < 8) {
      setError('First Name, Last Name, Mobile Number, and an 8+ char password are required.');
      return;
    }
    if (!consentAccepted) {
      setError('Please accept the informed privacy & KYC verification consent.');
      return;
    }
    setLoading(true);
    try {
      await register({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        mobile: mobile.trim(),
        email: email.trim() || undefined,
        password,
        specializations:
          specializations.length > 0
            ? specializations
            : [BusinessDivision.LIFTS_ELEVATORS],
        consentAccepted: true,
      });
      navigation.replace('ProfileDetails');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
    >
      <LcwCard>
        <Text style={styles.heading}>Technician Registration</Text>
        <Text style={styles.sub}>
          Step 1 of 3: Basic Details &amp; Informed Consent
        </Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <LcwInput
          label="First Name *"
          value={firstName}
          onChangeText={setFirstName}
        />
        <LcwInput
          label="Last Name *"
          value={lastName}
          onChangeText={setLastName}
        />
        <LcwInput
          label="Mobile Number *"
          keyboardType="phone-pad"
          value={mobile}
          onChangeText={setMobile}
          placeholder="10-digit Indian mobile"
        />
        <LcwInput
          label="Email (Optional)"
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
        />
        <LcwInput
          label="Password (min 8 chars) *"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <Text style={styles.sectionLabel}>Specializations</Text>
        <View style={styles.chips}>
          {DIVISIONS.map((d) => {
            const active = specializations.includes(d.key);
            return (
              <TouchableOpacity
                key={d.key}
                onPress={() => toggleDivision(d.key)}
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
                  {d.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.consentRow}>
          <Switch
            value={consentAccepted}
            onValueChange={setConsentAccepted}
            trackColor={{ false: '#CBD5E1', true: colors.SECONDARY_BLUE }}
          />
          <Text style={styles.consentText}>
            I consent to LIFTCRAFT WORKS collecting and encrypting my photo,
            identity proof (Aadhaar/PAN/Voter ID/DL/Passport), and address proof
            strictly for employment verification under Indian privacy &amp; UIDAI
            guidelines.
          </Text>
        </View>

        <LcwButton
          title="Continue to Profile Photo"
          onPress={handleSubmit}
          loading={loading}
          variant="blue"
        />
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
    padding: 16,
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  chipLabel: { fontSize: 12, fontWeight: '700' },
  chipLabelActive: { color: colors.WHITE },
  chipLabelInactive: { color: colors.PRIMARY_NAVY },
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

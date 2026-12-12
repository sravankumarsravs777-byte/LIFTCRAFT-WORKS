import React, { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LCW_BRAND } from '@lcw/shared';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import {
  getMobileApiBaseUrl,
  setMobileApiBaseUrl,
} from '../../services/api-client';
import { useTechnicianAuth } from '../../services/auth-context';

const PRODUCTION_API_URL = 'https://api.liftcraftworks.in/api/v1';
const STAGING_API_URL =
  'https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1';

export function LoginScreen({ navigation }: { navigation: any }) {
  const { contentWidth, gutter, isTablet } = useLcwResponsiveLayout();
  const { login } = useTechnicianAuth();
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [apiUrl, setApiUrl] = useState('');
  const [serverSaved, setServerSaved] = useState(false);

  useEffect(() => {
    getMobileApiBaseUrl().then(setApiUrl).catch(() => {});
  }, []);

  async function applyServerUrl(targetUrl: string) {
    const clean = targetUrl.trim().replace(/\/+$/, '');
    if (!clean) return;
    await setMobileApiBaseUrl(clean);
    setApiUrl(clean);
    setServerSaved(true);
    setTimeout(() => setServerSaved(false), 2000);
  }

  async function handleLogin() {
    setError(null);
    if (!mobile.trim() || !password) {
      setError('Enter your registered mobile number and password.');
      return;
    }
    setLoading(true);
    try {
      await login(mobile.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.LIGHT_BACKGROUND }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 40 : 16}
    >
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        { paddingHorizontal: gutter, paddingVertical: isTablet ? 32 : 20 },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.header, { width: contentWidth, alignSelf: 'center' }]}>
        <View style={styles.logoWrap}>
          <Image
            source={require('../../assets/lcw-app-icon.png')}
            style={styles.logoImage}
            resizeMode="contain"
            accessibilityLabel={LCW_BRAND.COMPANY_NAME}
          />
        </View>
        <Text style={styles.eyebrow}>{LCW_BRAND.COMPANY_NAME}</Text>
        <Text style={styles.subtitle}>Technician Sign In</Text>
      </View>

      <View style={{ width: contentWidth, alignSelf: 'center' }}>
      <LcwCard>
        {error && <Text style={styles.errorText}>{error}</Text>}
        <LcwInput
          label="Mobile Number"
          keyboardType="phone-pad"
          value={mobile}
          onChangeText={setMobile}
          placeholder="+91 98765 43210"
        />
        <LcwInput
          label="Password"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          placeholder="Enter password"
        />
        <LcwButton
          title="Sign In"
          onPress={handleLogin}
          loading={loading}
          variant="navy"
        />
        <LcwButton
          title="New Technician? Register Here"
          onPress={() => navigation.navigate('Registration')}
          variant="outline"
        />
        <LcwButton
          title="Check Registration Status"
          onPress={() => navigation.navigate('RegistrationConfirmation')}
          variant="outline"
        />
        <LcwButton
          title="Set Up Password"
          onPress={() => navigation.navigate('SetupPassword')}
          variant="outline"
        />

        <TouchableOpacity
          onPress={() => setShowServerConfig((prev) => !prev)}
          style={styles.serverToggle}
        >
          <Text style={styles.serverToggleText}>
            {showServerConfig ? 'Hide Server Settings' : 'Server Settings (Staging / Custom API)'}
          </Text>
        </TouchableOpacity>

        {showServerConfig && (
          <View style={styles.serverBox}>
            <LcwInput
              label="API Base URL"
              value={apiUrl}
              onChangeText={setApiUrl}
              autoCapitalize="none"
              placeholder={PRODUCTION_API_URL}
            />
            <View style={styles.presetRow}>
              <TouchableOpacity
                onPress={() => applyServerUrl(STAGING_API_URL)}
                style={styles.presetBtn}
              >
                <Text style={styles.presetText}>Use Staging API</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => applyServerUrl(PRODUCTION_API_URL)}
                style={styles.presetBtn}
              >
                <Text style={styles.presetText}>Use Production API</Text>
              </TouchableOpacity>
            </View>
            {serverSaved && (
              <Text style={styles.savedText}>API endpoint saved.</Text>
            )}
            <LcwButton
              title="Save Custom Endpoint"
              onPress={() => applyServerUrl(apiUrl)}
              variant="outline"
            />
          </View>
        )}
      </LcwCard>
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoWrap: {
    backgroundColor: colors.WHITE,
    borderRadius: 20,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    marginBottom: 14,
  },
  logoImage: {
    width: 96,
    height: 96,
  },
  eyebrow: {
    color: colors.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  subtitle: {
    color: colors.PRIMARY_NAVY,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 4,
  },
  errorText: {
    color: colors.PRIMARY_NAVY,
    backgroundColor: colors.LIGHT_BACKGROUND,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  serverToggle: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 6,
  },
  serverToggleText: {
    color: colors.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '700',
  },
  serverBox: {
    marginTop: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.BORDER_SUBTLE,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  presetBtn: {
    flex: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  presetText: {
    color: colors.PRIMARY_NAVY,
    fontSize: 12,
    fontWeight: '700',
  },
  savedText: {
    color: colors.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
});

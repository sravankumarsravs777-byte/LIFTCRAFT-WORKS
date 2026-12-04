import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { LCW_BRAND } from '@lcw/shared';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
} from '../../components/LcwUi';
import { useTechnicianAuth } from '../../services/auth-context';

export function LoginScreen({ navigation }: { navigation: any }) {
  const { login } = useTechnicianAuth();
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <ScrollView
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Text style={styles.eyebrow}>{LCW_BRAND.SHORT_NAME} FIELD APP</Text>
        <Text style={styles.title}>{LCW_BRAND.COMPANY_NAME}</Text>
        <Text style={styles.subtitle}>Technician Sign In</Text>
      </View>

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
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
    justifyContent: 'center',
    padding: 20,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  eyebrow: {
    color: colors.SECONDARY_BLUE,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  title: {
    color: colors.PRIMARY_NAVY,
    fontSize: 24,
    fontWeight: '800',
    marginTop: 4,
  },
  subtitle: {
    color: colors.TEXT_BODY,
    fontSize: 14,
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
});

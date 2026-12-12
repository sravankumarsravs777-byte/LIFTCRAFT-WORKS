import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  colors,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { mobileApiFetch } from '../../services/api-client';

export function SetupPasswordScreen({ navigation }: { navigation: any }) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);

  async function handleSubmit() {
    setError(null);
    if (!token.trim() || password.length < 12) {
      setError('Enter the setup invitation and a password of at least 12 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await mobileApiFetch('/auth/technician/setup-password', {
        method: 'POST',
        body: JSON.stringify({ token: token.trim(), password }),
      });
      setComplete(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password setup failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.heading}>Set Your Password</Text>
        <Text style={styles.sub}>
          Use the one-time secure setup invitation provided by LCW.
        </Text>
        {error && <Text style={styles.error}>{error}</Text>}
        {complete ? (
          <>
            <Text style={styles.success}>
              Password setup completed. You can now sign in.
            </Text>
            <LcwButton
              title="Go to Login"
              onPress={() => navigation.navigate('Login')}
              variant="blue"
            />
          </>
        ) : (
          <>
            <LcwInput
              label="Setup Invitation"
              value={token}
              onChangeText={setToken}
              autoCapitalize="none"
            />
            <LcwInput
              label="New Password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <LcwInput
              label="Confirm Password"
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
            <LcwButton
              title="Complete Password Setup"
              onPress={handleSubmit}
              loading={loading}
              variant="blue"
            />
          </>
        )}
      </LcwCard>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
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
  success: {
    backgroundColor: '#EFF6FF',
    color: colors.SECONDARY_BLUE,
    padding: 12,
    borderRadius: 8,
    fontWeight: '700',
    marginBottom: 12,
  },
});

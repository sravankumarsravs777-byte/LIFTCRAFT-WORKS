import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwInput,
} from '../../components/LcwUi';
import {
  getMobileApiBaseUrl,
  setMobileApiBaseUrl,
} from '../../services/api-client';
import { useTechnicianAuth } from '../../services/auth-context';

export function ProfileScreen() {
  const { session, logout } = useTechnicianAuth();
  const [apiUrl, setApiUrl] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    getMobileApiBaseUrl().then(setApiUrl);
  }, []);

  async function saveApiUrl() {
    if (!apiUrl.trim()) return;
    await setMobileApiBaseUrl(apiUrl.trim());
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.code}>{session?.technicianCode}</Text>
        <Text style={styles.name}>
          {session?.firstName} {session?.lastName}
        </Text>
        <Text style={styles.info}>{session?.mobile}</Text>
        {session?.email && <Text style={styles.info}>{session.email}</Text>}
        <LcwBadge text={session?.verificationStatus || 'VERIFIED'} />
      </LcwCard>

      <LcwCard>
        <LcwInput
          label="Central API Base URL"
          value={apiUrl}
          onChangeText={setApiUrl}
          autoCapitalize="none"
          placeholder="https://api.liftcraftworks.com/api/v1"
        />
        {savedNotice && (
          <Text style={styles.saved}>API Base URL saved securely.</Text>
        )}
        <LcwButton
          title="Save API Endpoint"
          onPress={saveApiUrl}
          variant="outline"
        />
      </LcwCard>

      <LcwButton title="Sign Out" onPress={logout} variant="navy" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  name: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY, marginVertical: 6 },
  info: { fontSize: 13, color: colors.TEXT_BODY, marginBottom: 6 },
  saved: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE, marginBottom: 6 },
});

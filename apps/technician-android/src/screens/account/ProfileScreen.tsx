import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LanguageCompactStrip } from '../../components/LanguageSelector';
import {
  colors,
  LcwBadge,
  LcwBottomNav,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { useAppLanguage } from '../../i18n/language-context';
import { getLanguageMeta } from '../../i18n/types';
import {
  canEditApiEndpoint,
  checkServerConnectivity,
  ConnectivityDiagnosticResult,
  getAppEnvironment,
  getDefaultMobileApiBaseUrl,
  getMobileApiBaseUrl,
  PRODUCTION_API_URL,
  setMobileApiBaseUrl,
  STAGING_API_URL,
} from '../../services/api-client';
import { useTechnicianAuth } from '../../services/auth-context';

export function ProfileScreen({ navigation }: { navigation?: any }) {
  const { t } = useTranslation();
  const { language } = useAppLanguage();
  const { session, logout } = useTechnicianAuth();
  const appEnvironment = getAppEnvironment();
  const canConfigureServer = canEditApiEndpoint();
  const defaultApiUrl = getDefaultMobileApiBaseUrl();
  const [apiUrl, setApiUrl] = useState(defaultApiUrl);
  const [savedNotice, setSavedNotice] = useState(false);
  const [connectivity, setConnectivity] = useState<ConnectivityDiagnosticResult | null>(null);
  const [checkingConn, setCheckingConn] = useState(false);
  const [notifStatusKey, setNotifStatusKey] = useState<
    'notifNotChecked' | 'notifGranted' | 'notifDenied' | 'notifLegacy'
  >('notifNotChecked');
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const activeLangMeta = getLanguageMeta(language);

  useEffect(() => {
    getMobileApiBaseUrl().then(setApiUrl).catch(() => {});
    offlineDb
      .getDashboardCounts()
      .then((c) => setPendingSyncCount(c.pendingSync))
      .catch(() => {});
  }, []);

  async function saveApiUrl(nextUrl = apiUrl) {
    const clean = nextUrl.trim().replace(/\/+$/, '');
    if (!clean) return;
    await setMobileApiBaseUrl(clean);
    setApiUrl(clean);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  }

  async function requestNotificationsPermission() {
    if (Platform.OS !== 'android') {
      setNotifStatusKey('notifGranted');
      return;
    }
    const perm = (PermissionsAndroid.PERMISSIONS as Record<string, string>)
      .POST_NOTIFICATIONS;
    if (!perm) {
      setNotifStatusKey('notifLegacy');
      return;
    }
    const result = await PermissionsAndroid.request(perm as any, {
      title: t('account.profile.notifPromptTitle'),
      message: t('account.profile.notifPromptMessage'),
      buttonPositive: t('field.gps.allow'),
      buttonNegative: t('common.cancel'),
    });
    setNotifStatusKey(
      result === PermissionsAndroid.RESULTS.GRANTED
        ? 'notifGranted'
        : 'notifDenied',
    );
  }

  async function handleCheckServer() {
    if (checkingConn) return;
    setCheckingConn(true);
    try {
      const diag = await checkServerConnectivity();
      setConnectivity(diag);
    } finally {
      setCheckingConn(false);
    }
  }

  return (
    <LcwScreenContainer
      footer={
        navigation ? (
          <LcwBottomNav
            activeTab="PROFILE"
            navigation={navigation}
            pendingSyncCount={pendingSyncCount}
          />
        ) : undefined
      }
    >
      {navigation && <LcwButton title='Work performance' variant='outline' onPress={() => navigation.navigate('Performance')} />}
      <LcwCard>
        <Text style={styles.code}>{session?.technicianCode}</Text>
        <Text style={styles.name}>
          {session?.firstName} {session?.lastName}
        </Text>
        <Text style={styles.info}>
          {t('account.profile.mobile', { mobile: session?.mobile || '' })}
        </Text>
        {session?.email && (
          <Text style={styles.info}>
            {t('account.profile.email', { email: session.email })}
          </Text>
        )}
        <Text style={styles.info}>
          {t('account.profile.lastSync', {
            value: session?.lastSyncedAt
              ? new Date(session.lastSyncedAt).toLocaleString()
              : t('common.notYetSynced'),
          })}
        </Text>
        <LcwBadge text={session?.verificationStatus || 'VERIFIED'} />
      </LcwCard>

      <LcwCard>
        <View style={styles.langHeaderRow}>
          <View style={styles.langCol}>
            <Text style={styles.sectionTitle}>
              {t('account.profile.languageSection')}
            </Text>
            <Text style={styles.activeLangText}>
              {t('language.currentLanguage')}: {activeLangMeta.displayLabel}
            </Text>
          </View>
          {navigation && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => navigation.navigate('LanguageSettings')}
              style={styles.langScreenBtn}
            >
              <Text style={styles.langScreenBtnText}>
                {t('language.changeButton')}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        <LanguageCompactStrip showHeading={false} />
        <Text style={styles.langNote}>{t('language.perTechnicianNote')}</Text>
      </LcwCard>

      <LcwCard>
        <Text style={styles.sectionTitle}>
          {t('account.profile.devicePermissions')}
        </Text>
        <Text style={styles.info}>
          {t('account.profile.notifStatus', {
            status: t(`account.profile.${notifStatusKey}`),
          })}
        </Text>
        <LcwButton
          title={t('account.profile.enableNotifBtn')}
          onPress={requestNotificationsPermission}
          variant="outline"
        />
      </LcwCard>

      <LcwCard>
        <Text style={styles.sectionTitle}>
          {t('account.profile.serverSection')}
        </Text>
        <Text style={styles.info}>
          {appEnvironment === 'production'
            ? `Production API: ${PRODUCTION_API_URL}`
            : appEnvironment === 'staging'
              ? `Staging API: ${apiUrl}`
              : `Active API: ${apiUrl}`}
        </Text>
        {connectivity && (
          <Text style={connectivity.ok ? styles.saved : styles.info}>
            {connectivity.ok
              ? `${connectivity.message} (${connectivity.latencyMs ?? 0}ms)`
              : connectivity.message}
          </Text>
        )}
        <LcwButton
          title={checkingConn ? 'Checking Server...' : 'Test Server Connection'}
          onPress={handleCheckServer}
          loading={checkingConn}
          variant="outline"
        />
        {canConfigureServer && (
          <>
            <View style={styles.presetRow}>
              {appEnvironment !== 'staging' && (
                <View style={styles.presetCol}>
                  <LcwButton
                    title={t('account.profile.useProdBtn')}
                    onPress={() => saveApiUrl(PRODUCTION_API_URL)}
                    variant="outline"
                  />
                </View>
              )}
              <View style={styles.presetCol}>
                <LcwButton
                  title={t('account.profile.useStagingBtn')}
                  onPress={() => saveApiUrl(STAGING_API_URL)}
                  variant="outline"
                />
              </View>
            </View>
            <LcwInput
              label={t('account.profile.apiInputLabel')}
              value={apiUrl}
              onChangeText={setApiUrl}
              autoCapitalize="none"
              placeholder={defaultApiUrl}
            />
            {savedNotice && (
              <Text style={styles.saved}>{t('account.profile.apiSaved')}</Text>
            )}
            <LcwButton
              title={t('account.profile.saveApiBtn')}
              onPress={() => saveApiUrl(apiUrl)}
              variant="blue"
            />
          </>
        )}
      </LcwCard>

      <LcwButton title={t('common.signOut')} onPress={logout} variant="navy" />
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  name: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginVertical: 6,
  },
  info: { fontSize: 13, color: colors.TEXT_BODY, marginBottom: 6 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginBottom: 8,
    lineHeight: 19,
  },
  langHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  langCol: { flex: 1 },
  activeLangText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
    marginTop: -4,
  },
  langScreenBtn: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 38,
    justifyContent: 'center',
  },
  langScreenBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.SECONDARY_BLUE,
  },
  langNote: {
    fontSize: 11,
    color: colors.TEXT_MUTED,
    lineHeight: 17,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
  },
  chipActive: {
    backgroundColor: colors.SECONDARY_BLUE,
    borderColor: colors.SECONDARY_BLUE,
  },
  chipInactive: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderColor: colors.BORDER_SUBTLE,
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: colors.WHITE },
  chipTextInactive: { color: colors.PRIMARY_NAVY },
  presetRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  presetCol: { flex: 1 },
  saved: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
    marginBottom: 6,
  },
});


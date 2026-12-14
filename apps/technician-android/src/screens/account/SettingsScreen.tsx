import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LanguageCompactStrip } from '../../components/LanguageSelector';
import {
  colors,
  LcwBottomNav,
  LcwButton,
  LcwCard,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { useAppLanguage } from '../../i18n/language-context';
import { getLanguageMeta } from '../../i18n/types';
import { useTechnicianAuth } from '../../services/auth-context';

export function SettingsScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const { language } = useAppLanguage();
  const { session, logout } = useTechnicianAuth();
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const currentMeta = getLanguageMeta(language);

  useEffect(() => {
    offlineDb
      .getDashboardCounts()
      .then((c) => setPendingSyncCount(c.pendingSync))
      .catch(() => {});
  }, []);

  return (
    <LcwScreenContainer
      keyboardAware={false}
      footer={
        <LcwBottomNav
          activeTab="PROFILE"
          navigation={navigation}
          pendingSyncCount={pendingSyncCount}
        />
      }
    >
      <LcwCard>
        <Text style={styles.sectionTitle}>{t('language.title')}</Text>
        <View style={styles.rowBetween}>
          <View style={styles.flexCol}>
            <Text style={styles.currentLabel}>{t('language.currentLanguage')}</Text>
            <Text style={styles.currentVal}>{currentMeta.displayLabel}</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => navigation.navigate('LanguageSettings')}
            style={styles.changeBtn}
          >
            <Text style={styles.changeBtnText}>{t('language.changeButton')}</Text>
          </TouchableOpacity>
        </View>
        <LanguageCompactStrip showHeading={false} />
        <Text style={styles.helper}>{t('language.perTechnicianNote')}</Text>
      </LcwCard>

      <LcwCard>
        <Text style={styles.sectionTitle}>{t('nav.profileTitle')}</Text>
        <Text style={styles.info}>
          {session?.firstName} {session?.lastName} ({session?.technicianCode})
        </Text>
        <LcwButton
          title={t('nav.profile')}
          onPress={() => navigation.navigate('Profile')}
          variant="outline"
        />
        <LcwButton
          title={t('nav.notifications')}
          onPress={() => navigation.navigate('Notifications')}
          variant="outline"
        />
        <LcwButton
          title={t('nav.offlineSyncStatus')}
          onPress={() => navigation.navigate('OfflineSyncStatus')}
          variant="outline"
        />
      </LcwCard>

      <LcwButton title={t('common.signOut')} onPress={logout} variant="navy" />
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginBottom: 10,
    lineHeight: 22,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  flexCol: { flex: 1 },
  currentLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.TEXT_MUTED,
    textTransform: 'uppercase',
  },
  currentVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.SECONDARY_BLUE,
    marginTop: 2,
    lineHeight: 22,
  },
  changeBtn: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 40,
    justifyContent: 'center',
  },
  changeBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.SECONDARY_BLUE,
  },
  helper: {
    fontSize: 12,
    color: colors.TEXT_MUTED,
    marginTop: 4,
    lineHeight: 18,
  },
  info: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.TEXT_BODY,
    marginBottom: 12,
  },
});

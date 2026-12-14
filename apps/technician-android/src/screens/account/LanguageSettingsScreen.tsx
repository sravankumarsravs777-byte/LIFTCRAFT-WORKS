import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { LanguageSelectorList } from '../../components/LanguageSelector';
import { colors, LcwButton, LcwCard, LcwScreenContainer } from '../../components/LcwUi';
import { useAppLanguage } from '../../i18n/language-context';
import { getLanguageMeta, SupportedLanguage } from '../../i18n/types';

export function LanguageSettingsScreen({ navigation }: { navigation?: any }) {
  const { t } = useTranslation();
  const { language } = useAppLanguage();
  const [changedNotice, setChangedNotice] = useState<string | null>(null);
  const meta = getLanguageMeta(language);

  function handleSelected(next: SupportedLanguage) {
    const nextMeta = getLanguageMeta(next);
    setChangedNotice(t('language.savedNotice', { language: nextMeta.displayLabel }));
  }

  return (
    <LcwScreenContainer keyboardAware={false}>
      <LcwCard>
        <Text style={styles.title}>{t('language.chooseTitle')}</Text>
        <Text style={styles.sub}>{t('language.chooseSubtitle')}</Text>
        <View style={styles.currentBox}>
          <Text style={styles.currentLabel}>{t('language.currentLanguage')}</Text>
          <Text style={styles.currentValue}>{meta.displayLabel}</Text>
        </View>
      </LcwCard>

      {changedNotice && (
        <LcwCard style={styles.noticeCard}>
          <Text style={styles.noticeText}>{changedNotice}</Text>
        </LcwCard>
      )}

      <LcwCard>
        <LanguageSelectorList onSelect={handleSelected} />
        <Text style={styles.note}>{t('language.perTechnicianNote')}</Text>
      </LcwCard>

      {navigation?.canGoBack?.() && (
        <LcwButton
          title={t('common.continue')}
          onPress={() => navigation.goBack()}
          variant="blue"
        />
      )}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    lineHeight: 28,
  },
  sub: {
    fontSize: 13,
    color: colors.TEXT_MUTED,
    marginTop: 6,
    lineHeight: 20,
  },
  currentBox: {
    marginTop: 12,
    borderRadius: 10,
    backgroundColor: colors.LIGHT_BACKGROUND,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
  },
  currentLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.TEXT_MUTED,
    textTransform: 'uppercase',
  },
  currentValue: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.SECONDARY_BLUE,
    marginTop: 4,
    lineHeight: 22,
  },
  noticeCard: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  noticeText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.SUCCESS_GREEN,
    lineHeight: 19,
  },
  note: {
    fontSize: 12,
    color: colors.TEXT_MUTED,
    marginTop: 12,
    lineHeight: 18,
  },
});

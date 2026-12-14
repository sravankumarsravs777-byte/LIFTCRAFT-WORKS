import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAppLanguage } from '../i18n/language-context';
import { LANGUAGE_OPTIONS, SupportedLanguage } from '../i18n/types';
import { colors } from './LcwUi';

export function LanguageSelectorList({
  onSelect,
}: {
  onSelect?: (lang: SupportedLanguage) => void;
}) {
  const { t } = useTranslation();
  const { language, setLanguage } = useAppLanguage();

  async function handleChoose(code: SupportedLanguage) {
    await setLanguage(code);
    onSelect?.(code);
  }

  return (
    <View style={styles.list}>
      {LANGUAGE_OPTIONS.map((opt) => {
        const selected = language === opt.code;
        return (
          <TouchableOpacity
            key={opt.code}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={opt.displayLabel}
            onPress={() => handleChoose(opt.code)}
            style={[styles.optionCard, selected && styles.optionCardActive]}
          >
            <View style={styles.optionLeft}>
              <View
                style={[
                  styles.glyphBadge,
                  selected ? styles.glyphBadgeActive : styles.glyphBadgeInactive,
                ]}
              >
                <Text
                  style={[
                    styles.glyphText,
                    selected ? styles.glyphTextActive : styles.glyphTextInactive,
                  ]}
                >
                  {opt.shortGlyph}
                </Text>
              </View>
              <View style={styles.textCol}>
                <Text style={styles.optionTitle}>{opt.displayLabel}</Text>
                <Text style={styles.optionSub}>
                  {t(`language.options.${opt.code}.subtitle`)}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.statusPill,
                selected ? styles.statusPillActive : styles.statusPillInactive,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  selected ? styles.statusTextActive : styles.statusTextInactive,
                ]}
              >
                {selected ? `✓ ${t('common.active')}` : ''}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function LanguageCompactStrip({
  showHeading = true,
}: {
  showHeading?: boolean;
}) {
  const { t } = useTranslation();
  const { language, setLanguage } = useAppLanguage();

  return (
    <View style={styles.compactWrap}>
      {showHeading && (
        <Text style={styles.compactHeading}>{t('language.title')}</Text>
      )}
      <View style={styles.compactRow}>
        {LANGUAGE_OPTIONS.map((opt) => {
          const active = language === opt.code;
          return (
            <TouchableOpacity
              key={opt.code}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={opt.displayLabel}
              onPress={() => setLanguage(opt.code)}
              style={[
                styles.compactChip,
                active ? styles.compactChipActive : styles.compactChipInactive,
              ]}
            >
              <Text
                style={[
                  styles.compactChipText,
                  active
                    ? styles.compactChipTextActive
                    : styles.compactChipTextInactive,
                ]}
              >
                {active ? `✓ ${opt.displayLabel}` : opt.displayLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 10,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 68,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.BORDER_SUBTLE,
    backgroundColor: colors.WHITE,
  },
  optionCardActive: {
    borderColor: colors.SECONDARY_BLUE,
    backgroundColor: '#EFF6FF',
  },
  optionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  glyphBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphBadgeActive: {
    backgroundColor: colors.SECONDARY_BLUE,
  },
  glyphBadgeInactive: {
    backgroundColor: colors.LIGHT_BACKGROUND,
  },
  glyphText: {
    fontSize: 15,
    fontWeight: '800',
  },
  glyphTextActive: {
    color: colors.WHITE,
  },
  glyphTextInactive: {
    color: colors.PRIMARY_NAVY,
  },
  textCol: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    lineHeight: 22,
  },
  optionSub: {
    fontSize: 12,
    color: colors.TEXT_MUTED,
    marginTop: 2,
    lineHeight: 18,
  },
  statusPill: {
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minWidth: 26,
    minHeight: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPillActive: {
    backgroundColor: colors.SECONDARY_BLUE,
  },
  statusPillInactive: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  statusTextActive: {
    color: colors.WHITE,
  },
  statusTextInactive: {
    color: colors.TEXT_MUTED,
  },
  compactWrap: {
    marginBottom: 8,
  },
  compactHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.TEXT_MUTED,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  compactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  compactChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
  },
  compactChipActive: {
    backgroundColor: colors.SECONDARY_BLUE,
    borderColor: colors.SECONDARY_BLUE,
  },
  compactChipInactive: {
    backgroundColor: colors.WHITE,
    borderColor: colors.BORDER_SUBTLE,
  },
  compactChipText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
  },
  compactChipTextActive: {
    color: colors.WHITE,
  },
  compactChipTextInactive: {
    color: colors.PRIMARY_NAVY,
  },
});

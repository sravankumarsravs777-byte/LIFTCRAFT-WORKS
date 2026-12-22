import { LCW_BRAND } from '@lcw/shared';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from './LcwUi';

export type AuthPanelMode = 'login' | 'register' | 'forgot';

interface LiquidAuthPanelProps {
  mode: AuthPanelMode;
  onSelectMode: (mode: AuthPanelMode) => void;
  isTabletSplit: boolean;
  isCompactPhone: boolean;
  topInset: number;
}

// Compact, static header: no continuous animation, marketing copy or duplicate headings.
export function LiquidAuthPanel({
  mode, onSelectMode, isTabletSplit, isCompactPhone, topInset,
}: LiquidAuthPanelProps) {
  const { t } = useTranslation();
  return (
    <View style={[
      styles.root,
      isTabletSplit ? styles.tablet : styles.mobile,
      isCompactPhone && styles.compact,
      { paddingTop: Math.max(topInset + 12, 20) },
    ]}>
      <View style={styles.brandRow}>
        <View style={styles.logoCard}>
          <Image source={require('../assets/lcw-app-icon.png')}
            style={styles.logo} resizeMode="contain"
            accessibilityLabel={LCW_BRAND.COMPANY_NAME}
          />
        </View>
        <Text style={styles.brandTitle}>
          {LCW_BRAND.SHORT_NAME} {t('common.technician')}
        </Text>
      </View>
      {!isTabletSplit && <Text style={styles.heading}>{mode === 'register' ? t('auth.register.accessTab') : mode === 'forgot' ? 'Reset PIN' : t('auth.login.signIn')}</Text>}
      <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="Authentication Mode">
        {(['login', 'register'] as const).map((tab) => {
          const selected = mode === tab;
          const label = t(tab === 'login' ? 'auth.login.signIn' : 'auth.register.accessTab');
          return (
            <TouchableOpacity key={tab} onPress={() => onSelectMode(tab)}
              accessibilityRole="tab" accessibilityState={{ selected }}
              accessibilityLabel={`Switch to ${label}`}
              style={[styles.tab, selected && styles.tabSelected]}>
              <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { color: '#FFFFFF', fontSize: 27, fontWeight: '800', marginBottom: 15 },
  root: { backgroundColor: '#165379', paddingHorizontal: 20, paddingBottom: 20 },
  mobile: { width: '100%', borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  tablet: { width: '36%', minHeight: '100%', paddingHorizontal: 24, justifyContent: 'center' },
  compact: { paddingHorizontal: 14 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  logoCard: { width: 48, height: 48, borderRadius: 10, backgroundColor: colors.WHITE, justifyContent: 'center', alignItems: 'center' },
  logo: { width: 40, height: 40 },
  brandTitle: { color: colors.WHITE, fontSize: 20, fontWeight: '800', flex: 1 },
  tabs: { flexDirection: 'row', gap: 4, borderRadius: 12, padding: 4, backgroundColor: '#16486A' },
  tab: { flex: 1, borderRadius: 9, minHeight: 44, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  tabSelected: { backgroundColor: colors.WHITE },
  tabLabel: { color: '#E5EDF8', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  tabLabelSelected: { color: colors.PRIMARY_NAVY },
});


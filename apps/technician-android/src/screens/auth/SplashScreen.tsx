import React from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { LCW_BRAND } from '@lcw/shared';
import { LCWSplashLoader } from '../../components/LcwLoaders';
import { colors } from '../../components/LcwUi';

export function SplashScreen() {
  const { t } = useTranslation();
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LCWSplashLoader
        size="lg"
        backgroundMode="navy"
        message={t('auth.splashSubtitle')}
      />
      <View style={styles.footerWrap} pointerEvents="none">
        <Text style={styles.tagline}>{LCW_BRAND.CONTACT.ENGINEERING_TAGLINE}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.PRIMARY_NAVY,
  },
  footerWrap: {
    position: 'absolute',
    bottom: 40,
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  tagline: {
    color: '#93C5FD',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.2,
    textAlign: 'center',
  },
});

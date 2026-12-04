import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { LCW_BRAND } from '@lcw/shared';
import { colors } from '../../components/LcwUi';

export function SplashScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.logoMark}>
        <Text style={styles.logoShort}>{LCW_BRAND.SHORT_NAME}</Text>
      </View>
      <Text style={styles.title}>{LCW_BRAND.COMPANY_NAME}</Text>
      <Text style={styles.subtitle}>Technician Field Operations</Text>
      <ActivityIndicator
        size="large"
        color={colors.SECONDARY_BLUE}
        style={styles.loader}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.PRIMARY_NAVY,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logoMark: {
    width: 76,
    height: 76,
    borderRadius: 14,
    backgroundColor: colors.WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  logoShort: {
    color: colors.PRIMARY_NAVY,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    color: colors.WHITE,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  subtitle: {
    color: colors.SECONDARY_BLUE,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 6,
  },
  loader: {
    marginTop: 28,
  },
});

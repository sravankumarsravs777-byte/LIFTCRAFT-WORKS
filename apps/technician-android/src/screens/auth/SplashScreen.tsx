import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { LCW_BRAND } from '@lcw/shared';
import { colors } from '../../components/LcwUi';

export function SplashScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.logoCard}>
        <Image
          source={require('../../assets/lcw-logo.png')}
          style={styles.logoImage}
          resizeMode="contain"
          accessibilityLabel={LCW_BRAND.COMPANY_NAME}
        />
      </View>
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
  logoCard: {
    backgroundColor: colors.WHITE,
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 14,
    marginBottom: 16,
  },
  logoImage: {
    width: 220,
    height: 68,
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

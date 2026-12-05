import React from 'react';
import {
  ActivityIndicator,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LCW_BRAND } from '@lcw/shared';
import { colors } from '../../components/LcwUi';

export function SplashScreen() {
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.logoCard}>
        <Image
          source={require('../../assets/lcw-app-icon.png')}
          style={styles.logoImage}
          resizeMode="contain"
          accessibilityLabel={LCW_BRAND.COMPANY_NAME}
        />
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
  logoCard: {
    backgroundColor: colors.WHITE,
    borderRadius: 22,
    padding: 14,
    marginBottom: 18,
  },
  logoImage: {
    width: 112,
    height: 112,
  },
  title: {
    color: colors.WHITE,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 1.4,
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

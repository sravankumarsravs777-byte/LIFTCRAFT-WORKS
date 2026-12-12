import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors } from './LcwUi';

export function LcwPageLoader({
  label = 'Loading...',
  overlay = false,
}: {
  label?: string;
  overlay?: boolean;
}) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={[
        styles.container,
        overlay ? styles.overlay : styles.inline,
      ]}
    >
      <ActivityIndicator size="large" color={colors.SECONDARY_BLUE} />
      <Text style={[styles.label, overlay ? styles.overlayLabel : styles.inlineLabel]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inline: {
    minHeight: 160,
    padding: 24,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    backgroundColor: 'rgba(7, 26, 50, 0.72)',
  },
  label: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '700',
  },
  inlineLabel: {
    color: colors.PRIMARY_NAVY,
  },
  overlayLabel: {
    color: colors.WHITE,
  },
});

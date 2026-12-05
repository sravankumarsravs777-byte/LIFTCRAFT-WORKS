import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from 'react-native';
import { LCW_BRAND } from '@lcw/shared';

export const colors = {
  ...LCW_BRAND.COLORS,
  PRIMARY_NAVY: '#071A32',
  SECONDARY_NAVY: '#102641',
  SECONDARY_BLUE: '#2563EB',
  WHITE: '#FFFFFF',
  LIGHT_BACKGROUND: '#F5F6F8',
};

export function LcwCard({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function LcwButton({
  title,
  onPress,
  variant = 'blue',
  disabled = false,
  loading = false,
}: {
  title: string;
  onPress: () => void;
  variant?: 'blue' | 'navy' | 'outline';
  disabled?: boolean;
  loading?: boolean;
}) {
  const buttonVariantStyle =
    variant === 'blue'
      ? styles.buttonBlue
      : variant === 'navy'
        ? styles.buttonNavy
        : styles.buttonOutline;
  const buttonTextStyle =
    variant === 'outline' ? styles.buttonTextOutline : styles.buttonTextFilled;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        buttonVariantStyle,
        (disabled || loading) && styles.buttonDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === 'outline' ? colors.PRIMARY_NAVY : colors.WHITE}
        />
      ) : (
        <Text style={[styles.buttonText, buttonTextStyle]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

export function LcwInput({
  label,
  ...props
}: TextInputProps & { label: string }) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.TEXT_MUTED}
        style={styles.input}
        {...props}
      />
    </View>
  );
}

export function LcwBadge({ text }: { text: string }) {
  const isAccent = ['VERIFIED', 'SYNCED', 'COMPLETED', 'WORK_COMPLETED', 'ACTIVE'].includes(
    text.toUpperCase(),
  );
  return (
    <View
      style={[
        styles.badge,
        isAccent ? styles.badgeAccent : styles.badgeNeutral,
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          isAccent ? styles.badgeTextAccent : styles.badgeTextNeutral,
        ]}
      >
        {text.replace(/_/g, ' ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.WHITE,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    marginBottom: 12,
  },
  button: {
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  buttonBlue: {
    backgroundColor: colors.SECONDARY_BLUE,
    borderColor: 'transparent',
    borderWidth: 0,
  },
  buttonNavy: {
    backgroundColor: colors.PRIMARY_NAVY,
    borderColor: 'transparent',
    borderWidth: 0,
  },
  buttonOutline: {
    backgroundColor: colors.WHITE,
    borderColor: colors.PRIMARY_NAVY,
    borderWidth: 1,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  buttonTextFilled: {
    color: colors.WHITE,
  },
  buttonTextOutline: {
    color: colors.PRIMARY_NAVY,
  },
  inputGroup: {
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: colors.WHITE,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.PRIMARY_NAVY,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeAccent: {
    backgroundColor: '#EFF6FF',
    borderColor: colors.SECONDARY_BLUE,
  },
  badgeNeutral: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderColor: colors.BORDER_SUBTLE,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgeTextAccent: {
    color: colors.SECONDARY_BLUE,
  },
  badgeTextNeutral: {
    color: colors.PRIMARY_NAVY,
  },
});

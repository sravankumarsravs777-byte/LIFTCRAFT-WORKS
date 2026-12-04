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

export const colors = LCW_BRAND.COLORS;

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
  const bg =
    variant === 'blue'
      ? colors.SECONDARY_BLUE
      : variant === 'navy'
        ? colors.PRIMARY_NAVY
        : colors.WHITE;
  const textColor =
    variant === 'outline' ? colors.PRIMARY_NAVY : colors.WHITE;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        {
          backgroundColor: bg,
          borderColor:
            variant === 'outline' ? colors.PRIMARY_NAVY : 'transparent',
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: disabled || loading ? 0.6 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={[styles.buttonText, { color: textColor }]}>{title}</Text>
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
        {
          backgroundColor: isAccent ? '#E6F4FB' : colors.LIGHT_BACKGROUND,
          borderColor: isAccent ? colors.SECONDARY_BLUE : colors.BORDER_SUBTLE,
        },
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          { color: isAccent ? colors.SECONDARY_BLUE : colors.PRIMARY_NAVY },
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
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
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
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
});

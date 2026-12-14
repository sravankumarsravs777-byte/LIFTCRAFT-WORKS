import NetInfo from '@react-native-community/netinfo';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatStatusLabel } from '../i18n';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  RefreshControlProps,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LCW_BRAND } from '@lcw/shared';
import { LcwNavGlyph } from './LcwIcons';

export const colors = {
  ...LCW_BRAND.COLORS,
  PRIMARY_NAVY: '#071A32',
  SECONDARY_NAVY: '#102641',
  SECONDARY_BLUE: '#2563EB',
  ACCENT_RED: '#DC2626',
  SUCCESS_GREEN: '#16A34A',
  WARNING_AMBER: '#D97706',
  WHITE: '#FFFFFF',
  LIGHT_BACKGROUND: '#F5F6F8',
};

export function useLcwResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isTablet = width >= 768;
  const isLandscape = width > height;
  const gutter = width < 360 ? 12 : width < 640 ? 16 : isTablet ? 24 : 20;
  const tileColumns = isTablet ? (isLandscape ? 5 : 4) : isLandscape ? 4 : 3;
  const contentWidth = Math.min(width - gutter * 2, 1040);

  return {
    width,
    height,
    isTablet,
    isLandscape,
    gutter,
    columns: isTablet ? (isLandscape ? 4 : 3) : 2,
    tileColumns,
    contentWidth,
    safeInsets: insets,
  };
}

export function LcwScreenContainer({
  children,
  scrollable = true,
  keyboardAware = true,
  refreshControl,
  contentStyle,
  footer,
}: {
  children: React.ReactNode;
  scrollable?: boolean;
  keyboardAware?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  contentStyle?: StyleProp<ViewStyle>;
  footer?: React.ReactNode;
}) {
  const { contentWidth, gutter, safeInsets } = useLcwResponsiveLayout();

  const innerContent = (
    <View
      style={[
        {
          width: '100%',
          maxWidth: contentWidth,
          alignSelf: 'center',
          paddingHorizontal: gutter,
          paddingTop: gutter,
          paddingBottom: footer ? gutter : Math.max(gutter, safeInsets.bottom + 16),
        },
        contentStyle,
      ]}
    >
      {children}
    </View>
  );

  const body = (
    <View style={styles.screenRoot}>
      {scrollable ? (
        <ScrollView
          style={styles.screenRoot}
          contentContainerStyle={styles.screenScrollContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
        >
          {innerContent}
        </ScrollView>
      ) : (
        <View style={styles.screenRoot}>{innerContent}</View>
      )}
      {footer}
    </View>
  );

  if (!keyboardAware) {
    return body;
  }

  return (
    <KeyboardAvoidingView
      style={styles.screenRoot}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 24}
    >
      {body}
    </KeyboardAvoidingView>
  );
}

export function LcwCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { isTablet, gutter } = useLcwResponsiveLayout();
  return (
    <View
      style={[
        styles.card,
        { padding: isTablet ? 20 : Math.max(14, gutter) },
        style,
      ]}
    >
      {children}
    </View>
  );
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
  const { isTablet } = useLcwResponsiveLayout();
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
      accessibilityRole="button"
      style={[
        styles.button,
        isTablet && styles.buttonTablet,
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
  const { t } = useTranslation();
  const upper = (text || '').toUpperCase();
  const displayLabel = formatStatusLabel(text, t);
  const isAccent = [
    'VERIFIED',
    'SYNCED',
    'COMPLETED',
    'WORK_COMPLETED',
    'ACTIVE',
    'ONLINE',
  ].includes(upper);
  const isWarn = [
    'FAILED',
    'RETRY_REQUIRED',
    'CRITICAL',
    'HIGH',
    'OFFLINE',
    'REJECTED',
  ].includes(upper);

  return (
    <View
      style={[
        styles.badge,
        isWarn
          ? styles.badgeWarn
          : isAccent
            ? styles.badgeAccent
            : styles.badgeNeutral,
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          isWarn
            ? styles.badgeTextWarn
            : isAccent
              ? styles.badgeTextAccent
              : styles.badgeTextNeutral,
        ]}
      >
        {displayLabel}
      </Text>
    </View>
  );
}

export function LcwOnlineStatusBanner({
  pendingSyncCount = 0,
  onPressSync,
}: {
  pendingSyncCount?: number;
  onPressSync?: () => void;
}) {
  const { t } = useTranslation();
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let active = true;
    NetInfo.fetch()
      .then((state) => {
        if (active) {
          setOnline(
            Boolean(state.isConnected && state.isInternetReachable !== false),
          );
        }
      })
      .catch(() => {});
    const unsub = NetInfo.addEventListener((state) => {
      setOnline(
        Boolean(state.isConnected && state.isInternetReachable !== false),
      );
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  return (
    <TouchableOpacity
      onPress={onPressSync}
      disabled={!onPressSync}
      style={[
        styles.statusStrip,
        online ? styles.statusStripOnline : styles.statusStripOffline,
      ]}
    >
      <View style={styles.statusStripLeft}>
        <View
          style={[
            styles.statusDot,
            { backgroundColor: online ? colors.SUCCESS_GREEN : colors.WARNING_AMBER },
          ]}
        />
        <Text style={styles.statusStripText}>
          {online ? t('syncBanner.online') : t('syncBanner.offline')}
        </Text>
      </View>
      {pendingSyncCount > 0 && (
        <View style={styles.pendingPill}>
          <Text style={styles.pendingPillText}>
            {t('common.pendingCount', { count: pendingSyncCount })}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export type BottomNavTab = 'HOME' | 'JOBS' | 'SCAN' | 'SYNC' | 'PROFILE';

export function LcwBottomNav({
  activeTab,
  navigation,
  pendingSyncCount = 0,
  assignedJobsCount = 0,
}: {
  activeTab: BottomNavTab;
  navigation: { navigate: (screen: string, params?: Record<string, unknown>) => void };
  pendingSyncCount?: number;
  assignedJobsCount?: number;
}) {
  const { t } = useTranslation();
  const { safeInsets } = useLcwResponsiveLayout();

  return (
    <View
      style={[
        styles.bottomNav,
        { paddingBottom: Math.max(8, safeInsets.bottom) },
      ]}
    >
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('nav.home')}
        style={styles.bottomNavItem}
        onPress={() => navigation.navigate('Dashboard')}
      >
        <LcwNavGlyph name="home" active={activeTab === 'HOME'} />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.bottomNavLabel,
            activeTab === 'HOME' && styles.bottomNavLabelActive,
          ]}
        >
          {t('nav.home')}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('nav.jobs')}
        style={styles.bottomNavItem}
        onPress={() => navigation.navigate('MyAssignedJobs')}
      >
        <View style={styles.navIconWrap}>
          <LcwNavGlyph name="jobs" active={activeTab === 'JOBS'} />
          {assignedJobsCount > 0 && (
            <View style={styles.miniBadge}>
              <Text style={styles.miniBadgeText}>
                {assignedJobsCount > 99 ? '99+' : assignedJobsCount}
              </Text>
            </View>
          )}
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.bottomNavLabel,
            activeTab === 'JOBS' && styles.bottomNavLabelActive,
          ]}
        >
          {t('nav.jobs')}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('nav.scanAccessibility')}
        style={styles.scanFabWrap}
        onPress={() => navigation.navigate('QrScanner')}
      >
        <View style={styles.scanFab}>
          <Text style={styles.scanFabPlus}>+</Text>
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.bottomNavLabel,
            activeTab === 'SCAN' && styles.bottomNavLabelActive,
          ]}
        >
          {t('nav.scan')}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('nav.sync')}
        style={styles.bottomNavItem}
        onPress={() => navigation.navigate('OfflineSyncStatus')}
      >
        <View style={styles.navIconWrap}>
          <LcwNavGlyph name="sync" active={activeTab === 'SYNC'} />
          {pendingSyncCount > 0 && (
            <View style={[styles.miniBadge, { backgroundColor: colors.WARNING_AMBER }]}>
              <Text style={styles.miniBadgeText}>{pendingSyncCount}</Text>
            </View>
          )}
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.bottomNavLabel,
            activeTab === 'SYNC' && styles.bottomNavLabelActive,
          ]}
        >
          {t('nav.sync')}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('nav.profile')}
        style={styles.bottomNavItem}
        onPress={() => navigation.navigate('Profile')}
      >
        <LcwNavGlyph name="profile" active={activeTab === 'PROFILE'} />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.bottomNavLabel,
            activeTab === 'PROFILE' && styles.bottomNavLabelActive,
          ]}
        >
          {t('nav.profile')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

interface SignaturePoint {
  x: number;
  y: number;
}

export interface SignatureCaptureValue {
  strokeCount: number;
  pointCount: number;
  capturedAt: string;
  strokesJson: string;
}

export function LcwSignaturePad({
  onSignatureChange,
}: {
  onSignatureChange: (value: SignatureCaptureValue | null) => void;
}) {
  const { t } = useTranslation();
  const [strokes, setStrokes] = useState<SignaturePoint[][]>([]);
  const currentStrokeRef = useRef<SignaturePoint[]>([]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          currentStrokeRef.current = [{ x: Math.round(locationX), y: Math.round(locationY) }];
          setStrokes((prev) => [...prev, currentStrokeRef.current]);
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const nextPt = { x: Math.round(locationX), y: Math.round(locationY) };
          currentStrokeRef.current = [...currentStrokeRef.current, nextPt];
          setStrokes((prev) => {
            if (prev.length === 0) return [currentStrokeRef.current];
            const copy = [...prev];
            copy[copy.length - 1] = currentStrokeRef.current;
            return copy;
          });
        },
        onPanResponderRelease: () => {
          setStrokes((prev) => {
            const pointCount = prev.reduce((acc, s) => acc + s.length, 0);
            if (pointCount >= 2) {
              onSignatureChange({
                strokeCount: prev.length,
                pointCount,
                capturedAt: new Date().toISOString(),
                strokesJson: JSON.stringify(prev),
              });
            }
            return prev;
          });
        },
      }),
    [onSignatureChange],
  );

  function handleClear() {
    currentStrokeRef.current = [];
    setStrokes([]);
    onSignatureChange(null);
  }

  return (
    <View style={styles.sigWrap}>
      <View style={styles.sigHeader}>
        <Text style={styles.label}>{t('field.signature.label')}</Text>
        <TouchableOpacity onPress={handleClear} style={styles.sigClearBtn}>
          <Text style={styles.sigClearText}>{t('field.signature.clear')}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.sigCanvas} {...panResponder.panHandlers}>
        {strokes.length === 0 ? (
          <Text style={styles.sigPlaceholder}>
            {t('field.signature.placeholder')}
          </Text>
        ) : (
          strokes.map((stroke, sIdx) =>
            stroke.map((pt, pIdx) => {
              if (pIdx === 0) {
                return (
                  <View
                    key={`${sIdx}-${pIdx}`}
                    style={[styles.sigDot, { left: pt.x - 1.5, top: pt.y - 1.5 }]}
                  />
                );
              }
              const prev = stroke[pIdx - 1];
              const dx = pt.x - prev.x;
              const dy = pt.y - prev.y;
              const length = Math.max(2, Math.hypot(dx, dy));
              const angle = `${(Math.atan2(dy, dx) * 180) / Math.PI}deg`;
              return (
                <View
                  key={`${sIdx}-${pIdx}`}
                  style={[
                    styles.sigSegment,
                    {
                      left: (prev.x + pt.x) / 2 - length / 2,
                      top: (prev.y + pt.y) / 2 - 1.25,
                      width: length,
                      transform: [{ rotate: angle }],
                    },
                  ]}
                />
              );
            }),
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
  },
  screenScrollContent: {
    flexGrow: 1,
  },
  card: {
    backgroundColor: colors.WHITE,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    marginBottom: 12,
    shadowColor: '#071A32',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  buttonTablet: {
    minHeight: 48,
  },
  button: {
    borderRadius: 10,
    minHeight: 44,
    paddingVertical: 12,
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
    textAlign: 'center',
    flexShrink: 1,
    lineHeight: 20,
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
    fontSize: 11,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    lineHeight: 17,
    flexShrink: 1,
  },
  input: {
    backgroundColor: colors.WHITE,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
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
  badgeWarn: {
    backgroundColor: '#FEF2F2',
    borderColor: colors.ACCENT_RED,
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
  badgeTextWarn: {
    color: colors.ACCENT_RED,
  },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  statusStripOnline: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  statusStripOffline: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  statusStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusStripText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.PRIMARY_NAVY,
    flexShrink: 1,
  },
  pendingPill: {
    backgroundColor: colors.PRIMARY_NAVY,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  pendingPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.WHITE,
  },
  bottomNav: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    backgroundColor: colors.WHITE,
    borderTopWidth: 1,
    borderTopColor: colors.BORDER_SUBTLE,
    paddingTop: 6,
    paddingHorizontal: 6,
    elevation: 8,
    shadowColor: '#071A32',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
  },
  bottomNavItem: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navIconWrap: {
    position: 'relative',
  },
  miniBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: colors.ACCENT_RED,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBadgeText: {
    color: colors.WHITE,
    fontSize: 9,
    fontWeight: '800',
  },
  bottomNavLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.TEXT_MUTED,
    marginTop: 2,
    textAlign: 'center',
  },
  bottomNavLabelActive: {
    color: colors.SECONDARY_BLUE,
    fontWeight: '800',
  },
  scanFabWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: -18,
  },
  scanFab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.SECONDARY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.WHITE,
    elevation: 4,
    shadowColor: '#2563EB',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  scanFabPlus: {
    color: colors.WHITE,
    fontSize: 26,
    fontWeight: '700',
    lineHeight: 28,
  },
  sigWrap: {
    marginBottom: 12,
  },
  sigHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sigClearBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  sigClearText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
  },
  sigCanvas: {
    height: 140,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sigPlaceholder: {
    fontSize: 12,
    color: colors.TEXT_MUTED,
  },
  sigDot: {
    position: 'absolute',
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: colors.PRIMARY_NAVY,
  },
  sigSegment: {
    position: 'absolute',
    height: 2.5,
    borderRadius: 1.25,
    backgroundColor: colors.PRIMARY_NAVY,
  },
});

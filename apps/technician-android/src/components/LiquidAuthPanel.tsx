import { LCW_BRAND } from '@lcw/shared';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors } from './LcwUi';

export type AuthPanelMode = 'login' | 'register' | 'forgot';

interface LiquidAuthPanelProps {
  mode: AuthPanelMode;
  onSelectMode: (mode: AuthPanelMode) => void;
  isTabletSplit: boolean;
  isCompactPhone: boolean;
  topInset: number;
}

const HERO_COPY_KEYS: Record<
  AuthPanelMode,
  { headlineKey: string; taglineKey: string; badgeKey: string }
> = {
  login: {
    headlineKey: 'auth.hero.login.headline',
    taglineKey: 'auth.hero.login.tagline',
    badgeKey: 'auth.hero.login.badge',
  },
  register: {
    headlineKey: 'auth.hero.register.headline',
    taglineKey: 'auth.hero.register.tagline',
    badgeKey: 'auth.hero.register.badge',
  },
  forgot: {
    headlineKey: 'auth.hero.forgot.headline',
    taglineKey: 'auth.hero.forgot.tagline',
    badgeKey: 'auth.hero.forgot.badge',
  },
};

export function LiquidAuthPanel({
  mode,
  onSelectMode,
  isTabletSplit,
  isCompactPhone,
  topInset,
}: LiquidAuthPanelProps) {
  const { t } = useTranslation();
  const [reduceMotion, setReduceMotion] = useState(false);

  // Continuous 60fps floating liquid loops
  const floatA = useRef(new Animated.Value(0)).current;
  const floatB = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  // Morph transition (0 = login, 1 = register, 2 = forgot)
  const modeValue = mode === 'login' ? 0 : mode === 'register' ? 1 : 2;
  const morphAnim = useRef(new Animated.Value(modeValue)).current;
  const copyFade = useRef(new Animated.Value(1)).current;
  const copySlide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setReduceMotion(Boolean(enabled)),
    );
    return () => {
      active = false;
      sub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      floatA.setValue(0);
      floatB.setValue(0);
      pulse.setValue(0);
      return;
    }

    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(floatA, {
          toValue: 1,
          duration: 4200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatA, {
          toValue: 0,
          duration: 4200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const loopB = Animated.loop(
      Animated.sequence([
        Animated.timing(floatB, {
          toValue: 1,
          duration: 5600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatB, {
          toValue: 0,
          duration: 5600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    const loopPulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 3400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 3400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );

    loopA.start();
    loopB.start();
    loopPulse.start();

    return () => {
      loopA.stop();
      loopB.stop();
      loopPulse.stop();
    };
  }, [floatA, floatB, pulse, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      morphAnim.setValue(modeValue);
      copyFade.setValue(1);
      copySlide.setValue(0);
      return;
    }

    copyFade.setValue(0.35);
    copySlide.setValue(10);

    Animated.parallel([
      Animated.spring(morphAnim, {
        toValue: modeValue,
        tension: 48,
        friction: 9,
        useNativeDriver: true,
      }),
      Animated.timing(copyFade, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(copySlide, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [copyFade, copySlide, modeValue, morphAnim, reduceMotion]);

  const primaryBlobStyle = {
    transform: [
      {
        translateX: morphAnim.interpolate({
          inputRange: [0, 1, 2],
          outputRange: [-18, 42, 12],
        }),
      },
      {
        translateY: Animated.add(
          morphAnim.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [0, -24, 14],
          }),
          floatA.interpolate({
            inputRange: [0, 1],
            outputRange: [-8, 10],
          }),
        ),
      },
      {
        scaleX: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.07],
        }),
      },
      {
        scaleY: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [1.05, 0.96],
        }),
      },
      {
        rotate: morphAnim.interpolate({
          inputRange: [0, 1, 2],
          outputRange: ['-12deg', '16deg', '-4deg'],
        }),
      },
    ],
  };

  const secondaryBlobStyle = {
    transform: [
      {
        translateX: Animated.add(
          morphAnim.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [28, -32, 0],
          }),
          floatB.interpolate({
            inputRange: [0, 1],
            outputRange: [-10, 10],
          }),
        ),
      },
      {
        translateY: morphAnim.interpolate({
          inputRange: [0, 1, 2],
          outputRange: [12, -16, 4],
        }),
      },
      {
        scale: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [0.96, 1.06],
        }),
      },
    ],
  };

  const orbOneStyle = {
    transform: [
      {
        translateY: floatA.interpolate({
          inputRange: [0, 1],
          outputRange: [0, -14],
        }),
      },
      {
        translateX: floatB.interpolate({
          inputRange: [0, 1],
          outputRange: [-4, 8],
        }),
      },
    ],
  };

  const orbTwoStyle = {
    transform: [
      {
        translateY: floatB.interpolate({
          inputRange: [0, 1],
          outputRange: [6, -10],
        }),
      },
      {
        scale: pulse.interpolate({
          inputRange: [0, 1],
          outputRange: [0.92, 1.08],
        }),
      },
    ],
  };

  const copyKeys = HERO_COPY_KEYS[mode];

  return (
    <View
      style={[
        styles.panelRoot,
        isTabletSplit ? styles.panelTablet : styles.panelMobile,
        { paddingTop: Math.max(topInset + 12, isTabletSplit ? 34 : 18) },
      ]}
    >
      {/* Organic liquid backdrop shapes — non-interactive so inputs stay smooth */}
      <View style={styles.liquidLayer} pointerEvents="none">
        <Animated.View style={[styles.liquidBlobNavy, secondaryBlobStyle]} />
        <Animated.View style={[styles.liquidBlobBlue, primaryBlobStyle]} />
        <Animated.View style={[styles.floatingOrbLarge, orbOneStyle]} />
        <Animated.View style={[styles.floatingOrbSmall, orbTwoStyle]} />
        <Animated.View style={[styles.engineeringRing, orbTwoStyle]} />
      </View>

      <View
        style={[
          styles.contentInner,
          isCompactPhone && styles.contentInnerCompact,
        ]}
      >
        {/* LCW Logo & Eyebrow */}
        <View style={styles.brandRow}>
          <View style={styles.logoCard}>
            <Image
              source={require('../assets/lcw-app-icon.png')}
              style={isCompactPhone ? styles.logoImageCompact : styles.logoImage}
              resizeMode="contain"
              accessibilityLabel={LCW_BRAND.COMPANY_NAME}
            />
          </View>
          <View style={styles.brandTextWrap}>
            <Text style={styles.companyEyebrow}>{LCW_BRAND.COMPANY_NAME}</Text>
            <Text style={styles.productTitle}>
              {`${LCW_BRAND.SHORT_NAME} ${t('common.technician')}`}
            </Text>
          </View>
        </View>

        {/* Animated Copy Transition */}
        <Animated.View
          style={{
            opacity: copyFade,
            transform: [{ translateY: copySlide }],
          }}
        >
          <View style={styles.statusPill}>
            <View style={styles.statusDot} />
            <Text style={styles.statusPillText}>{t(copyKeys.badgeKey)}</Text>
          </View>

          <Text
            style={[
              styles.headline,
              isTabletSplit && styles.headlineTablet,
              isCompactPhone && styles.headlineCompact,
            ]}
          >
            {t(copyKeys.headlineKey)}
          </Text>
          <Text
            style={[
              styles.tagline,
              isCompactPhone && styles.taglineCompact,
            ]}
          >
            {t(copyKeys.taglineKey)}
          </Text>
        </Animated.View>

        {/* Mode Switcher Pill for Liquid Morphing */}
        <View
          style={styles.modeSwitchTrack}
          accessibilityRole="tablist"
          accessibilityLabel="Authentication Mode"
        >
          <TouchableOpacity
            onPress={() => onSelectMode('login')}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'login' }}
            accessibilityLabel={`Switch to ${t('auth.login.signIn')}`}
            style={[
              styles.modeSwitchBtn,
              mode === 'login' && styles.modeSwitchBtnActive,
            ]}
          >
            <Text
              style={[
                styles.modeSwitchText,
                mode === 'login' && styles.modeSwitchTextActive,
              ]}
            >
              {t('auth.login.signIn')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => onSelectMode('register')}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === 'register' }}
            accessibilityLabel={`Switch to ${t('auth.register.titleRequest')}`}
            style={[
              styles.modeSwitchBtn,
              mode === 'register' && styles.modeSwitchBtnActive,
            ]}
          >
            <Text
              style={[
                styles.modeSwitchText,
                mode === 'register' && styles.modeSwitchTextActive,
              ]}
            >
              {t('auth.register.requestTab')}
            </Text>
          </TouchableOpacity>
        </View>

        {isTabletSplit && (
          <View style={styles.divisionRow}>
            <View style={styles.divisionChip}>
              <Text style={styles.divisionChipText}>{t('nav.elevators')}</Text>
            </View>
            <View style={styles.divisionChip}>
              <Text style={styles.divisionChipText}>{t('nav.cctvSecurity')}</Text>
            </View>
            <View style={styles.divisionChip}>
              <Text style={styles.divisionChipText}>{t('dashboard.tiles.electrical')}</Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panelRoot: {
    backgroundColor: colors.PRIMARY_NAVY,
    overflow: 'hidden',
    position: 'relative',
  },
  panelMobile: {
    width: '100%',
    paddingHorizontal: 20,
    paddingBottom: 28,
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
  },
  panelTablet: {
    width: '43%',
    minHeight: '100%',
    paddingHorizontal: 32,
    paddingBottom: 36,
    borderTopRightRadius: 38,
    borderBottomRightRadius: 38,
    justifyContent: 'center',
  },
  liquidLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  liquidBlobNavy: {
    position: 'absolute',
    width: 340,
    height: 300,
    borderRadius: 150,
    backgroundColor: colors.SECONDARY_NAVY,
    top: -90,
    right: -85,
    opacity: 0.92,
  },
  liquidBlobBlue: {
    position: 'absolute',
    width: 300,
    height: 240,
    borderTopLeftRadius: 140,
    borderTopRightRadius: 110,
    borderBottomLeftRadius: 95,
    borderBottomRightRadius: 155,
    backgroundColor: colors.SECONDARY_BLUE,
    bottom: -95,
    left: -55,
    opacity: 0.34,
  },
  floatingOrbLarge: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#3B82F6',
    top: 26,
    right: 24,
    opacity: 0.16,
  },
  floatingOrbSmall: {
    position: 'absolute',
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#93C5FD',
    bottom: 34,
    right: 36,
    opacity: 0.16,
  },
  engineeringRing: {
    position: 'absolute',
    width: 156,
    height: 156,
    borderRadius: 78,
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.24)',
    bottom: -36,
    right: -28,
  },
  contentInner: {
    zIndex: 2,
    gap: 14,
  },
  contentInnerCompact: {
    gap: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoCard: {
    backgroundColor: colors.WHITE,
    borderRadius: 14,
    padding: 6,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  logoImage: {
    width: 44,
    height: 44,
  },
  logoImageCompact: {
    width: 36,
    height: 36,
  },
  brandTextWrap: {
    flex: 1,
  },
  companyEyebrow: {
    color: '#93C5FD',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  productTitle: {
    color: colors.WHITE,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(37, 99, 235, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.32)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 8,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#60A5FA',
  },
  statusPillText: {
    color: '#DBEAFE',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  headline: {
    color: colors.WHITE,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headlineTablet: {
    fontSize: 30,
    lineHeight: 36,
  },
  headlineCompact: {
    fontSize: 21,
  },
  tagline: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  taglineCompact: {
    fontSize: 12,
    lineHeight: 17,
  },
  modeSwitchTrack: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 12,
    padding: 4,
    marginTop: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  modeSwitchBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  modeSwitchBtnActive: {
    backgroundColor: colors.WHITE,
  },
  modeSwitchText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  modeSwitchTextActive: {
    color: colors.PRIMARY_NAVY,
    fontWeight: '800',
  },
  divisionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  divisionChip: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  divisionChipText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
  },
});

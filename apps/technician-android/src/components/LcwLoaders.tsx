import { LCW_BRAND } from '@lcw/shared';
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';

export type RnLoaderSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
export type RnLoaderBackgroundMode =
  | 'transparent'
  | 'white'
  | 'light-grey'
  | 'navy'
  | 'dark';
export type RnLoaderDisplayMode = 'inline' | 'fullscreen';

export interface LcwRnLoaderProps {
  size?: RnLoaderSize;
  speed?: number;
  backgroundMode?: RnLoaderBackgroundMode;
  mode?: RnLoaderDisplayMode;
  message?: string;
  reducedMotion?: boolean;
  style?: StyleProp<ViewStyle>;
}

const SIZE_WIDTH_MAP: Record<Exclude<RnLoaderSize, number>, number> = {
  xs: 120,
  sm: 168,
  md: 224,
  lg: 276,
  xl: 320,
};

function resolveLogoWidth(size: RnLoaderSize): number {
  return typeof size === 'number' ? Math.max(84, size) : SIZE_WIDTH_MAP[size];
}

function getBgColor(mode: RnLoaderBackgroundMode): string {
  switch (mode) {
    case 'white':
      return '#FFFFFF';
    case 'light-grey':
      return '#F5F6F8';
    case 'navy':
      return '#071A32';
    case 'dark':
      return '#0B1424';
    case 'transparent':
    default:
      return 'transparent';
  }
}

const STATIC_LOGO_LIGHT_BG = require('../assets/brand/lcw-logo-static.png');
const STATIC_LOGO_DARK_BG = require('../assets/brand/lcw-logo-static-on-dark.png');

function useReducedMotionPreference(explicit?: boolean): boolean {
  const [sysReduced, setSysReduced] = useState(Boolean(explicit));

  useEffect(() => {
    if (explicit !== undefined) {
      setSysReduced(explicit);
      return;
    }
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setSysReduced(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setSysReduced(Boolean(enabled)),
    );
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, [explicit]);

  return sysReduced;
}

/**
 * Lightweight native-compatible transparent animated LCW logo loader.
 * Uses GPU-driven native driver transforms/opacities over transparent PNG
 * assets extracted strictly from the official LIFTCRAFT WORKS logo.
 */
export function LCWLogoLoader({
  size = 'md',
  speed = 1,
  backgroundMode = 'transparent',
  mode = 'inline',
  message,
  reducedMotion,
  style,
}: LcwRnLoaderProps) {
  const isReduced = useReducedMotionPreference(reducedMotion);
  const revealAnim = useRef(new Animated.Value(isReduced ? 1 : 0)).current;
  const sweepAnim = useRef(new Animated.Value(-1)).current;
  const dot1 = useRef(new Animated.Value(0.35)).current;
  const dot2 = useRef(new Animated.Value(0.35)).current;
  const dot3 = useRef(new Animated.Value(0.35)).current;

  const width = resolveLogoWidth(size);
  const logoHeight = Math.round((width * 288) / 851);
  const isDarkBg = backgroundMode === 'navy' || backgroundMode === 'dark';
  const durationScale = 1 / Math.max(0.25, speed);

  useEffect(() => {
    if (isReduced) {
      revealAnim.setValue(1);
      sweepAnim.setValue(-1);
      dot1.setValue(0.8);
      dot2.setValue(0.8);
      dot3.setValue(0.8);
      return;
    }

    revealAnim.setValue(0.12);
    const intro = Animated.timing(revealAnim, {
      toValue: 1,
      duration: Math.round(720 * durationScale),
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    intro.start();

    const sweepLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweepAnim, {
          toValue: 1.4,
          duration: Math.round(2400 * durationScale),
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(Math.round(1100 * durationScale)),
        Animated.timing(sweepAnim, {
          toValue: -1.1,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    sweepLoop.start();

    const pulseDot = (val: Animated.Value, delayMs: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delayMs),
          Animated.timing(val, {
            toValue: 1,
            duration: Math.round(420 * durationScale),
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0.35,
            duration: Math.round(420 * durationScale),
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      );

    const d1 = pulseDot(dot1, 0);
    const d2 = pulseDot(dot2, Math.round(160 * durationScale));
    const d3 = pulseDot(dot3, Math.round(320 * durationScale));
    d1.start();
    d2.start();
    d3.start();

    return () => {
      intro.stop();
      sweepLoop.stop();
      d1.stop();
      d2.stop();
      d3.stop();
    };
  }, [isReduced, durationScale, revealAnim, sweepAnim, dot1, dot2, dot3]);

  const sweepTranslateX = sweepAnim.interpolate({
    inputRange: [-1.1, 1.4],
    outputRange: [-width * 0.55, width * 1.05],
  });

  const scaleAnim = revealAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1],
  });

  const content = (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={message || `${LCW_BRAND.COMPANY_NAME}`}
      style={[
        styles.container,
        mode === 'fullscreen' && styles.fullscreen,
        { backgroundColor: getBgColor(backgroundMode) },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.logoStage,
          {
            width,
            height: logoHeight,
            opacity: revealAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <Image
          source={isDarkBg ? STATIC_LOGO_DARK_BG : STATIC_LOGO_LIGHT_BG}
          style={{ width, height: logoHeight }}
          resizeMode="contain"
          accessibilityLabel={LCW_BRAND.COMPANY_NAME}
        />
        {!isReduced && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.sweepRibbon,
              isDarkBg ? styles.sweepRibbonDark : styles.sweepRibbonLight,
              {
                height: logoHeight * 1.4,
                transform: [
                  { translateX: sweepTranslateX },
                  { rotate: '22deg' },
                ],
              },
            ]}
          />
        )}
      </Animated.View>

      <View style={styles.dotsRow}>
        <Animated.View
          style={[styles.dot, styles.dotBlue, { opacity: dot1 }]}
        />
        <Animated.View
          style={[
            styles.dot,
            isDarkBg ? styles.dotWhite : styles.dotNavy,
            { opacity: dot2 },
          ]}
        />
        <Animated.View
          style={[styles.dot, styles.dotBlue, { opacity: dot3 }]}
        />
      </View>

      {message ? (
        <Text
          style={[
            styles.message,
            isDarkBg ? styles.messageDark : styles.messageLight,
          ]}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );

  return content;
}

export function LCWSplashLoader({
  size = 'lg',
  backgroundMode = 'navy',
  message,
  reducedMotion,
}: Omit<LcwRnLoaderProps, 'mode'>) {
  return (
    <LCWLogoLoader
      mode="fullscreen"
      size={size}
      backgroundMode={backgroundMode}
      message={message}
      reducedMotion={reducedMotion}
    />
  );
}

export function LCWPageLoader({
  size = 'md',
  backgroundMode = 'transparent',
  message,
  reducedMotion,
  style,
}: Omit<LcwRnLoaderProps, 'mode'>) {
  return (
    <View style={[styles.pageWrap, style]}>
      <LCWLogoLoader
        mode="inline"
        size={size}
        backgroundMode={backgroundMode}
        message={message}
        reducedMotion={reducedMotion}
      />
    </View>
  );
}

export function LCWInlineLoader({
  message,
  backgroundMode = 'transparent',
  reducedMotion,
  style,
}: Omit<LcwRnLoaderProps, 'mode' | 'size'>) {
  const isDarkBg = backgroundMode === 'navy' || backgroundMode === 'dark';
  const isReduced = useReducedMotionPreference(reducedMotion);
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (isReduced) {
      pulse.setValue(1);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [isReduced, pulse]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={message || LCW_BRAND.COMPANY_NAME}
      style={[
        styles.inlineWrap,
        { backgroundColor: getBgColor(backgroundMode) },
        style,
      ]}
    >
      <Animated.Image
        source={isDarkBg ? STATIC_LOGO_DARK_BG : STATIC_LOGO_LIGHT_BG}
        style={[styles.inlineLogo, { opacity: pulse }]}
        resizeMode="contain"
      />
      {message ? (
        <Text
          style={[
            styles.inlineText,
            isDarkBg ? styles.messageDark : styles.messageLight,
          ]}
          numberOfLines={2}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}

export function LCWSyncLoader({
  message,
  backgroundMode = 'transparent',
  reducedMotion,
  style,
}: Omit<LcwRnLoaderProps, 'mode' | 'size'>) {
  return (
    <LCWInlineLoader
      message={message}
      backgroundMode={backgroundMode}
      reducedMotion={reducedMotion}
      style={[styles.syncPill, style]}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  fullscreen: {
    flex: 1,
    width: '100%',
    paddingHorizontal: 24,
  },
  pageWrap: {
    flex: 1,
    minHeight: 200,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  logoStage: {
    position: 'relative',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  sweepRibbon: {
    position: 'absolute',
    top: -16,
    left: 0,
    width: 34,
  },
  sweepRibbonDark: {
    backgroundColor: 'rgba(125, 211, 252, 0.16)',
  },
  sweepRibbonLight: {
    backgroundColor: 'rgba(30, 149, 208, 0.14)',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dotBlue: {
    backgroundColor: '#1E95D0',
  },
  dotNavy: {
    backgroundColor: '#071A32',
  },
  dotWhite: {
    backgroundColor: '#FFFFFF',
  },
  message: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  messageLight: {
    color: '#334155',
  },
  messageDark: {
    color: '#CBD5E1',
  },
  inlineWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  inlineLogo: {
    width: 76,
    height: 26,
  },
  inlineText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  syncPill: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(30, 149, 208, 0.25)',
    backgroundColor: 'rgba(30, 149, 208, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});

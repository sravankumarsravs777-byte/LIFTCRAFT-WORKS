import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

const ICONS = {
  dashboard: require('../assets/icons/dashboard.png'),
  jobs: require('../assets/icons/jobs.png'),
  sites: require('../assets/icons/sites.png'),
  elevators: require('../assets/icons/elevators.png'),
  cctv: require('../assets/icons/cctv.png'),
  electrical: require('../assets/icons/electrical.png'),
  installations: require('../assets/icons/installations.png'),
  maintenance: require('../assets/icons/maintenance.png'),
  breakdown: require('../assets/icons/breakdown.png'),
  customers: require('../assets/icons/customers.png'),
  materials: require('../assets/icons/materials.png'),
  reports: require('../assets/icons/reports.png'),
  upload: require('../assets/icons/upload.png'),
  sync: require('../assets/icons/sync.png'),
  settings: require('../assets/icons/settings.png'),
  bell: require('../assets/icons/bell.png'),
  scan: require('../assets/icons/scan.png'),
  profile: require('../assets/icons/profile.png'),
  payments: require('../assets/icons/payments.png'),
  home: require('../assets/icons/home.png'),
} as const;

export type LcwIconName = keyof typeof ICONS;

export function LcwIcon({ name, size = 24, color = '#087EAD' }: { name: LcwIconName; size?: number; color?: string }) {
  return <Image source={ICONS[name]} resizeMode="contain" style={{ width: size, height: size, tintColor: color }} accessible={false} />;
}

export function LcwTileIcon({ name, size = 44 }: { name: LcwIconName; size?: number }) {
  return (
    <View style={[styles.frame, { width: size, height: size, borderRadius: Math.round(size * 0.3) }]}>
      <LcwIcon name={name} size={Math.round(size * 0.58)} />
    </View>
  );
}

export function LcwNavGlyph({ name, active }: { name: 'home' | 'jobs' | 'sync' | 'profile' | 'payments'; active?: boolean }) {
  return <LcwIcon name={name} size={23} color={active ? '#087EAD' : '#64748B'} />;
}

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E6F2F8' },
});


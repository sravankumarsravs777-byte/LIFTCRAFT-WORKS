import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export type LcwIconName =
  | 'dashboard'
  | 'jobs'
  | 'sites'
  | 'elevators'
  | 'cctv'
  | 'electrical'
  | 'installations'
  | 'maintenance'
  | 'breakdown'
  | 'customers'
  | 'materials'
  | 'reports'
  | 'upload'
  | 'sync'
  | 'settings'
  | 'bell'
  | 'scan'
  | 'profile'
  | 'payments'
  | 'expenses';

const ICON_MAP: Record<
  LcwIconName,
  { glyph: string; tint: string; bg: string }
> = {
  dashboard: { glyph: '⊞', tint: '#1D4ED8', bg: '#DBEAFE' },
  jobs: { glyph: '☑', tint: '#2563EB', bg: '#EFF6FF' },
  sites: { glyph: '⌖', tint: '#0284C7', bg: '#E0F2FE' },
  elevators: { glyph: '⇅', tint: '#071A32', bg: '#E2E8F0' },
  cctv: { glyph: '◎', tint: '#1D4ED8', bg: '#E0E7FF' },
  electrical: { glyph: '⚡', tint: '#D97706', bg: '#FEF3C7' },
  installations: { glyph: '▲', tint: '#0F766E', bg: '#CCFBF1' },
  maintenance: { glyph: '⚒', tint: '#2563EB', bg: '#DBEAFE' },
  breakdown: { glyph: '⚠', tint: '#DC2626', bg: '#FEE2E2' },
  customers: { glyph: '♟', tint: '#0369A1', bg: '#E0F2FE' },
  materials: { glyph: '▣', tint: '#B45309', bg: '#FEF3C7' },
  reports: { glyph: '▤', tint: '#1D4ED8', bg: '#EFF6FF' },
  upload: { glyph: '⬆', tint: '#2563EB', bg: '#DBEAFE' },
  sync: { glyph: '↻', tint: '#16A34A', bg: '#DCFCE7' },
  settings: { glyph: '⚙', tint: '#334155', bg: '#F1F5F9' },
  bell: { glyph: '🔔', tint: '#FFFFFF', bg: 'transparent' },
  scan: { glyph: '⌗', tint: '#FFFFFF', bg: '#2563EB' },
  profile: { glyph: '☺', tint: '#071A32', bg: '#E2E8F0' },
  payments: { glyph: '₹', tint: '#0284C7', bg: '#E0F2FE' },
  expenses: { glyph: '🧾', tint: '#071A32', bg: '#EFF6FF' },
};

export function LcwTileIcon({
  name,
  size = 42,
}: {
  name: LcwIconName;
  size?: number;
}) {
  const cfg = ICON_MAP[name];
  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.28),
          backgroundColor: cfg.bg,
        },
      ]}
    >
      <Text
        style={[
          styles.glyph,
          { color: cfg.tint, fontSize: Math.round(size * 0.52) },
        ]}
      >
        {cfg.glyph}
      </Text>
    </View>
  );
}

export function LcwNavGlyph({
  name,
  active,
}: {
  name: 'home' | 'jobs' | 'sync' | 'profile';
  active?: boolean;
}) {
  const glyphMap = {
    home: '⌂',
    jobs: '☑',
    sync: '↻',
    profile: '☺',
  };
  return (
    <Text
      style={[
        styles.navGlyph,
        { color: active ? '#2563EB' : '#64748B' },
      ]}
    >
      {glyphMap[name]}
    </Text>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontWeight: '800',
    includeFontPadding: false,
  },
  navGlyph: {
    fontSize: 18,
    fontWeight: '700',
    includeFontPadding: false,
  },
});

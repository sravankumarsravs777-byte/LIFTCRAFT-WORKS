import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LCW_BRAND } from '@lcw/shared';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { useTechnicianAuth } from '../../services/auth-context';
import { syncEngine } from '../../sync/sync-engine';

export function DashboardScreen({ navigation }: { navigation: any }) {
  const { columns, contentWidth, isTablet } = useLcwResponsiveLayout();
  const { session } = useTechnicianAuth();
  const [counts, setCounts] = useState({
    assignedJobs: 0,
    pendingJobs: 0,
    inProgressJobs: 0,
    completedJobs: 0,
    materialRequests: 0,
    pendingSync: 0,
  });
  const [refreshing, setRefreshing] = useState(false);

  const loadCounts = useCallback(async () => {
    const c = await offlineDb.getDashboardCounts();
    setCounts(c);
  }, []);

  useEffect(() => {
    loadCounts();
    const unsub = syncEngine.subscribe(() => {
      loadCounts();
    });
    return () => {
      unsub();
    };
  }, [loadCounts]);

  async function onRefresh() {
    setRefreshing(true);
    await syncEngine.syncNow().catch(() => {});
    await loadCounts();
    setRefreshing(false);
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
      }
    >
      <LcwCard>
        <View style={styles.welcomeHeader}>
          <View style={styles.welcomeTextCol}>
            <Text style={styles.eyebrow}>
              {LCW_BRAND.SHORT_NAME} • {session?.technicianCode}
            </Text>
            <Text style={styles.greeting}>
              Welcome, {session?.firstName} {session?.lastName}
            </Text>
            <LcwBadge text={session?.verificationStatus || 'VERIFIED'} />
          </View>
          <View style={styles.headerLogoWrap}>
            <Image
              source={require('../../assets/lcw-app-icon.png')}
              style={styles.headerLogo}
              resizeMode="contain"
              accessibilityLabel={LCW_BRAND.COMPANY_NAME}
            />
          </View>
        </View>
      </LcwCard>

      <View style={[styles.grid, { width: contentWidth, alignSelf: 'center' }]}>
        {[
          ['Assigned Jobs', counts.assignedJobs],
          ['Pending Jobs', counts.pendingJobs],
          ['In-Progress Jobs', counts.inProgressJobs],
          ['Completed Jobs', counts.completedJobs],
          ['Material Requests', counts.materialRequests],
          ['Pending Sync', counts.pendingSync],
        ].map(([label, val]) => (
          <View
            key={String(label)}
            style={[
              styles.kpiBox,
              {
                width: `${100 / columns - 1}%`,
                minWidth: isTablet ? 180 : 132,
                padding: isTablet ? 18 : 14,
              },
            ]}
          >
            <Text style={styles.kpiLabel}>{label}</Text>
            <Text style={styles.kpiVal}>{val}</Text>
          </View>
        ))}
      </View>

      <LcwButton
        title="My Assigned Jobs"
        onPress={() => navigation.navigate('MyAssignedJobs')}
        variant="navy"
      />
      <LcwButton
        title="Offline Sync Status"
        onPress={() => navigation.navigate('OfflineSyncStatus')}
        variant="blue"
      />
      <LcwButton
        title="Notifications"
        onPress={() => navigation.navigate('Notifications')}
        variant="outline"
      />
      <LcwButton
        title="My Profile & Settings"
        onPress={() => navigation.navigate('Profile')}
        variant="outline"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, paddingVertical: 16 },
  welcomeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  welcomeTextCol: {
    flex: 1,
    alignItems: 'flex-start',
  },
  headerLogoWrap: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
  },
  headerLogo: {
    width: 48,
    height: 48,
  },
  eyebrow: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
  greeting: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginVertical: 6,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  kpiBox: {
    backgroundColor: colors.WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    marginBottom: 10,
  },
  kpiLabel: { fontSize: 11, fontWeight: '700', color: colors.TEXT_MUTED, textTransform: 'uppercase' },
  kpiVal: { fontSize: 24, fontWeight: '800', color: colors.PRIMARY_NAVY, marginTop: 4 },
});

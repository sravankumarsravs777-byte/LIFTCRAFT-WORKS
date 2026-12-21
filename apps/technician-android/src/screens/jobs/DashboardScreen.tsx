import { BusinessDivision, LCW_BRAND } from '@lcw/shared';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LcwIconName, LcwTileIcon } from '../../components/LcwIcons';
import {
  colors,
  LcwBottomNav,
  LcwCard,
  LcwOnlineStatusBanner,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import { offlineDb } from '../../database/sqlite';
import { useTechnicianAuth } from '../../services/auth-context';
import { syncEngine } from '../../sync/sync-engine';

interface DashboardTile {
  key: string;
  label: string;
  icon: LcwIconName;
  badge?: number;
  badgeTone?: 'red' | 'green' | 'blue';
  onPress: () => void;
}

export function DashboardScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const { tileColumns, contentWidth, gutter, isTablet } =
    useLcwResponsiveLayout();
  const { session } = useTechnicianAuth();
  const [counts, setCounts] = useState({
    assignedJobs: 0,
    pendingJobs: 0,
    inProgressJobs: 0,
    completedJobs: 0,
    materialRequests: 0,
    pendingSync: 0,
    failedSync: 0,
    unreadNotifications: 0,
  });
  const [showKpiOverview, setShowKpiOverview] = useState(true);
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
    await syncEngine.syncNow({ push: false }).catch(() => {});
    await loadCounts();
    setRefreshing(false);
  }

  const activeJobsCount = counts.pendingJobs + counts.inProgressJobs;
  const tileGap = 10;
  const tileWidthPercent = `${(100 / tileColumns - 1.6).toFixed(2)}%` as `${number}%`;
  const initials = `${(session?.firstName || 'T')[0]}${(session?.lastName || '')[0] || ''}`.toUpperCase();

  const tiles: DashboardTile[] = [
    {
      key: 'dashboard',
      label: t('dashboard.tiles.dashboard'),
      icon: 'dashboard',
      onPress: () => setShowKpiOverview((v) => !v),
    },
    {
      key: 'jobs',
      label: t('dashboard.tiles.myJobs'),
      icon: 'jobs',
      badge: activeJobsCount > 0 ? activeJobsCount : undefined,
      badgeTone: 'red',
      onPress: () => navigation.navigate('MyAssignedJobs'),
    },
    {
      key: 'visits',
      label: t('dashboard.tiles.siteVisits'),
      icon: 'sites',
      onPress: () => navigation.navigate('SiteVisits'),
    },
    {
      key: 'elevators',
      label: t('dashboard.tiles.elevators'),
      icon: 'elevators',
      onPress: () => navigation.navigate('ElevatorsModule'),
    },
    {
      key: 'cctv',
      label: t('dashboard.tiles.cctvSecurity'),
      icon: 'cctv',
      onPress: () => navigation.navigate('CctvSecurityModule'),
    },
    {
      key: 'electrical',
      label: t('dashboard.tiles.electrical'),
      icon: 'electrical',
      onPress: () => navigation.navigate('ElectricalModule'),
    },
    {
      key: 'installations',
      label: t('dashboard.tiles.installations'),
      icon: 'installations',
      onPress: () =>
        navigation.navigate('MyAssignedJobs', {
          categoryFilter: 'INSTALLATION',
          screenTitle: t('dashboard.shortcuts.installationsTitle'),
        }),
    },
    {
      key: 'maintenance',
      label: t('dashboard.tiles.maintenance'),
      icon: 'maintenance',
      onPress: () =>
        navigation.navigate('MyAssignedJobs', {
          categoryFilter: 'MAINTENANCE',
          screenTitle: t('dashboard.shortcuts.maintenanceTitle'),
        }),
    },
    {
      key: 'breakdown',
      label: t('dashboard.tiles.breakdownCalls'),
      icon: 'breakdown',
      onPress: () =>
        navigation.navigate('MyAssignedJobs', {
          categoryFilter: 'BREAKDOWN',
          screenTitle: t('dashboard.shortcuts.breakdownTitle'),
        }),
    },
    {
      key: 'customers',
      label: t('dashboard.tiles.customers'),
      icon: 'customers',
      onPress: () => navigation.navigate('CustomersDirectory'),
    },
    {
      key: 'materials',
      label: t('dashboard.tiles.materials'),
      icon: 'materials',
      badge: counts.materialRequests > 0 ? counts.materialRequests : undefined,
      badgeTone: 'blue',
      onPress: () =>
        navigation.navigate('MaterialRequest', { jobId: '', siteId: '' }),
    },
    {
      key: 'expenses',
      label: 'Expense Claim',
      icon: 'expenses',
      onPress: () => navigation.navigate('ExpenseClaims'),
    },
    {
      key: 'paymentSlips',
      label: 'Payment Slips',
      icon: 'payments',
      onPress: () => navigation.navigate('PaymentSlips'),
    },
    {
      key: 'reports',
      label: t('dashboard.tiles.reports'),
      icon: 'reports',
      onPress: () => navigation.navigate('Reports'),
    },
    {
      key: 'upload',
      label: t('dashboard.tiles.uploadDocs'),
      icon: 'upload',
      onPress: () => navigation.navigate('UploadHub'),
    },
    {
      key: 'sync',
      label: t('dashboard.tiles.syncData'),
      icon: 'sync',
      badge: counts.pendingSync > 0 ? counts.pendingSync : undefined,
      badgeTone: counts.failedSync > 0 ? 'red' : 'green',
      onPress: () => navigation.navigate('OfflineSyncStatus'),
    },
    {
      key: 'settings',
      label: t('dashboard.tiles.settings'),
      icon: 'settings',
      onPress: () => navigation.navigate('Settings'),
    },
  ];

  return (
    <View style={styles.root}>
      {/* Custom Top Navy Corporate Header matching LCW Technician UI */}
      <View style={styles.topHeader}>
        <View style={[styles.topHeaderInner, { maxWidth: contentWidth }]}>
          <View style={styles.brandRow}>
            <View style={styles.logoMark}>
              <Image
                source={require('../../assets/lcw-app-icon.png')}
                style={styles.logoImg}
                resizeMode="contain"
                accessibilityLabel={LCW_BRAND.COMPANY_NAME}
              />
            </View>
            <View>
              <Text style={styles.brandCode}>{LCW_BRAND.SHORT_NAME}</Text>
              <Text style={styles.brandSub}>{t('common.technicianApp')}</Text>
            </View>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('dashboard.notificationsAccessibility')}
            style={styles.bellBtn}
            onPress={() => navigation.navigate('Notifications')}
          >
            <Text style={styles.bellGlyph}>🔔</Text>
            {counts.unreadNotifications > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {counts.unreadNotifications > 99
                    ? '99+'
                    : counts.unreadNotifications}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: gutter, paddingBottom: 20 },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={{ width: '100%', maxWidth: contentWidth, alignSelf: 'center' }}>
          {/* Soft corporate blue top band behind greeting card */}
          <View style={styles.blueBackdrop} />

          {/* Technician Greeting Card */}
          <LcwCard style={styles.profileCard}>
            <View style={styles.profileRow}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
              <View style={styles.profileTextCol}>
                <Text style={styles.greeting}>
                  {t('dashboard.hi', {
                    name: session?.firstName || t('common.technician'),
                  })}
                </Text>
                <View style={styles.roleRow}>
                  <View style={styles.rolePill}>
                    <Text style={styles.rolePillText}>
                      {t('common.technician')}
                    </Text>
                  </View>
                  <Text style={styles.empIdText}>
                    {t('dashboard.employeeId', {
                      code: session?.technicianCode || 'LCW-TECH',
                    })}
                  </Text>
                </View>
              </View>
            </View>
          </LcwCard>

          <LcwOnlineStatusBanner
            pendingSyncCount={counts.pendingSync}
            onPressSync={() => navigation.navigate('OfflineSyncStatus')}
          />

          {/* 15-Tile Engineering Operations Grid */}
          <View style={[styles.tileGrid, { gap: tileGap }]}>
            {tiles.map((tile) => (
              <TouchableOpacity
                key={tile.key}
                accessibilityRole="button"
                accessibilityLabel={tile.label}
                onPress={tile.onPress}
                style={[
                  styles.tileCard,
                  {
                    width: tileWidthPercent,
                    minHeight: isTablet ? 116 : 102,
                  },
                ]}
              >
                {tile.badge !== undefined && (
                  <View
                    style={[
                      styles.tileBadge,
                      tile.badgeTone === 'green'
                        ? { backgroundColor: colors.SUCCESS_GREEN }
                        : tile.badgeTone === 'blue'
                          ? { backgroundColor: colors.SECONDARY_BLUE }
                          : { backgroundColor: colors.ACCENT_RED },
                    ]}
                  >
                    <Text style={styles.tileBadgeText}>{tile.badge}</Text>
                  </View>
                )}
                <LcwTileIcon name={tile.icon} size={isTablet ? 46 : 40} />
                <Text style={styles.tileLabel} numberOfLines={2}>
                  {tile.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Live Operations Metrics */}
          {showKpiOverview && (
            <LcwCard style={styles.kpiSection}>
              <Text style={styles.sectionTitle}>
                {t('dashboard.operationsSummary')}
              </Text>
              <View style={styles.kpiRow}>
                {[
                  [t('dashboard.kpi.assigned'), counts.assignedJobs],
                  [t('dashboard.kpi.pending'), counts.pendingJobs],
                  [t('dashboard.kpi.inProgress'), counts.inProgressJobs],
                  [t('dashboard.kpi.completed'), counts.completedJobs],
                  [t('dashboard.kpi.materials'), counts.materialRequests],
                  [t('dashboard.kpi.queue'), counts.pendingSync],
                ].map(([label, val]) => (
                  <View
                    key={String(label)}
                    style={[
                      styles.kpiChip,
                      { width: isTablet ? '15.5%' : '31.5%' },
                    ]}
                  >
                    <Text style={styles.kpiChipVal}>{val}</Text>
                    <Text style={styles.kpiChipLabel} numberOfLines={2}>
                      {label}
                    </Text>
                  </View>
                ))}
              </View>
              <View style={styles.divisionShortcuts}>
                <TouchableOpacity
                  onPress={() =>
                    navigation.navigate('MyAssignedJobs', {
                      division: BusinessDivision.LIFTS_ELEVATORS,
                      screenTitle: t('dashboard.shortcuts.elevatorJobsTitle'),
                    })
                  }
                  style={styles.shortcutPill}
                >
                  <Text style={styles.shortcutText}>
                    {t('dashboard.shortcuts.elevators')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    navigation.navigate('MyAssignedJobs', {
                      division: BusinessDivision.CCTV_SECURITY,
                      screenTitle: t('dashboard.shortcuts.cctvJobsTitle'),
                    })
                  }
                  style={styles.shortcutPill}
                >
                  <Text style={styles.shortcutText}>
                    {t('dashboard.shortcuts.cctv')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    navigation.navigate('MyAssignedJobs', {
                      division: BusinessDivision.ELECTRICAL,
                      screenTitle: t('dashboard.shortcuts.electricalJobsTitle'),
                    })
                  }
                  style={styles.shortcutPill}
                >
                  <Text style={styles.shortcutText}>
                    {t('dashboard.shortcuts.electrical')}
                  </Text>
                </TouchableOpacity>
              </View>
            </LcwCard>
          )}
        </View>
      </ScrollView>

      <LcwBottomNav
        activeTab="HOME"
        navigation={navigation}
        assignedJobsCount={activeJobsCount}
        pendingSyncCount={counts.pendingSync}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.LIGHT_BACKGROUND,
  },
  topHeader: {
    backgroundColor: colors.PRIMARY_NAVY,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  topHeaderInner: {
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: colors.WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  logoImg: {
    width: 28,
    height: 28,
  },
  brandCode: {
    color: colors.WHITE,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
  },
  brandSub: {
    color: '#93C5FD',
    fontSize: 11,
    fontWeight: '700',
  },
  bellBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellGlyph: {
    fontSize: 18,
  },
  bellBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: colors.ACCENT_RED,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: {
    color: colors.WHITE,
    fontSize: 9,
    fontWeight: '800',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  blueBackdrop: {
    position: 'absolute',
    top: -10,
    left: -24,
    right: -24,
    height: 68,
    backgroundColor: '#1E40AF',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  profileCard: {
    marginTop: 10,
    marginBottom: 10,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#DBEAFE',
    borderWidth: 2,
    borderColor: colors.SECONDARY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
  },
  profileTextCol: {
    flex: 1,
  },
  greeting: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
  },
  roleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  rolePill: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 99,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
  },
  empIdText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.TEXT_BODY,
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  tileCard: {
    backgroundColor: colors.WHITE,
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    marginBottom: 4,
    elevation: 1,
    shadowColor: '#071A32',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    position: 'relative',
  },
  tileBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBadgeText: {
    color: colors.WHITE,
    fontSize: 10,
    fontWeight: '800',
  },
  tileLabel: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    textAlign: 'center',
  },
  kpiSection: {
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
  },
  kpiChip: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  kpiChipVal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
  },
  kpiChipLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.TEXT_MUTED,
    marginTop: 2,
  },
  divisionShortcuts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  shortcutPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  shortcutText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
  },
});

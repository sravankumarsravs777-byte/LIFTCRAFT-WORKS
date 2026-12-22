import { BusinessDivision, LCW_BRAND } from '@lcw/shared';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LcwIcon, LcwIconName, LcwTileIcon } from '../../components/LcwIcons';
import { colors, LcwBottomNav, useLcwResponsiveLayout } from '../../components/LcwUi';
import { CachedJobRow, offlineDb } from '../../database/sqlite';
import { useTechnicianAuth } from '../../services/auth-context';
import { syncEngine } from '../../sync/sync-engine';

type Tool = { key: string; label: string; icon: LcwIconName; route: string; params?: Record<string, unknown> };

export function DashboardScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const { contentWidth, gutter, safeInsets, isTablet } = useLcwResponsiveLayout();
  const { session } = useTechnicianAuth();
  const [counts, setCounts] = useState({ assignedJobs: 0, pendingJobs: 0, inProgressJobs: 0, completedJobs: 0, materialRequests: 0, pendingSync: 0, failedSync: 0, unreadNotifications: 0 });
  const [currentJob, setCurrentJob] = useState<CachedJobRow | null>(null);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);

  const loadCounts = useCallback(async () => {
    try { const [nextCounts, jobs] = await Promise.all([offlineDb.getDashboardCounts(), offlineDb.getCachedJobs()]); setCounts(nextCounts); setCurrentJob(jobs.find(j => j.status === 'IN_PROGRESS') || jobs.find(j => j.status !== 'COMPLETED') || null); } catch { /* local cache may be unavailable */ }
  }, []);

  useEffect(() => {
    void loadCounts();
    const unsubscribe = syncEngine.subscribe(() => { void loadCounts(); });
    return unsubscribe;
  }, [loadCounts]);

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshError(false);
    try {
      const result = await syncEngine.syncNow({ scope: 'jobs', push: false });
      if (result.skippedOffline || result.failed > 0) setRefreshError(true);
      await loadCounts();
    } catch { setRefreshError(true); }
    finally { setRefreshing(false); }
  }

  const active = counts.pendingJobs + counts.inProgressJobs;
  const initials = ((session?.firstName?.[0] || 'T') + (session?.lastName?.[0] || '')).toUpperCase();
  const primary: Tool[] = [
    { key: 'jobs', label: t('dashboard.tiles.myJobs'), icon: 'jobs', route: 'MyAssignedJobs' },
    { key: 'visits', label: t('dashboard.tiles.siteVisits'), icon: 'sites', route: 'SiteVisits' },
    { key: 'payments', label: t('nav.paymentSlips'), icon: 'payments', route: 'PaymentSlips' },
    { key: 'reports', label: 'Work history', icon: 'reports', route: 'MyAssignedJobs', params: { initialHistory: true } },
  ];
  const allowedDivisions = session?.specializations || [];
  const divisionTools: Array<Tool & { division: BusinessDivision }> = [
    { key: 'elevators', division: BusinessDivision.LIFTS_ELEVATORS, label: t('dashboard.tiles.elevators'), icon: 'elevators', route: 'ElevatorsModule' },
    { key: 'cctv', division: BusinessDivision.CCTV_SECURITY, label: t('dashboard.tiles.cctvSecurity'), icon: 'cctv', route: 'CctvSecurityModule' },
    { key: 'electrical', division: BusinessDivision.ELECTRICAL, label: t('dashboard.tiles.electrical'), icon: 'electrical', route: 'ElectricalModule' },
  ];
  const divisions = divisionTools.filter(tool => allowedDivisions.includes(tool.division));
  const tools: Tool[] = [
    { key: 'installation', label: t('dashboard.tiles.installations'), icon: 'installations', route: 'MyAssignedJobs', params: { categoryFilter: 'INSTALLATION', screenTitle: t('dashboard.shortcuts.installationsTitle') } },
    { key: 'maintenance', label: t('dashboard.tiles.maintenance'), icon: 'maintenance', route: 'MyAssignedJobs', params: { categoryFilter: 'MAINTENANCE', screenTitle: t('dashboard.shortcuts.maintenanceTitle') } },
    { key: 'breakdown', label: t('dashboard.tiles.breakdownCalls'), icon: 'breakdown', route: 'MyAssignedJobs', params: { categoryFilter: 'BREAKDOWN', screenTitle: t('dashboard.shortcuts.breakdownTitle') } },
    { key: 'sync', label: t('dashboard.tiles.syncData'), icon: 'sync', route: 'OfflineSyncStatus' },
    { key: 'field-reports', label: t('dashboard.tiles.reports'), icon: 'reports', route: 'Reports' },
    { key: 'performance', label: 'Performance', icon: 'reports', route: 'Performance' },
    { key: 'materials', label: t('materials.title'), icon: 'materials', route: 'MaterialRequest' },
    { key: 'settings', label: t('dashboard.tiles.settings'), icon: 'settings', route: 'Settings' },
  ];
  const open = (tool: Tool) => navigation.navigate(tool.route, tool.params);
  function item(tool: Tool) {
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={tool.label} key={tool.key} onPress={() => open(tool)} style={styles.toolRow}>
        <LcwTileIcon name={tool.icon} size={40} />
        <Text style={styles.toolLabel}>{tool.label}</Text>
        {tool.key === 'sync' && counts.pendingSync > 0 && <Text style={styles.countLabel}>{counts.pendingSync}</Text>}
        <Text style={styles.arrow} accessibilityElementsHidden>›</Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.root}>
      <View style={[styles.top, { paddingTop: Math.max(safeInsets.top, 10), paddingHorizontal: gutter }]}>
        <View style={[styles.headerRow, { maxWidth: contentWidth }]}>
          <View style={styles.brand}>
            <View style={styles.logoWrap}><Image source={require('../../assets/lcw-app-icon.png')} style={styles.logo} resizeMode="contain" accessibilityLabel={LCW_BRAND.COMPANY_NAME} /></View>
            <View><Text style={styles.brandName}>{LCW_BRAND.SHORT_NAME}</Text><Text style={styles.brandSub}>{t('common.technicianApp')}</Text></View>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('dashboard.notificationsAccessibility')} onPress={() => navigation.navigate('Notifications')} style={styles.bell}>
            <LcwIcon name="bell" color="#FFFFFF" size={24} />
            {counts.unreadNotifications > 0 && <View style={styles.dot} />}
          </TouchableOpacity>
        </View>
        <View style={{width: '100%', maxWidth: contentWidth, alignSelf: 'center', paddingTop: 20}}><Text style={styles.heroLabel}>My workspace</Text><Text style={styles.heroTitle}>{divisions.length ? divisions.map(d => d.label).join(' · ') : t('common.technicianApp')}</Text><Text style={styles.heroLabel}>{session?.firstName} {session?.lastName}</Text></View>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 24 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.SECONDARY_BLUE} />}>
        <View style={{ width: '100%', maxWidth: contentWidth, alignSelf: 'center' }}>
          <View style={styles.greeting}>
            <View style={styles.profileRow}>
              <View style={styles.avatar}><Text style={styles.initials}>{initials}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.hello}>{t('dashboard.hi', { name: session?.firstName || t('common.technician') })}</Text>
                <Text style={styles.employee}>{t('dashboard.employeeId', { code: session?.technicianCode || '—' })}</Text>
                {divisions.length > 0 && <Text style={styles.employee}>{divisions.map(d => d.label).join(' · ')}</Text>}
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('dashboard.manualRefresh')} disabled={refreshing} onPress={refresh} style={styles.refresh}><LcwIcon name="sync" size={22} /></TouchableOpacity>
            </View>
            <View style={styles.statRow}>
              {[[t('dashboard.kpi.assigned'), counts.assignedJobs], [t('dashboard.kpi.inProgress'), counts.inProgressJobs], [t('dashboard.kpi.completed'), counts.completedJobs]].map(([label, value]) => <View key={String(label)} style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>)}
            </View>
            {refreshError && <Text accessibilityRole="alert" style={styles.error}>{t('dashboard.refreshFailed')}</Text>}
          </View>
          {currentJob && <><Text style={styles.section}>Current assignment</Text><TouchableOpacity style={styles.assignment} onPress={() => navigation.navigate('JobDetails', {jobId: currentJob.id})}><LcwTileIcon name="jobs" size={42}/><View style={{flex:1}}><Text style={styles.primaryLabel}>{currentJob.title}</Text><Text style={styles.employee}>{currentJob.job_code} · {currentJob.project_code}</Text></View><Text style={styles.arrow}>›</Text></TouchableOpacity></>}
          <Text style={styles.section}>{t('dashboard.workspace')}</Text>
          <View style={styles.grid}>
            {primary.map(tool => (
              <TouchableOpacity key={tool.key} accessibilityRole="button" accessibilityLabel={tool.label} onPress={() => open(tool)} style={[styles.primaryCard, { width: isTablet ? '24%' : '48.5%' }]}>
                <View style={styles.primaryTop}><LcwTileIcon name={tool.icon} size={47} /><Text style={styles.arrow}>›</Text></View>
                <Text style={styles.primaryLabel}>{tool.label}</Text>
                {tool.key === 'jobs' && active > 0 && <Text style={styles.countLabel}>{active} {t('jobs.tabs.active')}</Text>}
              </TouchableOpacity>
            ))}
          </View>
          {divisions.length > 0 && <>
          <Text style={styles.section}>{t('dashboard.divisions')}</Text>
          <View style={styles.divisionRow}>{divisions.map(tool => (
            <TouchableOpacity key={tool.key} accessibilityRole="button" accessibilityLabel={tool.label} style={styles.divisionCard} onPress={() => open(tool)}>
              <LcwTileIcon name={tool.icon} size={43} /><Text style={styles.divisionLabel}>{tool.label}</Text>
            </TouchableOpacity>
          ))}</View></>}
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(v => !v)} style={styles.moreToggle}>
            <Text style={styles.sectionInline}>{t('dashboard.moreTools')}</Text><Text style={styles.arrow}>{more ? '−' : '+'}</Text>
          </TouchableOpacity>
          {more && <View style={styles.toolList}>{tools.map(item)}</View>}
        </View>
      </ScrollView>
      <LcwBottomNav activeTab="HOME" navigation={navigation} assignedJobsCount={active} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F3F6FA' },
  top: { backgroundColor: '#165379', paddingBottom: 22, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  heroLabel: { color: '#C8E7F4', fontSize: 13, fontWeight: '600' },
  heroTitle: {color: '#FFFFFF', fontSize: 27, fontWeight: '800', marginVertical: 3},
  assignment: {flexDirection:'row', alignItems:'center', gap:12, backgroundColor:'#FFFFFF', borderWidth:1, borderColor:'#DFE7F1', borderRadius:16, padding:14},
  headerRow: { width: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoWrap: { width: 42, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.WHITE },
  logo: { width: 33, height: 33 },
  brandName: { color: colors.WHITE, fontSize: 19, fontWeight: '800', letterSpacing: 1 },
  brandSub: { color: '#BBCDF1', fontSize: 11, fontWeight: '600' },
  bell: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#203C5D' },
  dot: { position: 'absolute', right: 7, top: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: '#F59E0B' },
  scroll: { flex: 1 },
  greeting: { marginTop: 16, padding: 16, backgroundColor: colors.WHITE, borderRadius: 20, borderWidth: 1, borderColor: '#DFE7F1' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { alignItems: 'center', justifyContent: 'center', width: 48, height: 48, borderRadius: 16, backgroundColor: '#E8F0FF' },
  initials: { color: colors.SECONDARY_BLUE, fontSize: 18, fontWeight: '800' },
  hello: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY },
  employee: { fontSize: 12, color: '#64748B', marginTop: 3 },
  refresh: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#F0F5FF' },
  statRow: { flexDirection: 'row', marginTop: 17, borderTopWidth: 1, borderColor: '#E8EDF4', paddingTop: 13 },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 3 },
  statValue: { color: colors.PRIMARY_NAVY, fontSize: 22, fontWeight: '800' },
  statLabel: { marginTop: 3, color: '#64748B', fontSize: 11, textAlign: 'center', fontWeight: '600' },
  section: { marginTop: 22, marginBottom: 11, fontSize: 18, fontWeight: '800', color: colors.PRIMARY_NAVY },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  primaryCard: { minHeight: 118, padding: 13, borderRadius: 18, backgroundColor: colors.WHITE, borderWidth: 1, borderColor: '#DFE7F1' },
  primaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  primaryLabel: { marginTop: 10, color: colors.PRIMARY_NAVY, fontSize: 15, fontWeight: '700' },
  countLabel: { color: colors.SECONDARY_BLUE, fontSize: 11, fontWeight: '700', marginTop: 2 },
  arrow: { fontSize: 24, fontWeight: '500', color: '#7185A3' },
  divisionRow: { flexDirection: 'row', gap: 9 },
  divisionCard: { flex: 1, backgroundColor: colors.WHITE, borderRadius: 16, padding: 11, borderWidth: 1, borderColor: '#DFE7F1', alignItems: 'center', gap: 8 },
  divisionLabel: { color: colors.PRIMARY_NAVY, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  moreToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 16, backgroundColor: colors.WHITE, padding: 14, marginTop: 18, borderWidth: 1, borderColor: '#DFE7F1' },
  sectionInline: { color: colors.PRIMARY_NAVY, fontSize: 16, fontWeight: '700' },
  toolList: { marginTop: 8, gap: 8 },
  toolRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.WHITE, padding: 10, borderRadius: 14, gap: 10, borderWidth: 1, borderColor: '#DFE7F1' },
  toolLabel: { flex: 1, color: colors.PRIMARY_NAVY, fontSize: 14, fontWeight: '600' },
  error: { color: colors.ACCENT_RED, fontSize: 12, marginTop: 10 },
});


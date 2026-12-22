import { BusinessDivision } from '@lcw/shared';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  colors,
  LcwBadge,
  LcwBottomNav,
  LcwCard,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import { LcwTileIcon } from '../../components/LcwIcons';
import { CachedJobRow, offlineDb } from '../../database/sqlite';
import { formatStatusLabel } from '../../i18n';
import {
  detectJobDivision,
  JobWorkCategory,
  matchesJobWorkCategory,
} from '../../services/job-lifecycle';
import { syncEngine } from '../../sync/sync-engine';

export function MyAssignedJobsScreen({
  navigation,
  route,
}: {
  navigation: any;
  route?: {
    params?: {
      division?: BusinessDivision;
      categoryFilter?: JobWorkCategory;
      screenTitle?: string;
      initialHistory?: boolean;
    };
  };
}) {
  const { t } = useTranslation();
  const { isTablet, isLandscape, gutter, contentWidth } =
    useLcwResponsiveLayout();
  const jobColumns = isTablet ? (isLandscape ? 3 : 2) : isLandscape ? 2 : 1;
  const divisionFilter = route?.params?.division;
  const categoryFilter = route?.params?.categoryFilter || 'ALL';

  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [filterTab, setFilterTab] = useState<'ACTIVE' | 'HISTORY' | 'ALL'>(route?.params?.initialHistory ? 'HISTORY' : 'ACTIVE');
  const [workView, setWorkView] = useState<'PROJECTS' | 'JOBS'>(route?.params?.initialHistory ? 'JOBS' : 'PROJECTS');
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const loadJobs = useCallback(async () => {
    setJobs(await offlineDb.getCachedJobs());
  }, []);

  useEffect(() => {
    loadJobs();
    const unsub = syncEngine.subscribe(() => {
      loadJobs();
    });
    return () => {
      unsub();
    };
  }, [loadJobs]);

  const filteredJobs = jobs.filter((item) => {
    if (filterTab === 'HISTORY' && item.status !== 'COMPLETED') return false;
    if (filterTab === 'ACTIVE' && item.status === 'COMPLETED') return false;
    if (divisionFilter && detectJobDivision(item) !== divisionFilter) return false;
    if (projectFilter && item.project_code !== projectFilter) return false;
    if (!matchesJobWorkCategory(item, categoryFilter)) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        item.job_code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.project_code.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const orderedJobs = [...filteredJobs].sort((a,b) => {
    const rank = (priority: string) => (({CRITICAL: 4, URGENT: 4, HIGH: 3, MEDIUM: 2, NORMAL: 2, LOW: 1} as Record<string, number>)[priority.toUpperCase()] || 0);
    return rank(b.priority) - rank(a.priority);
  });
  const projectGroups = Array.from(orderedJobs.reduce((groups, job) => {
    const key = job.project_code || job.id;
    groups.set(key, [...(groups.get(key) || []), job]); return groups;
  }, new Map<string, CachedJobRow[]>()).values());
  return (
    <View style={styles.container}>
      <View
        style={[
          styles.controlsWrap,
          {
            width: '100%',
            maxWidth: contentWidth,
            alignSelf: 'center',
            paddingHorizontal: gutter,
            paddingTop: gutter,
          },
        ]}
      >
        {(divisionFilter || categoryFilter !== 'ALL') && (
          <Text style={styles.filterBanner}>
            {t('jobs.filterLabel', {
              value: [
                divisionFilter ? formatStatusLabel(divisionFilter, t) : '',
                categoryFilter !== 'ALL' ? categoryFilter : '',
              ]
                .filter(Boolean)
                .join(' • '),
            })}
          </Text>
        )}

        <Text style={{fontSize:23,fontWeight:'800',color:colors.PRIMARY_NAVY,marginBottom:10}}>My work</Text>
        <View style={styles.tabRow}>
          {(['PROJECTS','JOBS'] as const).map(key => <TouchableOpacity key={key} accessibilityRole="tab" accessibilityState={{selected:workView===key}} onPress={() => {setWorkView(key); setProjectFilter(null);}} style={[styles.tabBtn, workView===key ? styles.tabBtnActive : styles.tabBtnInactive]}><Text style={[styles.tabLabel, workView===key ? styles.tabLabelActive : styles.tabLabelInactive]}>{key === 'PROJECTS' ? 'Projects' : 'Priority jobs'}</Text></TouchableOpacity>)}
        </View>
        {projectFilter && <TouchableOpacity onPress={() => {setProjectFilter(null); setWorkView('PROJECTS');}}><Text style={{color:colors.SECONDARY_BLUE,paddingVertical:10}}>‹ {projectFilter} · All projects</Text></TouchableOpacity>}
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('jobs.searchPlaceholder')}
          placeholderTextColor={colors.TEXT_MUTED}
          style={styles.searchInput}
        />

        <View style={styles.tabRow}>
          {(
            [
              ['ACTIVE', t('jobs.tabs.active')],
              ['HISTORY', t('jobs.tabs.history')],
              ['ALL', t('jobs.tabs.all')],
            ] as const
          ).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              onPress={() => setFilterTab(key)}
              style={[
                styles.tabBtn,
                filterTab === key ? styles.tabBtnActive : styles.tabBtnInactive,
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  styles.tabLabel,
                  filterTab === key
                    ? styles.tabLabelActive
                    : styles.tabLabelInactive,
                ]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        key={`jobs-cols-${jobColumns}`}
        numColumns={jobColumns}
        data={workView === 'PROJECTS' ? projectGroups.map(group => group[0]) : orderedJobs}
        keyExtractor={(item) => item.id}
        columnWrapperStyle={jobColumns > 1 ? { gap: 12 } : undefined}
        contentContainerStyle={[
          styles.list,
          {
            width: '100%',
            maxWidth: contentWidth,
            alignSelf: 'center',
            padding: gutter,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await syncEngine.syncNow({ scope: 'jobs', push: false }).catch(() => {});
              await loadJobs();
              setRefreshing(false);
            }}
          />
        }
        ListEmptyComponent={
          <LcwCard>
            <Text style={styles.empty}>{t('jobs.emptyTitle')}</Text>
          </LcwCard>
        }
        renderItem={({ item }) => {
          const division = detectJobDivision(item);
          if (workView === 'PROJECTS') {
            const group = projectGroups.find(g => g[0].id === item.id) || [item];
            return <TouchableOpacity style={jobColumns > 1 ? styles.gridItem : undefined} onPress={() => {setProjectFilter(item.project_code || null); setWorkView('JOBS');}}><LcwCard style={styles.jobCard}><View style={styles.rowTop}><LcwTileIcon name="sites" size={38}/><LcwBadge text={item.priority}/></View><Text style={styles.title}>{item.project_code || item.title}</Text><Text style={styles.divTag}>{formatStatusLabel(division,t)} · {group.length} job{group.length === 1 ? '' : 's'}</Text><Text style={styles.proj}>{group.filter(j => j.status === 'COMPLETED').length} completed</Text></LcwCard></TouchableOpacity>;
          }
          return (
            <TouchableOpacity
              style={jobColumns > 1 ? styles.gridItem : undefined}
              onPress={() =>
                navigation.navigate('JobDetails', { jobId: item.id })
              }
            >
              <LcwCard style={styles.jobCard}>
                <View style={styles.rowTop}>
                  <View style={styles.jobCodeRow}><LcwTileIcon name={division === BusinessDivision.LIFTS_ELEVATORS ? 'elevators' : division === BusinessDivision.CCTV_SECURITY ? 'cctv' : 'electrical'} size={38} /><Text style={styles.code}>{item.job_code}</Text></View>
                  <LcwBadge text={item.priority} />
                </View>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.divTag}>{formatStatusLabel(division, t)}</Text>
                <View style={styles.rowBottom}>
                  <Text style={styles.proj}>{item.project_code}</Text>
                  <LcwBadge text={item.status} />
                </View>
              </LcwCard>
            </TouchableOpacity>
          );
        }}
      />

      <LcwBottomNav
        activeTab="JOBS"
        navigation={navigation}
        assignedJobsCount={jobs.filter((j) => j.status !== 'COMPLETED').length}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.LIGHT_BACKGROUND },
  controlsWrap: { gap: 10 },
  filterBanner: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.SECONDARY_BLUE,
    textTransform: 'uppercase',
  },
  searchInput: {
    backgroundColor: colors.WHITE,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.PRIMARY_NAVY,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  gridItem: { flex: 1 },
  tabBtnActive: { backgroundColor: colors.SECONDARY_BLUE },
  tabBtnInactive: {
    backgroundColor: colors.WHITE,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
  },
  tabLabel: { fontSize: 12, fontWeight: '700' },
  tabLabelActive: { color: colors.WHITE },
  tabLabelInactive: { color: colors.PRIMARY_NAVY },
  list: { flexGrow: 1 },
  jobCard: { borderRadius: 18 },
  jobCodeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginTop: 8,
  },
  divTag: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.TEXT_MUTED,
    marginVertical: 6,
  },
  rowBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  proj: { fontSize: 12, color: colors.TEXT_MUTED },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
});


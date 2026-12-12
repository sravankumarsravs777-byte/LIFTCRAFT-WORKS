import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  colors,
  LcwBadge,
  LcwCard,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import { CachedJobRow, offlineDb } from '../../database/sqlite';
import { syncEngine } from '../../sync/sync-engine';

export function MyAssignedJobsScreen({ navigation }: { navigation: any }) {
  const { isTablet, isLandscape, gutter, contentWidth } =
    useLcwResponsiveLayout();
  const jobColumns = isTablet ? (isLandscape ? 3 : 2) : isLandscape ? 2 : 1;
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [filterTab, setFilterTab] = useState<'ACTIVE' | 'HISTORY' | 'ALL'>('ACTIVE');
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
    if (filterTab === 'HISTORY') return item.status === 'COMPLETED';
    if (filterTab === 'ACTIVE') return item.status !== 'COMPLETED';
    return true;
  });

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.tabRow,
          {
            width: '100%',
            maxWidth: contentWidth,
            alignSelf: 'center',
            paddingHorizontal: gutter,
            paddingTop: gutter,
          },
        ]}
      >
        {(
          [
            ['ACTIVE', 'Active'],
            ['HISTORY', 'Work History'],
            ['ALL', 'All'],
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

      <FlatList
        key={`jobs-cols-${jobColumns}`}
        numColumns={jobColumns}
        data={filteredJobs}
        keyExtractor={(item) => item.id}
        columnWrapperStyle={
          jobColumns > 1 ? { gap: 12 } : undefined
        }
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
              await syncEngine.syncNow().catch(() => {});
              await loadJobs();
              setRefreshing(false);
            }}
          />
        }
        ListEmptyComponent={
          <LcwCard>
            <Text style={styles.empty}>
              No assigned jobs cached locally yet. Pull down to sync when online.
            </Text>
          </LcwCard>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={jobColumns > 1 ? styles.gridItem : undefined}
            onPress={() =>
              navigation.navigate('JobDetails', { jobId: item.id })
            }
          >
            <LcwCard>
              <View style={styles.rowTop}>
                <Text style={styles.code}>{item.job_code}</Text>
                <LcwBadge text={item.priority} />
              </View>
              <Text style={styles.title}>{item.title}</Text>
              <View style={styles.rowBottom}>
                <Text style={styles.proj}>{item.project_code}</Text>
                <LcwBadge text={item.status} />
              </View>
            </LcwCard>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.LIGHT_BACKGROUND },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  gridItem: {
    flex: 1,
  },
  tabBtnActive: { backgroundColor: colors.PRIMARY_NAVY },
  tabBtnInactive: {
    backgroundColor: colors.WHITE,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
  },
  tabLabel: { fontSize: 12, fontWeight: '700' },
  tabLabelActive: { color: colors.WHITE },
  tabLabelInactive: { color: colors.PRIMARY_NAVY },
  list: { padding: 16 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  title: { fontSize: 16, fontWeight: '700', color: colors.PRIMARY_NAVY, marginVertical: 8 },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  proj: { fontSize: 12, color: colors.TEXT_MUTED },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
});

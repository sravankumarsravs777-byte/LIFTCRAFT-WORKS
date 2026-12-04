import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors, LcwBadge, LcwCard } from '../../components/LcwUi';
import { CachedJobRow, offlineDb } from '../../database/sqlite';
import { syncEngine } from '../../sync/sync-engine';

export function MyAssignedJobsScreen({ navigation }: { navigation: any }) {
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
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

  return (
    <View style={styles.container}>
      <FlatList
        data={jobs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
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
  list: { padding: 16 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  title: { fontSize: 16, fontWeight: '700', color: colors.PRIMARY_NAVY, marginVertical: 8 },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  proj: { fontSize: 12, color: colors.TEXT_MUTED },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
});

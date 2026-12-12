import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwScreenContainer,
  useLcwResponsiveLayout,
} from '../../components/LcwUi';
import {
  CachedJobRow,
  CachedSiteRow,
  offlineDb,
} from '../../database/sqlite';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

export function JobDetailsScreen({
  route,
  navigation,
}: {
  route: { params: { jobId: string } };
  navigation: any;
}) {
  const { jobId } = route.params;
  const { isTablet, isLandscape } = useLcwResponsiveLayout();
  const useTwoCol = isTablet || isLandscape;
  const [job, setJob] = useState<CachedJobRow | null>(null);
  const [site, setSite] = useState<CachedSiteRow | null>(null);

  useEffect(() => {
    offlineDb.getCachedJobById(jobId).then(async (j) => {
      setJob(j);
      if (j?.site_id) {
        setSite(await offlineDb.getCachedSiteById(j.site_id));
      }
    });
  }, [jobId]);

  if (!job) {
    return (
      <LcwScreenContainer keyboardAware={false}>
        <LcwCard>
          <Text>Loading job details...</Text>
        </LcwCard>
      </LcwScreenContainer>
    );
  }

  return (
    <LcwScreenContainer keyboardAware={false}>
      <LcwCard>
        <Text style={styles.code}>
          {job.job_code} • {job.project_code}
        </Text>
        <Text style={styles.title}>{job.title}</Text>
        <LcwBadge text={job.status} />
        {job.description ? (
          <Text style={styles.desc}>{job.description}</Text>
        ) : null}
        {site && (
          <Text style={styles.siteInfo}>
            Site: {site.site_code} — {site.site_name}
          </Text>
        )}
      </LcwCard>

      {(job.status === 'ASSIGNED' || job.status === 'OPEN') && (
        <View style={styles.responseRow}>
          <View style={styles.responseCol}>
            <LcwButton
              title="Accept Job"
              onPress={async () => {
                await offlineDb.enqueueOperation({
                  operationId: generateOperationId('resp'),
                  entityType: 'JOB_RESPONSE',
                  payload: { jobId: job.id, decision: 'ACCEPT' },
                });
                await syncEngine.syncNow().catch(() => {});
                setJob({ ...job, status: 'IN_PROGRESS' });
              }}
              variant="blue"
            />
          </View>
          <View style={styles.responseCol}>
            <LcwButton
              title="Decline Job"
              onPress={() =>
                Alert.alert(
                  'Decline Job Assignment',
                  'Decline this job assignment and notify CRM dispatch?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Decline',
                      style: 'destructive',
                      onPress: async () => {
                        await offlineDb.enqueueOperation({
                          operationId: generateOperationId('resp'),
                          entityType: 'JOB_RESPONSE',
                          payload: {
                            jobId: job.id,
                            decision: 'REJECT',
                            reason: 'Declined from technician mobile app',
                          },
                        });
                        await syncEngine.syncNow().catch(() => {});
                        navigation.goBack();
                      },
                    },
                  ],
                )
              }
              variant="outline"
            />
          </View>
        </View>
      )}

      <View style={useTwoCol ? styles.actionGrid : undefined}>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          {site && (
            <LcwButton
              title="Site Details & Contact"
              onPress={() =>
                navigation.navigate('SiteDetails', { siteId: site.id })
              }
              variant="outline"
            />
          )}
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title="GPS Check-In"
            onPress={() =>
              navigation.navigate('GpsCheckIn', { jobId: job.id, jobCode: job.job_code })
            }
            variant="blue"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title="Update Work Progress"
            onPress={() =>
              navigation.navigate('WorkProgress', { jobId: job.id, jobCode: job.job_code })
            }
            variant="navy"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title="Maintenance Checklist"
            onPress={() =>
              navigation.navigate('MaintenanceChecklist', {
                jobId: job.id,
                checklistJson: job.checklist_json,
              })
            }
            variant="outline"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title="Upload Site / Before / After Photos"
            onPress={() => navigation.navigate('PhotoUpload', { jobId: job.id })}
            variant="outline"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title="Material Request & Usage"
            onPress={() =>
              navigation.navigate('MaterialRequest', {
                jobId: job.id,
                siteId: job.site_id,
              })
            }
            variant="outline"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title="Submit Site Report"
            onPress={() => navigation.navigate('SiteReport', { jobId: job.id })}
            variant="outline"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title="GPS Check-Out"
            onPress={() =>
              navigation.navigate('GpsCheckOut', { jobId: job.id, jobCode: job.job_code })
            }
            variant="navy"
          />
        </View>
      </View>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionGridItem: {
    width: '49%',
  },
  code: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginVertical: 8,
  },
  desc: { fontSize: 13, color: colors.TEXT_BODY, marginTop: 10, lineHeight: 19 },
  siteInfo: { fontSize: 13, fontWeight: '700', color: colors.PRIMARY_NAVY, marginTop: 10 },
  responseRow: { flexDirection: 'row', gap: 10 },
  responseCol: { flex: 1 },
});

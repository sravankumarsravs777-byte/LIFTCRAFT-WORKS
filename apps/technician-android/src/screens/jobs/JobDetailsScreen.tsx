import { JobStatus } from '@lcw/shared';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import {
  canTransitionJobStatus,
  detectJobDivision,
  isJobActionAllowed,
} from '../../services/job-lifecycle';
import { LCWPageLoader } from '../../components/LcwLoaders';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

export function JobDetailsScreen({
  route,
  navigation,
}: {
  route: { params: { jobId: string } };
  navigation: any;
}) {
  const { t } = useTranslation();
  const { jobId } = route.params;
  const { isTablet, isLandscape } = useLcwResponsiveLayout();
  const useTwoCol = isTablet || isLandscape;
  const [job, setJob] = useState<CachedJobRow | null>(null);
  const [site, setSite] = useState<CachedSiteRow | null>(null);

  useEffect(() => {
    const loadCached = () => { void offlineDb.getCachedJobById(jobId).then(async (j) => { setJob(j); if (j?.site_id) setSite(await offlineDb.getCachedSiteById(j.site_id)); }); };
    loadCached();
    return navigation.addListener?.('focus', loadCached);
  }, [jobId, navigation]);

  if (!job) {
    return (
      <LcwScreenContainer keyboardAware={false}>
        <LCWPageLoader
          size="md"
          backgroundMode="light-grey"
          message={t('jobs.details.loading')}
        />
      </LcwScreenContainer>
    );
  }

  const division = detectJobDivision(job);
  const canRespond = isJobActionAllowed(job.status, 'ACCEPT');
  const canWork = isJobActionAllowed(job.status, 'SITE_REPORT') && job.completion_review_status !== 'PENDING';
  const isCompleted = job.status.toUpperCase() === JobStatus.COMPLETED;

  async function handleAcceptJob() {
    if (!job || !canTransitionJobStatus(job.status, JobStatus.IN_PROGRESS)) {
      Alert.alert(
        t('jobs.details.invalidStatusTitle'),
        t('jobs.details.invalidStatusBody'),
      );
      return;
    }
    const opId = generateOperationId('resp');
    await offlineDb.enqueueOperation({
      operationId: opId,
      entityType: 'JOB_RESPONSE',
      payload: { jobId: job.id, decision: 'ACCEPT' },
    });
    await offlineDb.updateJobStatusLocally(job.id, JobStatus.IN_PROGRESS);
    await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    setJob({ ...job, status: JobStatus.IN_PROGRESS });
  }

  function handleDeclineJob() {
    if (!job || !isJobActionAllowed(job.status, 'DECLINE')) return;
    Alert.alert(
      t('jobs.details.declineTitle'),
      t('jobs.details.declineBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('jobs.details.declineConfirm'),
          style: 'destructive',
          onPress: async () => {
            const opId = generateOperationId('resp');
            await offlineDb.enqueueOperation({
              operationId: opId,
              entityType: 'JOB_RESPONSE',
              payload: {
                jobId: job.id,
                decision: 'REJECT',
                reason: 'Declined from technician mobile app',
              },
            });
            await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
            navigation.goBack();
          },
        },
      ],
    );
  }

  return (
    <LcwScreenContainer keyboardAware={false}>
      <LcwCard>
        <View style={styles.topRow}>
          <Text style={styles.code}>
            {job.job_code} • {job.project_code}
          </Text>
          <LcwBadge text={division} />
        </View>
        <Text style={styles.title}>{job.title}</Text>
        <View style={styles.badgeRow}>
          <LcwBadge text={job.status} />
          <LcwBadge text={job.priority} />
          {job.completion_review_status && <LcwBadge text={'REVIEW ' + job.completion_review_status} />}
        </View>
        {!!job.completion_review_note && <Text style={styles.desc}>{job.completion_review_note}</Text>}
        {job.description ? (
          <Text style={styles.desc}>{job.description}</Text>
        ) : null}
        {site && (
          <Text style={styles.siteInfo}>
            {t('jobs.details.siteLabel', {
              code: site.site_code,
              name: site.site_name,
            })}
          </Text>
        )}
      </LcwCard>

      <LcwCard><Text style={styles.gateTitle}>Work verification</Text><View style={{flexDirection:'row',alignItems:'center',gap:10,marginVertical:8}}><View style={{height:10,width:10,borderRadius:5,backgroundColor:isCompleted?'#16A34A':'#D97706'}}/><Text style={styles.gateSub}>{isCompleted?'Work completed':job.completion_review_status ? 'Supervisor review: '+job.completion_review_status.replace(/_/g,' ') : 'Work not yet reviewed'}</Text></View><Text style={styles.gateSub}>Customer sign-off and supervisor verification are recorded before completion.</Text></LcwCard>
      <LcwButton title={t('nav.paymentSlips')} variant="outline" onPress={() => navigation.navigate('PaymentSlips', { projectCode: job.project_code })} />

      {canRespond && (
        <LcwCard>
          <Text style={styles.gateTitle}>{t('jobs.details.step1Title')}</Text>
          <Text style={styles.gateSub}>{t('jobs.details.step1Sub')}</Text>
          <View style={styles.responseRow}>
            <View style={styles.responseCol}>
              <LcwButton
                title={t('jobs.details.acceptJob')}
                onPress={handleAcceptJob}
                variant="blue"
              />
            </View>
            <View style={styles.responseCol}>
              <LcwButton
                title={t('jobs.details.declineJob')}
                onPress={handleDeclineJob}
                variant="outline"
              />
            </View>
          </View>
        </LcwCard>
      )}

      {isCompleted && (
        <LcwCard>
          <Text style={styles.gateTitle}>{t('jobs.details.completedTitle')}</Text>
          <Text style={styles.gateSub}>{t('jobs.details.completedSub')}</Text>
        </LcwCard>
      )}

      <View style={useTwoCol ? styles.actionGrid : undefined}>
        {site && (
          <View style={useTwoCol ? styles.actionGridItem : undefined}>
            <LcwButton
              title={t('jobs.details.actions.siteDetails')}
              onPress={() =>
                navigation.navigate('SiteDetails', { siteId: site.id })
              }
              variant="outline"
            />
          </View>
        )}
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title={t('jobs.details.actions.gpsCheckIn')}
            disabled={!canWork}
            onPress={() =>
              navigation.navigate('GpsCheckIn', {
                jobId: job.id,
                jobCode: job.job_code,
              })
            }
            variant="blue"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title={t('jobs.details.actions.workProgress')}
            disabled={!canWork}
            onPress={() =>
              navigation.navigate('WorkProgress', {
                jobId: job.id,
                jobCode: job.job_code,
              })
            }
            variant="navy"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title={t('jobs.details.actions.checklist')}
            disabled={!canWork}
            onPress={() =>
              navigation.navigate('MaintenanceChecklist', {
                jobId: job.id,
                division,
                checklistJson: job.checklist_json,
              })
            }
            variant="outline"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title={t('jobs.details.actions.photoUpload')}
            disabled={!canWork}
            onPress={() => navigation.navigate('PhotoUpload', { jobId: job.id })}
            variant="outline"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title={t('jobs.details.actions.materialRequest')}
            disabled={!canWork}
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
            title={t('jobs.details.actions.siteReport')}
            disabled={!canWork}
            onPress={() => navigation.navigate('SiteReport', { jobId: job.id })}
            variant="blue"
          />
        </View>
        <View style={useTwoCol ? styles.actionGridItem : undefined}>
          <LcwButton
            title={t('jobs.details.actions.gpsCheckOut')}
            disabled={!canWork}
            onPress={() =>
              navigation.navigate('GpsCheckOut', {
                jobId: job.id,
                jobCode: job.job_code,
              })
            }
            variant="navy"
          />
        </View>
      </View>
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  code: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginVertical: 8,
  },
  badgeRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  desc: { fontSize: 13, color: colors.TEXT_BODY, marginTop: 10, lineHeight: 19 },
  siteInfo: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginTop: 10,
  },
  gateTitle: { fontSize: 14, fontWeight: '800', color: colors.PRIMARY_NAVY },
  gateSub: { fontSize: 12, color: colors.TEXT_MUTED, marginTop: 4 },
  responseRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  responseCol: { flex: 1 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actionGridItem: { width: '49%' },
});


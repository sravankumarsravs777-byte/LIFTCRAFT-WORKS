import { BusinessDivision } from '@lcw/shared';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwInput,
  LcwScreenContainer,
} from '../../components/LcwUi';
import {
  CachedAssetRow,
  CachedJobRow,
  offlineDb,
} from '../../database/sqlite';
import { detectJobDivision } from '../../services/job-lifecycle';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

const LIFT_TYPE_OPTIONS = [
  { value: 'Passenger Elevator', key: 'divisions.elevators.types.passenger' },
  { value: 'Home Elevator', key: 'divisions.elevators.types.home' },
  { value: 'Hospital Elevator', key: 'divisions.elevators.types.hospital' },
  { value: 'Goods Elevator', key: 'divisions.elevators.types.goods' },
] as const;

export function ElevatorsScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [assets, setAssets] = useState<CachedAssetRow[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState('');

  const [assetCode, setAssetCode] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [liftType, setLiftType] = useState<
    (typeof LIFT_TYPE_OPTIONS)[number]['value']
  >('Passenger Elevator');
  const [capacity, setCapacity] = useState('');
  const [floors, setFloors] = useState('');
  const [installDate, setInstallDate] = useState('');
  const [maintSchedule, setMaintSchedule] = useState('Monthly AMC');
  const [notes, setNotes] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [allJobs, allAssets] = await Promise.all([
      offlineDb.getCachedJobs(),
      offlineDb.getCachedAssets(BusinessDivision.LIFTS_ELEVATORS),
    ]);
    setJobs(
      allJobs.filter(
        (j) => detectJobDivision(j) === BusinessDivision.LIFTS_ELEVATORS,
      ),
    );
    setAssets(allAssets);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSaveAsset() {
    setNotice(null);
    if (!assetCode.trim() || !customerName.trim() || !siteAddress.trim()) {
      setNotice(t('divisions.elevators.validationRequired'));
      return;
    }

    const selectedJob = jobs.find(job => job.id === selectedJobId);
    if (!selectedJob) { setNotice('Select an assigned job first.'); return; }
    const row: CachedAssetRow = {
      id: `asset-${selectedJob.id}-${assetCode.trim().toUpperCase()}`,
      asset_code: assetCode.trim().toUpperCase(),
      division: BusinessDivision.LIFTS_ELEVATORS,
      customer_name: customerName.trim(),
      site_id: selectedJob.site_id,
      site_address: siteAddress.trim(),
      asset_type: liftType,
      capacity_or_rating: capacity.trim() || 'Not recorded',
      floors_or_channels: floors.trim() || 'Not recorded',
      installation_date: installDate.trim(),
      maintenance_schedule: maintSchedule.trim(),
      notes: notes.trim(),
      updated_at: new Date().toISOString(),
    };

    await offlineDb.saveLocalAsset(row);
    if (selectedJob) {
      const opId = generateOperationId('elv-asset');
      await offlineDb.enqueueOperation({
        operationId: opId,
        entityType: 'SITE_PROGRESS',
        payload: {
          jobId: selectedJob.id,
          progressStatus: 'WORK_IN_PROGRESS',
          notes: `Elevator Asset ${row.asset_code} (${row.asset_type}, ${row.capacity_or_rating}, ${row.floors_or_channels}): ${row.notes || 'Recorded'}`,
        },
      });
      await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    }

    setSelectedJobId('');
    setAssetCode('');
    setCustomerName('');
    setSiteAddress('');
    setCapacity('');
    setFloors('');
    setInstallDate('');
    setNotes('');
    setShowForm(false);
    setNotice(t('divisions.elevators.savedSuccess', { code: row.asset_code }));
    await load();
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.title}>{t('divisions.elevators.title')}</Text>
        <Text style={styles.sub}>
          {t('divisions.common.syncedJobsCount', {
            jobsCount: jobs.length,
            recordsLabel: t('divisions.elevators.recordsLabel'),
            recordsCount: assets.length,
          })}
        </Text>
        <View style={styles.quickRow}>
          <TouchableOpacity
            style={styles.quickPill}
            onPress={() =>
              navigation.navigate('MyAssignedJobs', {
                division: BusinessDivision.LIFTS_ELEVATORS,
                categoryFilter: 'INSTALLATION',
                screenTitle: t('dashboard.shortcuts.installationsTitle'),
              })
            }
          >
            <Text style={styles.quickPillText}>
              {t('divisions.elevators.newInstallations')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickPill}
            onPress={() =>
              navigation.navigate('MyAssignedJobs', {
                division: BusinessDivision.LIFTS_ELEVATORS,
                categoryFilter: 'MAINTENANCE',
                screenTitle: t('dashboard.shortcuts.maintenanceTitle'),
              })
            }
          >
            <Text style={styles.quickPillText}>
              {t('divisions.elevators.preventiveAmc')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.quickPill, styles.quickPillAlert]}
            onPress={() =>
              navigation.navigate('MyAssignedJobs', {
                division: BusinessDivision.LIFTS_ELEVATORS,
                categoryFilter: 'BREAKDOWN',
                screenTitle: t('dashboard.shortcuts.breakdownTitle'),
              })
            }
          >
            <Text style={styles.quickPillAlertText}>
              {t('divisions.elevators.breakdownCalls')}
            </Text>
          </TouchableOpacity>
        </View>
        <LcwButton
          title={
            showForm
              ? t('divisions.elevators.hideForm')
              : t('divisions.elevators.showForm')
          }
          onPress={() => setShowForm((v) => !v)}
          variant="blue"
        />
      </LcwCard>

      {notice && (
        <LcwCard>
          <Text style={styles.notice}>{notice}</Text>
        </LcwCard>
      )}

      {showForm && (
        <LcwCard>
          <Text style={styles.sectionHeading}>Assigned job</Text>
          {jobs.length === 0 && <Text style={styles.sub}>Refresh My Jobs to load assignments.</Text>}
          {jobs.map(job => <TouchableOpacity key={job.id} accessibilityRole="radio" accessibilityState={{ checked: selectedJobId === job.id }} onPress={() => setSelectedJobId(job.id)} style={{ padding: 10, marginBottom: 6, borderWidth: 1, borderRadius: 8, borderColor: selectedJobId === job.id ? colors.SECONDARY_BLUE : '#CBD5E1' }}><Text style={{ color: colors.PRIMARY_NAVY }}>{job.job_code} · {job.title}</Text></TouchableOpacity>)}
          <Text style={styles.sectionHeading}>
            {t('divisions.elevators.formTitle')}
          </Text>
          <LcwInput
            label={t('divisions.elevators.idLabel')}
            value={assetCode}
            onChangeText={setAssetCode}
            placeholder="ELV-HYD-001"
          />
          <LcwInput
            label={t('divisions.common.customerNameLabel')}
            value={customerName}
            onChangeText={setCustomerName}
            placeholder={t('divisions.elevators.customerPlaceholder')}
          />
          <LcwInput
            label={t('divisions.common.siteAddressLabel')}
            value={siteAddress}
            onChangeText={setSiteAddress}
            placeholder={t('divisions.common.fullAddressPlaceholder')}
          />
          <Text style={styles.chipHeading}>
            {t('divisions.elevators.liftTypeHeading')}
          </Text>
          <View style={styles.chips}>
            {LIFT_TYPE_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                onPress={() => setLiftType(opt.value)}
                style={[
                  styles.chip,
                  liftType === opt.value ? styles.chipActive : styles.chipInactive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    liftType === opt.value
                      ? styles.chipTextActive
                      : styles.chipTextInactive,
                  ]}
                >
                  {t(opt.key)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <LcwInput
            label={t('divisions.elevators.capacityLabel')}
            value={capacity}
            onChangeText={setCapacity}
            placeholder={t('divisions.elevators.capacityPlaceholder')}
          />
          <LcwInput
            label={t('divisions.elevators.floorsLabel')}
            value={floors}
            onChangeText={setFloors}
            placeholder={t('divisions.elevators.floorsPlaceholder')}
          />
          <LcwInput
            label={t('divisions.elevators.installDateLabel')}
            value={installDate}
            onChangeText={setInstallDate}
            placeholder="YYYY-MM-DD"
          />
          <LcwInput
            label={t('divisions.elevators.maintScheduleLabel')}
            value={maintSchedule}
            onChangeText={setMaintSchedule}
            placeholder={t('divisions.elevators.maintSchedulePlaceholder')}
          />
          <LcwInput
            label={t('divisions.elevators.notesLabel')}
            multiline
            numberOfLines={3}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('divisions.elevators.notesPlaceholder')}
          />
          <LcwButton
            title={t('divisions.elevators.saveBtn')}
            onPress={handleSaveAsset}
            variant="navy"
          />
        </LcwCard>
      )}

      <Text style={styles.listHeader}>
        {t('divisions.elevators.syncedJobsHeading')}
      </Text>
      {jobs.length === 0 ? (
        <LcwCard>
          <Text style={styles.empty}>{t('divisions.elevators.emptyJobs')}</Text>
        </LcwCard>
      ) : (
        jobs.map((job) => (
          <TouchableOpacity
            key={job.id}
            onPress={() => navigation.navigate('JobDetails', { jobId: job.id })}
          >
            <LcwCard>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{job.job_code}</Text>
                <LcwBadge text={job.status} />
              </View>
              <Text style={styles.jobTitle}>{job.title}</Text>
              <Text style={styles.meta}>
                {job.project_code} •{' '}
                {t('divisions.common.priorityLabel', { priority: job.priority })}
              </Text>
            </LcwCard>
          </TouchableOpacity>
        ))
      )}

      {assets.length > 0 && (
        <>
          <Text style={styles.listHeader}>
            {t('divisions.elevators.registeredHeading')}
          </Text>
          {assets.map((a) => (
            <LcwCard key={a.id}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{a.asset_code}</Text>
                <LcwBadge text={a.asset_type} />
              </View>
              <Text style={styles.jobTitle}>{a.customer_name}</Text>
              <Text style={styles.meta}>{a.site_address}</Text>
              <Text style={styles.meta}>
                {t('divisions.elevators.assetSummary', {
                  capacity: a.capacity_or_rating,
                  floors: a.floors_or_channels,
                  schedule: a.maintenance_schedule,
                })}
              </Text>
              {a.notes ? <Text style={styles.notes}>{a.notes}</Text> : null}
            </LcwCard>
          ))}
        </>
      )}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 6 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  quickPill: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  quickPillAlert: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  quickPillText: { fontSize: 11, fontWeight: '700', color: colors.SECONDARY_BLUE },
  quickPillAlertText: { fontSize: 11, fontWeight: '700', color: colors.ACCENT_RED },
  notice: { fontSize: 13, fontWeight: '700', color: colors.SECONDARY_BLUE },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginBottom: 12,
  },
  chipHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 8,
  },
  chipActive: { backgroundColor: colors.SECONDARY_BLUE },
  chipInactive: { backgroundColor: colors.LIGHT_BACKGROUND },
  chipText: { fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: colors.WHITE },
  chipTextInactive: { color: colors.PRIMARY_NAVY },
  listHeader: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    textTransform: 'uppercase',
    marginTop: 6,
    marginBottom: 8,
  },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  jobTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginVertical: 4,
  },
  meta: { fontSize: 12, color: colors.TEXT_BODY },
  notes: { fontSize: 12, color: colors.TEXT_MUTED, marginTop: 4 },
});

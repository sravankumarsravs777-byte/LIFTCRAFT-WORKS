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
import {
  containsSensitiveNetworkSecret,
  detectJobDivision,
} from '../../services/job-lifecycle';
import { generateOperationId, syncEngine } from '../../sync/sync-engine';

const SECURITY_TYPE_OPTIONS = [
  { value: 'IP Camera System', key: 'divisions.cctv.types.ipCamera' },
  { value: 'HD CCTV + DVR', key: 'divisions.cctv.types.hdDvr' },
  { value: 'NVR Surveillance', key: 'divisions.cctv.types.nvr' },
  { value: 'Access Control', key: 'divisions.cctv.types.accessControl' },
  { value: 'Biometric Attendance', key: 'divisions.cctv.types.biometric' },
] as const;

export function CctvSecurityScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [assets, setAssets] = useState<CachedAssetRow[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState('');

  const [assetCode, setAssetCode] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [systemType, setSystemType] = useState<
    (typeof SECURITY_TYPE_OPTIONS)[number]['value']
  >('IP Camera System');
  const [channels, setChannels] = useState('');
  const [networkConfig, setNetworkConfig] = useState('');
  const [cameraPositions, setCameraPositions] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [allJobs, allAssets] = await Promise.all([
      offlineDb.getCachedJobs(),
      offlineDb.getCachedAssets(BusinessDivision.CCTV_SECURITY),
    ]);
    setJobs(
      allJobs.filter(
        (j) => detectJobDivision(j) === BusinessDivision.CCTV_SECURITY,
      ),
    );
    setAssets(allAssets);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSaveSecurityAsset() {
    setErrorMsg(null);
    setNotice(null);

    if (!assetCode.trim() || !customerName.trim() || !siteAddress.trim()) {
      setErrorMsg(t('divisions.cctv.validationRequired'));
      return;
    }

    if (
      containsSensitiveNetworkSecret(networkConfig) ||
      containsSensitiveNetworkSecret(cameraPositions)
    ) {
      setErrorMsg(t('divisions.cctv.secretBlocked'));
      return;
    }

    const selectedJob = jobs.find(job => job.id === selectedJobId);
    if (!selectedJob) { setErrorMsg('Select an assigned job first.'); return; }
    const row: CachedAssetRow = {
      id: `asset-${selectedJob.id}-${assetCode.trim().toUpperCase()}`,
      asset_code: assetCode.trim().toUpperCase(),
      division: BusinessDivision.CCTV_SECURITY,
      customer_name: customerName.trim(),
      site_id: selectedJob.site_id,
      site_address: siteAddress.trim(),
      asset_type: systemType,
      capacity_or_rating: networkConfig.trim() || 'Not recorded',
      floors_or_channels: channels.trim() || 'Not recorded',
      installation_date: new Date().toISOString().slice(0, 10),
      maintenance_schedule: 'Quarterly Check',
      notes: cameraPositions.trim(),
      updated_at: new Date().toISOString(),
    };

    await offlineDb.saveLocalAsset(row);
    if (selectedJob) {
      const opId = generateOperationId('cctv-asset');
      await offlineDb.enqueueOperation({
        operationId: opId,
        entityType: 'SITE_PROGRESS',
        payload: {
          jobId: selectedJob.id,
          progressStatus: 'WORK_IN_PROGRESS',
          notes: `Security Asset ${row.asset_code} (${row.asset_type}, ${row.floors_or_channels}): ${row.notes || 'Commissioned'}`,
        },
      });
      await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    }

    setSelectedJobId('');
    setAssetCode('');
    setCustomerName('');
    setSiteAddress('');
    setChannels('');
    setNetworkConfig('');
    setCameraPositions('');
    setShowForm(false);
    setNotice(t('divisions.cctv.savedSuccess', { code: row.asset_code }));
    await load();
  }

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.title}>{t('divisions.cctv.title')}</Text>
        <Text style={styles.sub}>
          {t('divisions.common.syncedJobsCount', {
            jobsCount: jobs.length,
            recordsLabel: t('divisions.cctv.recordsLabel'),
            recordsCount: assets.length,
          })}
        </Text>
        <Text style={styles.securityNote}>
          {t('divisions.cctv.securityPolicy')}
        </Text>
        <View style={styles.quickRow}>
          <TouchableOpacity
            style={styles.quickPill}
            onPress={() =>
              navigation.navigate('MyAssignedJobs', {
                division: BusinessDivision.CCTV_SECURITY,
                categoryFilter: 'INSTALLATION',
                screenTitle: t('dashboard.shortcuts.installationsTitle'),
              })
            }
          >
            <Text style={styles.quickPillText}>
              {t('divisions.cctv.installations')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickPill}
            onPress={() =>
              navigation.navigate('MyAssignedJobs', {
                division: BusinessDivision.CCTV_SECURITY,
                categoryFilter: 'BREAKDOWN',
                screenTitle: t('dashboard.shortcuts.breakdownTitle'),
              })
            }
          >
            <Text style={styles.quickPillText}>
              {t('divisions.cctv.breakdownTickets')}
            </Text>
          </TouchableOpacity>
        </View>
        <LcwButton
          title={
            showForm
              ? t('divisions.cctv.hideForm')
              : t('divisions.cctv.showForm')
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
            {t('divisions.cctv.formTitle')}
          </Text>
          {errorMsg && <Text style={styles.err}>{errorMsg}</Text>}
          <LcwInput
            label={t('divisions.cctv.idLabel')}
            value={assetCode}
            onChangeText={setAssetCode}
            placeholder="CCTV-NVR-01"
          />
          <LcwInput
            label={t('divisions.common.customerNameLabel')}
            value={customerName}
            onChangeText={setCustomerName}
            placeholder={t('divisions.cctv.customerPlaceholder')}
          />
          <LcwInput
            label={t('divisions.common.siteAddressLabel')}
            value={siteAddress}
            onChangeText={setSiteAddress}
            placeholder={t('divisions.common.fullAddressPlaceholder')}
          />
          <Text style={styles.chipHeading}>
            {t('divisions.cctv.systemTypeHeading')}
          </Text>
          <View style={styles.chips}>
            {SECURITY_TYPE_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                onPress={() => setSystemType(opt.value)}
                style={[
                  styles.chip,
                  systemType === opt.value
                    ? styles.chipActive
                    : styles.chipInactive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    systemType === opt.value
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
            label={t('divisions.cctv.channelsLabel')}
            value={channels}
            onChangeText={setChannels}
            placeholder={t('divisions.cctv.channelsPlaceholder')}
          />
          <LcwInput
            label={t('divisions.cctv.networkLabel')}
            value={networkConfig}
            onChangeText={setNetworkConfig}
            placeholder={t('divisions.cctv.networkPlaceholder')}
          />
          <LcwInput
            label={t('divisions.cctv.positionsLabel')}
            multiline
            numberOfLines={3}
            value={cameraPositions}
            onChangeText={setCameraPositions}
            placeholder={t('divisions.cctv.positionsPlaceholder')}
          />
          <LcwButton
            title={t('divisions.cctv.saveBtn')}
            onPress={handleSaveSecurityAsset}
            variant="navy"
          />
        </LcwCard>
      )}

      <Text style={styles.listHeader}>
        {t('divisions.cctv.syncedJobsHeading')}
      </Text>
      {jobs.length === 0 ? (
        <LcwCard>
          <Text style={styles.empty}>{t('divisions.cctv.emptyJobs')}</Text>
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
            {t('divisions.cctv.savedHeading')}
          </Text>
          {assets.map((a) => (
            <LcwCard key={a.id}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{a.asset_code}</Text>
                <LcwBadge text={a.asset_type} />
              </View>
              <Text style={styles.jobTitle}>{a.customer_name}</Text>
              <Text style={styles.meta}>
                {a.floors_or_channels} • {a.capacity_or_rating}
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
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginTop: 4 },
  securityNote: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    backgroundColor: '#EFF6FF',
    padding: 10,
    borderRadius: 8,
    marginVertical: 8,
  },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  quickPill: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  quickPillText: { fontSize: 11, fontWeight: '700', color: colors.SECONDARY_BLUE },
  notice: { fontSize: 13, fontWeight: '700', color: colors.SECONDARY_BLUE },
  err: {
    backgroundColor: '#FEF2F2',
    color: colors.ACCENT_RED,
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    fontSize: 12,
    fontWeight: '700',
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginBottom: 10,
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

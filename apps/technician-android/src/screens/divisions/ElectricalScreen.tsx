import { BusinessDivision } from '@lcw/shared';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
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

const ELECTRICAL_TYPE_OPTIONS = [
  { value: 'Main LT / HT Panel', key: 'divisions.electrical.types.ltHtPanel' },
  { value: 'Distribution Board (DB)', key: 'divisions.electrical.types.dbBoard' },
  { value: 'Building Wiring', key: 'divisions.electrical.types.wiring' },
  { value: 'Earthing Pit', key: 'divisions.electrical.types.earthing' },
  { value: 'Lighting Installation', key: 'divisions.electrical.types.lighting' },
] as const;

export function ElectricalScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [assets, setAssets] = useState<CachedAssetRow[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState('');

  const [assetCode, setAssetCode] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [panelType, setPanelType] = useState<
    (typeof ELECTRICAL_TYPE_OPTIONS)[number]['value']
  >('Distribution Board (DB)');
  const [voltageAndEarth, setVoltageAndEarth] = useState('');
  const [notes, setNotes] = useState('');
  const [lotoVerified, setLotoVerified] = useState(false);
  const [ppeVerified, setPpeVerified] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [allJobs, allAssets] = await Promise.all([
      offlineDb.getCachedJobs(),
      offlineDb.getCachedAssets(BusinessDivision.ELECTRICAL),
    ]);
    setJobs(
      allJobs.filter((j) => detectJobDivision(j) === BusinessDivision.ELECTRICAL),
    );
    setAssets(allAssets);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSaveElectricalRecord() {
    setErrorMsg(null);
    setNotice(null);

    if (!lotoVerified || !ppeVerified) {
      setErrorMsg(t('divisions.electrical.safetyGateError'));
      return;
    }

    if (!assetCode.trim() || !customerName.trim() || !siteAddress.trim()) {
      setErrorMsg(t('divisions.electrical.validationRequired'));
      return;
    }

    const selectedJob = jobs.find(job => job.id === selectedJobId);
    if (!selectedJob) { setErrorMsg('Select an assigned job first.'); return; }
    const row: CachedAssetRow = {
      id: `asset-${selectedJob.id}-${assetCode.trim().toUpperCase()}`,
      asset_code: assetCode.trim().toUpperCase(),
      division: BusinessDivision.ELECTRICAL,
      customer_name: customerName.trim(),
      site_id: selectedJob.site_id,
      site_address: siteAddress.trim(),
      asset_type: panelType,
      capacity_or_rating: voltageAndEarth.trim() || 'Not recorded',
      floors_or_channels: 'LOTO & PPE Verified',
      installation_date: new Date().toISOString().slice(0, 10),
      maintenance_schedule: 'Periodic Electrical Audit',
      notes: notes.trim(),
      updated_at: new Date().toISOString(),
    };

    await offlineDb.saveLocalAsset(row);
    if (selectedJob) {
      const opId = generateOperationId('elec-asset');
      await offlineDb.enqueueOperation({
        operationId: opId,
        entityType: 'SITE_PROGRESS',
        payload: {
          jobId: selectedJob.id,
          progressStatus: 'WORK_IN_PROGRESS',
          notes: `Electrical ${row.asset_code} (${row.asset_type}, ${row.capacity_or_rating}): LOTO & PPE confirmed. ${row.notes}`,
        },
      });
      await syncEngine.syncNow({ pull: false, operationIds: [opId] }).catch(() => {});
    }

    setSelectedJobId('');
    setAssetCode('');
    setCustomerName('');
    setSiteAddress('');
    setVoltageAndEarth('');
    setNotes('');
    setLotoVerified(false);
    setPpeVerified(false);
    setShowForm(false);
    setNotice(t('divisions.electrical.savedSuccess', { code: row.asset_code }));
    await load();
  }

  return (
    <LcwScreenContainer>
      <LcwCard style={styles.warningCard}>
        <Text style={styles.warningTitle}>
          {t('divisions.electrical.safetyBannerTitle')}
        </Text>
        <Text style={styles.warningBody}>
          {t('divisions.electrical.safetyBannerBody')}
        </Text>
      </LcwCard>

      <LcwCard>
        <Text style={styles.title}>{t('divisions.electrical.title')}</Text>
        <Text style={styles.sub}>
          {t('divisions.common.syncedJobsCount', {
            jobsCount: jobs.length,
            recordsLabel: t('divisions.electrical.recordsLabel'),
            recordsCount: assets.length,
          })}
        </Text>
        <View style={styles.quickRow}>
          <TouchableOpacity
            style={styles.quickPill}
            onPress={() =>
              navigation.navigate('MyAssignedJobs', {
                division: BusinessDivision.ELECTRICAL,
                categoryFilter: 'MAINTENANCE',
                screenTitle: t('dashboard.shortcuts.maintenanceTitle'),
              })
            }
          >
            <Text style={styles.quickPillText}>
              {t('divisions.electrical.maintenanceBtn')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickPill}
            onPress={() =>
              navigation.navigate('MyAssignedJobs', {
                division: BusinessDivision.ELECTRICAL,
                categoryFilter: 'BREAKDOWN',
                screenTitle: t('dashboard.shortcuts.breakdownTitle'),
              })
            }
          >
            <Text style={styles.quickPillText}>
              {t('divisions.electrical.faultBtn')}
            </Text>
          </TouchableOpacity>
        </View>
        <LcwButton
          title={
            showForm
              ? t('divisions.electrical.hideForm')
              : t('divisions.electrical.showForm')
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
            {t('divisions.electrical.formTitle')}
          </Text>
          {errorMsg && <Text style={styles.err}>{errorMsg}</Text>}

          <View style={styles.safetyRow}>
            <Text style={styles.safetyLabel}>
              {t('divisions.electrical.lotoLabel')}
            </Text>
            <Switch
              value={lotoVerified}
              onValueChange={setLotoVerified}
              trackColor={{ false: '#CBD5E1', true: colors.SECONDARY_BLUE }}
            />
          </View>
          <View style={styles.safetyRow}>
            <Text style={styles.safetyLabel}>
              {t('divisions.electrical.ppeLabel')}
            </Text>
            <Switch
              value={ppeVerified}
              onValueChange={setPpeVerified}
              trackColor={{ false: '#CBD5E1', true: colors.SECONDARY_BLUE }}
            />
          </View>

          <LcwInput
            label={t('divisions.electrical.idLabel')}
            value={assetCode}
            onChangeText={setAssetCode}
            placeholder="ELEC-DB-101"
          />
          <LcwInput
            label={t('divisions.common.customerNameLabel')}
            value={customerName}
            onChangeText={setCustomerName}
            placeholder={t('divisions.electrical.customerPlaceholder')}
          />
          <LcwInput
            label={t('divisions.common.siteAddressLabel')}
            value={siteAddress}
            onChangeText={setSiteAddress}
            placeholder={t('divisions.common.fullAddressPlaceholder')}
          />
          <Text style={styles.chipHeading}>
            {t('divisions.electrical.typeHeading')}
          </Text>
          <View style={styles.chips}>
            {ELECTRICAL_TYPE_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                onPress={() => setPanelType(opt.value)}
                style={[
                  styles.chip,
                  panelType === opt.value
                    ? styles.chipActive
                    : styles.chipInactive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    panelType === opt.value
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
            label={t('divisions.electrical.voltageLabel')}
            value={voltageAndEarth}
            onChangeText={setVoltageAndEarth}
            placeholder={t('divisions.electrical.voltagePlaceholder')}
          />
          <LcwInput
            label={t('divisions.electrical.notesLabel')}
            multiline
            numberOfLines={3}
            value={notes}
            onChangeText={setNotes}
            placeholder={t('divisions.electrical.notesPlaceholder')}
          />
          <LcwButton
            title={t('divisions.electrical.saveBtn')}
            onPress={handleSaveElectricalRecord}
            variant="navy"
          />
        </LcwCard>
      )}

      <Text style={styles.listHeader}>
        {t('divisions.electrical.syncedJobsHeading')}
      </Text>
      {jobs.length === 0 ? (
        <LcwCard>
          <Text style={styles.empty}>{t('divisions.electrical.emptyJobs')}</Text>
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
            {t('divisions.electrical.savedHeading')}
          </Text>
          {assets.map((a) => (
            <LcwCard key={a.id}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{a.asset_code}</Text>
                <LcwBadge text={a.asset_type} />
              </View>
              <Text style={styles.jobTitle}>{a.customer_name}</Text>
              <Text style={styles.meta}>
                {a.capacity_or_rating} • {a.floors_or_channels}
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
  warningCard: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.ACCENT_RED,
    marginBottom: 4,
  },
  warningBody: {
    fontSize: 12,
    color: colors.PRIMARY_NAVY,
    lineHeight: 18,
  },
  title: { fontSize: 19, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 6 },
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
  safetyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.BORDER_SUBTLE,
    marginBottom: 6,
  },
  safetyLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    paddingRight: 10,
  },
  chipHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    textTransform: 'uppercase',
    marginTop: 6,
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

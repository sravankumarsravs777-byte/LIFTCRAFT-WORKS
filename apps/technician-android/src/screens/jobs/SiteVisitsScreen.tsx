import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { CachedJobRow, CachedSiteRow, offlineDb } from '../../database/sqlite';
import { syncEngine } from '../../sync/sync-engine';

export function SiteVisitsScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [sites, setSites] = useState<CachedSiteRow[]>([]);
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [s, j] = await Promise.all([
      offlineDb.getCachedSites(),
      offlineDb.getCachedJobs(),
    ]);
    setSites(s);
    setJobs(j);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await syncEngine.syncNow({ scope: 'jobs', push: false }).catch(() => {});
    await load();
    setRefreshing(false);
  }

  return (
    <LcwScreenContainer
      keyboardAware={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
      }
    >
      <LcwCard>
        <Text style={styles.heading}>{t('siteVisits.heading')}</Text>
        <Text style={styles.sub}>{t('siteVisits.sub')}</Text>
      </LcwCard>

      {sites.length === 0 ? (
        <LcwCard>
          <Text style={styles.empty}>{t('siteVisits.empty')}</Text>
        </LcwCard>
      ) : (
        sites.map((site) => {
          const siteJob = jobs.find((j) => j.site_id === site.id);
          return (
            <LcwCard key={site.id}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{site.site_code}</Text>
                <LcwBadge text={site.status} />
              </View>
              <Text style={styles.title}>{site.site_name}</Text>
              <Text style={styles.addr}>{site.registered_address}</Text>
              {site.contact_name && (
                <Text style={styles.contact}>
                  {t('siteVisits.contact', {
                    name: site.contact_name,
                    mobile: site.contact_mobile || t('common.na'),
                  })}
                </Text>
              )}
              <View style={styles.btnRow}>
                <View style={styles.btnCol}>
                  <LcwButton
                    title={t('siteVisits.siteDetails')}
                    onPress={() =>
                      navigation.navigate('SiteDetails', { siteId: site.id })
                    }
                    variant="outline"
                  />
                </View>
                {siteJob && (
                  <View style={styles.btnCol}>
                    <LcwButton
                      title={t('siteVisits.gpsCheckIn')}
                      onPress={() =>
                        navigation.navigate('GpsCheckIn', {
                          jobId: siteJob.id,
                          jobCode: siteJob.job_code,
                        })
                      }
                      variant="blue"
                    />
                  </View>
                )}
              </View>
              {site.contact_mobile && (
                <LcwButton
                  title={t('siteVisits.callContact', {
                    name:
                      site.contact_name || t('siteVisits.siteContactFallback'),
                  })}
                  onPress={() =>
                    Linking.openURL(`tel:${site.contact_mobile}`).catch(() => {})
                  }
                  variant="navy"
                />
              )}
            </LcwCard>
          );
        })
      )}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 18, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginTop: 4, lineHeight: 18 },
  empty: { fontSize: 13, color: colors.TEXT_MUTED, textAlign: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  code: { fontSize: 12, fontWeight: '800', color: colors.SECONDARY_BLUE },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginVertical: 6,
  },
  addr: { fontSize: 13, color: colors.TEXT_BODY },
  contact: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.PRIMARY_NAVY,
    marginTop: 6,
  },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  btnCol: { flex: 1 },
});

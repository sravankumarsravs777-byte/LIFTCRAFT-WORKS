import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwScreenContainer,
} from '../../components/LcwUi';
import { CachedJobRow, CachedSiteRow, offlineDb } from '../../database/sqlite';

export function CustomersScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
  const [sites, setSites] = useState<CachedSiteRow[]>([]);
  const [jobs, setJobs] = useState<CachedJobRow[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    Promise.all([offlineDb.getCachedSites(), offlineDb.getCachedJobs()]).then(
      ([s, j]) => {
        setSites(s);
        setJobs(j);
      },
    );
  }, []);

  const filtered = sites.filter((s) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      s.site_name.toLowerCase().includes(q) ||
      s.site_code.toLowerCase().includes(q) ||
      s.registered_address.toLowerCase().includes(q) ||
      (s.contact_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <LcwScreenContainer>
      <LcwCard>
        <Text style={styles.heading}>{t('customers.heading')}</Text>
        <Text style={styles.sub}>{t('customers.sub')}</Text>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('customers.searchPlaceholder')}
          placeholderTextColor={colors.TEXT_MUTED}
          style={styles.searchInput}
        />
      </LcwCard>

      {filtered.length === 0 ? (
        <LcwCard>
          <Text style={styles.empty}>{t('customers.empty')}</Text>
        </LcwCard>
      ) : (
        filtered.map((site) => {
          const linkedJobs = jobs.filter((j) => j.site_id === site.id);
          return (
            <LcwCard key={site.id}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{site.site_code}</Text>
                <LcwBadge
                  text={t('customers.jobCountBadge', {
                    count: linkedJobs.length,
                  })}
                />
              </View>
              <Text style={styles.title}>{site.site_name}</Text>
              <Text style={styles.addr}>{site.registered_address}</Text>
              {site.contact_name && (
                <Text style={styles.contact}>
                  {site.contact_name} •{' '}
                  {site.contact_mobile || t('customers.noMobile')}
                </Text>
              )}
              <View style={styles.btnRow}>
                <View style={styles.btnCol}>
                  <LcwButton
                    title={t('customers.viewSite')}
                    onPress={() =>
                      navigation.navigate('SiteDetails', { siteId: site.id })
                    }
                    variant="outline"
                  />
                </View>
                {site.contact_mobile && (
                  <View style={styles.btnCol}>
                    <LcwButton
                      title={t('customers.callCustomer')}
                      onPress={() =>
                        Linking.openURL(`tel:${site.contact_mobile}`).catch(() => {})
                      }
                      variant="blue"
                    />
                  </View>
                )}
              </View>
            </LcwCard>
          );
        })
      )}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 18, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: colors.TEXT_MUTED, marginVertical: 6 },
  searchInput: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderWidth: 1,
    borderColor: colors.BORDER_SUBTLE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.PRIMARY_NAVY,
    marginTop: 6,
  },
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

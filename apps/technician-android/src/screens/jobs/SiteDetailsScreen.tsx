import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet, Text } from 'react-native';
import { colors, LcwBadge, LcwButton, LcwCard } from '../../components/LcwUi';
import { LCWPageLoader } from '../../components/LcwLoaders';
import { CachedSiteRow, offlineDb } from '../../database/sqlite';

function isMapsLink(value: string): boolean {
  // Same allowlist as the server; keep a fallback for old cached sites.
  return /^https:\/\/(?:maps\.app\.goo\.gl\/|maps\.google\.com\/|goo\.gl\/maps\/|(?:www\.)?google\.com\/maps(?:[/?#]|$)|www\.google\.co\.in\/maps(?:[/?#]|$))/i.test(value);
}

export function SiteDetailsScreen({
  route,
}: {
  route: { params: { siteId: string } };
}) {
  const { t } = useTranslation();
  const [site, setSite] = useState<CachedSiteRow | null>(null);

  useEffect(() => {
    offlineDb.getCachedSiteById(route.params.siteId).then(setSite);
  }, [route.params.siteId]);

  if (!site) {
    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <LCWPageLoader
          size="md"
          backgroundMode="light-grey"
          message={t('siteDetails.loading')}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.code}>{site.site_code}</Text>
        <Text style={styles.title}>{site.site_name}</Text>
        <LcwBadge text={site.status} />

        <Text style={styles.label}>{t('siteDetails.addressLabel')}</Text>
        <Text style={styles.val}>{site.registered_address}</Text>

        {site.lat !== null && site.lng !== null && (
          <>
            <Text style={styles.label}>{t('siteDetails.coordsLabel')}</Text>
            <Text style={styles.val}>
              {site.lat}, {site.lng}
            </Text>
          </>
        )}

        <LcwButton
          title={t('siteDetails.navigateMaps')}
          onPress={() => {
            const url =
              site.google_maps_url && isMapsLink(site.google_maps_url)
                ? site.google_maps_url
                : site.lat !== null && site.lng !== null
                ? `geo:${site.lat},${site.lng}?q=${site.lat},${site.lng}(${encodeURIComponent(
                    site.site_name,
                  )})`
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    site.registered_address,
                  )}`;
            Linking.openURL(url).catch(() => {});
          }}
          variant="navy"
        />

        <Text style={styles.label}>{t('siteDetails.progressLabel')}</Text>
        <Text style={styles.val}>{site.progress_percent}%</Text>

        {site.contact_name && (
          <>
            <Text style={styles.label}>
              {t('siteDetails.contactPersonLabel')}
            </Text>
            <Text style={styles.val}>
              {site.contact_name} ({site.contact_mobile || t('common.na')})
            </Text>
            {site.contact_mobile && (
              <LcwButton
                title={t('siteDetails.callSiteContact')}
                onPress={() => Linking.openURL(`tel:${site.contact_mobile}`)}
                variant="blue"
              />
            )}
          </>
        )}
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  code: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.PRIMARY_NAVY,
    marginVertical: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.TEXT_MUTED,
    textTransform: 'uppercase',
    marginTop: 14,
  },
  val: { fontSize: 14, fontWeight: '600', color: colors.PRIMARY_NAVY, marginTop: 4 },
});

import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NativeModules, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors, LcwBottomNav, LcwButton, LcwCard, LcwScreenContainer } from '../../components/LcwUi';
import { LcwIcon, LcwTileIcon } from '../../components/LcwIcons';
import { mobileApiFetch } from '../../services/api-client';

interface Slip {
  _id: string; slipCode: string; projectCode: string; projectTitle: string; jobCode: string; jobTitle: string;
  amountPaise: number; paidOn: string; paymentType: string; method: string; status: string;
  reference?: string; note?: string; voidReason?: string;
}
interface SlipPage { items: Slip[]; page: number; hasNextPage: boolean; hasPreviousPage: boolean }

export function PaymentSlipsScreen({ navigation, route }: { navigation: any; route?: { params?: { projectCode?: string } } }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState(route?.params?.projectCode || '');
  const [loaded, setLoaded] = useState(false);
  const [data, setData] = useState<SlipPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false);
  const appliedSearch = useRef('');

  async function refresh(page = 1, query = search) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await mobileApiFetch<SlipPage>('/technician/payment-slips?page=' + page + '&limit=20&search=' + encodeURIComponent(query.trim()));
      setData(result); setLoaded(true); appliedSearch.current = query;
    } catch (e) {
      setError(e instanceof Error ? e.message : t('paymentSlips.loadFailed'));
    } finally { lock.current = false; setBusy(false); }
  }
  async function download(row: Slip) {
    if (lock.current || row.status !== 'ISSUED') return;
    if (Platform.OS !== 'android' || !NativeModules.LcwPdfDownload?.savePdf) {
      setError(t('paymentSlips.downloadUnavailable')); return;
    }
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const pdf = await mobileApiFetch<{ filename: string; base64: string }>('/technician/payment-slips/' + encodeURIComponent(row._id) + '/download');
      const saved = await NativeModules.LcwPdfDownload.savePdf(pdf.filename, pdf.base64);
      if (saved) setNotice(t('paymentSlips.saved'));
    } catch (e) { setError(e instanceof Error ? e.message : t('paymentSlips.downloadFailed')); }
    finally { lock.current = false; setBusy(false); }
  }
  const projects = new Map<string, Slip[]>();
  for (const slip of data?.items || []) {
    projects.set(slip.projectCode, [...(projects.get(slip.projectCode) || []), slip]);
  }
  const visiblePaidPaise = (data?.items || []).filter(row => row.status === 'ISSUED').reduce((total,row) => total + row.amountPaise,0);
  return (
    <LcwScreenContainer footer={<LcwBottomNav activeTab="PAYMENTS" navigation={navigation} />}>
      <View style={styles.intro}>
        <LcwTileIcon name="payments" size={49} />
        <View style={{ flex: 1 }}><Text style={styles.heading}>{t('nav.paymentSlips')}</Text><Text style={styles.sub}>{t('paymentSlips.intro')}</Text></View>
      </View>
      <View style={styles.searchRow}>
        <TextInput value={search} onChangeText={setSearch} onSubmitEditing={() => void refresh()} placeholder={t('paymentSlips.search')} placeholderTextColor="#7185A3" style={styles.search} returnKeyType="search" accessibilityLabel={t('paymentSlips.search')} />
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('paymentSlips.refresh')} disabled={busy} onPress={() => void refresh()} style={styles.refresh}><LcwIcon name="sync" color="#FFFFFF" size={22} /></TouchableOpacity>
      </View>
      {!loaded && <LcwButton title={t('paymentSlips.load')} onPress={() => void refresh()} loading={busy} />}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
      {loaded && <View style={styles.totalCard}><Text style={styles.totalLabel}>Issued payments · current page</Text><Text style={styles.totalValue}>₹{(visiblePaidPaise/100).toLocaleString('en-IN', {minimumFractionDigits:2,maximumFractionDigits:2})}</Text><Text style={styles.totalLabel}>{projects.size} projects · {data?.items.length || 0} slips</Text></View>}
      {loaded && projects.size === 0 && <LcwCard><Text style={styles.sub}>{t('paymentSlips.empty')}</Text></LcwCard>}
      {Array.from(projects.entries()).map(([code, slips]) => (
        <View key={code} style={styles.group}>
          <Text style={styles.projectCode}>{code}</Text><Text style={styles.projectTitle}>{slips[0].projectTitle}</Text>
          {slips.map(row => (
            <LcwCard key={row._id} style={styles.slip}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}><Text style={styles.amount}>₹{(row.amountPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text><Text style={styles.sub}>{row.jobCode} · {row.paidOn}</Text></View>
                <View style={[styles.status, row.status === 'VOIDED' && styles.voidStatus]}><Text style={[styles.statusText, row.status === 'VOIDED' && styles.voidText]}>{t('paymentSlips.status.' + row.status, { defaultValue: row.status })}</Text></View>
              </View>
              <Text style={styles.job}>{row.jobTitle}</Text>
              <Text style={styles.sub}>{t('paymentSlips.type.' + row.paymentType, { defaultValue: row.paymentType })} · {row.method.replace(/_/g, ' ')}</Text>
              {row.reference ? <Text style={styles.sub}>{t('paymentSlips.reference')}: {row.reference}</Text> : null}
              {row.voidReason ? <Text style={styles.error}>{row.voidReason}</Text> : null}
              {row.status === 'ISSUED' && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void download(row)} style={[styles.download, busy && { opacity: 0.5 }]}><LcwIcon name="reports" size={19} /><Text style={styles.downloadText}>{t('paymentSlips.download')}</Text></TouchableOpacity>}
            </LcwCard>
          ))}
        </View>
      ))}
      {data && (data.hasPreviousPage || data.hasNextPage) && <View style={styles.pageRow}>
        <TouchableOpacity disabled={!data.hasPreviousPage || busy} onPress={() => void refresh(data.page - 1, appliedSearch.current)}><Text style={[styles.downloadText, !data.hasPreviousPage && { opacity: 0.3 }]}>{t('paymentSlips.previous')}</Text></TouchableOpacity>
        <Text style={styles.sub}>{data.page}</Text>
        <TouchableOpacity disabled={!data.hasNextPage || busy} onPress={() => void refresh(data.page + 1, appliedSearch.current)}><Text style={[styles.downloadText, !data.hasNextPage && { opacity: 0.3 }]}>{t('paymentSlips.next')}</Text></TouchableOpacity>
      </View>}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  totalCard:{backgroundColor:'#165379',borderRadius:16,padding:18,marginBottom:12},
  totalLabel:{color:'#D4EAF4',fontSize:13,fontWeight:'600'},
  totalValue:{fontSize:30,fontWeight:'800',color:'#FFFFFF',marginVertical:5},
  intro: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 17 },
  heading: { fontSize: 23, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 12, color: '#64748B', lineHeight: 18 },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  search: { flex: 1, backgroundColor: colors.WHITE, color: colors.PRIMARY_NAVY, borderColor: '#DFE7F1', borderWidth: 1, borderRadius: 13, padding: 12, minHeight: 46 },
  refresh: { width: 47, height: 47, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.SECONDARY_BLUE, borderRadius: 13 },
  group: { marginTop: 15 },
  projectCode: { fontSize: 11, fontWeight: '800', color: colors.SECONDARY_BLUE },
  projectTitle: { color: colors.PRIMARY_NAVY, fontSize: 17, fontWeight: '800', marginBottom: 9 },
  slip: { borderRadius: 18, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  amount: { fontSize: 24, fontWeight: '800', color: colors.PRIMARY_NAVY },
  job: { fontWeight: '700', color: colors.PRIMARY_NAVY, fontSize: 14, marginTop: 4 },
  status: { backgroundColor: '#DCFCE7', borderRadius: 10, paddingVertical: 5, paddingHorizontal: 9 },
  statusText: { color: '#166534', fontSize: 10, fontWeight: '800' },
  voidStatus: { backgroundColor: '#FEE2E2' },
  voidText: { color: '#991B1B' },
  download: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderRadius: 12, marginTop: 8, backgroundColor: '#E8F0FF' },
  downloadText: { color: colors.SECONDARY_BLUE, fontSize: 13, fontWeight: '800' },
  pageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14 },
  error: { color: '#B91C1C', fontSize: 13, paddingVertical: 8 },
  notice: { color: '#166534', fontSize: 13, paddingVertical: 8 },
});


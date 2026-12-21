import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwScreenContainer,
} from '../../components/LcwUi';
import {
  getMobileApiBaseUrl,
  mobileApiFetch,
  validateApiBaseUrl,
} from '../../services/api-client';

interface SelfPaymentSlip {
  _id: string;
  paymentCode: string;
  slipCode?: string;
  projectCode?: string;
  projectTitle?: string;
  assignedWork: string;
  agreedAmount: number;
  advancePaid: number;
  travelExpenses: number;
  adjustments: number;
  paidAmount: number;
  pendingBalance: number;
  paymentMethod?: string;
  paidAt?: string;
  transactionRef?: string;
  approvalStatus: string;
}

export function PaymentSlipsScreen() {
  const [slips, setSlips] = useState<SelfPaymentSlip[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSlips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await mobileApiFetch<{ items: SelfPaymentSlip[] }>(
        '/mobile/payment-slips',
      );
      setSlips(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment slips');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSlips();
  }, [loadSlips]);

  async function downloadSlipPdf(slip: SelfPaymentSlip) {
    setError(null);
    try {
      const res = await mobileApiFetch<{ signedPath: string }>(
        `/mobile/payment-slips/${slip._id}/signed-url`,
        { method: 'POST' },
      );
      const rawBase = await getMobileApiBaseUrl();
      const validated = validateApiBaseUrl(rawBase);
      const baseStr = validated.valid ? validated.url : rawBase;
      const origin = baseStr.replace(/\/api\/v1$/, '');
      await Linking.openURL(`${origin}${res.signedPath}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open Payment Slip PDF');
    }
  }

  return (
    <LcwScreenContainer>
      <View style={styles.headerRow}>
        <Text style={styles.header}>My Payment Slips</Text>
        <TouchableOpacity onPress={loadSlips}>
          <Text style={styles.refresh}>{loading ? 'Refreshing...' : 'Refresh'}</Text>
        </TouchableOpacity>
      </View>

      {error && (
        <LcwCard>
          <Text style={styles.error}>{error}</Text>
        </LcwCard>
      )}

      {!loading && slips.length === 0 && !error && (
        <LcwCard>
          <Text style={styles.empty}>
            No approved or paid payment slips yet. Only your personal approved payouts appear here.
          </Text>
        </LcwCard>
      )}

      {slips.map((slip) => (
        <LcwCard key={slip._id}>
          <View style={styles.rowBetween}>
            <Text style={styles.code}>{slip.slipCode || slip.paymentCode}</Text>
            <LcwBadge text={slip.approvalStatus} />
          </View>
          <Text style={styles.work}>{slip.assignedWork}</Text>
          {slip.projectCode && (
            <Text style={styles.project}>
              {slip.projectCode} — {slip.projectTitle}
            </Text>
          )}
          <View style={styles.metrics}>
            <Text style={styles.metricLine}>
              Agreed: Rs. {slip.agreedAmount.toLocaleString('en-IN')} | Travel: Rs.{' '}
              {slip.travelExpenses.toLocaleString('en-IN')}
            </Text>
            <Text style={styles.metricLine}>
              Advance: Rs. {slip.advancePaid.toLocaleString('en-IN')} | Paid: Rs.{' '}
              {slip.paidAmount.toLocaleString('en-IN')}
            </Text>
            <Text style={styles.pending}>
              Pending Balance: Rs. {slip.pendingBalance.toLocaleString('en-IN')}
            </Text>
            {slip.transactionRef && (
              <Text style={styles.ref}>
                {slip.paymentMethod} • Ref: {slip.transactionRef}
              </Text>
            )}
          </View>
          <LcwButton
            title="Download Payment Slip PDF"
            onPress={() => downloadSlipPdf(slip)}
          />
        </LcwCard>
      ))}
    </LcwScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  header: { fontSize: 16, fontWeight: '800', color: colors.PRIMARY_NAVY },
  refresh: { fontSize: 12, fontWeight: '700', color: colors.SECONDARY_BLUE },
  error: { color: colors.ACCENT_RED, fontSize: 12, fontWeight: '600' },
  empty: { color: colors.TEXT_MUTED, fontSize: 13 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  code: { fontWeight: '800', color: colors.SECONDARY_BLUE, fontSize: 13 },
  work: { fontWeight: '700', color: colors.PRIMARY_NAVY, fontSize: 14 },
  project: { fontSize: 12, color: colors.TEXT_MUTED, marginTop: 2 },
  metrics: { marginVertical: 10, gap: 3 },
  metricLine: { fontSize: 12, color: colors.TEXT_PRIMARY },
  pending: { fontSize: 13, fontWeight: '800', color: colors.PRIMARY_NAVY, marginTop: 2 },
  ref: { fontSize: 11, color: colors.TEXT_MUTED },
});

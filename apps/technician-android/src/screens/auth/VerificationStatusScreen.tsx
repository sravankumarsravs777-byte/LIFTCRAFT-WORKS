import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { VerificationStatus } from '@lcw/shared';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
} from '../../components/LcwUi';
import { mobileApiFetch } from '../../services/api-client';
import { useTechnicianAuth } from '../../services/auth-context';

export function VerificationStatusScreen({ navigation }: { navigation: any }) {
  const { session, refreshSessionFromServer, logout } = useTechnicianAuth();
  const [statusData, setStatusData] = useState<{
    technicianCode: string;
    verificationStatus: string;
    verificationRemarks?: string;
    hasProfilePhoto: boolean;
    hasIdentityProof: boolean;
    hasAddressProof: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      await refreshSessionFromServer();
      const data = await mobileApiFetch<typeof statusData>('/verification/my-status');
      setStatusData(data);
    } catch {
      // keep cached status offline
    } finally {
      setLoading(false);
    }
  }, [refreshSessionFromServer]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const currentStatus =
    statusData?.verificationStatus || session?.verificationStatus || 'PENDING';

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.heading}>Account Verification Status</Text>
        <Text style={styles.code}>
          {statusData?.technicianCode || session?.technicianCode}
        </Text>
        <LcwBadge text={currentStatus} />

        {statusData?.verificationRemarks ? (
          <Text style={styles.remarks}>
            Admin Remarks: {statusData.verificationRemarks}
          </Text>
        ) : null}

        <Text style={styles.info}>
          {currentStatus === VerificationStatus.VERIFIED
            ? 'Your account is verified and active. You can now receive and execute jobs.'
            : 'Unapproved technicians cannot receive jobs. Admin verification is required.'}
        </Text>

        {statusData && (
          <Text style={styles.checklist}>
            Profile Photo: {statusData.hasProfilePhoto ? 'Uploaded' : 'Missing'}
            {'\n'}Identity Proof: {statusData.hasIdentityProof ? 'Uploaded' : 'Missing'}
            {'\n'}Address Proof: {statusData.hasAddressProof ? 'Uploaded' : 'Missing'}
          </Text>
        )}

        <LcwButton
          title="Refresh Status"
          onPress={loadStatus}
          loading={loading}
          variant="blue"
        />

        {(!statusData?.hasProfilePhoto ||
          currentStatus === VerificationStatus.RESUBMIT_REQUIRED ||
          !statusData?.hasIdentityProof ||
          !statusData?.hasAddressProof) && (
          <LcwButton
            title="Upload / Resubmit Profile & KYC Documents"
            onPress={() => navigation.navigate('ProfileDetails')}
            variant="outline"
          />
        )}

        <LcwButton title="Sign Out" onPress={logout} variant="navy" />
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  heading: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY },
  code: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.SECONDARY_BLUE,
    marginVertical: 8,
  },
  remarks: {
    marginTop: 12,
    padding: 10,
    backgroundColor: colors.LIGHT_BACKGROUND,
    borderRadius: 8,
    fontSize: 13,
    color: colors.PRIMARY_NAVY,
  },
  info: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 19,
    color: colors.TEXT_BODY,
  },
  checklist: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 20,
    color: colors.TEXT_MUTED,
  },
});

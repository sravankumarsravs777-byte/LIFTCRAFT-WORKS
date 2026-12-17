import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { LanguageCompactStrip } from '../../components/LanguageSelector';
import { VerificationStatus } from '@lcw/shared';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
} from '../../components/LcwUi';
import { mobileApiFetch } from '../../services/api-client';
import { formatTechnicianAccountStatusMessage } from '../../services/auth-flow';
import { useTechnicianAuth } from '../../services/auth-context';

export function VerificationStatusScreen({ navigation }: { navigation: any }) {
  const { t } = useTranslation();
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
        <LanguageCompactStrip />
      </LcwCard>
      <LcwCard>
        <Text style={styles.heading}>{t('auth.verification.heading')}</Text>
        <Text style={styles.code}>
          {statusData?.technicianCode || session?.technicianCode}
        </Text>
        <LcwBadge text={currentStatus} />

        {statusData?.verificationRemarks ? (
          <Text style={styles.remarks}>
            {t('auth.verification.remarksPrefix', {
              remarks: statusData.verificationRemarks,
            })}
          </Text>
        ) : null}

        <Text style={styles.info}>
          {currentStatus === VerificationStatus.VERIFIED
            ? t('auth.verification.verifiedInfo')
            : currentStatus === VerificationStatus.REJECTED || !session?.isActive
              ? formatTechnicianAccountStatusMessage(
                  !session?.isActive && currentStatus === VerificationStatus.VERIFIED
                    ? 'SUSPENDED'
                    : currentStatus,
                )
              : t('auth.verification.pendingInfo')}
        </Text>

        {statusData && (
          <Text style={styles.checklist}>
            {t('auth.verification.profilePhotoStatus', {
              status: statusData.hasProfilePhoto
                ? t('auth.verification.uploaded')
                : t('auth.verification.missing'),
            })}
            {'\n'}
            {t('auth.verification.identityProofStatus', {
              status: statusData.hasIdentityProof
                ? t('auth.verification.uploaded')
                : t('auth.verification.missing'),
            })}
            {'\n'}
            {t('auth.verification.addressProofStatus', {
              status: statusData.hasAddressProof
                ? t('auth.verification.uploaded')
                : t('auth.verification.missing'),
            })}
          </Text>
        )}

        <LcwButton
          title={t('auth.verification.refreshStatus')}
          onPress={loadStatus}
          loading={loading}
          variant="blue"
        />

        {(!statusData?.hasProfilePhoto ||
          currentStatus === VerificationStatus.RESUBMIT_REQUIRED ||
          !statusData?.hasIdentityProof ||
          !statusData?.hasAddressProof) && (
          <LcwButton
            title={t('auth.verification.resubmitKyc')}
            onPress={() => navigation.navigate('ProfileDetails')}
            variant="outline"
          />
        )}

        <LcwButton title={t('common.signOut')} onPress={logout} variant="navy" />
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

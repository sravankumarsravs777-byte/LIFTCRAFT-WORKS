import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import {
  colors,
  LcwBadge,
  LcwButton,
  LcwCard,
  LcwInput,
} from '../../components/LcwUi';
import { mobileApiFetch } from '../../services/api-client';

interface RegistrationRequest {
  _id: string;
  requestCode: string;
  status: string;
  rejectionReason?: string;
  informationRequest?: string;
}

export function RegistrationConfirmationScreen({
  route,
  navigation,
}: {
  route: any;
  navigation: any;
}) {
  const initialRequestId = route.params?.requestId || '';
  const initialMobile = route.params?.mobile || '';
  const [requestId, setRequestId] = useState(initialRequestId);
  const [mobile, setMobile] = useState(initialMobile);
  const [request, setRequest] = useState<RegistrationRequest | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const didInitialCheck = useRef(false);

  const checkStatus = useCallback(async () => {
    if (!requestId.trim() || !mobile.trim()) {
      setError('Enter your request ID and mobile number.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await mobileApiFetch<{ request: RegistrationRequest }>(
        '/auth/technician/registration/status',
        {
          method: 'POST',
          body: JSON.stringify({
            requestId: requestId.trim(),
            mobile: mobile.trim(),
          }),
        },
      );
      setRequest(response.request);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status check failed');
    } finally {
      setLoading(false);
    }
  }, [mobile, requestId]);

  useEffect(() => {
    if (
      !didInitialCheck.current &&
      initialRequestId &&
      initialMobile
    ) {
      didInitialCheck.current = true;
      checkStatus();
    }
  }, [checkStatus, initialMobile, initialRequestId]);

  const statusMessage =
    request?.status === 'PENDING_APPROVAL'
      ? 'Your request is pending CRM approval. Login is not available yet.'
      : request?.status === 'NEEDS_INFORMATION'
        ? 'The CRM team needs additional information. Please contact LCW support.'
        : request?.status === 'APPROVED'
          ? 'Approved. Use the secure password setup invitation sent by the CRM team before logging in.'
          : request?.status === 'REJECTED'
            ? 'Your registration request was rejected.'
            : 'Enter your request details to check the latest status.';

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <LcwCard>
        <Text style={styles.heading}>Registration Status</Text>
        <Text style={styles.sub}>
          Keep your request ID for status tracking.
        </Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <LcwInput
          label="Request ID"
          value={requestId}
          onChangeText={setRequestId}
          autoCapitalize="none"
        />
        <LcwInput
          label="Mobile Number"
          keyboardType="phone-pad"
          value={mobile}
          onChangeText={setMobile}
        />

        {request && (
          <>
            <LcwBadge text={request.status} />
            <Text style={styles.requestCode}>{request.requestCode}</Text>
            <Text style={styles.message}>{statusMessage}</Text>
            {request.rejectionReason && (
              <Text style={styles.detail}>
                Rejection reason: {request.rejectionReason}
              </Text>
            )}
            {request.informationRequest && (
              <Text style={styles.detail}>
                Requested information: {request.informationRequest}
              </Text>
            )}
          </>
        )}

        <LcwButton
          title="Check Registration Status"
          onPress={checkStatus}
          loading={loading}
          variant="blue"
        />
        {request?.status === 'APPROVED' && (
          <LcwButton
            title="Set Up Password"
            onPress={() => navigation.navigate('SetupPassword')}
            variant="outline"
          />
        )}
        <LcwButton
          title="Back to Login"
          onPress={() => navigation.navigate('Login')}
          variant="navy"
        />
      </LcwCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.LIGHT_BACKGROUND, padding: 16 },
  heading: { fontSize: 20, fontWeight: '800', color: colors.PRIMARY_NAVY },
  sub: { fontSize: 13, color: colors.TEXT_MUTED, marginBottom: 14 },
  error: {
    backgroundColor: colors.LIGHT_BACKGROUND,
    color: colors.PRIMARY_NAVY,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
    fontWeight: '600',
  },
  requestCode: {
    marginTop: 10,
    color: colors.SECONDARY_BLUE,
    fontSize: 14,
    fontWeight: '700',
  },
  message: {
    marginTop: 8,
    color: colors.TEXT_BODY,
    fontSize: 13,
    lineHeight: 19,
  },
  detail: {
    marginTop: 10,
    backgroundColor: colors.LIGHT_BACKGROUND,
    color: colors.PRIMARY_NAVY,
    padding: 10,
    borderRadius: 8,
    fontSize: 12,
  },
});

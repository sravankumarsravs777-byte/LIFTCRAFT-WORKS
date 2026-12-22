import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { BusinessDivision } from '@lcw/shared';
import { CachedSessionRecord, offlineDb } from '../database/sqlite';
import { translate } from '../i18n';
import {
  clearAuthTokens,
  getAccessToken,
  mobileApiFetch,
  saveAuthTokens,
  saveLoginPreference,
  subscribeAuthSessionExpired,
} from './api-client';
import { parseLoginIdentifier } from './auth-flow';
import { getPinDeviceSecret } from './device-pin';
import { syncEngine } from '../sync/sync-engine';

interface LoginOptions {
  rememberMe?: boolean;
  devicePin?: boolean;
}

interface TechnicianVerificationDetails {
  technicianCode: string;
  verificationStatus: string;
  isActive: boolean;
  verificationRemarks?: string;
  hasProfilePhoto: boolean;
  hasIdentityProof: boolean;
  hasAddressProof: boolean;
}

interface AuthContextValue {
  session: CachedSessionRecord | null;
  initializing: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (
    identifier: string,
    password: string,
    options?: LoginOptions,
  ) => Promise<void>;
  register: (dto: {
    firstName: string;
    lastName: string;
    mobile: string;
    email?: string;
    password: string;
    specializations: BusinessDivision[];
    consentAccepted: boolean;
  }) => Promise<void>;
  refreshSessionFromServer: () => Promise<TechnicianVerificationDetails | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function TechnicianAuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<CachedSessionRecord | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const loadLocalSession = useCallback(async () => {
    try {
      const [token, cached] = await Promise.all([
        getAccessToken(),
        offlineDb.getSession(),
      ]);
      if (token && cached) {
        setSession(cached);
        await syncEngine.init();
      }
    } finally {
      setInitializing(false);
    }
  }, []);

  useEffect(() => {
    loadLocalSession();
    const unsubSync = syncEngine.subscribe(() => {
      offlineDb.getSession().then((s) => {
        if (s) setSession(s);
      });
    });
    const unsubExpired = subscribeAuthSessionExpired(() => {
      offlineDb.clearAll().catch(() => {});
      setSession(null);
      setSessionNotice(translate('auth.sessionExpired'));
    });
    return () => {
      unsubSync();
      unsubExpired();
    };
  }, [loadLocalSession]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const login = useCallback(
    async (identifier: string, password: string, options?: LoginOptions) => {
      const parsed = parseLoginIdentifier(identifier);
      if (!parsed.valid) {
        throw new Error(parsed.message);
      }
      if (!password) {
        throw new Error(translate('auth.enterPassword'));
      }

      const rememberMe = options?.rememberMe ?? true;
      const pinDeviceSecret = options?.devicePin ? await getPinDeviceSecret(parsed.normalized) : undefined;
      const res = await mobileApiFetch<{
        accessToken: string;
        refreshToken: string;
        technician: {
          id: string;
          technicianCode: string;
          firstName: string;
          lastName: string;
          mobile: string;
          email?: string;
          verificationStatus: string;
          isActive: boolean;
          preferredLanguage?: string;
          specializations?: string[];
        };
      }>('/auth/technician/login', {
        method: 'POST',
        body: JSON.stringify({
          mobile: parsed.normalized,
          ...(options?.devicePin ? { pin: password } : { password }),
          ...(pinDeviceSecret ? { pinDeviceSecret } : {}),
          deviceId: 'android-app',
        }),
      });

      if (!res?.accessToken || !res?.refreshToken || !res?.technician?.id) {
        throw new Error(translate('auth.unexpectedResponse'));
      }

      await saveAuthTokens(res.accessToken, res.refreshToken, rememberMe);
      await saveLoginPreference(rememberMe, parsed.normalized);

      // Verify JWT role & permissions via /auth/me without granting client privileges.
      let profilePreferredLanguage = res.technician.preferredLanguage;
      try {
        const profile = await mobileApiFetch<{
          userType?: string;
          role?: string;
          preferredLanguage?: string;
        }>('/auth/me');
        if (profile?.preferredLanguage) {
          profilePreferredLanguage = profile.preferredLanguage;
        }
        if (profile?.userType && profile.userType !== 'TECHNICIAN') {
          await clearAuthTokens();
          throw new Error(translate('auth.technicianOnlyError'));
        }
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 401 || statusCode === 403) {
          await clearAuthTokens();
          throw err;
        }
        if (
          err instanceof Error &&
          err.message === translate('auth.technicianOnlyError')
        ) {
          throw err;
        }
      }

      const nextSession: CachedSessionRecord = {
        userId: res.technician.id,
        technicianId: res.technician.id,
        technicianCode: res.technician.technicianCode,
        firstName: res.technician.firstName,
        lastName: res.technician.lastName,
        mobile: res.technician.mobile,
        email: res.technician.email,
        verificationStatus: res.technician.verificationStatus,
        isActive: res.technician.isActive,
        preferredLanguage: profilePreferredLanguage,
        specializations: res.technician.specializations || [],
      };
      await offlineDb.saveSession(nextSession);
      setSessionNotice(null);
      setSession(nextSession);
      await syncEngine.init();
    },
    [],
  );

  const register = useCallback(
    async (dto: {
      firstName: string;
      lastName: string;
      mobile: string;
      email?: string;
      password: string;
      specializations: BusinessDivision[];
      consentAccepted: boolean;
    }) => {
      const res = await mobileApiFetch<{
        accessToken: string;
        refreshToken: string;
        technician: {
          id: string;
          technicianCode: string;
          firstName: string;
          lastName: string;
          mobile: string;
          email?: string;
          verificationStatus: string;
          isActive: boolean;
        };
      }>('/auth/technician/register', {
        method: 'POST',
        body: JSON.stringify(dto),
      });

      await saveAuthTokens(res.accessToken, res.refreshToken);
      const nextSession: CachedSessionRecord = {
        userId: res.technician.id,
        technicianId: res.technician.id,
        technicianCode: res.technician.technicianCode,
        firstName: res.technician.firstName,
        lastName: res.technician.lastName,
        mobile: res.technician.mobile,
        email: res.technician.email,
        verificationStatus: res.technician.verificationStatus,
        isActive: res.technician.isActive,
      };
      await offlineDb.saveSession(nextSession);
      setSession(nextSession);
      await syncEngine.init();
    },
    [],
  );

  const refreshSessionFromServer = useCallback(async () => {
    const current = await offlineDb.getSession();
    if (!current) return null;
    const status = await mobileApiFetch<TechnicianVerificationDetails>('/verification/my-status');
    const updated: CachedSessionRecord = {
      ...current,
      verificationStatus: status.verificationStatus,
      isActive: status.isActive,
    };
    await offlineDb.saveSession(updated);
    setSession(updated);
    return status;
  }, []);

  const logout = useCallback(async () => {
    try {
      await mobileApiFetch('/auth/logout', { method: 'POST', body: '{}' });
    } catch {
      // Allow logout cleanly even offline
    }
    await clearAuthTokens();
    await offlineDb.clearAll();
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        initializing,
        sessionNotice,
        clearSessionNotice,
        login,
        register,
        refreshSessionFromServer,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useTechnicianAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useTechnicianAuth must be inside provider');
  return ctx;
}


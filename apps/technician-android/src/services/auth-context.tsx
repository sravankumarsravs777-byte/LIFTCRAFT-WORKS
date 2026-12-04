import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { BusinessDivision } from '@lcw/shared';
import { CachedSessionRecord, offlineDb } from '../database/sqlite';
import {
  clearAuthTokens,
  getAccessToken,
  mobileApiFetch,
  saveAuthTokens,
} from './api-client';
import { syncEngine } from '../sync/sync-engine';

interface AuthContextValue {
  session: CachedSessionRecord | null;
  initializing: boolean;
  login: (mobile: string, password: string) => Promise<void>;
  register: (dto: {
    firstName: string;
    lastName: string;
    mobile: string;
    email?: string;
    password: string;
    specializations: BusinessDivision[];
    consentAccepted: boolean;
  }) => Promise<void>;
  refreshSessionFromServer: () => Promise<void>;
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
    const unsub = syncEngine.subscribe(() => {
      offlineDb.getSession().then((s) => {
        if (s) setSession(s);
      });
    });
    return () => {
      unsub();
    };
  }, [loadLocalSession]);

  const login = useCallback(async (mobile: string, password: string) => {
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
    }>('/auth/technician/login', {
      method: 'POST',
      body: JSON.stringify({ mobile, password, deviceId: 'android-app' }),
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
    await syncEngine.syncNow().catch(() => {});
  }, []);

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
    if (!current) return;
    const status = await mobileApiFetch<{
      verificationStatus: string;
      isActive: boolean;
    }>('/verification/my-status');
    const updated: CachedSessionRecord = {
      ...current,
      verificationStatus: status.verificationStatus,
      isActive: status.isActive,
    };
    await offlineDb.saveSession(updated);
    setSession(updated);
    if (updated.verificationStatus === 'VERIFIED' && updated.isActive) {
      await syncEngine.syncNow().catch(() => {});
    }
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

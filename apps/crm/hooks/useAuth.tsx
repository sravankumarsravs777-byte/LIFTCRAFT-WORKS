'use client';

import { useRouter } from 'next/navigation';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { UserRole } from '@lcw/shared';
import {
  apiFetch,
  clearStoredSession,
  CrmUserProfile,
  fetchApi,
  getStoredTokens,
  saveStoredSession,
} from '../modules/api-client';

interface AuthContextValue {
  user: CrmUserProfile | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<CrmUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { accessToken, user: cachedUser } = getStoredTokens();
    if (!accessToken || !cachedUser) {
      setLoading(false);
      return;
    }
    setUser(cachedUser);
    apiFetch<{
      userId: string;
      fullName: string;
      mobile: string;
      role: string;
      permissions: string[];
    }>('/auth/me')
      .then((me) => {
        const synced: CrmUserProfile = {
          ...cachedUser,
          id: me.userId,
          fullName: me.fullName,
          mobile: me.mobile,
          role: me.role,
          permissions: me.permissions,
        };
        setUser(synced);
        const { accessToken: at, refreshToken: rt } = getStoredTokens();
        if (at && rt) saveStoredSession(at, rt, synced);
      })
      .catch(() => {
        clearStoredSession();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const res = await fetchApi('/auth/crm/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const json = await res.json().catch(() => null);
      if (res.status >= 500) {
        throw new Error(
          'The LCW authentication service is temporarily unavailable. Please try again later.',
        );
      }
      if (!res.ok || !json?.success) {
        const responseMessage = json?.message;
        const msg = Array.isArray(responseMessage)
          ? responseMessage.join(', ')
          : responseMessage ||
            'Unable to sign in. Check your details and try again.';
        throw new Error(msg);
      }

      const { accessToken, refreshToken, user: loggedUser } = json.data;
      saveStoredSession(accessToken, refreshToken, loggedUser);
      setUser(loggedUser);
      router.replace('/');
    },
    [router],
  );

  const logout = useCallback(async () => {
    const { refreshToken } = getStoredTokens();
    try {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Ignore logout network error when clearing client session
    }
    clearStoredSession();
    setUser(null);
    router.replace('/login');
  }, [router]);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      if (
        user.role === UserRole.SUPER_ADMIN ||
        user.permissions.includes('*')
      ) {
        return true;
      }
      return user.permissions.includes(permission);
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{ user, loading, login, logout, hasPermission }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

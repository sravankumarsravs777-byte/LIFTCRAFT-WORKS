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
  ApiError,
  apiFetch,
  AUTH_EXPIRED_EVENT,
  clearStoredSession,
  CrmUserProfile,
  fetchApi,
  getStoredTokens,
  saveStoredSession,
} from '../modules/api-client';

export interface LoginResult {
  mfaRequired?: boolean;
  mfaChallengeToken?: string;
}

export function resolvePostLoginRoute(user: CrmUserProfile): string {
  const perms = user.permissions || [];
  if (
    user.role === UserRole.SUPER_ADMIN ||
    perms.includes('*') ||
    perms.includes('dashboard.read')
  ) {
    return '/';
  }
  if (perms.includes('cms.read')) return '/cms';
  if (perms.includes('blog.read')) return '/blog-cms';
  if (perms.includes('finance.read')) return '/finance';
  if (perms.includes('jobs.read')) return '/jobs';
  if (perms.includes('enquiries.read')) return '/enquiries';
  if (perms.includes('projects.read')) return '/projects';
  return '/';
}

interface AuthContextValue {
  user: CrmUserProfile | null;
  loading: boolean;
  login: (
    identifier: string,
    password: string,
    rememberMe?: boolean,
  ) => Promise<LoginResult>;
  verifyMfa: (
    mfaChallengeToken: string,
    code: string,
    rememberMe?: boolean,
  ) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<CrmUserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    function handleAuthExpired() {
      setUser(null);
      router.replace('/login');
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
  }, [router]);

  useEffect(() => {
    const { accessToken, user: cachedUser } = getStoredTokens();
    if (!accessToken || !cachedUser) {
      setLoading(false);
      return;
    }

    apiFetch<{
      userId: string;
      fullName: string;
      mobile: string;
      email?: string;
      role: string;
      department?: string;
      permissions: string[];
    }>('/auth/me')
      .then((me) => {
        const synced: CrmUserProfile = {
          ...cachedUser,
          id: me.userId,
          fullName: me.fullName,
          mobile: me.mobile,
          email: me.email ?? cachedUser.email,
          role: me.role,
          department: me.department ?? cachedUser.department,
          permissions: me.permissions,
        };
        setUser(synced);
        const { accessToken: at, refreshToken: rt } = getStoredTokens();
        if (at && rt) saveStoredSession(at, rt, synced);
      })
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearStoredSession();
          setUser(null);
        } else {
          // Keep cached user on transient API startup timeout rather than wiping valid session
          setUser(cachedUser);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(
    async (
      identifier: string,
      password: string,
      rememberMe = true,
    ): Promise<LoginResult> => {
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

      if (json.data?.mfaRequired && json.data?.mfaChallengeToken) {
        return {
          mfaRequired: true,
          mfaChallengeToken: json.data.mfaChallengeToken as string,
        };
      }

      const { accessToken, refreshToken, user: loggedUser } = json.data;
      saveStoredSession(accessToken, refreshToken, loggedUser, rememberMe);
      setUser(loggedUser);
      router.replace(resolvePostLoginRoute(loggedUser));
      return {};
    },
    [router],
  );

  const verifyMfa = useCallback(
    async (mfaChallengeToken: string, code: string, rememberMe = true) => {
      const res = await fetchApi('/auth/crm/mfa-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mfaChallengeToken, code }),
      });
      const json = await res.json().catch(() => null);
      if (res.status >= 500) {
        throw new Error(
          'The LCW authentication service is temporarily unavailable. Please try again later.',
        );
      }
      if (!res.ok || !json?.success) {
        const msg = Array.isArray(json?.message)
          ? json.message.join(', ')
          : json?.message || 'Invalid MFA verification code.';
        throw new Error(msg);
      }

      const { accessToken, refreshToken, user: loggedUser } = json.data;
      saveStoredSession(accessToken, refreshToken, loggedUser, rememberMe);
      setUser(loggedUser);
      router.replace(resolvePostLoginRoute(loggedUser));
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
      value={{ user, loading, login, verifyMfa, logout, hasPermission }}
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

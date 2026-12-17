import { secureStorage } from './secure-storage';

const ACCESS_TOKEN_KEY = 'lcw_tech_access_token';
const REFRESH_TOKEN_KEY = 'lcw_tech_refresh_token';
const API_URL_KEY = 'lcw_tech_api_url';
const REMEMBER_ME_KEY = 'lcw_tech_remember_me';
const SAVED_IDENTIFIER_KEY = 'lcw_tech_saved_identifier';

export const PRODUCTION_API_URL = 'https://api.liftcraftworks.in/api/v1';
export const STAGING_API_URL =
  'https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1';

// Debug APKs must use the shared staging backend by default.
// Production release builds use the production API; the endpoint can be
// explicitly overridden in app settings for controlled testing.
const DEFAULT_API_BASE = __DEV__ ? STAGING_API_URL : PRODUCTION_API_URL;

let volatileTokens: { accessToken: string; refreshToken: string } | null = null;
let shouldPersistTokens = true;
const sessionExpiredListeners = new Set<() => void>();

export function subscribeAuthSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifyAuthSessionExpired(): void {
  for (const listener of sessionExpiredListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export async function getMobileApiBaseUrl(): Promise<string> {
  const custom = await secureStorage.getItem(API_URL_KEY);
  return custom || DEFAULT_API_BASE;
}

export async function setMobileApiBaseUrl(url: string): Promise<void> {
  await secureStorage.setItem(API_URL_KEY, url.replace(/\/+$/, ''));
}

export async function getSavedLoginPreference(): Promise<{
  rememberMe: boolean;
  identifier: string;
}> {
  const [rawRemember, savedIdentifier] = await Promise.all([
    secureStorage.getItem(REMEMBER_ME_KEY),
    secureStorage.getItem(SAVED_IDENTIFIER_KEY),
  ]);
  const rememberMe = rawRemember !== 'false';
  return {
    rememberMe,
    identifier: rememberMe ? savedIdentifier || '' : '',
  };
}

export async function saveLoginPreference(
  rememberMe: boolean,
  identifier?: string,
): Promise<void> {
  await secureStorage.setItem(REMEMBER_ME_KEY, rememberMe ? 'true' : 'false');
  if (rememberMe && identifier && identifier.trim()) {
    await secureStorage.setItem(SAVED_IDENTIFIER_KEY, identifier.trim());
  } else if (!rememberMe) {
    await secureStorage.removeItem(SAVED_IDENTIFIER_KEY);
  }
}

export async function saveAuthTokens(
  accessToken: string,
  refreshToken: string,
  persist = shouldPersistTokens,
): Promise<void> {
  shouldPersistTokens = persist;
  if (!persist) {
    volatileTokens = { accessToken, refreshToken };
    await Promise.all([
      secureStorage.removeItem(ACCESS_TOKEN_KEY),
      secureStorage.removeItem(REFRESH_TOKEN_KEY),
    ]);
    return;
  }

  volatileTokens = null;
  await Promise.all([
    secureStorage.setItem(ACCESS_TOKEN_KEY, accessToken),
    secureStorage.setItem(REFRESH_TOKEN_KEY, refreshToken),
  ]);
}

export async function clearAuthTokens(): Promise<void> {
  volatileTokens = null;
  await Promise.all([
    secureStorage.removeItem(ACCESS_TOKEN_KEY),
    secureStorage.removeItem(REFRESH_TOKEN_KEY),
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  if (volatileTokens?.accessToken) {
    return volatileTokens.accessToken;
  }
  return secureStorage.getItem(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  if (volatileTokens?.refreshToken) {
    return volatileTokens.refreshToken;
  }
  return secureStorage.getItem(REFRESH_TOKEN_KEY);
}

async function tryRefresh(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;

  try {
    const base = await getMobileApiBaseUrl();
    const res = await fetch(`${base}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const json = await res.json();
    if (!res.ok || !json.success || !json.data?.accessToken || !json.data?.refreshToken) {
      return null;
    }
    await saveAuthTokens(
      json.data.accessToken,
      json.data.refreshToken,
      shouldPersistTokens,
    );
    return json.data.accessToken as string;
  } catch {
    return null;
  }
}

export async function mobileApiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const base = await getMobileApiBaseUrl();
  const token = await getAccessToken();
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, { ...options, headers });
  } catch (err) {
    const networkErr = new Error(
      'Unable to reach the LCW server. Check internet connectivity and API endpoint settings.',
    ) as Error & { isNetworkError?: boolean; cause?: unknown };
    networkErr.isNetworkError = true;
    networkErr.cause = err;
    throw networkErr;
  }

  if (res.status === 401 && token && !path.startsWith('/auth/technician/login')) {
    const nextToken = await tryRefresh();
    if (nextToken) {
      headers.Authorization = `Bearer ${nextToken}`;
      try {
        res = await fetch(`${base}${path}`, { ...options, headers });
      } catch (err) {
        const networkErr = new Error(
          'Unable to reach the LCW server after refreshing session.',
        ) as Error & { isNetworkError?: boolean; cause?: unknown };
        networkErr.isNetworkError = true;
        networkErr.cause = err;
        throw networkErr;
      }
    } else {
      await clearAuthTokens();
      notifyAuthSessionExpired();
    }
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const msg = Array.isArray(json.message)
      ? json.message.join(', ')
      : json.message || `API Error (${res.status})`;
    const err = new Error(msg) as Error & { statusCode?: number };
    err.statusCode = res.status;
    throw err;
  }
  return json.data as T;
}

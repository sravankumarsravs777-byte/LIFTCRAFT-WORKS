import { secureStorage } from './secure-storage';

const ACCESS_TOKEN_KEY = 'lcw_tech_access_token';
const REFRESH_TOKEN_KEY = 'lcw_tech_refresh_token';
const API_URL_KEY = 'lcw_tech_api_url';

// Debug builds target the Android emulator host loopback; release builds default
// to the HTTPS production API and can still be overridden in Profile settings.
const DEFAULT_API_BASE = __DEV__
  ? 'http://10.0.2.2:4000/api/v1'
  : 'https://api.liftcraftworks.com/api/v1';

export async function getMobileApiBaseUrl(): Promise<string> {
  const custom = await secureStorage.getItem(API_URL_KEY);
  return custom || DEFAULT_API_BASE;
}

export async function setMobileApiBaseUrl(url: string): Promise<void> {
  await secureStorage.setItem(API_URL_KEY, url.replace(/\/+$/, ''));
}

export async function saveAuthTokens(
  accessToken: string,
  refreshToken: string,
): Promise<void> {
  await Promise.all([
    secureStorage.setItem(ACCESS_TOKEN_KEY, accessToken),
    secureStorage.setItem(REFRESH_TOKEN_KEY, refreshToken),
  ]);
}

export async function clearAuthTokens(): Promise<void> {
  await Promise.all([
    secureStorage.removeItem(ACCESS_TOKEN_KEY),
    secureStorage.removeItem(REFRESH_TOKEN_KEY),
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  return secureStorage.getItem(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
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
    if (!res.ok || !json.success) {
      return null;
    }
    await saveAuthTokens(json.data.accessToken, json.data.refreshToken);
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

  let res = await fetch(`${base}${path}`, { ...options, headers });

  if (res.status === 401 && token) {
    const nextToken = await tryRefresh();
    if (nextToken) {
      headers.Authorization = `Bearer ${nextToken}`;
      res = await fetch(`${base}${path}`, { ...options, headers });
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

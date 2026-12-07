const DEFAULT_API_BASE =
  process.env.NODE_ENV === 'production'
    ? 'https://lcwapi-production.up.railway.app/api/v1'
    : 'http://localhost:4000/api/v1';
const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || DEFAULT_API_BASE
).replace(/\/+$/, '');

const ACCESS_KEY = 'lcw_crm_access_token';
const REFRESH_KEY = 'lcw_crm_refresh_token';
const USER_KEY = 'lcw_crm_user';

export interface CrmUserProfile {
  id: string;
  fullName: string;
  mobile: string;
  email?: string;
  avatarUrl?: string;
  role: string;
  department: string;
  permissions: string[];
}

export function getApiBaseUrl(): string {
  return API_BASE;
}

export async function fetchApi(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  try {
    return await fetch(`${API_BASE}${path}`, options);
  } catch {
    throw new Error(
      'Unable to reach the LCW API. Check API availability, CORS, or network access, then try again.',
    );
  }
}

export function getStoredTokens(): {
  accessToken: string | null;
  refreshToken: string | null;
  user: CrmUserProfile | null;
} {
  if (typeof window === 'undefined') {
    return { accessToken: null, refreshToken: null, user: null };
  }
  const accessToken = localStorage.getItem(ACCESS_KEY);
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  const rawUser = localStorage.getItem(USER_KEY);
  let user: CrmUserProfile | null = null;
  if (rawUser) {
    try {
      user = JSON.parse(rawUser) as CrmUserProfile;
    } catch {
      user = null;
    }
  }
  return { accessToken, refreshToken, user };
}

export function saveStoredSession(
  accessToken: string,
  refreshToken: string,
  user: CrmUserProfile,
): void {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredSession(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

async function tryRefreshTokens(): Promise<string | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;

  try {
    const res = await fetchApi('/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      clearStoredSession();
      return null;
    }
    localStorage.setItem(ACCESS_KEY, json.data.accessToken);
    localStorage.setItem(REFRESH_KEY, json.data.refreshToken);
    return json.data.accessToken as string;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const { accessToken } = getStoredTokens();
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers = new Headers(options.headers || {});
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let res = await fetchApi(path, { ...options, headers });

  if (res.status === 401) {
    const nextToken = await tryRefreshTokens();
    if (nextToken) {
      headers.set('Authorization', `Bearer ${nextToken}`);
      res = await fetchApi(path, { ...options, headers });
    }
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const message =
      (Array.isArray(json.message)
        ? json.message.join(', ')
        : json.message) ||
      (res.status >= 500
        ? 'The LCW API is temporarily unavailable. Please try again later.'
        : `Request failed (${res.status})`);
    throw new Error(message);
  }
  return json.data as T;
}

export async function downloadApiFile(
  path: string,
  filename: string,
): Promise<void> {
  const { accessToken } = getStoredTokens();
  const headers = new Headers();
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let res = await fetchApi(path, { headers });
  if (res.status === 401) {
    const nextToken = await tryRefreshTokens();
    if (nextToken) {
      headers.set('Authorization', `Bearer ${nextToken}`);
      res = await fetchApi(path, { headers });
    }
  }
  if (!res.ok) {
    throw new Error(`Failed to download file (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

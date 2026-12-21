import {
  buildPaginationQueryString,
  DepartmentWorkspace,
  normalizePaginatedPayload,
  type PaginatedResponseData,
  type PaginationQueryParams,
} from '@lcw/shared';

const API_BASE = (() => {
  if (process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL.trim().replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    return 'https://api.liftcraftworks.in/api/v1';
  }
  return 'http://localhost:4000/api/v1';
})();

const ACCESS_KEY = 'lcw_crm_access_token';
const REFRESH_KEY = 'lcw_crm_refresh_token';
const USER_KEY = 'lcw_crm_user';

export const AUTH_EXPIRED_EVENT = 'lcw:auth-expired';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export interface CrmUserProfile {
  id: string;
  fullName: string;
  mobile: string;
  email?: string;
  avatarUrl?: string;
  role: string;
  department: string;
  allowedDepartments?: string[];
  workspaces?: DepartmentWorkspace[];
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

const REMEMBER_IDENTIFIER_KEY = 'lcw_crm_remembered_identifier';
const SESSION_PERSIST_KEY = 'lcw_crm_remember_me';

export function getRememberedIdentifier(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(REMEMBER_IDENTIFIER_KEY) || '';
}

export function setRememberedIdentifier(identifier: string, rememberMe: boolean): void {
  if (typeof window === 'undefined') return;
  if (rememberMe && identifier.trim()) {
    localStorage.setItem(REMEMBER_IDENTIFIER_KEY, identifier.trim());
  } else {
    localStorage.removeItem(REMEMBER_IDENTIFIER_KEY);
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
  const accessToken =
    localStorage.getItem(ACCESS_KEY) || sessionStorage.getItem(ACCESS_KEY);
  const refreshToken =
    localStorage.getItem(REFRESH_KEY) || sessionStorage.getItem(REFRESH_KEY);
  const rawUser =
    localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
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
  rememberMe?: boolean,
): void {
  const persist =
    rememberMe !== undefined
      ? rememberMe
      : localStorage.getItem(ACCESS_KEY) !== null ||
        localStorage.getItem(SESSION_PERSIST_KEY) !== 'false';

  clearStoredSession(false);
  const target = persist ? localStorage : sessionStorage;
  localStorage.setItem(SESSION_PERSIST_KEY, persist ? 'true' : 'false');
  target.setItem(ACCESS_KEY, accessToken);
  target.setItem(REFRESH_KEY, refreshToken);
  target.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredSession(notify = false): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(USER_KEY);
  if (notify) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
}

let refreshInFlight: Promise<string | null> | null = null;

async function performSingleflightRefresh(failedToken?: string | null): Promise<string | null> {
  // If another concurrent request already rotated to a fresher access token, reuse it immediately
  const current = getStoredTokens();
  if (failedToken && current.accessToken && current.accessToken !== failedToken) {
    return current.accessToken;
  }

  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    const { refreshToken } = getStoredTokens();
    if (!refreshToken) {
      clearStoredSession(true);
      return null;
    }

    try {
      const res = await fetchApi('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.data?.accessToken) {
        if (res.status === 401 || res.status === 403) {
          // Only clear session if nobody else updated refreshToken in the meantime
          const currentRt =
            localStorage.getItem(REFRESH_KEY) ||
            sessionStorage.getItem(REFRESH_KEY);
          if (currentRt === refreshToken) {
            clearStoredSession(true);
          }
        }
        return null;
      }
      const target =
        localStorage.getItem(REFRESH_KEY) !== null
          ? localStorage
          : sessionStorage;
      target.setItem(ACCESS_KEY, json.data.accessToken);
      target.setItem(REFRESH_KEY, json.data.refreshToken);
      return json.data.accessToken as string;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function authorizedFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const { accessToken } = getStoredTokens();
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers = new Headers(options.headers || {});
  if (!isFormData && !headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let res = await fetchApi(path, { ...options, headers });
  if (res.status === 401) {
    const nextToken = await performSingleflightRefresh(accessToken);
    if (nextToken) {
      const retryHeaders = new Headers(options.headers || {});
      if (!isFormData && !retryHeaders.has('Content-Type') && options.body !== undefined) {
        retryHeaders.set('Content-Type', 'application/json');
      }
      retryHeaders.set('Authorization', `Bearer ${nextToken}`);
      res = await fetchApi(path, { ...options, headers: retryHeaders });
    }
  }
  return res;
}

const inflightGetRequests = new Map<string, Promise<unknown>>();

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const useSingleFlight = method === 'GET' && !options.signal;
  if (useSingleFlight) {
    const existing = inflightGetRequests.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const exec = (async () => {
    const res = await authorizedFetch(path, options);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
      const message =
        (Array.isArray(json.message)
          ? json.message.join(', ')
          : json.message) ||
        (res.status >= 500
          ? 'The LCW API is temporarily unavailable. Please try again later.'
          : `Request failed (${res.status})`);
      throw new ApiError(message, res.status);
    }
    return json.data as T;
  })();

  if (!useSingleFlight) {
    return exec;
  }

  inflightGetRequests.set(path, exec);
  try {
    return await exec;
  } finally {
    inflightGetRequests.delete(path);
  }
}

export async function fetchPaginated<T>(
  basePath: string,
  params: PaginationQueryParams = {},
): Promise<PaginatedResponseData<T>> {
  const qs = buildPaginationQueryString(params);
  const sep = basePath.includes('?') ? '&' : '?';
  const url = qs ? `${basePath}${sep}${qs}` : basePath;
  const raw = await apiFetch<unknown>(url);
  return normalizePaginatedPayload<T>(raw, params.page || 1, params.limit || 10);
}

export function formatPdfErrorResponse(status: number, rawBody: string): string {
  let detail = '';
  if (rawBody) {
    try {
      const parsed = JSON.parse(rawBody) as {
        message?: string | string[];
        error?: string;
      };
      if (Array.isArray(parsed.message) && parsed.message.length > 0) {
        detail = parsed.message.join(', ');
      } else if (typeof parsed.message === 'string' && parsed.message.trim()) {
        detail = parsed.message.trim();
      } else if (typeof parsed.error === 'string' && parsed.error.trim()) {
        detail = parsed.error.trim();
      }
    } catch {
      if (rawBody.trim().length > 0 && rawBody.trim().length <= 200) {
        detail = rawBody.trim();
      }
    }
  }

  if (status === 400) {
    return detail
      ? `${detail} (400)`
      : 'Invalid or incomplete PDF request data. Please review required fields (400).';
  }
  if (status === 401) {
    return 'Session expired or unauthorized. Please sign in again to view this PDF (401).';
  }
  if (status === 403) {
    return 'Access denied: you do not have permission to view this PDF (403).';
  }
  if (status === 404) {
    return detail
      ? `${detail} (404)`
      : 'The requested document or quotation was not found (404).';
  }
  if (status >= 500) {
    return detail
      ? `Server error while generating PDF: ${detail} (${status})`
      : `Server error while generating PDF. Please retry (${status}).`;
  }
  return detail ? `${detail} (${status})` : `Unable to render PDF preview (${status})`;
}

export async function downloadApiFile(
  path: string,
  filename: string,
): Promise<void> {
  const res = await authorizedFetch(path);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ApiError(
      formatPdfErrorResponse(res.status, text) || `Failed to download file (${res.status})`,
      res.status,
    );
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new ApiError('Downloaded file is empty.', 500);
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

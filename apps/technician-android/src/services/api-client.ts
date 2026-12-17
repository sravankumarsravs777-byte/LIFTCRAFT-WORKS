import NetInfo from '@react-native-community/netinfo';
import { NativeModules } from 'react-native';
import { secureStorage } from './secure-storage';

const ACCESS_TOKEN_KEY = 'lcw_tech_access_token';
const REFRESH_TOKEN_KEY = 'lcw_tech_refresh_token';
const API_URL_KEY = 'lcw_tech_api_url';
const REMEMBER_ME_KEY = 'lcw_tech_remember_me';
const SAVED_IDENTIFIER_KEY = 'lcw_tech_saved_identifier';

export const PRODUCTION_API_URL = 'https://api.liftcraftworks.in/api/v1';
export const STAGING_API_URL =
  'https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1';
export const DEV_LOOPBACK_API_URL = 'http://10.0.2.2:4000/api/v1';

export type MobileAppEnvironment = 'development' | 'staging' | 'production';

export interface NativeAppConfig {
  environment?: string;
  apiBaseUrl?: string;
  allowEndpointOverride?: boolean;
  getConstants?: () => Partial<NativeAppConfig>;
}

export interface ResolvedAppBuildConfig {
  environment: MobileAppEnvironment;
  defaultApiBaseUrl: string;
  allowEndpointOverride: boolean;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const HEALTH_TIMEOUT_MS = 8_000;

export const API_ERROR_MESSAGES = {
  noInternet: 'Unable to connect. Check your internet connection.',
  serverUnavailable: 'LCW server is temporarily unavailable. Please try again.',
  rateLimited: 'Server request limit reached. Try again later (429).',
  invalidConfig: 'App configuration error. Contact LCW support.',
  authFailed: 'Invalid credentials. Please try again.',
  pendingApproval: 'Your account is awaiting administrator approval.',
  suspendedAccount: 'Your account is currently suspended. Contact LCW support.',
} as const;

export type ApiErrorKind =
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'SERVER_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'INVALID_CONFIG'
  | 'AUTH_FAILED'
  | 'PENDING_APPROVAL'
  | 'HTTP_ERROR';

export type MobileApiError = Error & {
  statusCode?: number;
  isNetworkError?: boolean;
  errorKind?: ApiErrorKind;
  cause?: unknown;
};

export interface ConnectivityDiagnosticResult {
  ok: boolean;
  kind: 'CONNECTED' | 'OFFLINE' | 'TIMEOUT' | 'SERVER_UNAVAILABLE' | 'RATE_LIMITED' | 'INVALID_CONFIG';
  url: string;
  message: string;
  statusCode?: number;
  latencyMs?: number;
}

function isDevRuntime(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__;
}

function readNativeAppConfig(): Partial<NativeAppConfig> | undefined {
  const mod = NativeModules?.LcwAppConfig as NativeAppConfig | undefined;
  if (!mod) return undefined;
  if (typeof mod.getConstants === 'function') {
    return mod.getConstants();
  }
  return mod;
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '10.0.2.2';
}

function isProductionApiHost(hostname: string): boolean {
  return hostname.toLowerCase() === 'api.liftcraftworks.in';
}

/**
 * Resolves the active build environment (`development`, `staging`, or `production`)
 * from native Android BuildConfig (`LcwAppConfig`) and runtime flags.
 */
export function resolveAppBuildConfig(
  nativeOverride?: Partial<NativeAppConfig> | null,
  devRuntime = isDevRuntime(),
): ResolvedAppBuildConfig {
  const nativeConfig =
    nativeOverride === undefined ? readNativeAppConfig() : nativeOverride;
  const nativeEnv = (nativeConfig?.environment || '').trim().toLowerCase();

  if (nativeEnv === 'staging') {
    const candidate = nativeConfig?.apiBaseUrl?.trim() || STAGING_API_URL;
    const checked = validateApiBaseUrl(candidate, {
      environment: 'staging',
      allowInsecureDev: false,
    });
    return {
      environment: 'staging',
      defaultApiBaseUrl: checked.valid ? checked.url : STAGING_API_URL,
      allowEndpointOverride:
        devRuntime || Boolean(nativeConfig?.allowEndpointOverride ?? true),
    };
  }

  if (!devRuntime) {
    return {
      environment: 'production',
      defaultApiBaseUrl: PRODUCTION_API_URL,
      allowEndpointOverride: false,
    };
  }

  return {
    environment: 'development',
    defaultApiBaseUrl: DEV_LOOPBACK_API_URL,
    allowEndpointOverride: true,
  };
}

export function getAppEnvironment(): MobileAppEnvironment {
  return resolveAppBuildConfig().environment;
}

export function getDefaultMobileApiBaseUrl(): string {
  return resolveAppBuildConfig().defaultApiBaseUrl;
}

export function canEditApiEndpoint(): boolean {
  return resolveAppBuildConfig().allowEndpointOverride;
}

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

export function validateApiBaseUrl(
  rawUrl: string,
  options?:
    | boolean
    | { environment?: MobileAppEnvironment; allowInsecureDev?: boolean },
): { valid: true; url: string } | { valid: false; message: string } {
  const resolvedDefaults =
    typeof options === 'object' ? undefined : resolveAppBuildConfig();
  const environment: MobileAppEnvironment =
    typeof options === 'boolean'
      ? options
        ? 'development'
        : 'production'
      : options?.environment ?? resolvedDefaults?.environment ?? 'production';
  const allowInsecureDev =
    typeof options === 'boolean'
      ? options
      : options?.allowInsecureDev ?? environment === 'development';

  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, message: API_ERROR_MESSAGES.invalidConfig };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, message: API_ERROR_MESSAGES.invalidConfig };
  }

  const loopback = isLoopbackHost(parsed.hostname);

  if (parsed.protocol !== 'https:' && !(allowInsecureDev && parsed.protocol === 'http:')) {
    return { valid: false, message: API_ERROR_MESSAGES.invalidConfig };
  }
  if (!allowInsecureDev && loopback) {
    return { valid: false, message: API_ERROR_MESSAGES.invalidConfig };
  }
  if (environment === 'staging' && (loopback || isProductionApiHost(parsed.hostname))) {
    return { valid: false, message: API_ERROR_MESSAGES.invalidConfig };
  }
  if (!parsed.pathname.includes('/api/v1')) {
    return { valid: false, message: API_ERROR_MESSAGES.invalidConfig };
  }

  return { valid: true, url: trimmed };
}

export async function getMobileApiBaseUrl(): Promise<string> {
  const cfg = resolveAppBuildConfig();
  // Never let stale custom overrides hijack production releases or force
  // staging builds onto localhost/production.
  if (!cfg.allowEndpointOverride) {
    return PRODUCTION_API_URL;
  }
  const custom = await secureStorage.getItem(API_URL_KEY);
  if (custom) {
    const validated = validateApiBaseUrl(custom, {
      environment: cfg.environment,
      allowInsecureDev: cfg.environment === 'development',
    });
    if (validated.valid) {
      return validated.url;
    }
  }
  return cfg.defaultApiBaseUrl;
}

export async function setMobileApiBaseUrl(url: string): Promise<void> {
  const cfg = resolveAppBuildConfig();
  if (!cfg.allowEndpointOverride) {
    throw createApiError(API_ERROR_MESSAGES.invalidConfig, {
      errorKind: 'INVALID_CONFIG',
    });
  }
  const validated = validateApiBaseUrl(url, {
    environment: cfg.environment,
    allowInsecureDev: cfg.environment === 'development',
  });
  if (!validated.valid) {
    throw createApiError(validated.message, { errorKind: 'INVALID_CONFIG' });
  }
  await secureStorage.setItem(API_URL_KEY, validated.url);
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

function createApiError(
  message: string,
  extras: Partial<MobileApiError>,
): MobileApiError {
  const err = new Error(message) as MobileApiError;
  Object.assign(err, extras);
  return err;
}

async function isDeviceOffline(): Promise<boolean> {
  try {
    const net = await NetInfo.fetch();
    return net.isConnected === false || net.isInternetReachable === false;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function mapTransportError(err: unknown): Promise<MobileApiError> {
  if (await isDeviceOffline()) {
    return createApiError(API_ERROR_MESSAGES.noInternet, {
      isNetworkError: true,
      errorKind: 'OFFLINE',
      cause: err,
    });
  }
  const isAbort =
    err instanceof Error &&
    (err.name === 'AbortError' || /abort|timeout/i.test(err.message));
  return createApiError(API_ERROR_MESSAGES.serverUnavailable, {
    isNetworkError: true,
    errorKind: isAbort ? 'TIMEOUT' : 'SERVER_UNAVAILABLE',
    cause: err,
  });
}

export async function checkServerConnectivity(
  overrideBaseUrl?: string,
): Promise<ConnectivityDiagnosticResult> {
  const rawBase = overrideBaseUrl || (await getMobileApiBaseUrl());
  const validated = validateApiBaseUrl(rawBase);
  if (!validated.valid) {
    return {
      ok: false,
      kind: 'INVALID_CONFIG',
      url: rawBase,
      message: API_ERROR_MESSAGES.invalidConfig,
    };
  }

  if (await isDeviceOffline()) {
    return {
      ok: false,
      kind: 'OFFLINE',
      url: validated.url,
      message: API_ERROR_MESSAGES.noInternet,
    };
  }

  const startedAt = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${validated.url}/health`,
      { method: 'GET', headers: { Accept: 'application/json' } },
      HEALTH_TIMEOUT_MS,
    );
    const latencyMs = Date.now() - startedAt;
    if (res.status === 429) {
      return {
        ok: false, kind: 'RATE_LIMITED', url: validated.url,
        statusCode: 429, latencyMs, message: API_ERROR_MESSAGES.rateLimited,
      };
    }
    const json = (await res.json().catch(() => null)) as
      | { success?: boolean; data?: { status?: string } }
      | null;
    if (res.ok && json?.success === true && json.data?.status === 'ok') {
      return {
        ok: true,
        kind: 'CONNECTED',
        url: validated.url,
        statusCode: res.status,
        latencyMs,
        message: 'Connected to LCW server.',
      };
    }
    return {
      ok: false,
      kind: 'SERVER_UNAVAILABLE',
      url: validated.url,
      statusCode: res.status,
      latencyMs,
      message: API_ERROR_MESSAGES.serverUnavailable,
    };
  } catch (err) {
    const mapped = await mapTransportError(err);
    return {
      ok: false,
      kind: mapped.errorKind === 'OFFLINE' ? 'OFFLINE' : mapped.errorKind === 'TIMEOUT' ? 'TIMEOUT' : 'SERVER_UNAVAILABLE',
      url: validated.url,
      message: mapped.message,
    };
  }
}

async function tryRefresh(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;

  try {
    const base = await getMobileApiBaseUrl();
    const res = await fetchWithTimeout(
      `${base}/auth/refresh`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      },
      DEFAULT_TIMEOUT_MS,
    );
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
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const rawBase = await getMobileApiBaseUrl();
  const validated = validateApiBaseUrl(rawBase);
  if (!validated.valid) {
    throw createApiError(API_ERROR_MESSAGES.invalidConfig, {
      errorKind: 'INVALID_CONFIG',
    });
  }
  const base = validated.url;

  if (await isDeviceOffline()) {
    throw createApiError(API_ERROR_MESSAGES.noInternet, {
      isNetworkError: true,
      errorKind: 'OFFLINE',
    });
  }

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

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let res: Response;
  try {
    res = await fetchWithTimeout(`${base}${path}`, { ...options, headers }, timeoutMs);
  } catch (err) {
    throw await mapTransportError(err);
  }

  if (res.status === 401 && token && !path.startsWith('/auth/technician/login')) {
    const nextToken = await tryRefresh();
    if (nextToken) {
      headers.Authorization = `Bearer ${nextToken}`;
      try {
        res = await fetchWithTimeout(`${base}${path}`, { ...options, headers }, timeoutMs);
      } catch (err) {
        throw await mapTransportError(err);
      }
    } else {
      await clearAuthTokens();
      notifyAuthSessionExpired();
    }
  }

  // Cloudflare may return an HTML rate-limit page rather than JSON.
  // Never retry quota exhaustion automatically.
  if (res.status === 429) {
    throw createApiError(API_ERROR_MESSAGES.rateLimited, {
      statusCode: 429,
      errorKind: 'RATE_LIMITED',
    });
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    if (res.status >= 500) {
      throw createApiError(API_ERROR_MESSAGES.serverUnavailable, {
        statusCode: res.status,
        errorKind: 'SERVER_UNAVAILABLE',
      });
    }

    const rawMsg = Array.isArray(json.message)
      ? json.message.join(', ')
      : typeof json.message === 'string'
        ? json.message
        : `API Error (${res.status})`;

    if (
      res.status === 401 &&
      path.startsWith('/auth/technician/login') &&
      /invalid credentials/i.test(rawMsg)
    ) {
      throw createApiError(API_ERROR_MESSAGES.authFailed, {
        statusCode: 401,
        errorKind: 'AUTH_FAILED',
      });
    }

    if (res.status === 403 && /inactive|suspended/i.test(rawMsg)) {
      throw createApiError(API_ERROR_MESSAGES.suspendedAccount, {
        statusCode: 403,
        errorKind: 'AUTH_FAILED',
      });
    }

    throw createApiError(rawMsg, {
      statusCode: res.status,
      errorKind: res.status === 401 || res.status === 403 ? 'AUTH_FAILED' : 'HTTP_ERROR',
    });
  }
  return json.data as T;
}

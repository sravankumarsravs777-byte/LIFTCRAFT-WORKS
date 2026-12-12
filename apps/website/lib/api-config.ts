const configuredApiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();

function resolveApiBaseUrl(): string {
  if (configuredApiBase) {
    return configuredApiBase.replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV !== 'production') {
    return 'http://localhost:4000/api/v1';
  }
  throw new Error(
    'NEXT_PUBLIC_API_BASE_URL must be configured for staging and production builds.',
  );
}

export const API_BASE_URL = resolveApiBaseUrl();

export const API_ORIGIN_URL = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

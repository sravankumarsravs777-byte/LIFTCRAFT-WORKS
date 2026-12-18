/**
 * Resolves the Website API base URL from build/runtime configuration without
 * ever falling back to localhost in production builds, and allows bundler
 * dead-code elimination of unused environment branches.
 */
export function resolveWebsiteApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL.trim().replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    return 'https://api.liftcraftworks.in/api/v1';
  }
  return 'http://localhost:4000/api/v1';
}

/** Resolves the API origin without the trailing `/api/v1` path segment. */
export function resolveWebsiteApiOrigin(): string {
  return resolveWebsiteApiBaseUrl().replace(/\/api\/v1\/?$/, '');
}

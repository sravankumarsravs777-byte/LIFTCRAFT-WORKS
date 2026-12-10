const DEFAULT_API_BASE =
  process.env.NODE_ENV === 'production'
    ? 'https://api.liftcraftworks.in/api/v1'
    : 'http://localhost:4000/api/v1';

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || DEFAULT_API_BASE
).replace(/\/+$/, '');

export const API_ORIGIN_URL = API_BASE_URL.replace(/\/api\/v1\/?$/, '');

import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';

function validatePublicUrl(name: string, value: string | undefined, required: boolean) {
  const trimmed = value?.trim();
  if (!trimmed) {
    if (required) {
      throw new Error(
        `[website] ${name} is required for staging and production builds. Refusing silent localhost fallback.`,
      );
    }
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`[website] Invalid URL for ${name}: "${trimmed}"`);
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1') {
    throw new Error(
      `[website] Refusing localhost URL in ${name} ("${trimmed}") during production/staging build. Keep local overrides in .env.development.local only.`,
    );
  }
}

function validateEnvironmentPairing(apiUrlRaw: string | undefined, siteUrlRaw: string | undefined) {
  const apiHost = apiUrlRaw?.trim() ? new URL(apiUrlRaw.trim()).hostname.toLowerCase() : '';
  const siteHost = siteUrlRaw?.trim() ? new URL(siteUrlRaw.trim()).hostname.toLowerCase() : '';
  if (!apiHost || !siteHost) return;

  const isStagingSite = siteHost.startsWith('staging.');
  const isProdApi = apiHost === 'api.liftcraftworks.in';
  const isWorkersDevApi = apiHost.endsWith('.workers.dev');

  if (isStagingSite && isProdApi) {
    throw new Error(
      '[website] Refusing build: staging site URL cannot be paired with production API (api.liftcraftworks.in).',
    );
  }
  if (!isStagingSite && siteHost === 'liftcraftworks.in' && isWorkersDevApi) {
    throw new Error(
      '[website] Refusing build: production site URL (liftcraftworks.in) cannot be paired with staging workers.dev API.',
    );
  }
}

export default function createWebsiteConfig(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) {
    validatePublicUrl('NEXT_PUBLIC_API_BASE_URL', process.env.NEXT_PUBLIC_API_BASE_URL, true);
    validatePublicUrl('NEXT_PUBLIC_SITE_URL', process.env.NEXT_PUBLIC_SITE_URL, false);
    validateEnvironmentPairing(process.env.NEXT_PUBLIC_API_BASE_URL, process.env.NEXT_PUBLIC_SITE_URL);
  }

  return {
    output: 'export',
    trailingSlash: true,
    distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
    transpilePackages: ['@lcw/shared'],
    images: {
      unoptimized: true,
      formats: ['image/avif', 'image/webp'],
    },
  };
}

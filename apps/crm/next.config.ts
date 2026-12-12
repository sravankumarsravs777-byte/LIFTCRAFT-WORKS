import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';

function validatePublicUrl(name: string, value: string | undefined, required: boolean) {
  const trimmed = value?.trim();
  if (!trimmed) {
    if (required) {
      throw new Error(
        `[crm] ${name} is required for staging and production builds. Refusing silent localhost fallback.`,
      );
    }
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`[crm] Invalid URL for ${name}: "${trimmed}"`);
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1') {
    throw new Error(
      `[crm] Refusing localhost URL in ${name} ("${trimmed}") during production/staging build. Keep local overrides in .env.development.local only.`,
    );
  }
}

function validateEnvironmentPairing(
  apiUrlRaw: string | undefined,
  crmUrlRaw: string | undefined,
  siteUrlRaw: string | undefined,
) {
  const apiHost = apiUrlRaw?.trim() ? new URL(apiUrlRaw.trim()).hostname.toLowerCase() : '';
  const crmHost = crmUrlRaw?.trim() ? new URL(crmUrlRaw.trim()).hostname.toLowerCase() : '';
  const siteHost = siteUrlRaw?.trim() ? new URL(siteUrlRaw.trim()).hostname.toLowerCase() : '';
  if (!apiHost) return;

  const isStagingClient = crmHost.startsWith('staging.') || siteHost.startsWith('staging.');
  const isProdClient = crmHost === 'crm.liftcraftworks.in' || siteHost === 'liftcraftworks.in';
  const isProdApi = apiHost === 'api.liftcraftworks.in';
  const isWorkersDevApi = apiHost.endsWith('.workers.dev');

  if (isStagingClient && isProdApi) {
    throw new Error(
      '[crm] Refusing build: staging CRM/site URL cannot be paired with production API (api.liftcraftworks.in).',
    );
  }
  if (isProdClient && isWorkersDevApi) {
    throw new Error(
      '[crm] Refusing build: production CRM/site URL cannot be paired with staging workers.dev API.',
    );
  }
}

export default function createCrmConfig(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) {
    validatePublicUrl('NEXT_PUBLIC_API_BASE_URL', process.env.NEXT_PUBLIC_API_BASE_URL, true);
    validatePublicUrl('NEXT_PUBLIC_CRM_URL', process.env.NEXT_PUBLIC_CRM_URL, false);
    validatePublicUrl('NEXT_PUBLIC_SITE_URL', process.env.NEXT_PUBLIC_SITE_URL, false);
    validateEnvironmentPairing(
      process.env.NEXT_PUBLIC_API_BASE_URL,
      process.env.NEXT_PUBLIC_CRM_URL,
      process.env.NEXT_PUBLIC_SITE_URL,
    );
  }

  return {
    ...(process.env.NODE_ENV === 'production' ? { output: 'export' as const } : {}),
    trailingSlash: true,
    distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
    transpilePackages: ['@lcw/shared'],
    images: {
      unoptimized: true,
    },
  };
}

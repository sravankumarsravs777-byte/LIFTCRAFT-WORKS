import type { NextConfig } from 'next';

// Cloudflare Git-backed preview builds may have no dashboard preview env vars.
// Keep preview enquiries and content reads isolated from the production API.
const pagesBranch = process.env.CF_PAGES_BRANCH;
const isPagesPreview = process.env.CF_PAGES === '1' && !!pagesBranch && pagesBranch !== 'main';
const isExplicitStaging = process.env.NEXT_PUBLIC_SITE_URL?.includes('staging.lcw-website.pages.dev') === true;
const isPreview = isPagesPreview || isExplicitStaging;
const stagingApi = 'https://lcw-api-worker-staging.sravankumarsravs777.workers.dev/api/v1';
const stagingSite = 'https://staging.lcw-website.pages.dev';
const previewApi = process.env.NEXT_PUBLIC_API_BASE_URL || stagingApi;
if (isPreview && !previewApi.includes('lcw-api-worker-staging.')) {
  throw new Error('Preview build must use the LCW staging API; production API is not allowed.');
}

const nextConfig: NextConfig = {
  output: 'export',
  ...(isPreview ? {
    env: {
      NEXT_PUBLIC_API_BASE_URL: previewApi,
      NEXT_PUBLIC_SITE_URL: process.env.CF_PAGES_URL || stagingSite,
      NEXT_PUBLIC_LCW_PREVIEW: 'true',
    },
  } : {}),

  transpilePackages: ['@lcw/shared'],

  images: {
    unoptimized: true,
    formats: ['image/avif', 'image/webp'],
  },
};

export default nextConfig;

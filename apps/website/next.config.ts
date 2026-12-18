import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',

  transpilePackages: ['@lcw/shared'],

  images: {
    unoptimized: true,
    formats: ['image/avif', 'image/webp'],
  },

  experimental: {
    inlineCss: true,
  },
};

export default nextConfig;

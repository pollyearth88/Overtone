import type { NextConfig } from 'next';

/**
 * Names this build, so the service worker can tell one deploy from the next.
 * Kept in the environment because the config is read again by each build worker,
 * and they all have to agree.
 */
process.env.OVERTONE_BUILD ??= process.env.VERCEL_GIT_COMMIT_SHA ?? Date.now().toString(36);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BUILD_ID: process.env.OVERTONE_BUILD },
};

export default nextConfig;

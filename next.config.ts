import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV === 'development';

/**
 * Names this build, so the service worker can tell one deploy from the next.
 * Kept in the environment because the config is read again by each build worker,
 * and they all have to agree.
 */
process.env.OVERTONE_BUILD ??= process.env.VERCEL_GIT_COMMIT_SHA ?? Date.now().toString(36);

/** The only other origin the browser talks to. */
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
  : '';

/**
 * Inline scripts are allowed because Next puts its data in them and most pages are
 * prerendered: a nonce would need every page rendered per request. Scripts from
 * anywhere else are not.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${supabase}${dev ? ' ws:' : ''}`.trim(),
  // Tone.js keeps time in a worker it makes from a blob.
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_BUILD_ID: process.env.OVERTONE_BUILD },
  // `page.dev.tsx` is a page in `next dev` and doesn't exist in a build. That is
  // everything under /dev.
  pageExtensions: dev ? ['tsx', 'ts', 'dev.tsx'] : ['tsx', 'ts'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          {
            key: 'Permissions-Policy',
            // MIDI is used, once someone turns it on. The rest never are.
            value: 'midi=(self), camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
        ],
      },
      {
        // Sounds never change under the same name.
        source: '/samples/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;

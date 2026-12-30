import type { MetadataRoute } from 'next';

/** Enough to install, which iOS requires before it allows notifications. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Overtone',
    short_name: 'Overtone',
    description: 'Ear training for musicians.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F7F3EA',
    theme_color: '#183153',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

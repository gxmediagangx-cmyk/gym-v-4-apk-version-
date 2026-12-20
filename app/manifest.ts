import type { MetadataRoute } from 'next';
import { withBasePath } from '@/lib/asset-path';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  const appRoot = withBasePath('/');
  return {
    id: appRoot,
    name: 'Osama the best',
    short_name: 'Osama the best',
    description: 'Osama the best — Private offline-first workout, boxing, and nutrition system.',
    start_url: appRoot,
    scope: appRoot,
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#0b0b0e',
    theme_color: '#0b0b0e',
    icons: [
      {
        src: withBasePath('/pwa-192x192.png'),
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBasePath('/pwa-512x512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: withBasePath('/pwa-maskable-512x512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

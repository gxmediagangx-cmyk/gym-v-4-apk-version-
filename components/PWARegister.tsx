'use client';

import { useEffect } from 'react';
import { isCapacitorNative } from '@/lib/firebase';
import { withBasePath } from '@/lib/asset-path';

const WARM_CACHE_NAME = 'osama-gym-cache-v11';

function collectSameOriginRuntimeUrls(): string[] {
  if (typeof document === 'undefined' || typeof window === 'undefined') return [];
  const urls = new Set<string>([withBasePath('/')]);

  const tryAddUrl = (raw: string | null) => {
    if (!raw) return;
    try {
      const u = new URL(raw, window.location.origin);
      if (u.origin === window.location.origin && !u.pathname.includes('webpack-hmr') && !u.pathname.startsWith('/api/')) {
        urls.add(u.href);
      }
    } catch {
      // ignore invalid url
    }
  };

  document.querySelectorAll('script[src]').forEach((el) => {
    tryAddUrl(el.getAttribute('src'));
  });

  document
    .querySelectorAll('link[rel="stylesheet"][href], link[rel="manifest"][href]')
    .forEach((el) => {
      tryAddUrl(el.getAttribute('href'));
    });

  if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    for (const entry of entries) {
      if (
        entry.name &&
        entry.name.startsWith(window.location.origin) &&
        (entry.name.includes('/_next/static/') ||
          entry.name.endsWith('.webmanifest') ||
          entry.name.endsWith('.jpg') ||
          entry.name.endsWith('.png') ||
          entry.name.endsWith('.svg'))
      ) {
        tryAddUrl(entry.name);
      }
    }
  }

  return Array.from(urls);
}

async function warmOfflineAssets(registration?: ServiceWorkerRegistration) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const urls = collectSameOriginRuntimeUrls();
  if (urls.length === 0) return;

  try {
    const targetWorker = navigator.serviceWorker?.controller || registration?.active;
    if (targetWorker) {
      targetWorker.postMessage({ type: 'WARM_CACHE_URLS', urls });
    }
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(WARM_CACHE_NAME);
      await Promise.all(
        urls.map(async (u) => {
          try {
            const hit = await cache.match(u);
            if (!hit) {
              const res = await fetch(u);
              if (res.ok) await cache.put(u, res);
            }
          } catch {
            // ignore
          }
        })
      );
    }
  } catch {
    // Non-blocking background warm
  }
}

export function PWARegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || isCapacitorNative()) {
      return;
    }

    let activeRegistration: ServiceWorkerRegistration | undefined;

    const swUrl = withBasePath('/sw.js');
    const swScope = withBasePath('/');

    navigator.serviceWorker
      .register(swUrl, { scope: swScope, updateViaCache: 'none' })
      .then((registration) => {
        activeRegistration = registration;
        if (navigator.onLine) {
          registration.update().catch(() => {});
        }
        void warmOfflineAssets(registration);

        registration.onupdatefound = () => {
          const installingWorker = registration.installing;
          if (installingWorker) {
            installingWorker.onstatechange = () => {
              if (installingWorker.state === 'activated') {
                void warmOfflineAssets(registration);
              }
            };
          }
        };
      })
      .catch((err) => {
        console.warn('[PWA] ServiceWorker registration note:', err);
      });

    navigator.serviceWorker.ready
      .then((reg) => {
        void warmOfflineAssets(reg);
      })
      .catch(() => {});

    const delayedWarmTimer = window.setTimeout(() => {
      void warmOfflineAssets(activeRegistration);
    }, 1800);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        activeRegistration?.update().catch(() => {});
        void warmOfflineAssets(activeRegistration);
      }
    };
    const handleOnline = () => {
      activeRegistration?.update().catch(() => {});
      void warmOfflineAssets(activeRegistration);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearTimeout(delayedWarmTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  return null;
}

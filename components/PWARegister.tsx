'use client';

import { useEffect } from 'react';
import { isCapacitorNative } from '@/lib/firebase';
import { withBasePath } from '@/lib/asset-path';
import { shouldAttemptChunkRecovery } from '@/lib/boot-resilience';

const WARM_CACHE_NAME = 'osama-gym-cache-v13';
const CHUNK_RECOVERY_FLAG = 'osama_chunk_recovery_done';

let warmingInFlight = false;
let lastWarmAt = 0;

function collectSameOriginRuntimeUrls(): string[] {
  if (typeof document === 'undefined' || typeof window === 'undefined') return [];
  const urls = new Set<string>([withBasePath('/')]);

  const tryAddUrl = (raw: string | null) => {
    if (!raw) return;
    try {
      const u = new URL(raw, window.location.origin);
      if (
        u.origin === window.location.origin &&
        !u.pathname.includes('webpack-hmr') &&
        !u.pathname.startsWith('/api/')
      ) {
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

  return Array.from(urls);
}

function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
}

async function warmOfflineAssets(registration?: ServiceWorkerRegistration) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (isLocalDevHost()) return;
  const now = Date.now();
  if (warmingInFlight || now - lastWarmAt < 30000) return;

  const urls = collectSameOriginRuntimeUrls();
  if (urls.length === 0) return;

  warmingInFlight = true;
  lastWarmAt = now;
  try {
    const targetWorker = navigator.serviceWorker?.controller || registration?.active;
    if (targetWorker) {
      // Let the Service Worker warm assets off the main thread so taps & scrolling stay smooth
      targetWorker.postMessage({ type: 'WARM_CACHE_URLS', urls });
      return;
    }
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(WARM_CACHE_NAME);
      for (const u of urls) {
        try {
          const hit = await cache.match(u);
          if (!hit) {
            const res = await fetch(u);
            if (res.ok) await cache.put(u, res);
          }
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // Non-blocking background warm
  } finally {
    warmingInFlight = false;
  }
}

async function recoverFromStaleChunkOnce(errorLike: unknown): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  let alreadyAttempted = false;
  try {
    alreadyAttempted = sessionStorage.getItem(CHUNK_RECOVERY_FLAG) === '1';
  } catch {
    return;
  }
  if (!shouldAttemptChunkRecovery(errorLike, alreadyAttempted)) return;

  try {
    sessionStorage.setItem(CHUNK_RECOVERY_FLAG, '1');
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
  } catch {
    // Still attempt one clean reload below
  }
  window.location.reload();
}

export function PWARegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || isCapacitorNative()) {
      return;
    }

    // Clear chunk-recovery guard after the app has safely booted
    const clearFlagTimer = window.setTimeout(() => {
      try {
        sessionStorage.removeItem(CHUNK_RECOVERY_FLAG);
      } catch {
        // ignore
      }
    }, 5000);

    const handleError = (event: ErrorEvent) => {
      void recoverFromStaleChunkOnce(event.error || event.message);
    };
    const handleRejection = (event: PromiseRejectionEvent) => {
      void recoverFromStaleChunkOnce(event.reason);
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);

    let activeRegistration: ServiceWorkerRegistration | undefined;
    let idleHandle: number | undefined;
    let fallbackWarmTimer: number | undefined;

    const scheduleIdleWarm = (reg?: ServiceWorkerRegistration) => {
      if (isLocalDevHost()) return;
      const run = () => void warmOfflineAssets(reg || activeRegistration);
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleHandle = win.requestIdleCallback(run, { timeout: 5000 });
      } else {
        fallbackWarmTimer = window.setTimeout(run, 3500);
      }
    };

    const swUrl = withBasePath('/sw.js');
    const swScope = withBasePath('/');

    navigator.serviceWorker
      .register(swUrl, { scope: swScope, updateViaCache: 'none' })
      .then((registration) => {
        activeRegistration = registration;
        if (navigator.onLine) {
          registration.update().catch(() => {});
        }
        scheduleIdleWarm(registration);

        registration.onupdatefound = () => {
          const installingWorker = registration.installing;
          if (installingWorker) {
            installingWorker.onstatechange = () => {
              if (installingWorker.state === 'activated') {
                scheduleIdleWarm(registration);
              }
            };
          }
        };
      })
      .catch((err) => {
        console.warn('[PWA] ServiceWorker registration note:', err);
      });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        activeRegistration?.update().catch(() => {});
        scheduleIdleWarm(activeRegistration);
      }
    };
    const handleOnline = () => {
      activeRegistration?.update().catch(() => {});
      scheduleIdleWarm(activeRegistration);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearTimeout(clearFlagTimer);
      if (fallbackWarmTimer) window.clearTimeout(fallbackWarmTimer);
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleHandle !== undefined && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle);
      }
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  return null;
}

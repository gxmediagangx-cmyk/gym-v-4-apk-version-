/**
 * Pure boot & runtime resilience helpers so slow/stalled IndexedDB or stale PWA
 * chunks can never freeze the app on its loading screen.
 */

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallbackValue: T,
  onTimeout?: () => void,
  onSuccess?: () => void
): Promise<T> {
  if (timeoutMs <= 0) return promise;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;

  return new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      onTimeout?.();
      resolve(fallbackValue);
    }, timeoutMs);

    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        onSuccess?.();
        resolve(value);
      },
      () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(fallbackValue);
      }
    );
  });
}

export async function withVoidTimeout(
  promise: Promise<unknown>,
  timeoutMs: number,
  onTimeout?: () => void,
  onSuccess?: () => void
): Promise<void> {
  await withTimeout<unknown>(promise, timeoutMs, undefined, onTimeout, onSuccess);
}

/**
 * Detects stale cached JS chunk errors after a deployment so the PWA can safely
 * clear old caches and reload once without looping.
 */
export function isChunkLoadFailure(errorLike: unknown): boolean {
  const message =
    typeof errorLike === 'string'
      ? errorLike
      : errorLike && typeof errorLike === 'object' && 'message' in errorLike
        ? String((errorLike as { message?: unknown }).message || '')
        : '';
  const name =
    errorLike && typeof errorLike === 'object' && 'name' in errorLike
      ? String((errorLike as { name?: unknown }).name || '')
      : '';

  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
      message
    )
  );
}

export function shouldAttemptChunkRecovery(
  errorLike: unknown,
  alreadyAttempted: boolean
): boolean {
  if (alreadyAttempted) return false;
  return isChunkLoadFailure(errorLike);
}

/**
 * Cooldown circuit-breaker with exponential backoff so if IndexedDB stalls on a
 * mobile device or WebView, parallel reads immediately fall back to localStorage
 * instead of piling up deadlocks or re-freezing every few seconds.
 */
export class TimeoutCircuitBreaker {
  private openUntilMs = 0;
  private consecutiveTrips = 0;

  constructor(
    private readonly baseCooldownMs = 30000,
    private readonly maxCooldownMs = 300000
  ) {}

  isOpen(nowMs = Date.now()): boolean {
    return nowMs < this.openUntilMs;
  }

  trip(cooldownMs?: number, nowMs = Date.now()): void {
    this.consecutiveTrips += 1;
    const computedCooldown =
      cooldownMs ??
      Math.min(
        this.maxCooldownMs,
        this.baseCooldownMs * Math.pow(2, Math.max(0, this.consecutiveTrips - 1))
      );
    this.openUntilMs = Math.max(this.openUntilMs, nowMs + computedCooldown);
  }

  recordSuccess(): void {
    this.consecutiveTrips = 0;
    this.openUntilMs = 0;
  }

  reset(): void {
    this.recordSuccess();
  }
}

/**
 * Resolves the initial active tab from a saved storage string without mounting
 * a throwaway default tab first.
 */
export function resolveInitialTab<T extends string>(
  rawSavedTab: string | null | undefined,
  validTabs: readonly T[],
  fallbackTab: T
): T {
  if (rawSavedTab && (validTabs as readonly string[]).includes(rawSavedTab)) {
    return rawSavedTab as T;
  }
  return fallbackTab;
}

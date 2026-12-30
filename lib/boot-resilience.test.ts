import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TimeoutCircuitBreaker,
  isChunkLoadFailure,
  resolveInitialTab,
  shouldAttemptChunkRecovery,
  withTimeout,
  withVoidTimeout,
} from './boot-resilience';

test('withTimeout resolves with value and calls onSuccess before deadline', async () => {
  let succeeded = false;
  const result = await withTimeout(
    Promise.resolve('ok'),
    200,
    'fallback',
    undefined,
    () => {
      succeeded = true;
    }
  );
  assert.equal(result, 'ok');
  assert.equal(succeeded, true);
});

test('withTimeout falls back cleanly and triggers onTimeout when promise hangs', async () => {
  let timedOut = false;
  let succeeded = false;
  const neverResolves = new Promise<string>(() => {});
  const result = await withTimeout(
    neverResolves,
    30,
    'fallback',
    () => {
      timedOut = true;
    },
    () => {
      succeeded = true;
    }
  );
  assert.equal(result, 'fallback');
  assert.equal(timedOut, true);
  assert.equal(succeeded, false);
});

test('withTimeout returns fallback instead of throwing when promise rejects', async () => {
  const result = await withTimeout(Promise.reject(new Error('idb locked')), 200, 'safe');
  assert.equal(result, 'safe');
});

test('withVoidTimeout resolves even when write hangs indefinitely', async () => {
  let timedOut = false;
  await withVoidTimeout(new Promise(() => {}), 25, () => {
    timedOut = true;
  });
  assert.equal(timedOut, true);
});

test('TimeoutCircuitBreaker applies exponential backoff and resets on success', () => {
  const breaker = new TimeoutCircuitBreaker(1000, 4000);
  assert.equal(breaker.isOpen(1000), false);

  breaker.trip(undefined, 1000);
  assert.equal(breaker.isOpen(1999), true);
  assert.equal(breaker.isOpen(2000), false);

  breaker.trip(undefined, 2000);
  assert.equal(breaker.isOpen(3999), true);
  assert.equal(breaker.isOpen(4000), false);

  breaker.trip(undefined, 4000);
  assert.equal(breaker.isOpen(7999), true);
  assert.equal(breaker.isOpen(8000), false);

  breaker.recordSuccess();
  breaker.trip(undefined, 10000);
  assert.equal(breaker.isOpen(10999), true);
  assert.equal(breaker.isOpen(11000), false);
});

test('chunk recovery detects stale bundle failures and guards against reload loops', () => {
  assert.equal(isChunkLoadFailure({ name: 'ChunkLoadError', message: 'fail' }), true);
  assert.equal(isChunkLoadFailure('Loading chunk 42 failed.'), true);
  assert.equal(isChunkLoadFailure('Failed to fetch dynamically imported module'), true);
  assert.equal(isChunkLoadFailure('Importing a module script failed'), true);
  assert.equal(isChunkLoadFailure('Normal validation error'), false);

  assert.equal(shouldAttemptChunkRecovery('Loading chunk 99 failed.', false), true);
  assert.equal(shouldAttemptChunkRecovery('Loading chunk 99 failed.', true), false);
  assert.equal(shouldAttemptChunkRecovery('TypeError: undefined', false), false);
});

test('resolveInitialTab returns valid saved tab and falls back safely', () => {
  const tabs = ['workouts', 'meals', 'history', 'settings'] as const;
  assert.equal(resolveInitialTab('meals', tabs, 'workouts'), 'meals');
  assert.equal(resolveInitialTab('invalid-tab', tabs, 'workouts'), 'workouts');
  assert.equal(resolveInitialTab(null, tabs, 'workouts'), 'workouts');
});

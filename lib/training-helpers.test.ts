import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeActiveMomentumStreak,
  computeWeeklyActivitySummary,
  formatExerciseSavedSnapshot,
  getActiveExercisesForDay,
  getAllEnabledExercisesForDay,
  getDisabledExercisesForDay,
  getRecommendedNextDay,
  getSessionVibeDisplay,
  getShortVariationLabel,
  setExerciseDisabledState,
  shouldSuggestBackup,
} from './training-helpers';
import { CompletedSessionLog, Exercise, WorkoutDay, WorkoutSystem } from './types';

function makeWorkoutLog(id: string, dayId: string, dayTitle: string, completedAt: string, variant?: 'session1' | 'session2'): CompletedSessionLog {
  return {
    id,
    systemId: 'sys-1',
    systemName: 'Test Split',
    dayId,
    dayTitle,
    variant,
    completedAt,
    durationMinutes: 45,
    totalVolume: 3000,
    totalSetsCompleted: 12,
    totalRepsCompleted: 120,
    exercises: [],
  };
}

test('computeActiveMomentumStreak counts consecutive multi-modality days including walks & routines', () => {
  const result = computeActiveMomentumStreak({
    todayDateKey: '2026-11-24',
    workoutLogs: [makeWorkoutLog('w1', 'd1', 'Chest', '2026-11-24T18:00:00')],
    walkingSessions: [
      { id: 'walk-1', date: '2026-11-23', time: '08:00 AM', label: 'Walk', durationMinutes: 30, steps: 5000, distanceKm: 3.8 },
    ],
    routineLogs: [
      {
        id: 'r1',
        date: '2026-11-22',
        completedAt: '2026-11-22T22:00:00',
        morningCompletedCount: 2,
        morningTotalCount: 3,
        nightCompletedCount: 0,
        nightTotalCount: 3,
        handGripReps: 500,
        handGripTarget: 1000,
        totalSetsCompleted: 4,
        totalRepsCompleted: 500,
        items: [],
      },
    ],
  });

  assert.equal(result.streakDays, 3);
  assert.equal(result.activeDaysLast7, 3);
  assert.equal(result.isTodayActive, true);
  assert.equal(result.last7Days.length, 7);
});

test('computeActiveMomentumStreak preserves streak if today has not started yet but yesterday was active', () => {
  const result = computeActiveMomentumStreak({
    todayDateKey: '2026-11-24',
    workoutLogs: [makeWorkoutLog('w1', 'd1', 'Chest', '2026-11-23T19:00:00')],
    boxingLogs: [
      {
        id: 'b1',
        workoutId: 'bx-1',
        workoutName: 'Heavy Bag',
        mode: 'solo',
        completedAt: '2026-11-22T20:00:00',
        durationMinutes: 35,
        totalRoundsCompleted: 6,
        totalDrillsCompleted: 2,
        drills: [],
      },
    ],
  });

  assert.equal(result.streakDays, 2);
  assert.equal(result.isTodayActive, false);
});

test('computeActiveMomentumStreak assigns pre-5am sessions to previous fitness day', () => {
  const result = computeActiveMomentumStreak({
    todayDateKey: '2026-11-24',
    // 01:30 AM on Nov 24 belongs to 2026-11-23 fitness cycle
    workoutLogs: [makeWorkoutLog('w1', 'd1', 'Late Chest', '2026-11-24T01:30:00')],
  });

  assert.equal(result.isTodayActive, false);
  assert.equal(result.streakDays, 1);
});

test('computeWeeklyActivitySummary aggregates 7-day activity counts accurately', () => {
  const summary = computeWeeklyActivitySummary({
    todayDateKey: '2026-11-24',
    workoutLogs: [
      makeWorkoutLog('w1', 'd1', 'Chest', '2026-11-24T12:00:00'),
      makeWorkoutLog('w-old', 'd1', 'Chest', '2026-11-10T12:00:00'),
    ],
    walkingSessions: [
      { id: 'wk1', date: '2026-11-22', time: '09:00', label: 'Morning Walk', durationMinutes: 30, steps: 4200, distanceKm: 3.1 },
    ],
    nutritionLogs: [],
  });

  assert.equal(summary.gymCount, 1);
  assert.equal(summary.walkCount, 1);
  assert.equal(summary.walkStepsTotal, 4200);
  assert.equal(summary.activeDaysCount, 2);
});

test('getRecommendedNextDay rotates split days and alternates S1/S2 variations', () => {
  const system: WorkoutSystem = {
    id: 'sys-1',
    name: 'Test Split',
    description: '',
    isCurrent: true,
    createdAt: '2026-01-01',
    days: [
      { id: 'd1', title: 'Day 1: Chest & Back', order: 1, hasVariations: true, session1Label: 'A', session2Label: 'B', exercises: [] },
      { id: 'd2', title: 'Day 2: Arms & Shoulders', order: 2, hasVariations: true, session1Label: 'A', session2Label: 'B', exercises: [] },
      { id: 'd3', title: 'Day 3: Legs', order: 3, hasVariations: false, exercises: [] },
    ],
  };

  const logs = [
    makeWorkoutLog('l-latest', 'd1', 'Day 1: Chest & Back', '2026-11-23T18:00:00', 'session1'),
    makeWorkoutLog('l-older', 'd2', 'Day 2: Arms & Shoulders', '2026-11-21T18:00:00', 'session1'),
  ];

  const rec = getRecommendedNextDay(system, logs, '2026-11-24');
  assert.ok(rec);
  assert.equal(rec.day.id, 'd2');
  assert.equal(rec.recommendedVariant, 'session2');
  assert.equal(rec.daysSinceLast, 1);
});

test('shouldSuggestBackup and getSessionVibeDisplay work as expected', () => {
  assert.equal(shouldSuggestBackup(null, 3, Date.now()), false);
  assert.equal(shouldSuggestBackup(null, 5, Date.now()), true);
  const recent = new Date(Date.now() - 5 * 86400 * 1000).toISOString();
  const stale = new Date(Date.now() - 25 * 86400 * 1000).toISOString();
  assert.equal(shouldSuggestBackup(recent, 20, Date.now()), false);
  assert.equal(shouldSuggestBackup(stale, 20, Date.now()), true);

  assert.deepEqual(getSessionVibeDisplay('rushed'), { label: 'Rushed', emoji: '⚡' });
  assert.equal(getSessionVibeDisplay(undefined), null);
});

test('per-day disabled exercises stay strictly scoped to their day and preserve weights, reps, cues, and variant', () => {
  const chestEx1: Exercise = {
    id: 'ex-incline',
    name: 'Incline Dumbbell Press',
    category: 'chest',
    targetSets: 3,
    targetReps: 10,
    defaultWeight: 32.5,
    cues: 'Slow 2s eccentric',
    variant: 'session1',
    sets: [
      { id: 's1', setNumber: 1, weight: 32.5, reps: 10, completed: false },
      { id: 's2', setNumber: 2, weight: 32.5, reps: 9, completed: false },
      { id: 's3', setNumber: 3, weight: 30, reps: 10, completed: false },
    ],
  };

  const chestEx2: Exercise = {
    id: 'ex-row',
    name: 'Chest Supported Row',
    category: 'back',
    targetSets: 3,
    targetReps: 10,
    defaultWeight: 60,
    variant: 'both',
    sets: [{ id: 'r1', setNumber: 1, weight: 60, reps: 10, completed: false }],
  };

  const armsEx: Exercise = {
    id: 'ex-curl',
    name: 'Incline Curl',
    category: 'arms',
    targetSets: 3,
    targetReps: 12,
    defaultWeight: 15,
    variant: 'both',
    disabled: true,
    sets: [{ id: 'c1', setNumber: 1, weight: 15, reps: 12, completed: false }],
  };

  const disabledChestEx1 = setExerciseDisabledState(chestEx1, true);
  assert.equal(disabledChestEx1.disabled, true);
  // Exact saved variant, weights, reps, and cues stay intact while disabled
  assert.equal(disabledChestEx1.variant, 'session1');
  assert.equal(disabledChestEx1.cues, 'Slow 2s eccentric');
  assert.equal(disabledChestEx1.sets[0].weight, 32.5);
  assert.equal(disabledChestEx1.sets[1].reps, 9);

  const day1: WorkoutDay = {
    id: 'day-1',
    title: 'Day 1: Chest & Back',
    order: 1,
    hasVariations: true,
    activeVariant: 'session1',
    exercises: [disabledChestEx1, chestEx2],
  };

  const day2: WorkoutDay = {
    id: 'day-2',
    title: 'Day 2: Arms & Shoulders',
    order: 2,
    hasVariations: true,
    activeVariant: 'session1',
    exercises: [armsEx],
  };

  // Active lists omit disabled exercises
  assert.deepEqual(
    getActiveExercisesForDay(day1, 'session1').map((e) => e.id),
    ['ex-row']
  );
  assert.deepEqual(
    getAllEnabledExercisesForDay(day1).map((e) => e.id),
    ['ex-row']
  );
  assert.equal(getActiveExercisesForDay(day2, 'session1').length, 0);

  // Disabled lists remain strictly scoped per day (no scrambling across days)
  assert.deepEqual(
    getDisabledExercisesForDay(day1).map((e) => e.id),
    ['ex-incline']
  );
  assert.deepEqual(
    getDisabledExercisesForDay(day2).map((e) => e.id),
    ['ex-curl']
  );

  // Saved snapshot reflects exact weight & reps stopped at
  assert.equal(
    formatExerciseSavedSnapshot(disabledChestEx1, 'kg'),
    'S1: 32.5kg×10 · S2: 32.5kg×9 · S3: 30kg×10'
  );
  assert.equal(
    formatExerciseSavedSnapshot(armsEx, 'kg'),
    '1 sets × 12 reps @ 15kg'
  );

  // Re-enabling restores previous variant and exact sets
  const reenabled = setExerciseDisabledState(disabledChestEx1, false);
  assert.equal(reenabled.disabled, false);
  assert.equal(reenabled.variant, 'session1');
  assert.equal(reenabled.sets[1].reps, 9);
  assert.equal(reenabled.sets[2].weight, 30);

  // Unambiguous short variation labels
  assert.equal(
    getShortVariationLabel('Chest & Back A (Sunday)', 'session1', 'Chest & Back B (Wednesday)'),
    'Sun'
  );
  assert.equal(
    getShortVariationLabel('Chest & Back B (Wednesday)', 'session2', 'Chest & Back A (Sunday)'),
    'Wed'
  );
  assert.equal(
    getShortVariationLabel('Arms & Shoulders B (Thursday or Rest)', 'session2', 'Arms & Shoulders A (Monday)'),
    'Thu'
  );
  assert.equal(
    getShortVariationLabel('Heavy Day', 'session1', 'Volume Day'),
    'Heavy'
  );
  assert.equal(
    getShortVariationLabel('Session 1', 'session1', 'Session 2'),
    'S1'
  );
});

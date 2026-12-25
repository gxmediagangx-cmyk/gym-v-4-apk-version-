import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  BoxingWorkout,
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedSessionLog,
  MealSystem,
  WorkoutSystem,
} from './types.ts';
import {
  buildAutoSavedBoxingLogsAndReset,
  buildAutoSavedNutritionLog,
  buildAutoSavedWorkoutLogsAndReset,
  buildRolloverCompletedAtIso,
  dedupeLogsByDate,
  dedupeLogsById,
  upsertLogByDate,
  upsertLogById,
} from './auto-save-helpers.ts';
import { toLocalDateKey } from './export-ai.ts';

function makeMealSystem(overrides?: Partial<MealSystem>): MealSystem {
  return {
    id: 'routine-day-training',
    name: 'Day Training Routine',
    description: 'Test routine',
    isCurrent: true,
    targetCalories: 2600,
    targetProtein: 180,
    targetCarbs: 300,
    targetFats: 75,
    waterCount: 0,
    waterTarget: 12,
    supplements: [
      { id: 'sup-1', name: 'Creatine', taken: false },
      { id: 'sup-2', name: 'Omega 3', taken: false },
    ],
    meals: [
      {
        id: 'm-day-1',
        name: 'Meal 1',
        scheduledTime: '08:00',
        order: 1,
        consumed: false,
        foods: [
          {
            id: 'f-1',
            name: 'Eggs',
            portion: '4 whole',
            calories: 280,
            protein: 24,
            carbs: 2,
            fats: 20,
            consumed: false,
          },
          {
            id: 'f-2',
            name: 'Baladi bread',
            portion: '1 loaf',
            calories: 220,
            protein: 7,
            carbs: 44,
            fats: 1,
            consumed: false,
          },
        ],
      },
      {
        id: 'm-day-2',
        name: 'Meal 2',
        scheduledTime: '13:00',
        order: 2,
        consumed: false,
        foods: [
          {
            id: 'f-3',
            name: 'Chicken breast',
            portion: '200g',
            calories: 330,
            protein: 62,
            carbs: 0,
            fats: 7,
            consumed: false,
          },
        ],
      },
    ],
    ...overrides,
  };
}

function makeWorkoutSystem(overrides?: Partial<WorkoutSystem>): WorkoutSystem {
  return {
    id: 'sys-ppl',
    name: 'Push Pull Legs',
    description: 'Test PPL split',
    createdAt: '2026-12-01',
    isCurrent: true,
    days: [
      {
        id: 'day-push',
        title: 'Push Day',
        order: 1,
        exercises: [
          {
            id: 'ex-bench',
            name: 'Bench Press',
            category: 'chest',
            targetSets: 2,
            targetReps: 8,
            defaultWeight: 80,
            notes: 'felt strong on top set',
            warning: 'keep shoulders tucked',
            warningCreatedDayId: 'day-push',
            sets: [
              { id: 's1', setNumber: 1, weight: 80, reps: 10, completed: true },
              { id: 's2', setNumber: 2, weight: 80, reps: 8, completed: true },
            ],
          },
          {
            id: 'ex-fly',
            name: 'Cable Fly',
            category: 'chest',
            targetSets: 2,
            targetReps: 12,
            defaultWeight: 15,
            sets: [
              { id: 's3', setNumber: 1, weight: 15, reps: 12, completed: false },
              { id: 's4', setNumber: 2, weight: 15, reps: 12, completed: false },
            ],
          },
        ],
      },
    ],
    ...overrides,
  };
}

function makeBoxingWorkout(overrides?: Partial<BoxingWorkout>): BoxingWorkout {
  return {
    id: 'box-heavy-bag',
    name: 'Heavy Bag Power',
    description: 'Power rounds',
    mode: 'solo',
    defaultRoundSeconds: 180,
    defaultRestSeconds: 60,
    drills: [
      {
        id: 'drill-1',
        name: 'Power Combos',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 180,
        restSeconds: 60,
        intensity: 'power',
        comboOrCues: '1-2-3-2',
        warning: 'keep chin tucked',
        notes: 'great snap today',
        rounds: [
          { id: 'r1', roundNumber: 1, durationSeconds: 180, restSeconds: 60, completed: true },
          { id: 'r2', roundNumber: 2, durationSeconds: 180, restSeconds: 60, completed: false },
        ],
      },
    ],
    ...overrides,
  };
}

const NUTRITION_LOG_ALLOWED_KEYS = new Set([
  'ownerId', 'id', 'date', 'completedAt', 'systemId', 'systemName',
  'routineName', 'wakeTime', 'sleepTime', 'sleepDurationMinutes', 'morningWeight',
  'mealsCompletedCount', 'totalMealsCount', 'totalCalories', 'totalProtein',
  'totalCarbs', 'totalFats', 'meals', 'waterGlasses', 'waterTarget',
  'supplements', 'userNotes', 'createdAt', 'updatedAt',
]);

const WORKOUT_LOG_ALLOWED_KEYS = new Set([
  'ownerId', 'id', 'systemId', 'systemName', 'dayId', 'dayTitle', 'variant',
  'variantLabel', 'completedAt', 'startTime', 'endTime', 'durationMinutes',
  'totalVolume', 'totalSetsCompleted', 'totalRepsCompleted', 'exercises',
  'sessionVibe', 'userNotes', 'overloadNotes', 'createdAt', 'updatedAt',
]);

const BOXING_LOG_ALLOWED_KEYS = new Set([
  'ownerId', 'id', 'workoutId', 'workoutName', 'mode', 'partnerName',
  'completedAt', 'startTime', 'endTime', 'durationMinutes',
  'totalRoundsCompleted', 'totalDrillsCompleted', 'drills', 'userNotes',
  'createdAt', 'updatedAt',
]);

test('buildRolloverCompletedAtIso always maps back to the same Cairo fitness day', () => {
  assert.equal(toLocalDateKey(buildRolloverCompletedAtIso('2026-12-24')), '2026-12-24');
  assert.equal(toLocalDateKey(buildRolloverCompletedAtIso('2026-07-15')), '2026-07-15');
});

test('buildAutoSavedNutritionLog saves checked meals, partial foods, water, supplements, metrics, and matches Firestore rules', () => {
  const sys = makeMealSystem({
    waterCount: 7,
    supplements: [
      { id: 'sup-1', name: 'Creatine', taken: true },
      { id: 'sup-2', name: 'Omega 3', taken: false },
    ],
    meals: [
      { ...makeMealSystem().meals[0], consumed: true },
      {
        ...makeMealSystem().meals[1],
        foods: [{ ...makeMealSystem().meals[1].foods[0], consumed: true }],
      },
    ],
  });

  const log = buildAutoSavedNutritionLog({
    mealSystems: [sys],
    dateKey: '2026-12-24',
    existingLogs: [],
    metrics: { wakeTime: '07:30', sleepTime: '23:30', morningWeight: '82.5' },
  });

  assert.ok(log);
  assert.equal(log.id, '2026-12-24');
  assert.equal(log.date, '2026-12-24');
  assert.equal(toLocalDateKey(log.completedAt), '2026-12-24');
  assert.equal(log.mealsCompletedCount, 2);
  assert.equal(log.totalMealsCount, 2);
  assert.equal(log.totalCalories, 280 + 220 + 330);
  assert.equal(log.totalProtein, 24 + 7 + 62);
  assert.equal(log.waterGlasses, 7);
  assert.equal(log.morningWeight, 82.5);
  assert.equal(log.sleepDurationMinutes, 480);
  assert.match(log.userNotes || '', /Auto-saved/i);

  for (const key of Object.keys(log)) {
    assert.ok(NUTRITION_LOG_ALLOWED_KEYS.has(key), `Unexpected nutrition log key: ${key}`);
  }
});

test('buildAutoSavedNutritionLog skips empty days and never overwrites an existing report for the same date', () => {
  const emptySys = makeMealSystem();
  assert.equal(
    buildAutoSavedNutritionLog({ mealSystems: [emptySys], dateKey: '2026-12-24', existingLogs: [] }),
    null
  );

  const filledSys = makeMealSystem({ waterCount: 4 });
  const existing: CompletedNutritionLog = {
    id: '2026-12-24',
    date: '2026-12-24',
    completedAt: '2026-12-24T21:00:00.000Z',
    systemId: 'routine-day-training',
    systemName: 'Day Training Routine',
    mealsCompletedCount: 5,
    totalMealsCount: 5,
    meals: [],
    waterGlasses: 12,
    waterTarget: 12,
    supplements: [],
  };

  assert.equal(
    buildAutoSavedNutritionLog({
      mealSystems: [filledSys],
      dateKey: '2026-12-24',
      existingLogs: [existing],
    }),
    null
  );
});

test('buildAutoSavedNutritionLog picks the routine with progress when current routine is empty', () => {
  const emptyCurrent = makeMealSystem({ id: 'r-empty', name: 'Empty Current', isCurrent: true });
  const activeOther = makeMealSystem({
    id: 'r-other',
    name: 'Rest Day Routine',
    isCurrent: false,
    waterCount: 6,
  });

  const log = buildAutoSavedNutritionLog({
    mealSystems: [emptyCurrent, activeOther],
    dateKey: '2026-12-24',
    existingLogs: [],
  });

  assert.ok(log);
  assert.equal(log.systemId, 'r-other');
  assert.equal(log.waterGlasses, 6);
});

test('buildAutoSavedWorkoutLogsAndReset saves unfinished gym session, resets sets, preserves warnings, and matches Firestore rules', () => {
  const sys = makeWorkoutSystem();
  const res = buildAutoSavedWorkoutLogsAndReset({
    workoutSystems: [sys],
    dateKey: '2026-12-24',
    existingLogs: [],
    draftsByDayId: {
      'day-push': { sessionNotes: 'Great pump yesterday', sessionVibe: 'strong', startTime: '18:00' },
    },
  });

  assert.equal(res.changed, true);
  assert.equal(res.autoLogs.length, 1);

  const log = res.autoLogs[0];
  assert.equal(log.id, 'auto-gym-2026-12-24-day-push');
  assert.equal(log.totalSetsCompleted, 2);
  assert.equal(log.totalRepsCompleted, 18);
  assert.equal(log.totalVolume, 80 * 10 + 80 * 8);
  assert.equal(log.sessionVibe, 'strong');
  assert.equal(log.startTime, '6:00 PM');
  assert.match(log.userNotes || '', /Great pump yesterday/);
  assert.match(log.userNotes || '', /Auto-saved/i);
  assert.equal(toLocalDateKey(log.completedAt), '2026-12-24');

  for (const key of Object.keys(log)) {
    assert.ok(WORKOUT_LOG_ALLOWED_KEYS.has(key), `Unexpected workout log key: ${key}`);
  }

  // Completed sets reset, temporary notes cleared, caution warning preserved
  const updatedEx = res.workoutSystems[0].days[0].exercises[0];
  assert.equal(updatedEx.sets.every((s) => !s.completed), true);
  assert.equal(updatedEx.notes, '');
  assert.equal(updatedEx.warning, 'keep shoulders tucked');

  // Re-running on reset state creates zero duplicates
  const second = buildAutoSavedWorkoutLogsAndReset({
    workoutSystems: res.workoutSystems,
    dateKey: '2026-12-24',
    existingLogs: res.autoLogs,
  });
  assert.equal(second.autoLogs.length, 0);
  assert.equal(second.changed, false);
});

test('buildAutoSavedWorkoutLogsAndReset skips duplicate when manual log exists for same dayId and date', () => {
  const sys = makeWorkoutSystem();
  const manualLog: CompletedSessionLog = {
    id: 'sess-manual-1',
    systemId: 'sys-ppl',
    systemName: 'Push Pull Legs',
    dayId: 'day-push',
    dayTitle: 'Push Day',
    completedAt: '2026-12-24T17:30:00.000Z',
    durationMinutes: 55,
    totalVolume: 1440,
    totalSetsCompleted: 2,
    totalRepsCompleted: 18,
    exercises: [],
  };

  const res = buildAutoSavedWorkoutLogsAndReset({
    workoutSystems: [sys],
    dateKey: '2026-12-24',
    existingLogs: [manualLog],
  });

  assert.equal(res.autoLogs.length, 0);
  assert.equal(res.changed, true);
  assert.equal(res.workoutSystems[0].days[0].exercises[0].sets.every((s) => !s.completed), true);
});

test('buildAutoSavedBoxingLogsAndReset saves unfinished boxing workout, prevents duplicates, resets rounds, preserves warnings', () => {
  const workout = makeBoxingWorkout();
  const res = buildAutoSavedBoxingLogsAndReset({
    boxingWorkouts: [workout],
    dateKey: '2026-12-24',
    existingLogs: [],
    draftsByWorkoutId: {
      'box-heavy-bag': { sessionNotes: 'Sharp jab', startTime: '19:00' },
    },
  });

  assert.equal(res.changed, true);
  assert.equal(res.autoLogs.length, 1);

  const log: CompletedBoxingLog = res.autoLogs[0];
  assert.equal(log.id, 'auto-box-2026-12-24-box-heavy-bag');
  assert.equal(log.totalRoundsCompleted, 1);
  assert.match(log.userNotes || '', /Sharp jab/);
  assert.match(log.userNotes || '', /Auto-saved/i);

  for (const key of Object.keys(log)) {
    assert.ok(BOXING_LOG_ALLOWED_KEYS.has(key), `Unexpected boxing log key: ${key}`);
  }

  assert.equal(res.boxingWorkouts[0].drills[0].rounds.every((r) => !r.completed), true);
  assert.equal(res.boxingWorkouts[0].drills[0].warning, 'keep chin tucked');

  const second = buildAutoSavedBoxingLogsAndReset({
    boxingWorkouts: [workout],
    dateKey: '2026-12-24',
    existingLogs: [log],
  });
  assert.equal(second.autoLogs.length, 0);
});

test('dedupe and upsert helpers prevent duplicate logs by id and date', () => {
  const a = { id: '1', val: 'old' };
  const b = { id: '1', val: 'new' };
  const c = { id: '2', val: 'other' };

  assert.deepEqual(upsertLogById([a, c], b), [b, c]);
  assert.deepEqual(dedupeLogsById([b, a, c]), [b, c]);

  const d1 = { id: 'n1', date: '2026-12-24', meals: 3 };
  const d2 = { id: 'n2', date: '2026-12-24', meals: 5 };
  const d3 = { id: 'n3', date: '2026-12-23', meals: 4 };

  assert.deepEqual(upsertLogByDate([d1, d3], d2), [d2, d3]);
  assert.deepEqual(dedupeLogsByDate([d2, d1, d3]), [d2, d3]);
});

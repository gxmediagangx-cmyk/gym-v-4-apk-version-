import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decideSignInReconciliation,
  hasCustomLocalData,
  mergeByKey,
  stripUndefined,
  toSafeFirestoreDocId,
} from './firebase-sync-helpers.ts';
import type {
  AppSettings,
  BoxingWorkout,
  CompletedBoxingLog,
  CompletedSessionLog,
  DailyRoutineItem,
  MealSystem,
  WalkingSession,
  WorkoutSystem,
} from './types.ts';

function getDefaultsBundle() {
  const settings: AppSettings = {
    userName: 'Osama',
    weightUnit: 'kg',
    themeId: 'gold',
    overloadRepStep: 2,
    overloadRepCeiling: 12,
    overloadRepFloor: 8,
    overloadWeightStep: 2.5,
    restTimerEnabled: true,
    defaultRestSeconds: 90,
    restBetweenSetsSeconds: 90,
    restBetweenExercisesSeconds: 150,
    autoStartRestOnCheck: true,
    restTimerStartMinimized: true,
    soundEnabled: true,
    vibrateEnabled: true,
    boxingAudioCuesEnabled: true,
    dailyStepGoal: 10000,
    dailyWaterGoalMl: 3000,
  };

  const workoutSystems: WorkoutSystem[] = [
    {
      id: 'system-aesthetic-4day',
      name: "Osama's High-Intensity Split",
      description: 'Default split',
      isCurrent: true,
      createdAt: '2026-10-01',
      days: [
        {
          id: 'day-chest-back',
          title: 'Day 1: Chest & Back',
          order: 1,
          hasVariations: true,
          activeVariant: 'session1',
          exercises: [
            {
              id: 'ex-cb-flat-bench',
              name: 'Flat Barbell Bench Press',
              category: 'chest',
              targetSets: 3,
              targetReps: 10,
              defaultWeight: 60,
              variant: 'both',
              sets: [{ id: 's1', setNumber: 1, weight: 60, reps: 10, completed: false }],
            },
          ],
        },
      ],
    },
  ];

  const mealSystems: MealSystem[] = [];
  const boxingWorkouts: BoxingWorkout[] = [];
  const dailyRoutines: DailyRoutineItem[] = [
    {
      id: 'dr-m-stretch',
      routineType: 'morning',
      title: 'Dynamic Stretching',
      category: 'stretching',
      durationMinutes: 10,
      completed: false,
      order: 1,
    },
  ];
  const workoutLogs: CompletedSessionLog[] = [];
  const boxingLogs: CompletedBoxingLog[] = [];
  const walkingSessions: WalkingSession[] = [];

  return {
    settings,
    workoutSystems,
    mealSystems,
    boxingWorkouts,
    dailyRoutines,
    workoutLogs,
    boxingLogs,
    walkingSessions,
  };
}

test('stripUndefined removes nested undefined properties without dropping zero, false, or empty strings', () => {
  const input = {
    id: 'ex-1',
    name: 'Incline Dumbbell Press',
    disabled: false,
    defaultWeight: 0,
    notes: '',
    cues: undefined,
    warning: undefined,
    sets: [
      { id: 's1', setNumber: 1, weight: 32.5, reps: 10, completed: true, notes: undefined },
      undefined,
      { id: 's2', setNumber: 2, weight: 0, reps: 0, completed: false, notes: 'drop set' },
    ],
  };

  const cleaned = stripUndefined(input);
  assert.equal('cues' in cleaned, false);
  assert.equal('warning' in cleaned, false);
  assert.equal(cleaned.disabled, false);
  assert.equal(cleaned.defaultWeight, 0);
  assert.equal(cleaned.notes, '');
  assert.equal(cleaned.sets.length, 2);
  assert.equal('notes' in (cleaned.sets[0] as Record<string, unknown>), false);
  assert.equal((cleaned.sets[1] as { notes?: string }).notes, 'drop set');
});

test('toSafeFirestoreDocId produces valid Firestore document IDs', () => {
  assert.equal(toSafeFirestoreDocId('workout/123:session#1'), 'workout_123_session_1');
  assert.equal(toSafeFirestoreDocId('   '), 'doc_1');
  assert.match(toSafeFirestoreDocId('2026-11-24'), /^[a-zA-Z0-9_-]{1,128}$/);
  assert.equal(toSafeFirestoreDocId('a'.repeat(200)).length, 128);
});

test('hasCustomLocalData detects unmodified defaults vs real local customizations', () => {
  const defaults = getDefaultsBundle();

  assert.equal(
    hasCustomLocalData(
      {
        settings: { ...defaults.settings },
        workoutSystems: structuredClone(defaults.workoutSystems),
        mealSystems: structuredClone(defaults.mealSystems),
        boxingWorkouts: structuredClone(defaults.boxingWorkouts),
        dailyRoutines: structuredClone(defaults.dailyRoutines),
        workoutLogs: structuredClone(defaults.workoutLogs),
        boxingLogs: structuredClone(defaults.boxingLogs),
        walkingSessions: structuredClone(defaults.walkingSessions),
        nutritionLogs: [],
        routineLogs: [],
      },
      defaults,
      false
    ),
    false
  );

  // Modified weight/notes or disabled state on a single exercise counts as custom local data
  const modifiedSystems = structuredClone(defaults.workoutSystems);
  modifiedSystems[0].days[0].exercises[0].disabled = true;
  assert.equal(
    hasCustomLocalData(
      {
        settings: { ...defaults.settings },
        workoutSystems: modifiedSystems,
      },
      defaults,
      false
    ),
    true
  );

  // Hand grip reps in daily state counts as custom local data
  assert.equal(
    hasCustomLocalData(
      {
        dailyStates: {
          '2026-11-24': { id: '2026-11-24', date: '2026-11-24', handGripReps: 400 },
        },
      },
      defaults,
      false
    ),
    true
  );
});

test('decideSignInReconciliation protects local offline work, migrates first-time users, and restores empty devices', () => {
  // 1. Brand-new Firebase account + custom local gym weights -> upload local, never wipe
  assert.equal(
    decideSignInReconciliation({
      cloudHasData: false,
      localHasCustomData: true,
      localPendingCount: 0,
      lastSyncedUid: null,
      currentUid: 'user-a',
    }),
    'upload_local_to_cloud'
  );

  // 2. Empty device / cleared phone cache + existing cloud account -> restore from cloud
  assert.equal(
    decideSignInReconciliation({
      cloudHasData: true,
      localHasCustomData: false,
      localPendingCount: 0,
      lastSyncedUid: null,
      currentUid: 'user-a',
    }),
    'restore_cloud_to_local'
  );

  // 3. Same user trained offline in the gym (pending queue > 0) and regained Wi-Fi -> flush pending first
  assert.equal(
    decideSignInReconciliation({
      cloudHasData: true,
      localHasCustomData: true,
      localPendingCount: 4,
      lastSyncedUid: 'user-a',
      currentUid: 'user-a',
    }),
    'flush_pending_then_restore'
  );

  // 4. Switching accounts on shared device -> isolate and load user B cloud data
  assert.equal(
    decideSignInReconciliation({
      cloudHasData: true,
      localHasCustomData: true,
      localPendingCount: 3,
      lastSyncedUid: 'user-a',
      currentUid: 'user-b',
    }),
    'restore_cloud_to_local'
  );

  // 5. Explicit JSON backup import -> upload restored local snapshot to cloud instead of letting older cloud data overwrite it
  assert.equal(
    decideSignInReconciliation({
      cloudHasData: true,
      localHasCustomData: true,
      localPendingCount: 0,
      lastSyncedUid: 'user-a',
      currentUid: 'user-a',
      hasPendingBackupRestore: true,
    }),
    'upload_local_to_cloud'
  );
});

test('mergeByKey preserves unmentioned items, updates matching items, and appends new items', () => {
  const existing = [
    { id: 'split-1', name: 'Low Intensity Osama' },
    { id: 'split-2', name: 'High Intensity Old' },
    { id: 'split-3', name: 'PPL Old' },
  ];
  const incoming = [
    { id: 'split-2', name: 'High Intensity Updated' },
    { id: 'split-3', name: 'PPL Updated' },
    { id: 'split-4', name: 'Custom Split' },
  ];

  assert.deepEqual(
    mergeByKey(existing, incoming, (item) => item.id),
    [
      { id: 'split-1', name: 'Low Intensity Osama' },
      { id: 'split-2', name: 'High Intensity Updated' },
      { id: 'split-3', name: 'PPL Updated' },
      { id: 'split-4', name: 'Custom Split' },
    ]
  );
});

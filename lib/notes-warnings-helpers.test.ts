import test from 'node:test';
import assert from 'node:assert/strict';
import {
  migrateBoxingDrillCuesFromNotes,
  migrateRoutineCuesFromNotes,
  resolveBoxingDrillsOnSessionComplete,
  resolveGymExercisesOnSessionComplete,
  resolveRoutineWarningsOnSave,
  rolloverTemporaryNotesForNewDay,
} from './notes-warnings-helpers.ts';
import type {
  BoxingDrill,
  BoxingWorkout,
  DailyRoutineItem,
  Exercise,
  WorkoutSystem,
} from './types.ts';

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'ex-1',
    name: 'Bench Press',
    category: 'chest',
    targetSets: 3,
    targetReps: 10,
    defaultWeight: 60,
    cues: '• Arch upper back\n• Control 2s descent',
    notes: 'Felt strong on set 2',
    sets: [{ id: 's1', setNumber: 1, weight: 60, reps: 10, completed: true }],
    ...overrides,
  };
}

function makeDrill(overrides: Partial<BoxingDrill> = {}): BoxingDrill {
  return {
    id: 'bdrill-1',
    name: 'Technique Bag Rounds',
    category: 'bagwork',
    mode: 'solo',
    roundDurationSeconds: 120,
    restSeconds: 60,
    intensity: 'technical',
    comboOrCues: '• Jab – Cross – Hook\n• Pivot out cleanly',
    notes: 'Sharp exits today',
    rounds: [
      {
        id: 'br-1',
        roundNumber: 1,
        durationSeconds: 120,
        restSeconds: 60,
        completed: true,
        focusCombo: '1-2-3-Pivot',
        notes: 'Keep chin tucked on round 1',
      },
    ],
    ...overrides,
  };
}

function makeRoutine(overrides: Partial<DailyRoutineItem> = {}): DailyRoutineItem {
  return {
    id: 'dr-1',
    routineType: 'morning',
    title: 'Full Body Dynamic Stretching',
    category: 'stretching',
    cues: '• Hamstrings & hip flexors',
    notes: 'Tight left hip today',
    completed: true,
    order: 1,
    ...overrides,
  };
}

test('rolloverTemporaryNotesForNewDay resets only temporary notes on a new fitness day while preserving cues and warnings', () => {
  const workoutSystems: WorkoutSystem[] = [
    {
      id: 'sys-1',
      name: 'Split',
      description: '',
      isCurrent: true,
      createdAt: '2026-01-01',
      days: [
        {
          id: 'd1',
          title: 'Day 1',
          order: 1,
          exercises: [makeExercise({ warning: 'Left shoulder tweaky' })],
        },
      ],
    },
  ];
  const boxingWorkouts: BoxingWorkout[] = [
    {
      id: 'boxing-speed-coordination',
      name: 'Speed Boxing',
      description: '',
      mode: 'solo',
      defaultRoundSeconds: 120,
      defaultRestSeconds: 60,
      drills: [makeDrill({ warning: 'Do not cross feet' })],
    },
  ];
  const dailyRoutines: DailyRoutineItem[] = [
    makeRoutine({ warning: 'Warm up lower back slowly' }),
  ];

  // First time initialization (null lastDateKey) does not wipe existing today notes
  const initRun = rolloverTemporaryNotesForNewDay({
    workoutSystems,
    boxingWorkouts,
    dailyRoutines,
    lastDateKey: null,
    todayDateKey: '2026-12-17',
  });
  assert.equal(initRun.shouldClearDrafts, false);
  assert.equal(initRun.workoutSystems[0].days[0].exercises[0].notes, 'Felt strong on set 2');

  // New day rollover clears notes everywhere while leaving cues, combos, and warnings untouched
  const rollover = rolloverTemporaryNotesForNewDay({
    workoutSystems,
    boxingWorkouts,
    dailyRoutines,
    lastDateKey: '2026-12-16',
    todayDateKey: '2026-12-17',
  });

  assert.equal(rollover.shouldClearDrafts, true);
  assert.equal(rollover.workoutsChanged, true);
  assert.equal(rollover.boxingChanged, true);
  assert.equal(rollover.routinesChanged, true);

  const gymEx = rollover.workoutSystems[0].days[0].exercises[0];
  assert.equal(gymEx.notes, '');
  assert.equal(gymEx.cues, '• Arch upper back\n• Control 2s descent');
  assert.equal(gymEx.warning, 'Left shoulder tweaky');

  const boxDrill = rollover.boxingWorkouts[0].drills[0];
  assert.equal(boxDrill.notes, undefined);
  assert.equal(boxDrill.rounds[0].notes, undefined);
  assert.equal(boxDrill.comboOrCues, '• Jab – Cross – Hook\n• Pivot out cleanly');
  assert.equal(boxDrill.rounds[0].focusCombo, '1-2-3-Pivot');
  assert.equal(boxDrill.warning, 'Do not cross feet');

  const routine = rollover.dailyRoutines[0];
  assert.equal(routine.notes, undefined);
  assert.equal(routine.cues, '• Hamstrings & hip flexors');
  assert.equal(routine.warning, 'Warm up lower back slowly');
});

test('migrateRoutineCuesFromNotes extracts stock static routine cues out of temporary notes', () => {
  const legacyItem: DailyRoutineItem = {
    id: 'dr-m-abs',
    routineType: 'morning',
    title: 'Morning Ab Circuit',
    category: 'abs',
    notes: 'Planks (60s), Hanging Leg Raises (15 reps), and Bicycle Crunches (20 reps)',
    completed: false,
    order: 2,
  };
  const customNoteItem: DailyRoutineItem = {
    id: 'dr-custom',
    routineType: 'morning',
    title: 'Hip Opener',
    category: 'mobility',
    cues: '• Tall chest',
    notes: 'Felt tighter on right side today',
    completed: false,
    order: 3,
  };

  const res = migrateRoutineCuesFromNotes([legacyItem, customNoteItem]);
  assert.equal(res.migrated, true);
  assert.equal(res.routines[0].notes, undefined);
  assert.ok(res.routines[0].cues?.includes('Plank: 60s hold'));
  // User real session note stays untouched
  assert.equal(res.routines[1].notes, 'Felt tighter on right side today');
  assert.equal(res.routines[1].cues, '• Tall chest');
});

test('resolveBoxingDrillsOnSessionComplete clears temporary notes and resets warnings on the next matching session', () => {
  // Session 1 adds warning inside boxsess-1
  const drillsSession1 = [
    makeDrill({
      warning: 'Keep left elbow tucked',
      warningCreatedWorkoutId: 'boxing-speed-coordination',
      warningSessionLogId: 'boxsess-1',
    }),
  ];

  // Saving Session 1 keeps warning so you see it before/during Session 2, while clearing temporary notes
  const afterSession1 = resolveBoxingDrillsOnSessionComplete({
    drills: drillsSession1,
    completedWorkoutId: 'boxing-speed-coordination',
    currentSessionLogId: 'boxsess-1',
  });
  assert.equal(afterSession1[0].warning, 'Keep left elbow tucked');
  assert.equal(afterSession1[0].notes, undefined);
  assert.equal(afterSession1[0].comboOrCues, '• Jab – Cross – Hook\n• Pivot out cleanly');
  assert.equal(afterSession1[0].rounds[0].completed, false);

  // Completing a DIFFERENT workout (Default Boxing) does NOT wipe Speed Boxing warning
  const afterOtherWorkout = resolveBoxingDrillsOnSessionComplete({
    drills: afterSession1,
    completedWorkoutId: 'boxing-solo-bag-footwork',
    currentSessionLogId: 'boxsess-2',
  });
  assert.equal(afterOtherWorkout[0].warning, 'Keep left elbow tucked');

  // Completing Speed Boxing again (Session 2: boxsess-3) auto-resets the prior warning!
  const afterSession2 = resolveBoxingDrillsOnSessionComplete({
    drills: afterSession1,
    completedWorkoutId: 'boxing-speed-coordination',
    currentSessionLogId: 'boxsess-3',
  });
  assert.equal(afterSession2[0].warning, undefined);
  assert.equal(afterSession2[0].warningSessionLogId, undefined);
});

test('resolveGymExercisesOnSessionComplete protects current session warning and resets prior cycle warning', () => {
  const exercises = [
    makeExercise({
      id: 'ex-current',
      warning: 'New shoulder caution',
      warningCreatedDayId: 'day-1',
      warningCreatedVariant: 'session1',
      warningSessionLogId: 'sess-now',
    }),
    makeExercise({
      id: 'ex-old',
      warning: 'Old elbow caution',
      warningCreatedDayId: 'day-1',
      warningCreatedVariant: 'session1',
      warningSessionLogId: 'sess-last-week',
    }),
  ];

  const resolved = resolveGymExercisesOnSessionComplete({
    exercises,
    day: { id: 'day-1', hasVariations: true },
    completedLogId: 'sess-now',
    completedVariant: 'session1',
  });

  assert.equal(resolved[0].warning, 'New shoulder caution');
  assert.equal(resolved[0].notes, '');
  assert.equal(resolved[0].cues, '• Arch upper back\n• Control 2s descent');

  assert.equal(resolved[1].warning, undefined);
  assert.equal(resolved[1].notes, '');
  assert.equal(resolved[1].cues, '• Arch upper back\n• Control 2s descent');
});

test('resolveRoutineWarningsOnSave keeps today warning and clears previous day warning when training again', () => {
  const routines = [
    makeRoutine({ id: 'dr-today', warning: 'Protect ankle today' }),
    makeRoutine({ id: 'dr-prev', warning: 'Old knee tweak' }),
  ];

  const res = resolveRoutineWarningsOnSave({
    routines,
    warningMeta: {
      'dr-today': { createdDateKey: '2026-12-17', sessionId: 'r-sess-1' },
      'dr-prev': { createdDateKey: '2026-12-16', sessionId: 'r-sess-0' },
    },
    todayDateKey: '2026-12-17',
    currentSessionId: 'r-sess-1',
  });

  assert.equal(res.clearedCount, 1);
  assert.equal(res.routines[0].warning, 'Protect ankle today');
  assert.equal(res.routines[1].warning, undefined);
  assert.equal(res.nextWarningMeta['dr-prev'], undefined);
  assert.ok(res.nextWarningMeta['dr-today']);
});

test('migrateBoxingDrillCuesFromNotes clears duplicate cue text from temporary notes while preserving real notes', () => {
  const workouts: BoxingWorkout[] = [
    {
      id: 'boxing-solo-bag-footwork',
      name: 'Default Boxing',
      description: '',
      mode: 'solo',
      defaultRoundSeconds: 120,
      defaultRestSeconds: 60,
      drills: [
        makeDrill({
          id: 'jump-rope-dup',
          comboOrCues: 'Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
          notes: 'Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
        }),
        makeDrill({
          id: 'legacy-cue-only-in-notes',
          comboOrCues: undefined,
          notes: '• Keep chin tucked\n• Snap jab back to cheek',
        }),
        makeDrill({
          id: 'real-session-feedback',
          comboOrCues: '• Snap jab cleanly',
          notes: 'Tripped twice in round 2 when breathing got heavy',
        }),
      ],
    },
  ];

  const res = migrateBoxingDrillCuesFromNotes(workouts);
  assert.equal(res.migrated, true);
  assert.equal(res.workouts[0].drills[0].notes, undefined);
  assert.equal(
    res.workouts[0].drills[0].comboOrCues,
    'Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.'
  );
  assert.equal(res.workouts[0].drills[1].notes, undefined);
  assert.equal(
    res.workouts[0].drills[1].comboOrCues,
    '• Keep chin tucked\n• Snap jab back to cheek'
  );
  assert.equal(
    res.workouts[0].drills[2].notes,
    'Tripped twice in round 2 when breathing got heavy'
  );
});

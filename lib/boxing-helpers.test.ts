import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BOXING_WORKOUT_ID,
  REMOVED_BOXING_TEMPLATE_ID,
  REMOVED_SAMPLE_BOXING_LOG_ID,
  SPEED_BOXING_WORKOUT_ID,
  computePhaseEndTimestamp,
  computeRemainingSecondsFromEnd,
  createSpeedBoxingWorkoutTemplate,
  detectWorkAudioCue,
  getBoxingSessionKind,
  reconcileBoxingLogsCleanup,
  reconcileBoxingWorkoutsCatalog,
  reconcileDefaultBoxingRoutineUpdate,
} from './boxing-helpers.ts';
import type { BoxingWorkout, CompletedBoxingLog } from './types.ts';

function makeMinimalDefaultWorkout(customName?: string): BoxingWorkout {
  return {
    id: DEFAULT_BOXING_WORKOUT_ID,
    name: customName || 'Boxing — Power, Speed, Fitness, and Abs',
    description: 'Default boxing session',
    mode: 'solo',
    defaultRoundSeconds: 120,
    defaultRestSeconds: 60,
    drills: [
      {
        id: 'bdrill-fri-1',
        name: 'Jump Rope',
        category: 'warmup',
        mode: 'solo',
        roundDurationSeconds: 60,
        restSeconds: 30,
        intensity: 'fast',
        rounds: [
          {
            id: 'br-fri-1-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
          },
        ],
      },
    ],
  };
}

function makeStockPartnerTemplate(): BoxingWorkout {
  return {
    id: REMOVED_BOXING_TEMPLATE_ID,
    name: 'Partner Pads, Counter Drills & Technical Spar',
    description: 'Legacy template',
    mode: 'partner',
    defaultRoundSeconds: 180,
    defaultRestSeconds: 60,
    drills: [
      {
        id: 'bdrill-p1',
        name: 'Partner Distance Control',
        category: 'footwork',
        mode: 'partner',
        roundDurationSeconds: 180,
        restSeconds: 60,
        intensity: 'technical',
        rounds: [{ id: 'br-p1-1', roundNumber: 1, durationSeconds: 180, restSeconds: 60, completed: false }],
      },
      {
        id: 'bdrill-p2',
        name: 'Pad / Mitt Work',
        category: 'padwork',
        mode: 'partner',
        roundDurationSeconds: 180,
        restSeconds: 60,
        intensity: 'fast',
        rounds: [{ id: 'br-p2-1', roundNumber: 1, durationSeconds: 180, restSeconds: 60, completed: false }],
      },
    ],
  };
}

test('createSpeedBoxingWorkoutTemplate covers all 8 user-specified Speed Boxing sections without weighted punches', () => {
  const speed = createSpeedBoxingWorkoutTemplate();
  assert.equal(speed.id, SPEED_BOXING_WORKOUT_ID);
  assert.equal(speed.drills.length, 9); // Sections 1-6 + Section 7 split into 2 abs exercises + Section 8 Cool-Down

  const names = speed.drills.map((d) => d.name);
  assert.deepEqual(names, [
    'Quick Warm-Up',
    'Jump Rope',
    'Bag Warm-Up and Footwork',
    'Racquetball Catch Drill',
    'Technique Bag Rounds',
    'Speed Bursts on the Bag',
    'Kneeling Rope Cable Crunch',
    'Hanging Leg Raise',
    'Cool-Down',
  ]);

  // Every drill includes solo <-> partner swap info
  for (const d of speed.drills) {
    assert.ok(d.partnerAlternativeName, `${d.name} must have partnerAlternativeName`);
    assert.ok(d.partnerAlternativeCues, `${d.name} must have partnerAlternativeCues`);
  }

  // No weighted punches anywhere in punch drills
  const punchDrills = speed.drills.filter((d) => d.category !== 'conditioning');
  for (const pd of punchDrills) {
    assert.notEqual(pd.trackingMode, 'weight_time');
    assert.equal(pd.defaultWeight, undefined);
    assert.equal(pd.name.toLowerCase().includes('weighted'), false);
  }

  // Exact timings & round counts check
  assert.equal(speed.drills[0].rounds.length, 1);
  assert.equal(speed.drills[0].roundDurationSeconds, 180);
  assert.equal(speed.drills[1].rounds.length, 3);
  assert.equal(speed.drills[1].roundDurationSeconds, 60);
  assert.equal(speed.drills[2].rounds.length, 2);
  assert.equal(speed.drills[2].roundDurationSeconds, 120);
  assert.equal(speed.drills[3].rounds.length, 3);
  assert.equal(speed.drills[3].roundDurationSeconds, 30);
  assert.equal(speed.drills[3].mode, 'partner');
  assert.equal(speed.drills[4].rounds.length, 4);
  assert.equal(speed.drills[4].roundDurationSeconds, 120);
  assert.equal(speed.drills[4].restSeconds, 60);
  assert.equal(speed.drills[5].rounds.length, 4);
  assert.equal(speed.drills[5].roundDurationSeconds, 60);
  assert.equal(speed.drills[5].restSeconds, 60);
  assert.equal(speed.drills[6].trackingMode, 'weight_reps');
  assert.equal(speed.drills[6].rounds.length, 2);
  assert.equal(speed.drills[7].trackingMode, 'reps');
  assert.equal(speed.drills[7].rounds.length, 2);
  assert.equal(speed.drills[8].rounds.length, 1);
  assert.equal(speed.drills[8].roundDurationSeconds, 300);

  // Firestore Rules byte-limit sanity check (<= 160 bytes name, <= 1000 bytes description, <= 50 drills)
  assert.ok(Buffer.byteLength(speed.name, 'utf8') <= 160);
  assert.ok(Buffer.byteLength(speed.description, 'utf8') <= 1000);
  assert.ok(speed.drills.length <= 50);
});

test('reconcileBoxingWorkoutsCatalog keeps customized Default Boxing, seeds Speed Boxing, and strips uncustomized partner template', () => {
  const customDefault = makeMinimalDefaultWorkout();
  customDefault.drills[0].notes = 'User custom note preserved';
  const partnerTemplate = makeStockPartnerTemplate();
  const speedTemplate = createSpeedBoxingWorkoutTemplate();
  const fallbackDefault = makeMinimalDefaultWorkout('Fallback Default');

  const res = reconcileBoxingWorkoutsCatalog([customDefault, partnerTemplate], {
    defaultWorkout: fallbackDefault,
    speedWorkout: speedTemplate,
  });

  assert.equal(res.changed, true);
  assert.equal(res.seededSpeed, true);
  assert.equal(res.removedPartnerTemplate, true);
  assert.equal(res.workouts.length, 2);
  assert.equal(res.workouts[0].id, DEFAULT_BOXING_WORKOUT_ID);
  assert.equal(res.workouts[0].drills[0].notes, 'User custom note preserved');
  assert.equal(res.workouts[1].id, SPEED_BOXING_WORKOUT_ID);

  // Running a second time is a pure no-op and keeps Speed Boxing edits untouched
  res.workouts[1].drills[0].notes = 'Speed warm-up customized';
  const second = reconcileBoxingWorkoutsCatalog(res.workouts, {
    defaultWorkout: fallbackDefault,
    speedWorkout: speedTemplate,
  });
  assert.equal(second.changed, false);
  assert.equal(second.workouts.length, 2);
  assert.equal(second.workouts[1].drills[0].notes, 'Speed warm-up customized');
});

test('reconcileBoxingLogsCleanup removes synthetic sample log while keeping real logs', () => {
  const sampleLog: CompletedBoxingLog = {
    id: REMOVED_SAMPLE_BOXING_LOG_ID,
    workoutId: DEFAULT_BOXING_WORKOUT_ID,
    workoutName: 'Sample',
    mode: 'solo',
    completedAt: '2026-10-04T19:15:00.000Z',
    durationMinutes: 48,
    totalRoundsCompleted: 13,
    totalDrillsCompleted: 4,
    drills: [],
  };
  const realLog: CompletedBoxingLog = {
    ...sampleLog,
    id: 'boxlog-1794004680656',
    completedAt: '2026-11-06T22:38:00.656Z',
  };

  const cleaned = reconcileBoxingLogsCleanup([realLog, sampleLog]);
  assert.equal(cleaned.changed, true);
  assert.deepEqual(
    cleaned.logs.map((l) => l.id),
    ['boxlog-1794004680656']
  );
});

test('getBoxingSessionKind classifies default, speed, and custom sessions accurately', () => {
  assert.equal(getBoxingSessionKind({ id: DEFAULT_BOXING_WORKOUT_ID }), 'default');
  assert.equal(getBoxingSessionKind({ id: SPEED_BOXING_WORKOUT_ID }), 'speed');
  assert.equal(
    getBoxingSessionKind({ workoutId: 'custom-1', workoutName: 'Speed Boxing — Coordination' }),
    'speed'
  );
  assert.equal(getBoxingSessionKind({ id: 'custom-abc', name: 'Friday Sparring' }), 'custom');
});

test('wall-clock timer math and audio cue threshold crossing work reliably across background delays', () => {
  const end = computePhaseEndTimestamp(60, 10000);
  assert.equal(end, 70000);
  assert.equal(computeRemainingSecondsFromEnd(end, 10000), 60);
  assert.equal(computeRemainingSecondsFromEnd(end, 25500), 45);
  assert.equal(computeRemainingSecondsFromEnd(end, 90000), 0);

  // Crossing halfway threshold (e.g., 60s round -> halfway = 30s), even with a 2s jump
  assert.equal(
    detectWorkAudioCue({
      prevSeconds: 32,
      nextSeconds: 30,
      roundDuration: 60,
      phase: 'work',
      soundEnabled: true,
      audioCuesEnabled: true,
    }),
    'halfway'
  );

  // Crossing 15s sprint threshold on >= 45s round
  assert.equal(
    detectWorkAudioCue({
      prevSeconds: 16,
      nextSeconds: 15,
      roundDuration: 60,
      phase: 'work',
      soundEnabled: true,
      audioCuesEnabled: true,
    }),
    'sprint'
  );

  // Crossing 10s clapper warning
  assert.equal(
    detectWorkAudioCue({
      prevSeconds: 12,
      nextSeconds: 10,
      roundDuration: 60,
      phase: 'work',
      soundEnabled: true,
      audioCuesEnabled: false,
    }),
    'clapper'
  );

  // Should never fire during rest or when countdown stays above/below without crossing
  assert.equal(
    detectWorkAudioCue({
      prevSeconds: 10,
      nextSeconds: 9,
      roundDuration: 60,
      phase: 'work',
      soundEnabled: true,
      audioCuesEnabled: true,
    }),
    null
  );
  assert.equal(
    detectWorkAudioCue({
      prevSeconds: 12,
      nextSeconds: 10,
      roundDuration: 60,
      phase: 'rest',
      soundEnabled: true,
      audioCuesEnabled: true,
    }),
    null
  );
});

test('reconcileDefaultBoxingRoutineUpdate updates Default Boxing drills, keeps Speed Boxing untouched, and preserves weights/notes', () => {
  const existingDefault: BoxingWorkout = {
    id: DEFAULT_BOXING_WORKOUT_ID,
    name: 'Boxing — Power, Speed, Fitness, and Abs',
    description: 'Old',
    mode: 'solo',
    defaultRoundSeconds: 120,
    defaultRestSeconds: 60,
    drills: [
      {
        id: 'bdrill-fri-1',
        name: 'Jump Rope',
        category: 'warmup',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 30,
        intensity: 'fast',
        notes: 'Check wrist tape today',
        rounds: [{ id: 'br-fri-1-1', roundNumber: 1, durationSeconds: 60, restSeconds: 30, completed: false }],
      },
      {
        id: 'bdrill-fri-10',
        name: 'Decline-Bench Russian Twist',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'weight_reps',
        defaultWeight: 15,
        defaultReps: 20,
        roundDurationSeconds: 60,
        restSeconds: 120,
        intensity: 'conditioning',
        rounds: [
          { id: 'br-fri-10-1', roundNumber: 1, weight: 15, targetWeight: 15, reps: 20, targetReps: 20, durationSeconds: 60, restSeconds: 120, completed: false },
        ],
      },
      {
        id: 'bdrill-fri-12',
        name: 'Standing weighted blade side bend',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'weight_reps',
        defaultWeight: 20,
        defaultReps: 12,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        rounds: [],
      },
    ],
  };

  const updatedTemplate: BoxingWorkout = {
    id: DEFAULT_BOXING_WORKOUT_ID,
    name: 'Boxing — Power, Speed, Fitness, and Abs',
    description: 'New Default Friday Boxing',
    mode: 'solo',
    defaultRoundSeconds: 120,
    defaultRestSeconds: 60,
    drills: [
      {
        id: 'bdrill-fri-1',
        name: 'Jump Rope',
        category: 'warmup',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 30,
        intensity: 'fast',
        rounds: [{ id: 'br-fri-1-1', roundNumber: 1, durationSeconds: 60, restSeconds: 30, completed: false }],
      },
      {
        id: 'bdrill-fri-10',
        name: 'Russian Twists',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'weight_reps',
        defaultWeight: 10,
        defaultReps: 18,
        roundDurationSeconds: 60,
        restSeconds: 120,
        intensity: 'conditioning',
        rounds: [
          { id: 'br-fri-10-1', roundNumber: 1, weight: 10, targetWeight: 10, reps: 18, targetReps: 18, durationSeconds: 60, restSeconds: 120, completed: false },
        ],
      },
      {
        id: 'bdrill-fri-13',
        name: 'Flat Double Crunch',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 18,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        rounds: [{ id: 'br-fri-13-1', roundNumber: 1, reps: 18, targetReps: 18, durationSeconds: 60, restSeconds: 60, completed: false }],
      },
    ],
  };

  const speed = createSpeedBoxingWorkoutTemplate();
  speed.drills[0].notes = 'Keep speed untouched';

  const result = reconcileDefaultBoxingRoutineUpdate([existingDefault, speed], updatedTemplate);
  assert.equal(result.changed, true);
  assert.equal(result.workouts.length, 2);

  const nextDefault = result.workouts[0];
  assert.equal(nextDefault.drills.some((d) => d.id === 'bdrill-fri-12'), false);
  assert.equal(nextDefault.drills.some((d) => d.id === 'bdrill-fri-13'), true);
  assert.equal(nextDefault.drills[0].notes, 'Check wrist tape today');
  assert.equal(nextDefault.drills[1].name, 'Russian Twists');
  assert.equal(nextDefault.drills[1].defaultWeight, 15);
  assert.equal(nextDefault.drills[1].rounds[0].weight, 15);
  assert.equal(result.workouts[1].id, SPEED_BOXING_WORKOUT_ID);
  assert.equal(result.workouts[1].drills[0].notes, 'Keep speed untouched');
});


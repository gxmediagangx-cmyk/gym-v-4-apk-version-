import type { BoxingWorkout, CompletedBoxingLog } from './types';

export const DEFAULT_BOXING_WORKOUT_ID = 'boxing-solo-bag-footwork';
export const SPEED_BOXING_WORKOUT_ID = 'boxing-speed-coordination';
export const REMOVED_BOXING_TEMPLATE_ID = 'boxing-partner-pads-drills';
export const REMOVED_SAMPLE_BOXING_LOG_ID = 'boxing-log-sample-1';

export type BoxingSessionKind = 'default' | 'speed' | 'custom';

export function getBoxingSessionKind(input: {
  id?: string;
  workoutId?: string;
  name?: string;
  workoutName?: string;
}): BoxingSessionKind {
  const id = (input.id || input.workoutId || '').trim();
  const lowerName = (input.name || input.workoutName || '').trim().toLowerCase();

  if (id === SPEED_BOXING_WORKOUT_ID || lowerName.includes('speed boxing')) {
    return 'speed';
  }
  if (
    id === DEFAULT_BOXING_WORKOUT_ID ||
    lowerName.includes('power, speed, fitness') ||
    lowerName.includes('default boxing')
  ) {
    return 'default';
  }
  return 'custom';
}

const LEGACY_PARTNER_TEMPLATE_DRILL_IDS = new Set([
  'bdrill-p1',
  'bdrill-p2',
  'bdrill-p3',
  'bdrill-p4',
]);

/**
 * Checks whether a workout is the untouched stock `boxing-partner-pads-drills` template
 * so migrating to the 2-version Boxing Hub removes only the unused template cleanly.
 */
export function isUncustomizedRemovedTemplate(workout: BoxingWorkout): boolean {
  if (workout.id !== REMOVED_BOXING_TEMPLATE_ID) return false;
  if (!workout.drills || workout.drills.length === 0) return true;
  if (workout.drills.length > 4) return false;
  return workout.drills.every((d) => LEGACY_PARTNER_TEMPLATE_DRILL_IDS.has(d.id));
}

export function createSpeedBoxingWorkoutTemplate(): BoxingWorkout {
  return {
    id: SPEED_BOXING_WORKOUT_ID,
    name: 'Speed Boxing — Technique, Coordination & Speed',
    description:
      'Focus: Technique, coordination, and speed (1–2x/wk rotation). Keep punches crisp; do not turn this into a power session. No weighted punches — gym training covers strength.',
    mode: 'solo',
    defaultRoundSeconds: 120,
    defaultRestSeconds: 60,
    drills: [
      {
        id: 'bdrill-spd-1',
        name: 'Quick Warm-Up',
        category: 'warmup',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 180,
        restSeconds: 30,
        intensity: 'technical',
        comboOrCues:
          '• Shoulder & wrist circles\n• Easy movement in boxing stance (3 min)',
        partnerAlternativeName: 'Partner Warm-Up: Stance & Shoulder Tag',
        partnerAlternativeCues:
          '• Shoulder & wrist circles\n• Light boxing stance movement + shoulder touches',
        rounds: [
          {
            id: 'br-spd-1-1',
            roundNumber: 1,
            durationSeconds: 180,
            restSeconds: 30,
            completed: false,
            focusCombo:
              '• Shoulder & wrist circles\n• Easy boxing stance movement (3 min)',
          },
        ],
      },
      {
        id: 'bdrill-spd-2',
        name: 'Jump Rope',
        category: 'warmup',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 30,
        intensity: 'fast',
        comboOrCues:
          '• 3 × 1 min (30s rest)\n• Start relaxed; gradually build pace',
        partnerAlternativeName: 'Partner Jump Rope Pacing',
        partnerAlternativeCues:
          '• 3 × 1 min (30s rest)\n• Match relaxed tempo side by side; build pace',
        rounds: [
          {
            id: 'br-spd-2-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo: '• Basic bounce\n• Relaxed rhythm',
          },
          {
            id: 'br-spd-2-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo: '• Boxer step\n• Light on balls of feet, loose shoulders',
          },
          {
            id: 'br-spd-2-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo: '• Stepping jump\n• Gradually build clean pace',
          },
        ],
      },
      {
        id: 'bdrill-spd-3',
        name: 'Bag Warm-Up and Footwork',
        category: 'footwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 30,
        intensity: 'technical',
        comboOrCues:
          '• 2 × 2 min (30s rest)\n• Crisp light punches; stay loose',
        partnerAlternativeName: 'Partner Footwork & Light Range Catch',
        partnerAlternativeCues:
          '• R1: Mirror forward/back/lateral steps + light jabs\n• R2: Light jab-cross on gloves → L-step → reset',
        rounds: [
          {
            id: 'br-spd-3-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 30,
            completed: false,
            focusCombo:
              '• Move forward, back, side to side\n• Add light crisp jabs',
          },
          {
            id: 'br-spd-3-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 30,
            completed: false,
            focusCombo:
              '• Light Jab – Cross → L-step exit → Reset\n• Keep punches easy',
          },
        ],
      },
      {
        id: 'bdrill-spd-4',
        name: 'Racquetball Catch Drill',
        category: 'partner-drill',
        mode: 'partner',
        trackingMode: 'time',
        roundDurationSeconds: 30,
        restSeconds: 30,
        intensity: 'fast',
        comboOrCues:
          '• Boxing stance · Partner tosses at chest level (left/right)\n• Catch 1 hand → snap back to guard · Alternate hands',
        warning:
          'Keep tosses away from face. Aim for clean catches before speed.',
        partnerAlternativeName: 'Solo Wall Bounce / Self-Toss Catch Drill',
        partnerAlternativeCues:
          '• Boxing stance · Self-toss / bounce off wall at chest level\n• Catch 1 hand → snap back to guard · Alternate hands',
        rounds: [
          {
            id: 'br-spd-4-1',
            roundNumber: 1,
            durationSeconds: 30,
            restSeconds: 30,
            completed: false,
            focusCombo:
              '• Chest-level toss slightly left/right\n• 1-hand catch → snap to guard · Alternate',
          },
          {
            id: 'br-spd-4-2',
            roundNumber: 2,
            durationSeconds: 30,
            restSeconds: 30,
            completed: false,
            focusCombo:
              '• Stay balanced in stance\n• Crisp guard return between catches',
          },
          {
            id: 'br-spd-4-3',
            roundNumber: 3,
            durationSeconds: 30,
            restSeconds: 30,
            completed: false,
            focusCombo:
              '• Clean catches first, then quicker reaction\n• Keep tosses away from face',
          },
        ],
      },
      {
        id: 'bdrill-spd-5',
        name: 'Technique Bag Rounds',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 60,
        intensity: 'technical',
        comboOrCues:
          '• 4 × 2 min (60s rest) · Controlled pace\n• Reset stance cleanly between reps',
        warning:
          'Do not cross feet or switch stances on pivots/step-arounds. Keep eyes up on body shots.',
        partnerAlternativeName: 'Partner Mitts & Hook-Cue Technique Rounds',
        partnerAlternativeCues:
          '• Mitts at controlled pace · Partner cues R2 hook roll live\n• Clean exits · Reset stance between reps',
        rounds: [
          {
            id: 'br-spd-5-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Jab – Jab – Cross – Lead Hook – Pivot Left\n• Lead hook flows into left pivot; feet apart as rear foot follows',
          },
          {
            id: 'br-spd-5-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Jab – Cross – Lead Hook – Roll Left (Hook Cue) – Lead Shovel Hook (Body)\n• Roll off coach/partner cue (if solo: slow rehearsal only)',
          },
          {
            id: 'br-spd-5-3',
            roundNumber: 3,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Jab – Cross – Body Jab – Cross – Lead Hook – Pivot Right\n• Bend knees for body jab · Keep eyes up',
          },
          {
            id: 'br-spd-5-4',
            roundNumber: 4,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Step-In Jab – Rear Shovel Hook (Body) – Lead Hook (Head) – Cross – Step Right\n• Cross back to guard → diagonal right-foot step → bring left foot around',
          },
        ],
      },
      {
        id: 'bdrill-spd-6',
        name: 'Speed Bursts on the Bag',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues:
          '• 4 cycles/rd: 8s fast light punches + 7s move & reset\n• Step back: rear foot moves first, lead foot follows',
        warning:
          'Punch fast without pushing the bag. Stop burst if balance or form breaks.',
        partnerAlternativeName: 'Partner Mitts: 8s Speed Burst Intervals',
        partnerAlternativeCues:
          '• 4 cycles/rd: 8s fast crisp mitts + 7s reset\n• Rear foot steps back first on Step Back',
        rounds: [
          {
            id: 'br-spd-6-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Jab – Jab – Cross – Jab – Step Back\n• 4 × (8s fast light punches + 7s reset)',
          },
          {
            id: 'br-spd-6-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Jab – Cross – Lead Hook\n• 4 × (8s fast light punches + 7s reset)',
          },
          {
            id: 'br-spd-6-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Jab – Cross – Body Jab – Cross\n• 4 × (8s fast light punches + 7s reset)',
          },
          {
            id: 'br-spd-6-4',
            roundNumber: 4,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Jab – Cross – Jab – Cross – Jab – Step Back\n• 4 × (8s fast light punches + 7s reset)',
          },
        ],
      },
      {
        id: 'bdrill-spd-7a',
        name: 'Kneeling Rope Cable Crunch',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'weight_reps',
        defaultReps: 12,
        defaultWeight: 20,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: '• 2 × 10–15 controlled reps\n• Flex spine smoothly; hips steady',
        partnerAlternativeName: 'Kneeling Rope Cable Crunch',
        partnerAlternativeCues: '• 2 × 10–15 controlled reps\n• Flex spine smoothly; hips steady',
        rounds: [
          {
            id: 'br-spd-7a-1',
            roundNumber: 1,
            reps: 12,
            targetReps: 12,
            weight: 20,
            targetWeight: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: '• 10–15 controlled reps\n• Smooth spinal flexion, steady hips',
          },
          {
            id: 'br-spd-7a-2',
            roundNumber: 2,
            reps: 12,
            targetReps: 12,
            weight: 20,
            targetWeight: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: '• 10–15 controlled reps\n• Controlled eccentric return',
          },
        ],
      },
      {
        id: 'bdrill-spd-7b',
        name: 'Hanging Leg Raise',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 10,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: '• 2 × 6–12 controlled reps\n• Strict tempo, zero momentum',
        warning: 'Do not swing — control both the lift and the lower.',
        partnerAlternativeName: 'Hanging Leg Raise',
        partnerAlternativeCues: '• 2 × 6–12 controlled reps\n• Strict tempo, zero momentum',
        rounds: [
          {
            id: 'br-spd-7b-1',
            roundNumber: 1,
            reps: 10,
            targetReps: 10,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: '• 6–12 controlled reps\n• Zero swing',
          },
          {
            id: 'br-spd-7b-2',
            roundNumber: 2,
            reps: 10,
            targetReps: 10,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: '• 6–12 controlled reps\n• Slow controlled lower',
          },
        ],
      },
      {
        id: 'bdrill-spd-8',
        name: 'Cool-Down',
        category: 'warmup',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 300,
        restSeconds: 30,
        intensity: 'technical',
        comboOrCues:
          '• 5 min easy walking\n• Relaxed shoulder, arm & hip circles',
        partnerAlternativeName: 'Partner Cool-Down Walk & Mobility',
        partnerAlternativeCues:
          '• 5 min easy walking\n• Relaxed shoulder, arm & hip mobility',
        rounds: [
          {
            id: 'br-spd-8-1',
            roundNumber: 1,
            durationSeconds: 300,
            restSeconds: 30,
            completed: false,
            focusCombo:
              '• 5 min easy walking\n• Relaxed shoulder, arm & hip movement',
          },
        ],
      },
    ],
  };
}

/**
 * Idempotently reconciles a boxing workout list so that:
 * 1. Existing Default Boxing (`boxing-solo-bag-footwork`) and any user customizations/notes/weights stay 100% intact.
 * 2. Stock stale `boxing-partner-pads-drills` template is removed cleanly.
 * 3. Speed Boxing (`boxing-speed-coordination`) is present right beside Default Boxing (never overwriting user edits to Speed Boxing if already present).
 * 4. Any user-created custom boxing routines stay untouched.
 */
export function reconcileBoxingWorkoutsCatalog(
  existing: BoxingWorkout[],
  templates: {
    defaultWorkout: BoxingWorkout;
    speedWorkout: BoxingWorkout;
  }
): {
  workouts: BoxingWorkout[];
  changed: boolean;
  seededSpeed: boolean;
  removedPartnerTemplate: boolean;
} {
  let removedPartnerTemplate = false;
  const filtered: BoxingWorkout[] = [];

  for (const w of existing) {
    if (isUncustomizedRemovedTemplate(w)) {
      removedPartnerTemplate = true;
      continue;
    }
    filtered.push(w);
  }

  let changed = removedPartnerTemplate;
  let seededSpeed = false;

  const hasDefault = filtered.some(
    (w) => getBoxingSessionKind(w) === 'default'
  );
  if (!hasDefault) {
    filtered.unshift(structuredClone(templates.defaultWorkout));
    changed = true;
  }

  const hasSpeed = filtered.some(
    (w) => getBoxingSessionKind(w) === 'speed'
  );
  if (!hasSpeed) {
    const defaultIndex = filtered.findIndex(
      (w) => getBoxingSessionKind(w) === 'default'
    );
    const speedCopy = structuredClone(templates.speedWorkout);
    if (defaultIndex >= 0) {
      filtered.splice(defaultIndex + 1, 0, speedCopy);
    } else {
      filtered.push(speedCopy);
    }
    changed = true;
    seededSpeed = true;
  }

  return {
    workouts: filtered,
    changed,
    seededSpeed,
    removedPartnerTemplate,
  };
}

/**
 * Strips only the synthetic sample boxing log (`boxing-log-sample-1`) while keeping
 * every real logged boxing session untouched.
 */
export function reconcileBoxingLogsCleanup(logs: CompletedBoxingLog[]): {
  logs: CompletedBoxingLog[];
  changed: boolean;
} {
  const next = logs.filter((l) => l.id !== REMOVED_SAMPLE_BOXING_LOG_ID);
  return {
    logs: next,
    changed: next.length !== logs.length,
  };
}

// Wall-clock timer helpers (100% pure & React Compiler safe)
export function computePhaseEndTimestamp(
  seconds: number,
  nowMs: number = Date.now()
): number {
  return nowMs + Math.max(0, seconds) * 1000;
}

export function computeRemainingSecondsFromEnd(
  endTimestampMs: number,
  nowMs: number = Date.now()
): number {
  return Math.max(0, Math.ceil((endTimestampMs - nowMs) / 1000));
}

export type WorkAudioCueType = 'halfway' | 'sprint' | 'clapper' | null;

/**
 * Detects whether transitioning from `prevSeconds` to `nextSeconds` crossed a boxing
 * audio cue threshold cleanly without missing beats on backgrounded tabs or double-firing.
 */
export function detectWorkAudioCue(params: {
  prevSeconds: number;
  nextSeconds: number;
  roundDuration: number;
  phase: 'work' | 'rest' | 'done';
  soundEnabled: boolean;
  audioCuesEnabled: boolean;
}): WorkAudioCueType {
  const { prevSeconds, nextSeconds, roundDuration, phase, soundEnabled, audioCuesEnabled } =
    params;
  if (phase !== 'work' || !soundEnabled || nextSeconds >= prevSeconds) {
    return null;
  }

  // Prioritize 10-second clapper warning if thresholds overlap
  if (roundDuration > 15 && prevSeconds > 10 && nextSeconds <= 10 && nextSeconds > 0) {
    return 'clapper';
  }

  if (!audioCuesEnabled) return null;

  if (roundDuration >= 45 && prevSeconds > 15 && nextSeconds <= 15 && nextSeconds > 10) {
    return 'sprint';
  }

  const halfway = Math.floor(roundDuration / 2);
  if (roundDuration >= 60 && prevSeconds > halfway && nextSeconds <= halfway && nextSeconds > 15) {
    return 'halfway';
  }

  return null;
}

const LEGACY_DEFAULT_BOXING_EXTRA_IDS = new Set(['bdrill-fri-12']);

function isStockDefaultBoxingDrillId(id: string): boolean {
  return id.startsWith('bdrill-fri-') || id === 'bdrill-1793385155797-2eku';
}

/**
 * Upgrades Default Friday Boxing (`boxing-solo-bag-footwork`) to the revised drill template
 * while preserving user-entered weights/reps/notes/warnings on matching drill IDs and
 * keeping Speed Boxing and custom boxing routines completely untouched.
 */
export function reconcileDefaultBoxingRoutineUpdate(
  existing: BoxingWorkout[],
  updatedDefaultTemplate: BoxingWorkout
): {
  workouts: BoxingWorkout[];
  changed: boolean;
} {
  const defaultIdx = existing.findIndex((w) => w.id === DEFAULT_BOXING_WORKOUT_ID);
  const clonedTemplate: BoxingWorkout = structuredClone(updatedDefaultTemplate);

  if (defaultIdx === -1) {
    return { workouts: existing, changed: false };
  }

  const prevWorkout = existing[defaultIdx];
  const prevById = new Map(prevWorkout.drills.map((d) => [d.id, d]));

  const mergedTemplateDrills = clonedTemplate.drills.map((templateDrill) => {
    const prev = prevById.get(templateDrill.id);
    if (!prev) return templateDrill;

    const compatibleTracking =
      (prev.trackingMode || 'time') === (templateDrill.trackingMode || 'time');

    return {
      ...templateDrill,
      mode: prev.mode || templateDrill.mode,
      notes: prev.notes || templateDrill.notes,
      warning: prev.warning || templateDrill.warning,
      defaultWeight: compatibleTracking ? (prev.defaultWeight ?? templateDrill.defaultWeight) : templateDrill.defaultWeight,
      defaultReps: compatibleTracking ? (prev.defaultReps ?? templateDrill.defaultReps) : templateDrill.defaultReps,
      rounds: templateDrill.rounds.map((tr) => {
        const pr = prev.rounds.find((r) => r.roundNumber === tr.roundNumber);
        if (!pr || !compatibleTracking) return tr;
        return {
          ...tr,
          weight: pr.weight ?? tr.weight,
          targetWeight: pr.targetWeight ?? tr.targetWeight,
          reps: pr.reps ?? tr.reps,
          targetReps: pr.targetReps ?? tr.targetReps,
        };
      }),
    };
  });

  // Preserve any user-created custom drills that aren't legacy/stock IDs
  const customUserDrills = prevWorkout.drills.filter(
    (d) => !isStockDefaultBoxingDrillId(d.id) && !LEGACY_DEFAULT_BOXING_EXTRA_IDS.has(d.id)
  );

  // Insert custom drills cleanly before Cool-Down if present
  const coolDownIdx = mergedTemplateDrills.findIndex((d) => d.id === 'bdrill-fri-14');
  const finalDrills =
    customUserDrills.length > 0 && coolDownIdx >= 0
      ? [
          ...mergedTemplateDrills.slice(0, coolDownIdx),
          ...customUserDrills,
          ...mergedTemplateDrills.slice(coolDownIdx),
        ]
      : [...mergedTemplateDrills, ...customUserDrills];

  const updatedWorkout: BoxingWorkout = {
    ...prevWorkout,
    name: clonedTemplate.name,
    description: clonedTemplate.description,
    defaultRoundSeconds: clonedTemplate.defaultRoundSeconds,
    defaultRestSeconds: clonedTemplate.defaultRestSeconds,
    drills: finalDrills,
  };

  const nextWorkouts = existing.map((w, idx) => (idx === defaultIdx ? updatedWorkout : w));
  return { workouts: nextWorkouts, changed: true };
}


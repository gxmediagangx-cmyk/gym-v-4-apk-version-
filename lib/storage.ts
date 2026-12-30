import { get as rawIdbGet, set as rawIdbSet } from 'idb-keyval';
import { TimeoutCircuitBreaker, withTimeout, withVoidTimeout } from './boot-resilience';
import {
  AppSettings,
  BoxingWorkout,
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  DailyRoutineItem,
  Exercise,
  Meal,
  MealSystem,
  WalkingSession,
  WorkoutSystem,
} from './types';
import { mergeByKey } from './firebase-sync-helpers';
import {
  createSpeedBoxingWorkoutTemplate,
  reconcileBoxingLogsCleanup,
  reconcileBoxingWorkoutsCatalog,
  reconcileDefaultBoxingRoutineUpdate,
} from './boxing-helpers';
import { mergeUpdatedWorkoutTemplatePreservingProgress } from './training-helpers';
import {
  migrateBoxingDrillCuesFromNotes,
  migrateGymExerciseCuesFromNotes,
  migrateRoutineCuesFromNotes,
} from './notes-warnings-helpers';
import {
  cloneDefaultMealSystems,
  hasLegacyNutritionDefaults,
  isStandardDefaultMealId,
  NUTRITION_PLAN_MIGRATION_FLAG_V3,
  reconcileNutritionPlanDefaults,
} from './nutrition-helpers';

const idbBreaker = new TimeoutCircuitBreaker(30000, 300000);
const IDB_READ_TIMEOUT_MS = 800;
const IDB_WRITE_TIMEOUT_MS = 1200;

async function get<T>(key: IDBValidKey): Promise<T | undefined> {
  if (idbBreaker.isOpen()) return undefined;
  return withTimeout<T | undefined>(
    rawIdbGet<T>(key),
    IDB_READ_TIMEOUT_MS,
    undefined,
    () => idbBreaker.trip(),
    () => idbBreaker.recordSuccess()
  );
}

async function set(key: IDBValidKey, value: unknown): Promise<void> {
  if (idbBreaker.isOpen()) return;
  return withVoidTimeout(
    rawIdbSet(key, value),
    IDB_WRITE_TIMEOUT_MS,
    () => idbBreaker.trip(),
    () => idbBreaker.recordSuccess()
  );
}

function hasMealCollectionChanged(before: MealSystem[], after: MealSystem[]): boolean {
  if (before.length !== after.length) return true;
  for (let i = 0; i < before.length; i++) {
    const a = before[i].meals;
    const b = after[i].meals;
    if (a.length !== b.length) return true;
    for (let j = 0; j < a.length; j++) {
      if (a[j].id !== b[j].id) return true;
    }
  }
  return false;
}

export const DEFAULT_DAILY_ROUTINES: DailyRoutineItem[] = [
  // MORNING ROUTINE
  {
    id: 'dr-m-stretch',
    routineType: 'morning',
    title: 'Full Body Dynamic Stretching',
    category: 'stretching',
    durationMinutes: 10,
    cues: '• Hamstrings & hip flexors\n• Thoracic rotations & shoulder dislocates',
    completed: false,
    order: 1,
  },
  {
    id: 'dr-m-abs',
    routineType: 'morning',
    title: 'Morning Ab Circuit',
    category: 'abs',
    targetSets: 3,
    targetReps: 15,
    cues: '• Plank: 60s hold\n• Hanging Leg Raises: 15 reps\n• Bicycle Crunches: 20 reps',
    completed: false,
    order: 2,
  },
  {
    id: 'dr-m-rope',
    routineType: 'morning',
    title: 'Jump Rope Conditioning',
    category: 'rope',
    durationMinutes: 10,
    targetReps: 1000,
    cues: '• 500–1,000 skips · Light balls of feet\n• Focus on calf elasticity & steady rhythm',
    completed: false,
    order: 3,
  },
  // NIGHT ROUTINE
  {
    id: 'dr-n-stretch',
    routineType: 'night',
    title: 'Decompression & Relaxing Stretching',
    category: 'stretching',
    durationMinutes: 8,
    cues: "• Cat-Cow & Child's Pose\n• Pigeon pose & seated hamstring stretch",
    completed: false,
    order: 1,
  },
  {
    id: 'dr-n-mobility',
    routineType: 'night',
    title: 'Deep Squat Hold & Hip Mobility',
    category: 'mobility',
    durationMinutes: 3,
    cues: '• Barefoot deep squat hold · Chest tall\n• Open hips, ankles & decompress lower back',
    completed: false,
    order: 2,
  },
  {
    id: 'dr-n-core',
    routineType: 'night',
    title: 'Night Breathing & Light Core Decompression',
    category: 'abs',
    durationMinutes: 5,
    cues: '• Slow nasal belly breathing\n• Light stomach vacuum holds before sleep',
    completed: false,
    order: 3,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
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

export const DEFAULT_WORKOUT_SYSTEMS: WorkoutSystem[] = [
  {
    id: 'system-aesthetic-4day',
    name: "Osama's High-Intensity Split",
    description: 'High-Intensity Schedule: Sunday: Chest & Back · Monday: Arms & Shoulders · Tuesday: Legs & Abs · Wednesday: Chest & Back · Thursday: Arms & Shoulders or Rest · Friday: Boxing · Saturday: Rest',
    isCurrent: true,
    createdAt: '2026-10-01',
    days: [
      {
        id: 'day-chest-back',
        title: 'Day 1: Chest & Back',
        description: 'Upper, Mid & Inner Chest + Lat Width, Mid-Back & Traps/Shoulder Prehab',
        order: 1,
        hasVariations: true,
        session1Label: 'Chest & Back A (Sunday)',
        session2Label: 'Chest & Back B (Wednesday)',
        activeVariant: 'session1',
        exercises: [
          // SHARED ACROSS BOTH SESSIONS: Flat Barbell Bench Press
          {
            id: 'ex-cb-flat-bench',
            name: 'Flat Barbell Bench Press',
            category: 'chest',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 60,
            variant: 'both',
            cues: 'Target: Mid Chest / Overall Mass • Grip: Pronated overhand grip (slightly wider than shoulder-width)',
            sets: [
              { id: 'set-cb-fb-1', setNumber: 1, weight: 60, reps: 10, completed: false },
              { id: 'set-cb-fb-2', setNumber: 2, weight: 60, reps: 10, completed: false },
              { id: 'set-cb-fb-3', setNumber: 3, weight: 60, reps: 10, completed: false },
            ],
          },
          // SESSION 2 ONLY (Wednesday): Medium-Grip Lat Pulldown
          {
            id: 'ex-cb-lat-pulldown',
            name: 'Medium-Grip Lat Pulldown',
            category: 'back',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 55,
            variant: 'session2',
            cues: 'Target: Lat Width • Grip: Medium overhand grip on lat bar',
            sets: [
              { id: 'set-cb-lp-1', setNumber: 1, weight: 55, reps: 10, completed: false },
              { id: 'set-cb-lp-2', setNumber: 2, weight: 55, reps: 10, completed: false },
              { id: 'set-cb-lp-3', setNumber: 3, weight: 55, reps: 10, completed: false },
            ],
          },
          // SHARED ACROSS BOTH SESSIONS: Incline Dumbbell Press
          {
            id: 'ex-cb-incline-db',
            name: 'Incline Dumbbell Press',
            category: 'chest',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 24,
            variant: 'both',
            cues: 'Target: Upper Chest • Grip: Neutral to 45-degree pronated grip',
            sets: [
              { id: 'set-cb-id-1', setNumber: 1, weight: 24, reps: 10, completed: false },
              { id: 'set-cb-id-2', setNumber: 2, weight: 24, reps: 10, completed: false },
              { id: 'set-cb-id-3', setNumber: 3, weight: 24, reps: 10, completed: false },
            ],
          },
          // SESSION A ONLY (Sunday): Seated Cable Row (Close Neutral Grip)
          {
            id: 'ex-cb-row-close',
            name: 'Seated Cable Row (Close Neutral Grip)',
            category: 'back',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 50,
            variant: 'session1',
            cues: 'Target: Mid-Back Thickness • Grip: Neutral grip using close V-bar handle',
            sets: [
              { id: 'set-cb-rc-1', setNumber: 1, weight: 50, reps: 10, completed: false },
              { id: 'set-cb-rc-2', setNumber: 2, weight: 50, reps: 10, completed: false },
              { id: 'set-cb-rc-3', setNumber: 3, weight: 50, reps: 10, completed: false },
            ],
          },
          // SESSION B ONLY (Wednesday): Horizontal Machine Row
          {
            id: 'ex-cb-horiz-row',
            name: 'Horizontal Machine Row',
            category: 'back',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 50,
            variant: 'session2',
            cues: 'Target: Lat & Mid-Back Thickness • Grip: Neutral or overhand machine handles, chest against pad',
            sets: [
              { id: 'set-cb-hr-1', setNumber: 1, weight: 50, reps: 10, completed: false },
              { id: 'set-cb-hr-2', setNumber: 2, weight: 50, reps: 10, completed: false },
              { id: 'set-cb-hr-3', setNumber: 3, weight: 50, reps: 10, completed: false },
            ],
          },
          // SESSION B ONLY (Wednesday): Seated Cable Row (Wide Grip)
          {
            id: 'ex-cb-row-wide',
            name: 'Seated Cable Row (Wide Grip)',
            category: 'back',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 45,
            variant: 'session2',
            cues: 'Target: Upper Back, Rhomboids & Rear Delts • Grip: Pronated wide bar, pull to upper abdomen',
            sets: [
              { id: 'set-cb-rw-1', setNumber: 1, weight: 45, reps: 10, completed: false },
              { id: 'set-cb-rw-2', setNumber: 2, weight: 45, reps: 10, completed: false },
              { id: 'set-cb-rw-3', setNumber: 3, weight: 45, reps: 10, completed: false },
            ],
          },
          // SHARED ACROSS BOTH SESSIONS: Butterfly / Pec Deck
          {
            id: 'ex-cb-pec-deck',
            name: 'Butterfly / Pec Deck',
            category: 'chest',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 45,
            variant: 'both',
            cues: 'Target: Inner Chest & Pec Isolation • Grip: Neutral grip / forearm pads, full stretch and peak contraction',
            sets: [
              { id: 'set-cb-pd-1', setNumber: 1, weight: 45, reps: 12, completed: false },
              { id: 'set-cb-pd-2', setNumber: 2, weight: 45, reps: 12, completed: false },
              { id: 'set-cb-pd-3', setNumber: 3, weight: 45, reps: 12, completed: false },
            ],
          },
          // SESSION A ONLY (Sunday): Smith Machine Shrugs
          {
            id: 'ex-cb-shrugs',
            name: 'Smith Machine Shrugs',
            category: 'back',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 50,
            variant: 'session1',
            cues: 'Target: Upper Trapezius • Grip: Pronated overhand grip, elevate shoulders straight up to ears without rolling',
            sets: [
              { id: 'set-cb-sh-1', setNumber: 1, weight: 50, reps: 12, completed: false },
              { id: 'set-cb-sh-2', setNumber: 2, weight: 50, reps: 12, completed: false },
              { id: 'set-cb-sh-3', setNumber: 3, weight: 50, reps: 12, completed: false },
            ],
          },
          // SESSION A ONLY (Sunday): Rope Face Pulls
          {
            id: 'ex-cb-face-pulls',
            name: 'Rope Face Pulls',
            category: 'shoulders',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 25,
            variant: 'session1',
            cues: 'Target: Rear Delts & External Rotators • Grip: Neutral thumbs-back grip on rope, pulling towards eye level',
            sets: [
              { id: 'set-cb-fp-1', setNumber: 1, weight: 25, reps: 15, completed: false },
              { id: 'set-cb-fp-2', setNumber: 2, weight: 25, reps: 15, completed: false },
              { id: 'set-cb-fp-3', setNumber: 3, weight: 25, reps: 15, completed: false },
            ],
          },
          // SESSION B ONLY (Wednesday): Cable Y-Raise
          {
            id: 'ex-cb-y-raise',
            name: 'Cable Y-Raise',
            category: 'shoulders',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 10,
            variant: 'session2',
            cues: 'Target: Lower/Mid Traps & Side Delts • Grip: Cable cuffs or handles pulling diagonally upward in a Y shape',
            sets: [
              { id: 'set-cb-yr-1', setNumber: 1, weight: 10, reps: 12, completed: false },
              { id: 'set-cb-yr-2', setNumber: 2, weight: 10, reps: 12, completed: false },
              { id: 'set-cb-yr-3', setNumber: 3, weight: 10, reps: 12, completed: false },
            ],
          },
          // SESSION B ONLY (Wednesday): Cable External Rotation
          {
            id: 'ex-cb-ext-rot',
            name: 'Cable External Rotation',
            category: 'shoulders',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 7.5,
            variant: 'session2',
            cues: 'Target: Rotator Cuff & Infraspinatus • Grip: Elbow pinned to side at 90 degrees, rotate forearm outward',
            sets: [
              { id: 'set-cb-er-1', setNumber: 1, weight: 7.5, reps: 15, completed: false },
              { id: 'set-cb-er-2', setNumber: 2, weight: 7.5, reps: 15, completed: false },
              { id: 'set-cb-er-3', setNumber: 3, weight: 7.5, reps: 15, completed: false },
            ],
          },
        ],
      },
      {
        id: 'day-shoulders-arms',
        title: 'Day 2: Arms & Shoulders',
        description: 'Biceps, Triceps, Forearms + Shoulders (Front, Lateral, Rear Delts)',
        order: 2,
        hasVariations: true,
        session1Label: 'Arms & Shoulders A (Monday)',
        session2Label: 'Arms & Shoulders B (Thursday or Rest)',
        activeVariant: 'session1',
        exercises: [
          // SESSION A ONLY (Monday): Machine Shoulder Press
          {
            id: 'ex-sa-mach-press',
            name: 'Machine Shoulder Press',
            category: 'shoulders',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 35,
            variant: 'session1',
            cues: 'Target: Front Delts & Upper Chest • Grip: Neutral to 45-degree pronated grip',
            sets: [
              { id: 'set-sa-mp-1', setNumber: 1, weight: 35, reps: 10, completed: false },
              { id: 'set-sa-mp-2', setNumber: 2, weight: 35, reps: 10, completed: false },
              { id: 'set-sa-mp-3', setNumber: 3, weight: 35, reps: 10, completed: false },
            ],
          },
          // SHARED ACROSS BOTH SESSIONS: Dumbbell Lateral Raise
          {
            id: 'ex-sa-lat-raise',
            name: 'Dumbbell Lateral Raise',
            category: 'shoulders',
            targetSets: 4,
            targetReps: 12,
            defaultWeight: 10,
            variant: 'both',
            cues: 'Target: Side (Lateral) Delts • Grip: Neutral grip, lead with elbows slightly angled forward',
            sets: [
              { id: 'set-sa-lr-1', setNumber: 1, weight: 10, reps: 12, completed: false },
              { id: 'set-sa-lr-2', setNumber: 2, weight: 10, reps: 12, completed: false },
              { id: 'set-sa-lr-3', setNumber: 3, weight: 10, reps: 12, completed: false },
              { id: 'set-sa-lr-4', setNumber: 4, weight: 10, reps: 12, completed: false },
            ],
          },
          // SHARED ACROSS BOTH SESSIONS: Reverse Pec Deck
          {
            id: 'ex-sa-rev-pec-deck',
            name: 'Reverse Pec Deck',
            category: 'shoulders',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 30,
            variant: 'both',
            cues: 'Target: Rear Delts • Grip: Pronated overhand grip, driving back with elbows',
            sets: [
              { id: 'set-sa-rpd-1', setNumber: 1, weight: 30, reps: 12, completed: false },
              { id: 'set-sa-rpd-2', setNumber: 2, weight: 30, reps: 12, completed: false },
              { id: 'set-sa-rpd-3', setNumber: 3, weight: 30, reps: 12, completed: false },
            ],
          },
          // SESSION A ONLY (Monday): Preacher Curl Machine
          {
            id: 'ex-sa-preacher',
            name: 'Preacher Curl Machine',
            category: 'arms',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 25,
            variant: 'session1',
            cues: 'Target: Bicep Short Head & Peak • Grip: Underhand supinated grip on preacher pad',
            sets: [
              { id: 'set-sa-pc-1', setNumber: 1, weight: 25, reps: 10, completed: false },
              { id: 'set-sa-pc-2', setNumber: 2, weight: 25, reps: 10, completed: false },
              { id: 'set-sa-pc-3', setNumber: 3, weight: 25, reps: 10, completed: false },
            ],
          },
          // SESSION A ONLY (Monday): Behind-the-Body Single-Arm Cable Curl
          {
            id: 'ex-sa-behind-curl',
            name: 'Behind-the-Body Single-Arm Cable Curl',
            category: 'arms',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 12.5,
            variant: 'session1',
            cues: 'Target: Bicep Long Head (Max Stretch) • Grip: Low cable single handle, arm extended behind torso',
            sets: [
              { id: 'set-sa-bc-1', setNumber: 1, weight: 12.5, reps: 12, completed: false },
              { id: 'set-sa-bc-2', setNumber: 2, weight: 12.5, reps: 12, completed: false },
              { id: 'set-sa-bc-3', setNumber: 3, weight: 12.5, reps: 12, completed: false },
            ],
          },
          // SESSION B ONLY (Thursday): Straight-Bar Cable Curl
          {
            id: 'ex-sa-straight-curl',
            name: 'Straight-Bar Cable Curl',
            category: 'arms',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 22.5,
            variant: 'session2',
            cues: 'Target: Overall Bicep Mass • Grip: Supinated underhand straight bar grip',
            sets: [
              { id: 'set-sa-sbc-1', setNumber: 1, weight: 22.5, reps: 10, completed: false },
              { id: 'set-sa-sbc-2', setNumber: 2, weight: 22.5, reps: 10, completed: false },
              { id: 'set-sa-sbc-3', setNumber: 3, weight: 22.5, reps: 10, completed: false },
            ],
          },
          // SHARED ACROSS BOTH SESSIONS: Rope Hammer Curl
          {
            id: 'ex-sa-hammer-curl',
            name: 'Rope Hammer Curl',
            category: 'arms',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 17.5,
            variant: 'both',
            cues: 'Target: Brachialis & Forearm Thickness • Grip: Neutral grip (palms facing each other)',
            sets: [
              { id: 'set-sa-hc-1', setNumber: 1, weight: 17.5, reps: 12, completed: false },
              { id: 'set-sa-hc-2', setNumber: 2, weight: 17.5, reps: 12, completed: false },
              { id: 'set-sa-hc-3', setNumber: 3, weight: 17.5, reps: 12, completed: false },
            ],
          },
          // SHARED ACROSS BOTH SESSIONS: Rope Triceps Pushdown
          {
            id: 'ex-sa-tricep-pushdown',
            name: 'Rope Triceps Pushdown',
            category: 'arms',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 20,
            variant: 'both',
            cues: 'Target: Lateral & Medial Heads • Grip: Neutral grip on rope, locking out and flaring outward at bottom',
            sets: [
              { id: 'set-sa-tp-1', setNumber: 1, weight: 20, reps: 12, completed: false },
              { id: 'set-sa-tp-2', setNumber: 2, weight: 20, reps: 12, completed: false },
              { id: 'set-sa-tp-3', setNumber: 3, weight: 20, reps: 12, completed: false },
            ],
          },
          // SHARED ACROSS BOTH SESSIONS: Overhead Rope Triceps Extension
          {
            id: 'ex-sa-overhead-tricep',
            name: 'Overhead Rope Triceps Extension',
            category: 'arms',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 17.5,
            variant: 'both',
            cues: 'Target: Tricep Long Head • Grip: Neutral grip pulling rope overhead with elbows tucked',
            sets: [
              { id: 'set-sa-ot-1', setNumber: 1, weight: 17.5, reps: 12, completed: false },
              { id: 'set-sa-ot-2', setNumber: 2, weight: 17.5, reps: 12, completed: false },
              { id: 'set-sa-ot-3', setNumber: 3, weight: 17.5, reps: 12, completed: false },
            ],
          },
          // SESSION B ONLY (Thursday): Reverse-Grip Cable Curl
          {
            id: 'ex-sa-rev-curl',
            name: 'Reverse-Grip Cable Curl',
            category: 'arms',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 15,
            variant: 'session2',
            cues: 'Target: Brachioradialis & Forearm Extensors • Grip: Pronated overhand straight or EZ bar grip',
            sets: [
              { id: 'set-sa-rc-1', setNumber: 1, weight: 15, reps: 12, completed: false },
              { id: 'set-sa-rc-2', setNumber: 2, weight: 15, reps: 12, completed: false },
              { id: 'set-sa-rc-3', setNumber: 3, weight: 15, reps: 12, completed: false },
            ],
          },
          // SESSION B ONLY (Thursday): Behind-the-Back Cable Wrist Curl
          {
            id: 'ex-sa-behind-wrist',
            name: 'Behind-the-Back Cable Wrist Curl',
            category: 'arms',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 20,
            variant: 'session2',
            cues: 'Target: Forearm Flexors • Grip: Barbell or low cable held behind back, curl wrists upward',
            sets: [
              { id: 'set-sa-bw-1', setNumber: 1, weight: 20, reps: 15, completed: false },
              { id: 'set-sa-bw-2', setNumber: 2, weight: 20, reps: 15, completed: false },
              { id: 'set-sa-bw-3', setNumber: 3, weight: 20, reps: 15, completed: false },
            ],
          },
          // SESSION B ONLY (Thursday): Reverse Wrist Curl
          {
            id: 'ex-sa-rev-wrist',
            name: 'Reverse Wrist Curl',
            category: 'arms',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 12.5,
            variant: 'session2',
            cues: 'Target: Forearm Extensors & Wrist Stability • Grip: Overhand grip with forearms supported on bench or knees',
            sets: [
              { id: 'set-sa-rw-1', setNumber: 1, weight: 12.5, reps: 15, completed: false },
              { id: 'set-sa-rw-2', setNumber: 2, weight: 12.5, reps: 15, completed: false },
              { id: 'set-sa-rw-3', setNumber: 3, weight: 12.5, reps: 15, completed: false },
            ],
          },
        ],
      },
      {
        id: 'day-legs-abs',
        title: 'Day 3: Legs & Abs (Tuesday)',
        description: 'Complete Quad & Hamstring Mass, Calves & Full 4-Stage Core Routine',
        order: 3,
        hasVariations: false,
        exercises: [
          {
            id: 'ex-la-1',
            name: 'Leg Press',
            category: 'legs',
            targetSets: 4,
            targetReps: 10,
            defaultWeight: 120,
            cues: 'Target: Overall Quads & Glute Mass • Foot placement shoulder-width on footplate',
            sets: [
              { id: 'set-la1-1', setNumber: 1, weight: 120, reps: 10, completed: false },
              { id: 'set-la1-2', setNumber: 2, weight: 120, reps: 10, completed: false },
              { id: 'set-la1-3', setNumber: 3, weight: 120, reps: 10, completed: false },
              { id: 'set-la1-4', setNumber: 4, weight: 120, reps: 10, completed: false },
            ],
          },
          {
            id: 'ex-la-2',
            name: 'Romanian Deadlift',
            category: 'legs',
            targetSets: 4,
            targetReps: 10,
            defaultWeight: 60,
            cues: 'Target: Hamstrings & Glutes • Barbell or Dumbbells, hinge at hips with flat back',
            sets: [
              { id: 'set-la2-1', setNumber: 1, weight: 60, reps: 10, completed: false },
              { id: 'set-la2-2', setNumber: 2, weight: 60, reps: 10, completed: false },
              { id: 'set-la2-3', setNumber: 3, weight: 60, reps: 10, completed: false },
              { id: 'set-la2-4', setNumber: 4, weight: 60, reps: 10, completed: false },
            ],
          },
          {
            id: 'ex-la-3',
            name: 'Lying Leg Curl',
            category: 'legs',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 40,
            cues: 'Target: Hamstrings Knee Flexion • Hips pinned down to bench, slow negative',
            sets: [
              { id: 'set-la3-1', setNumber: 1, weight: 40, reps: 12, completed: false },
              { id: 'set-la3-2', setNumber: 2, weight: 40, reps: 12, completed: false },
              { id: 'set-la3-3', setNumber: 3, weight: 40, reps: 12, completed: false },
            ],
          },
          {
            id: 'ex-la-4',
            name: 'Leg Extension',
            category: 'legs',
            targetSets: 3,
            targetReps: 12,
            defaultWeight: 45,
            cues: 'Target: Quad Isolation & Peak Contraction • Lower shins pad, 1-sec squeeze at top',
            sets: [
              { id: 'set-la4-1', setNumber: 1, weight: 45, reps: 12, completed: false },
              { id: 'set-la4-2', setNumber: 2, weight: 45, reps: 12, completed: false },
              { id: 'set-la4-3', setNumber: 3, weight: 45, reps: 12, completed: false },
            ],
          },
          {
            id: 'ex-la-5',
            name: 'Standing Calf Raise',
            category: 'legs',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 40,
            cues: 'Target: Gastrocnemius (Upper Calf) • Full ankle extension and deep stretch at bottom',
            sets: [
              { id: 'set-la5-1', setNumber: 1, weight: 40, reps: 15, completed: false },
              { id: 'set-la5-2', setNumber: 2, weight: 40, reps: 15, completed: false },
              { id: 'set-la5-3', setNumber: 3, weight: 40, reps: 15, completed: false },
            ],
          },
          {
            id: 'ex-la-6',
            name: 'Seated Calf Raise',
            category: 'legs',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 35,
            cues: 'Target: Soleus (Calf Width) • Pad on knees, controlled 2-sec eccentric stretch',
            sets: [
              { id: 'set-la6-1', setNumber: 1, weight: 35, reps: 15, completed: false },
              { id: 'set-la6-2', setNumber: 2, weight: 35, reps: 15, completed: false },
              { id: 'set-la6-3', setNumber: 3, weight: 35, reps: 15, completed: false },
            ],
          },
          {
            id: 'ex-la-7',
            name: 'Cable Rope Crunch',
            category: 'core',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 30,
            cues: 'Target: Upper & Mid Rectus Abdominis • Kneeling or seated, crunch elbows to knees',
            sets: [
              { id: 'set-la7-1', setNumber: 1, weight: 30, reps: 15, completed: false },
              { id: 'set-la7-2', setNumber: 2, weight: 30, reps: 15, completed: false },
              { id: 'set-la7-3', setNumber: 3, weight: 30, reps: 15, completed: false },
            ],
          },
          {
            id: 'ex-la-8',
            name: 'Weighted Decline Crunch',
            category: 'core',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 10,
            cues: 'Target: Core Mass & Density • Holding weight plate flat against chest on decline bench',
            sets: [
              { id: 'set-la8-1', setNumber: 1, weight: 10, reps: 15, completed: false },
              { id: 'set-la8-2', setNumber: 2, weight: 10, reps: 15, completed: false },
              { id: 'set-la8-3', setNumber: 3, weight: 10, reps: 15, completed: false },
            ],
          },
          {
            id: 'ex-la-9',
            name: 'Leg Raises',
            category: 'core',
            targetSets: 3,
            targetReps: 15,
            defaultWeight: 0,
            cues: "Target: Lower Abs & Hip Flexors • Captain's Chair forearms supported or hanging bar",
            sets: [
              { id: 'set-la9-1', setNumber: 1, weight: 0, reps: 15, completed: false },
              { id: 'set-la9-2', setNumber: 2, weight: 0, reps: 15, completed: false },
              { id: 'set-la9-3', setNumber: 3, weight: 0, reps: 15, completed: false },
            ],
          },
          {
            id: 'ex-la-10',
            name: 'Russian Twists',
            category: 'core',
            targetSets: 3,
            targetReps: 20,
            defaultWeight: 10,
            cues: 'Target: Obliques & Rotational Core Stability • Torso at 45 degrees, rotate plate side to side',
            sets: [
              { id: 'set-la10-1', setNumber: 1, weight: 10, reps: 20, completed: false },
              { id: 'set-la10-2', setNumber: 2, weight: 10, reps: 20, completed: false },
              { id: 'set-la10-3', setNumber: 3, weight: 10, reps: 20, completed: false },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'system-ppl-3day',
    name: 'Classic Push / Pull / Legs (PPL)',
    description: 'Timeless 3-day foundation split that cycles through push, pull, and leg muscles.',
    isCurrent: false,
    createdAt: '2026-10-01',
    days: [
      {
        id: 'day-ppl-push',
        title: 'Push Day (Chest, Shoulders, Triceps)',
        order: 1,
        exercises: [
          {
            id: 'ex-flat-press',
            name: 'Dumbbell Flat Bench Press',
            category: 'chest',
            targetSets: 3,
            targetReps: 10,
            defaultWeight: 28,
            sets: [
              { id: 'set-p1', setNumber: 1, weight: 28, reps: 10, completed: false },
              { id: 'set-p2', setNumber: 2, weight: 28, reps: 10, completed: false },
              { id: 'set-p3', setNumber: 3, weight: 28, reps: 10, completed: false },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'system-low-intensity-osama',
    name: 'Low Intensity Osama',
    description: '3-day low-intensity gym split: Chest & Back · Arms & Shoulders · Legs & Abs',
    isCurrent: false,
    createdAt: '2026-12-13',
    days: [
      {
        id: 'day-low-chest-back',
        title: 'Chest & Back',
        description: 'Rear delts trained with rope face pulls at the end of Chest & Back.',
        order: 1,
        exercises: [
          {
            id: 'ex-low-cb-1-flat-bench',
            name: 'Flat Barbell Bench Press',
            category: 'chest',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-cb-2-lat-pulldown',
            name: 'Medium-Grip Lat Pulldown',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Medium overhand grip — control the stretch and pull elbows down smoothly.',
            sets: [],
          },
          {
            id: 'ex-low-cb-3-incline-db-press',
            name: 'Incline Dumbbell Press',
            category: 'chest',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-cb-4-seated-cable-row',
            name: 'Seated Cable Row — close/triangle grip',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Close triangle grip — chest tall, drive elbows back smoothly.',
            sets: [],
          },
          {
            id: 'ex-low-cb-5-butterfly-machine',
            name: 'Butterfly Machine — chest',
            category: 'chest',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Controlled pec stretch and squeeze without rolling shoulders forward.',
            sets: [],
          },
          {
            id: 'ex-low-cb-6-single-arm-cable-row',
            name: 'Single-Arm Cable Row — kneeling diagonal pull',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Kneeling with one knee down, D-handle — pull diagonally from the high cable toward your side.',
            sets: [],
          },
          {
            id: 'ex-low-cb-8-smith-shrug',
            name: 'Smith Machine Shrugs',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-cb-7-rope-face-pull',
            name: 'Rope Face Pulls',
            category: 'shoulders',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Rear delts & upper back — pull rope toward forehead/ears with high elbows.',
            sets: [],
          },
        ],
      },
      {
        id: 'day-low-arms-shoulders',
        title: 'Arms & Shoulders',
        description:
          '8 reduced exercises (rear delts hit on Chest & Back; preacher curl & reverse pec deck excluded).',
        order: 2,
        exercises: [
          {
            id: 'ex-low-as-1-db-shoulder-press',
            name: 'Seated Dumbbell Shoulder Press',
            category: 'shoulders',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Back supported upright — press smoothly overhead without flaring ribs.',
            sets: [],
          },
          {
            id: 'ex-low-as-2-db-lateral-raise',
            name: 'Dumbbell Lateral Raises',
            category: 'shoulders',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-as-3-behind-body-cable-curl',
            name: 'Behind-the-Body Single-Arm Cable Curl',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Step ahead of cable stack for full stretch; keep elbow steady.',
            sets: [],
          },
          {
            id: 'ex-low-as-5-rope-hammer-curl',
            name: 'Rope Hammer Curl',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Brachialis and forearm thickness — neutral grip, zero body swing.',
            sets: [],
          },
          {
            id: 'ex-low-as-4-rope-triceps-pushdown',
            name: 'Rope Triceps Pushdown',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Elbows tucked at sides; spread rope ends at full extension.',
            sets: [],
          },
          {
            id: 'ex-low-as-6-overhead-rope-triceps',
            name: 'Overhead Rope Triceps Extension',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-as-7-reverse-grip-cable-curl',
            name: 'Reverse-Grip Cable Curl',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-as-8-front-cable-wrist-curl',
            name: 'Cable Wrist Curl — triceps-pushdown position',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Performed in the triceps-pushdown cable position — curl wrists smoothly with forearms steady.',
            sets: [],
          },
        ],
      },
      {
        id: 'day-low-legs-abs',
        title: 'Legs & Abs',
        order: 3,
        exercises: [
          {
            id: 'ex-low-la-1-leg-extension',
            name: 'Leg Extensions',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Working exercise, not just a warm-up — full quad squeeze and controlled lower.',
            sets: [],
          },
          {
            id: 'ex-low-la-2-leg-press',
            name: 'Leg Press',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-la-3-lying-leg-curl',
            name: 'Lying Leg Curls',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-la-4-squats-on-rack',
            name: 'Squats on Rack',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Controlled rack squats — keep your whole foot planted and brace your core.',
            sets: [],
          },
          {
            id: 'ex-low-la-5-standing-calf-raise',
            name: 'Standing Calf Raise',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-la-6-kneeling-rope-crunch',
            name: 'Kneeling Rope Cable Crunch',
            category: 'core',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            cues: 'Kneel with back to high cable, hold rope near head, curl ribs toward pelvis; keep hips mostly still.',
            sets: [],
          },
          {
            id: 'ex-low-la-7-hanging-leg-raise',
            name: 'Hanging Leg Raises',
            category: 'core',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-la-8-weighted-plate-side-bend',
            name: 'Standing Weighted Plate Side Bend',
            category: 'core',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
        ],
      },
    ],
  },
];

import { DEFAULT_MEAL_SYSTEMS } from './default-meals';
export { DEFAULT_MEAL_SYSTEMS };

export const DEFAULT_WALKING_SESSIONS: WalkingSession[] = [
  {
    id: 'walk-1',
    date: '2026-10-05',
    time: '07:45 AM',
    label: 'Morning Sunlight Walk',
    durationMinutes: 25,
    steps: 2900,
    distanceKm: 2.1,
    notes: 'A brisk outdoor walk to clear mind and wake up.',
  },
  {
    id: 'walk-2',
    date: '2026-10-05',
    time: '01:45 PM',
    label: 'Post-Lunch Digestion Stroll',
    durationMinutes: 15,
    steps: 1750,
    distanceKm: 1.2,
    notes: 'Low intensity walk after meal 2 for blood glucose control.',
  },
];

export const DEFAULT_WORKOUT_LOGS: CompletedSessionLog[] = [
  {
    id: 'log-sample-1',
    systemId: 'system-aesthetic-4day',
    systemName: "Osama's Aesthetic Hypertrophy Split",
    dayId: 'day-push',
    dayTitle: 'Day 1: Chest, Shoulders & Triceps (Push)',
    completedAt: '2026-10-03T18:30:00.000Z',
    durationMinutes: 52,
    totalVolume: 4890,
    totalSetsCompleted: 13,
    totalRepsCompleted: 134,
    exercises: [
      {
        exerciseId: 'ex-incline-db',
        exerciseName: 'Incline Dumbbell Bench Press',
        category: 'chest',
        sets: [
          { setNumber: 1, weight: 26, reps: 10, completed: true },
          { setNumber: 2, weight: 26, reps: 10, completed: true },
          { setNumber: 3, weight: 26, reps: 10, completed: true },
        ],
      },
      {
        exerciseId: 'ex-lat-raise',
        exerciseName: 'Cable Lateral Raise',
        category: 'shoulders',
        sets: [
          { setNumber: 1, weight: 7.5, reps: 12, completed: true },
          { setNumber: 2, weight: 7.5, reps: 12, completed: true },
          { setNumber: 3, weight: 7.5, reps: 12, completed: true },
          { setNumber: 4, weight: 7.5, reps: 10, completed: true },
        ],
      },
    ],
    userNotes: 'Felt great energy. Cable laterals were burning. Ready to up weights next time.',
    overloadNotes: ['Incline DB: 26kg hit 10 reps across all sets. Ready for +2.5kg!'],
  },
];

export const DEFAULT_BOXING_WORKOUTS: BoxingWorkout[] = [
  {
    id: 'boxing-solo-bag-footwork',
    name: 'Boxing — Power, Speed, Fitness, and Abs',
    description:
      'Default Friday Boxing: Jump Rope, Bag Warm-Up & Footwork, Rotational Ball Throws, Weighted Shadow Punches (1kg), Speed Bursts, Fight Combos, Power & Fight-Pace Rounds, 4× Battle Ropes, Boxing Abs, and Cool-Down.',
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
        comboOrCues:
          'Stay light on your feet; keep jumps low, shoulders relaxed, and elbows close.',
        partnerAlternativeName: 'Partner Jump Rope Pacing',
        partnerAlternativeCues:
          '3 × 1-min rounds (30s rest): R1 Basic bounce, R2 Boxer step, R3 Stepping jump.',
        rounds: [
          {
            id: 'br-fri-1-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo:
              'Round 1: Basic bounce — low jumps, relaxed shoulders, restart immediately after a trip.',
          },
          {
            id: 'br-fri-1-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo:
              'Round 2: Boxer step — stay light on your feet with relaxed shoulders.',
          },
          {
            id: 'br-fri-1-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo:
              'Round 3: Stepping jump — keep jumps low and rhythmic.',
          },
        ],
      },
      {
        id: 'bdrill-fri-2',
        name: 'Bag Warm-Up & Footwork',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 45,
        intensity: 'technical',
        comboOrCues:
          'Pivot cue: turn on the ball of your lead foot, move the rear foot around, and finish facing the bag.',
        partnerAlternativeName: 'Partner Glove Footwork & Pivot Drill',
        partnerAlternativeCues:
          'R1: Light jabs moving forward/backward + separate L-step. R2: Jab–cross pivot out & Jab–cross–lead hook pivot out.',
        rounds: [
          {
            id: 'br-fri-2-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 45,
            completed: false,
            focusCombo:
              'Round 1: Light jabs while moving forward and backward; practice the L-step separately.',
          },
          {
            id: 'br-fri-2-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 45,
            completed: false,
            focusCombo:
              'Round 2: Jab–cross, pivot out, repeat; then jab–cross–lead hook, pivot out. Finish facing the bag.',
          },
        ],
      },
      {
        id: 'bdrill-fri-3',
        name: 'Rotational Weighted-Ball Throws',
        category: 'shadowboxing',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 45,
        intensity: 'power',
        comboOrCues:
          'Replaces cable power turns. Stand sideways to the wall, turn through your hips, throw the ball like a hook, catch it, reset, and repeat. Keep your back steady.',
        partnerAlternativeName: 'Partner Rotational Wall / Chest Passes',
        partnerAlternativeCues:
          'Stand sideways in boxing stance; turn through hips, throw like a hook, catch, reset (2 rounds each side: L, R, L, R).',
        rounds: [
          {
            id: 'br-fri-3-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
            focusCombo: 'Round 1 (Left side): Turn through hips → hook throw → catch → reset.',
          },
          {
            id: 'br-fri-3-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
            focusCombo: 'Round 2 (Right side): Turn through hips → hook throw → catch → reset.',
          },
          {
            id: 'br-fri-3-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
            focusCombo: 'Round 3 (Left side): Keep back steady and snap through hips.',
          },
          {
            id: 'br-fri-3-4',
            roundNumber: 4,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
            focusCombo: 'Round 4 (Right side): Keep back steady and snap through hips.',
          },
        ],
      },
      {
        id: 'bdrill-1793385155797-2eku',
        name: 'Weighted Shadow Punches',
        category: 'shadowboxing',
        mode: 'solo',
        trackingMode: 'weight_time',
        defaultWeight: 1,
        roundDurationSeconds: 45,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues:
          'Use 1 kg dumbbells. Keep punches controlled with soft elbows; return hands cleanly to guard.',
        warning:
          'Shadowbox only — do NOT hit the bag with dumbbells. Put the dumbbells down before speed work.',
        partnerAlternativeName: 'Partner Mirror Weighted Shadowboxing (1 kg)',
        partnerAlternativeCues:
          'Mirror partner footwork with 1 kg dumbbells at controlled speed, soft elbows. No bag contact.',
        rounds: [
          {
            id: 'br-1793385155797-0',
            roundNumber: 1,
            durationSeconds: 45,
            restSeconds: 60,
            completed: false,
            weight: 1,
            targetWeight: 1,
            focusCombo: 'Round 1: Jab–cross (1 kg DBs, controlled with soft elbows)',
          },
          {
            id: 'br-1793385155797-1',
            roundNumber: 2,
            durationSeconds: 45,
            restSeconds: 60,
            completed: false,
            weight: 1,
            targetWeight: 1,
            focusCombo: 'Round 2: Lead and rear hooks (1 kg DBs, controlled with soft elbows)',
          },
          {
            id: 'br-1793385155797-2',
            roundNumber: 3,
            durationSeconds: 45,
            restSeconds: 60,
            completed: false,
            weight: 1,
            targetWeight: 1,
            focusCombo: 'Round 3: Lead and rear uppercuts (1 kg DBs, put DBs down after round)',
          },
        ],
      },
      {
        id: 'bdrill-fri-4',
        name: 'Heavy-Bag Speed Bursts',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues:
          '4 bursts per round: ~8s fast, light unweighted punching + ~7s moving and resetting. Keep these punches fast and light; don’t lock your elbows.',
        partnerAlternativeName: 'Partner Mitts: Speed Burst Intervals',
        partnerAlternativeCues:
          '4 × (~8s fast light punches + ~7s reset): R1 1-1-2-1 | R2 1-2-1(body)-2(head) | R3 1-2(body)-3(head).',
        rounds: [
          {
            id: 'br-fri-4-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1: Double jab–cross–jab',
          },
          {
            id: 'br-fri-4-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2: Jab–cross–body jab–cross to the head',
          },
          {
            id: 'br-fri-4-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 3: Jab–cross to the body–lead hook to the head',
          },
        ],
      },
      {
        id: 'bdrill-fri-5',
        name: 'Fight Combinations',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 60,
        intensity: 'technical',
        comboOrCues:
          'Rotate through these 4 combinations across 3 rounds (focus on one at a time):\n• Jab–slip right–cross–lead hook–cross\n• Jab–cross–slip right–cross–lead hook\n• Jab–cross–slip right–cross\n• Jab–cross–jab–rear shovel hook to the body–jab\n\nOrthodox cue: slip right to the outside of an orthodox opponent’s lead jab. Keep the non-punching hand by your cheek. Don’t add an automatic L-step after every cross.',
        partnerAlternativeName: 'Partner Pads / Live Slip-Right Counters',
        partnerAlternativeCues:
          'Partner feeds orthodox lead jabs so slip-right exits and shovel-hook body counters stay sharp (3 × 2-min).',
        rounds: [
          {
            id: 'br-fri-5-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 1 (Rotate 1 & 2): Jab–slip right–cross–lead hook–cross | Jab–cross–slip right–cross–lead hook',
          },
          {
            id: 'br-fri-5-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 2 (Rotate 3 & 4): Jab–cross–slip right–cross | Jab–cross–jab–rear shovel hook to the body–jab',
          },
          {
            id: 'br-fri-5-3',
            roundNumber: 3,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 3: Rotate all 4 fight combinations — non-punching hand stays glued to cheek.',
          },
        ],
      },
      {
        id: 'bdrill-fri-6',
        name: 'Heavy-Bag Power Rounds',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 90,
        intensity: 'power',
        comboOrCues:
          'Use strong, balanced punches, then reset guard and breathe between combinations.',
        partnerAlternativeName: 'Partner Heavy Pad Power Rounds',
        partnerAlternativeCues:
          'Throw balanced power combos onto heavy pads; reset guard and stance cleanly between combinations.',
        rounds: [
          {
            id: 'br-fri-6-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 1: Cross–lead hook to the head–cross',
          },
          {
            id: 'br-fri-6-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 2: Jab–rear shovel hook to the body–lead hook to the head',
          },
          {
            id: 'br-1793386000191-3biz',
            roundNumber: 3,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 3: Jab–cross–lead shovel hook to the body–rear cross to the head',
          },
        ],
      },
      {
        id: 'bdrill-fri-7',
        name: 'Heavy-Bag Fight-Pace Rounds',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues:
          'About every 30s, attack for 10s with the round’s listed combination, then move and reset with hands up.',
        partnerAlternativeName: 'Partner Technical Pace & Pressure Rounds',
        partnerAlternativeCues:
          'Every 30s, burst for 10s with listed combo on mitts/gloves, then circle & reset for 20s.',
        rounds: [
          {
            id: 'br-fri-7-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1: Every 30s → 10s Double jab–cross → 20s move & reset',
          },
          {
            id: 'br-fri-7-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2: Every 30s → 10s Jab–cross–jab–cross → 20s move & reset',
          },
        ],
      },
      {
        id: 'bdrill-fri-8',
        name: 'Battle Ropes',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues:
          'Alternate across 4 rounds:\n• Waves: arms move up and down one after the other.\n• Slams: lift both rope ends overhead, then slam them down while bending your knees.',
        partnerAlternativeName: 'Battle Ropes (Solo Finisher)',
        partnerAlternativeCues: 'Alternate Waves (R1, R3) and Slams (R2, R4) for 4 × 1-min rounds.',
        rounds: [
          {
            id: 'br-fri-8-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1: Alternating Waves',
          },
          {
            id: 'br-fri-8-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2: Overhead Double Slams (bend knees)',
          },
          {
            id: 'br-fri-8-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 3: Alternating Waves',
          },
          {
            id: 'br-fri-8-4',
            roundNumber: 4,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 4: Overhead Double Slams (bend knees)',
          },
        ],
      },
      {
        id: 'bdrill-fri-9',
        name: 'Decline Crunch',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 18,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: 'Boxing abs — curl spine smoothly without yanking neck.',
        partnerAlternativeName: 'Decline Crunch',
        partnerAlternativeCues: 'Controlled decline crunches — squeeze ribs down toward pelvis.',
        rounds: [
          {
            id: 'br-fri-9-1',
            roundNumber: 1,
            reps: 18,
            targetReps: 18,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
          },
          {
            id: 'br-fri-9-2',
            roundNumber: 2,
            reps: 18,
            targetReps: 18,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
          },
        ],
      },
      {
        id: 'bdrill-fri-11',
        name: 'Hanging Leg Raises',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 20,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: 'Boxing abs — replaced static knees-up hold. Zero momentum swing.',
        partnerAlternativeName: 'Hanging Leg Raises',
        partnerAlternativeCues: 'Strict hanging leg raises — control both the lift and lower.',
        rounds: [
          {
            id: 'br-fri-11-1',
            roundNumber: 1,
            reps: 20,
            targetReps: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
          },
          {
            id: 'br-fri-11-2',
            roundNumber: 2,
            reps: 20,
            targetReps: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
          },
        ],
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
        comboOrCues: 'Boxing abs — rotate torso deliberately with controlled balance.',
        partnerAlternativeName: 'Russian Twists',
        partnerAlternativeCues: 'Rotate shoulders and ribcage cleanly side to side.',
        rounds: [
          {
            id: 'br-fri-10-1',
            roundNumber: 1,
            weight: 10,
            reps: 18,
            targetWeight: 10,
            targetReps: 18,
            durationSeconds: 60,
            restSeconds: 120,
            completed: false,
          },
          {
            id: 'br-fri-10-2',
            roundNumber: 2,
            weight: 10,
            reps: 18,
            targetWeight: 10,
            targetReps: 18,
            durationSeconds: 60,
            restSeconds: 120,
            completed: false,
          },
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
        comboOrCues: 'Keep this one flat on the floor/mat — NOT declined. Bring knees and chest together smoothly.',
        partnerAlternativeName: 'Flat Double Crunch',
        partnerAlternativeCues: 'Keep this one flat on the floor/mat, not declined.',
        rounds: [
          {
            id: 'br-fri-13-1',
            roundNumber: 1,
            reps: 18,
            targetReps: 18,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
          },
          {
            id: 'br-fri-13-2',
            roundNumber: 2,
            reps: 18,
            targetReps: 18,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
          },
        ],
      },
      {
        id: 'bdrill-fri-14',
        name: 'Cool-Down & Safety',
        category: 'warmup',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 300,
        restSeconds: 0,
        intensity: 'technical',
        comboOrCues:
          'Finish with easy walking and light stretches. Always wrap your hands before bag rounds.',
        warning: 'Stop if you feel sharp wrist, knuckle, or shoulder pain.',
        partnerAlternativeName: 'Cool-Down Walk & Light Stretches',
        partnerAlternativeCues:
          'Easy walking + light shoulder, wrist, and hip stretches.',
        rounds: [
          {
            id: 'br-fri-14-1',
            roundNumber: 1,
            durationSeconds: 300,
            restSeconds: 0,
            completed: false,
            focusCombo: '5 min easy walking & light stretches (shoulders, wrists, hips).',
          },
        ],
      },
    ],
  },
  createSpeedBoxingWorkoutTemplate(),
];

export const DEFAULT_BOXING_LOGS: CompletedBoxingLog[] = [];

export const DEFAULT_NUTRITION_LOGS: CompletedNutritionLog[] = [];
export const DEFAULT_ROUTINE_LOGS: CompletedRoutineLog[] = [];

// In-Memory Fast Cache with IndexedDB + LocalStorage Sync
class LocalGymDatabase {
  private isBrowser = typeof window !== 'undefined';

  async loadSettings(): Promise<AppSettings> {
    if (!this.isBrowser) return DEFAULT_SETTINGS;
    try {
      const idbVal = await get<AppSettings>('osama_app_settings');
      if (idbVal) return { ...DEFAULT_SETTINGS, ...idbVal };

      const lsVal = localStorage.getItem('osama_app_settings');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
    } catch (e) {
      console.warn('Error reading settings from storage', e);
    }
    return DEFAULT_SETTINGS;
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem('osama_app_settings', JSON.stringify(settings));
      await set('osama_app_settings', settings);
    } catch (e) {
      console.warn('Error saving settings to storage', e);
    }
  }

  private normalizeWorkoutSystems(systems: WorkoutSystem[]): WorkoutSystem[] {
    return systems.map((sys) => ({
      ...sys,
      days: sys.days.map((day) => ({
        ...day,
        exercises: day.exercises.map((ex) => {
          const baseWeight = ex.sets[0]?.weight ?? ex.defaultWeight ?? 20;
          const baseReps = ex.sets[0]?.reps ?? ex.targetReps ?? 10;
          return {
            ...ex,
            defaultWeight: baseWeight,
            targetReps: baseReps,
            sets: ex.sets.map((s) => ({
              ...s,
              weight: baseWeight,
              reps: baseReps,
            })),
          };
        }),
      })),
    }));
  }

  private normalizeBoxingWorkouts(workouts: BoxingWorkout[]): BoxingWorkout[] {
    return workouts.map((w) => ({
      ...w,
      drills: w.drills.map((d) => {
        const roundSec = d.roundDurationSeconds || d.rounds[0]?.durationSeconds || 180;
        const restSec = d.restSeconds || d.rounds[0]?.restSeconds || 60;
        const lowerName = d.name.toLowerCase();

        let trackingMode = d.trackingMode;
        // If trackingMode is missing or default 'time' for known abs exercises, auto-set appropriate tracking mode
        if (
          !trackingMode ||
          (trackingMode === 'time' &&
            (lowerName.includes('russian twist') ||
              lowerName.includes('crunch') ||
              lowerName.includes('knee tuck')))
        ) {
          if (lowerName.includes('russian twist')) {
            trackingMode = 'weight_reps';
          } else if (
            lowerName.includes('crunch') ||
            lowerName.includes('knee tuck') ||
            lowerName.includes('abs') ||
            (d.comboOrCues && d.comboOrCues.toLowerCase().includes('repetitions only'))
          ) {
            trackingMode = 'reps';
          } else {
            trackingMode = 'time';
          }
        }

        const hasReps = trackingMode === 'reps' || trackingMode === 'weight_reps';
        const hasWeight =
          trackingMode === 'weight' ||
          trackingMode === 'weight_reps' ||
          trackingMode === 'weight_time';

        const defaultReps =
          d.defaultReps ??
          (hasReps ? (lowerName.includes('twist') ? 20 : 15) : undefined);

        const defaultWeight =
          d.defaultWeight ??
          (hasWeight ? (lowerName.includes('twist') ? 10 : 10) : undefined);

        const warning =
          d.warning ??
          (lowerName.includes('power turns')
            ? 'Avoid twisting from the lower back — rotate hips and back foot first, pull across like a hook.'
            : lowerName.includes('russian twist')
            ? 'Keep feet secured; rotate torso under control through the chest, not just arms or lower back.'
            : undefined);

        return {
          ...d,
          warning,
          trackingMode,
          defaultReps,
          defaultWeight,
          roundDurationSeconds: roundSec,
          restSeconds: restSec,
          rounds: d.rounds.map((r) => ({
            ...r,
            durationSeconds: r.durationSeconds || roundSec,
            restSeconds: r.restSeconds || restSec,
            reps: hasReps ? (r.reps ?? defaultReps ?? 15) : undefined,
            weight: hasWeight ? (r.weight ?? defaultWeight ?? 10) : undefined,
            targetReps: hasReps ? (r.targetReps ?? defaultReps ?? 15) : undefined,
            targetWeight: hasWeight ? (r.targetWeight ?? defaultWeight ?? 10) : undefined,
          })),
        };
      }),
    }));
  }

  private ensureExerciseVariantsAndSplit(systems: WorkoutSystem[]): { systems: WorkoutSystem[]; migrated: boolean } {
    let migrated = false;

    // Helper map from default exercises for reference
    const defaultDays = DEFAULT_WORKOUT_SYSTEMS[0]?.days || [];

    const updated = systems.map((sys) => ({
      ...sys,
      days: sys.days.map((d) => {
        if (!d.hasVariations) return d;

        const defaultDay = defaultDays.find((dd) => dd.id === d.id || dd.title.toLowerCase().includes(d.title.toLowerCase().slice(0, 10)));
        if (!defaultDay) return d;

        // Build lookup map by lowercase name and id
        const refMap = new Map<string, Exercise>();
        defaultDay.exercises.forEach((ex) => {
          refMap.set(ex.id, ex);
          refMap.set(ex.name.toLowerCase().trim(), ex);
        });

        const updatedExercises = d.exercises.map((ex) => {
          // CRITICAL: USER PREFERENCE IS PERMANENT.
          // If the exercise already has an assigned variant ('session1' | 'session2' | 'both'),
          // NEVER overwrite it with defaults! Respect user customization 100%.
          if (ex.variant === 'session1' || ex.variant === 'session2' || ex.variant === 'both') {
            return ex;
          }

          // Only if exercise had NO variant defined at all (legacy data with undefined), assign default
          const match = refMap.get(ex.id) || refMap.get(ex.name.toLowerCase().trim());
          if (match && match.variant) {
            migrated = true;
            return {
              ...ex,
              variant: match.variant,
            };
          }

          migrated = true;
          return {
            ...ex,
            variant: 'both' as const,
          };
        });

        // CRITICAL: NEVER resurrect deleted exercises into a user's configured routine!
        // User deletions are permanent and respected.

        return {
          ...d,
          exercises: updatedExercises,
        };
      }),
    }));

    return { systems: updated, migrated };
  }

  private separateCuesAndNotes(systems: WorkoutSystem[]): { systems: WorkoutSystem[]; migrated: boolean } {
    return migrateGymExerciseCuesFromNotes(systems);
  }

  ensureLowIntensityOsamaSplit(
    systems: WorkoutSystem[],
    flagKey = 'osama_seeded_low_intensity_osama_v2'
  ): { systems: WorkoutSystem[]; migrated: boolean } {
    if (!this.isBrowser) return { systems, migrated: false };
    const FLAG_KEY = flagKey;
    try {
      if (localStorage.getItem(FLAG_KEY) === '1') {
        return { systems, migrated: false };
      }
    } catch {
      return { systems, migrated: false };
    }

    const template = DEFAULT_WORKOUT_SYSTEMS.find((s) => s.id === 'system-low-intensity-osama');
    if (!template) return { systems, migrated: false };

    const existingIdx = systems.findIndex(
      (s) =>
        s.id === 'system-low-intensity-osama' ||
        s.name.trim().toLowerCase() === 'low intensity osama'
    );

    let updated: WorkoutSystem[];
    if (existingIdx >= 0) {
      // Upgrade ONLY Low Intensity Osama while preserving any saved sets/weights/notes; keep all other splits untouched
      updated = systems.map((s, idx) =>
        idx === existingIdx
          ? mergeUpdatedWorkoutTemplatePreservingProgress(s, template)
          : s
      );
    } else {
      // Append alongside existing splits without changing which split is current or touching history
      updated = [
        ...systems,
        {
          ...mergeUpdatedWorkoutTemplatePreservingProgress(undefined, template),
          isCurrent: false,
        },
      ];
    }

    try {
      localStorage.setItem(FLAG_KEY, '1');
    } catch {
      // Ignore storage quota errors
    }

    return { systems: updated, migrated: true };
  }

  async loadWorkoutSystems(): Promise<WorkoutSystem[]> {
    if (!this.isBrowser) return DEFAULT_WORKOUT_SYSTEMS;
    try {
      // 1. Primary IndexedDB
      const idbVal = await get<WorkoutSystem[]>('osama_workout_systems');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) {
        const separated = this.separateCuesAndNotes(idbVal);
        const withVariants = this.ensureExerciseVariantsAndSplit(separated.systems);
        const withLowIntensity = this.ensureLowIntensityOsamaSplit(withVariants.systems);
        const hasChanges =
          separated.migrated || withVariants.migrated || withLowIntensity.migrated;
        const missingMirror = !localStorage.getItem('osama_workout_systems');
        if (hasChanges || missingMirror) {
          void this.healWorkoutStorage(withLowIntensity.systems);
        }
        return withLowIntensity.systems;
      }

      // 2. Primary LocalStorage
      const lsVal = localStorage.getItem('osama_workout_systems');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const separated = this.separateCuesAndNotes(parsed);
          const withVariants = this.ensureExerciseVariantsAndSplit(separated.systems);
          const withLowIntensity = this.ensureLowIntensityOsamaSplit(withVariants.systems);
          void this.healWorkoutStorage(withLowIntensity.systems);
          return withLowIntensity.systems;
        }
      }

      // 3. Vault Backup in IndexedDB (Self-healing safety net)
      const vaultIdb = await get<WorkoutSystem[]>('osama_vault_workout_systems');
      if (vaultIdb && Array.isArray(vaultIdb) && vaultIdb.length > 0) {
        const separated = this.separateCuesAndNotes(vaultIdb);
        const withVariants = this.ensureExerciseVariantsAndSplit(separated.systems);
        const withLowIntensity = this.ensureLowIntensityOsamaSplit(withVariants.systems);
        this.healWorkoutStorage(withLowIntensity.systems);
        return withLowIntensity.systems;
      }

      // 4. Vault Backup in LocalStorage (Self-healing safety net)
      const vaultLs = localStorage.getItem('osama_vault_workout_systems');
      if (vaultLs) {
        const parsed = JSON.parse(vaultLs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const separated = this.separateCuesAndNotes(parsed);
          const withVariants = this.ensureExerciseVariantsAndSplit(separated.systems);
          const withLowIntensity = this.ensureLowIntensityOsamaSplit(withVariants.systems);
          this.healWorkoutStorage(withLowIntensity.systems);
          return withLowIntensity.systems;
        }
      }
    } catch (e) {
      console.warn('Error reading workout systems', e);
    }
    try {
      localStorage.setItem('osama_seeded_low_intensity_osama_v2', '1');
    } catch {
      // Ignore
    }
    return DEFAULT_WORKOUT_SYSTEMS;
  }

  // Cross-mirrors data across both IndexedDB and LocalStorage + Vault backups
  private async healWorkoutStorage(systems: WorkoutSystem[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      const serialized = JSON.stringify(systems);
      localStorage.setItem('osama_workout_systems', serialized);
      localStorage.setItem('osama_vault_workout_systems', serialized);
      await set('osama_workout_systems', systems);
      await set('osama_vault_workout_systems', systems);
    } catch {
      // Ignore background heal errors
    }
  }

  async saveWorkoutSystems(systems: WorkoutSystem[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      await this.healWorkoutStorage(systems);
    } catch (e) {
      console.warn('Error saving workout systems', e);
    }
  }

  markNutritionMigrationComplete(flagKey = NUTRITION_PLAN_MIGRATION_FLAG_V3): void {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(flagKey, '1');
    } catch {
      // Ignore storage quota errors
    }
  }

  ensureNewNutritionPlanV2(
    systems: MealSystem[],
    flagKey = NUTRITION_PLAN_MIGRATION_FLAG_V3,
    options?: { deferFlag?: boolean; forceIfLegacy?: boolean }
  ): { systems: MealSystem[]; migrated: boolean } {
    if (!this.isBrowser) return { systems, migrated: false };
    let alreadyMigrated = false;
    try {
      alreadyMigrated = localStorage.getItem(flagKey) === '1';
    } catch {
      return { systems, migrated: false };
    }

    const hasLegacy = hasLegacyNutritionDefaults(systems);
    const shouldForceLegacy = Boolean(options?.forceIfLegacy && hasLegacy);
    if ((alreadyMigrated && !shouldForceLegacy) || !hasLegacy) {
      if (!alreadyMigrated && !options?.deferFlag) {
        this.markNutritionMigrationComplete(flagKey);
      }
      return { systems, migrated: false };
    }

    // Legacy defaults detected -> reconcile once while preserving user custom meals/options/state
    const result = reconcileNutritionPlanDefaults(
      systems,
      DEFAULT_MEAL_SYSTEMS,
      this.getDeletedMealIds()
    );

    if (!options?.deferFlag) {
      this.markNutritionMigrationComplete(flagKey);
    }

    return { systems: result.systems, migrated: result.changed };
  }

  async loadMealSystemsWithMigrationInfo(): Promise<{
    systems: MealSystem[];
    migrated: boolean;
  }> {
    if (!this.isBrowser) {
      return { systems: cloneDefaultMealSystems(DEFAULT_MEAL_SYSTEMS), migrated: false };
    }
    try {
      // 1. Primary IndexedDB
      const idbVal = await get<MealSystem[]>('osama_meal_systems');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) {
        const migrated = this.ensureNewNutritionPlanV2(idbVal, NUTRITION_PLAN_MIGRATION_FLAG_V3, {
          deferFlag: true,
        });
        const merged = await this.mergeCustomMealsVault(migrated.systems);
        const vaultChanged = hasMealCollectionChanged(migrated.systems, merged);
        const missingMirror = !localStorage.getItem('osama_meal_systems');
        if (migrated.migrated || vaultChanged || missingMirror) {
          await this.healMealStorage(merged);
        }
        this.markNutritionMigrationComplete(NUTRITION_PLAN_MIGRATION_FLAG_V3);
        return { systems: merged, migrated: migrated.migrated };
      }

      // 2. Primary LocalStorage
      const lsVal = localStorage.getItem('osama_meal_systems');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const migrated = this.ensureNewNutritionPlanV2(parsed, NUTRITION_PLAN_MIGRATION_FLAG_V3, {
            deferFlag: true,
          });
          const merged = await this.mergeCustomMealsVault(migrated.systems);
          await this.healMealStorage(merged);
          this.markNutritionMigrationComplete(NUTRITION_PLAN_MIGRATION_FLAG_V3);
          return { systems: merged, migrated: migrated.migrated };
        }
      }

      // 3. Vault Backup in IndexedDB
      const vaultIdb = await get<MealSystem[]>('osama_vault_meal_systems');
      if (vaultIdb && Array.isArray(vaultIdb) && vaultIdb.length > 0) {
        const migrated = this.ensureNewNutritionPlanV2(vaultIdb, NUTRITION_PLAN_MIGRATION_FLAG_V3, {
          deferFlag: true,
        });
        const merged = await this.mergeCustomMealsVault(migrated.systems);
        await this.healMealStorage(merged);
        this.markNutritionMigrationComplete(NUTRITION_PLAN_MIGRATION_FLAG_V3);
        return { systems: merged, migrated: migrated.migrated };
      }

      // 4. Vault Backup in LocalStorage
      const vaultLs = localStorage.getItem('osama_vault_meal_systems');
      if (vaultLs) {
        const parsed = JSON.parse(vaultLs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const migrated = this.ensureNewNutritionPlanV2(parsed, NUTRITION_PLAN_MIGRATION_FLAG_V3, {
            deferFlag: true,
          });
          const merged = await this.mergeCustomMealsVault(migrated.systems);
          await this.healMealStorage(merged);
          this.markNutritionMigrationComplete(NUTRITION_PLAN_MIGRATION_FLAG_V3);
          return { systems: merged, migrated: migrated.migrated };
        }
      }
    } catch (e) {
      console.warn('Error reading meal systems', e);
    }
    // Fallback: clone fresh defaults and merge with any custom meals stored in dedicated vault
    const freshDefaults = cloneDefaultMealSystems(DEFAULT_MEAL_SYSTEMS);
    const merged = await this.mergeCustomMealsVault(freshDefaults);
    await this.healMealStorage(merged);
    this.markNutritionMigrationComplete(NUTRITION_PLAN_MIGRATION_FLAG_V3);
    return { systems: merged, migrated: false };
  }

  async loadMealSystems(): Promise<MealSystem[]> {
    const res = await this.loadMealSystemsWithMigrationInfo();
    return res.systems;
  }

  private getDeletedMealIds(): Set<string> {
    if (!this.isBrowser) return new Set();
    try {
      const raw = localStorage.getItem('osama_deleted_meal_ids');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr);
      }
    } catch {
      // Ignore
    }
    return new Set();
  }

  async clearDeletedMealIds(): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.removeItem('osama_deleted_meal_ids');
      await set('osama_deleted_meal_ids', []);
    } catch (e) {
      console.warn('Error clearing deleted meal IDs', e);
    }
  }

  async markMealAsDeleted(mealId: string): Promise<void> {
    if (!this.isBrowser) return;
    try {
      const deletedSet = this.getDeletedMealIds();
      deletedSet.add(mealId);
      const arr = Array.from(deletedSet);
      localStorage.setItem('osama_deleted_meal_ids', JSON.stringify(arr));
      await set('osama_deleted_meal_ids', arr);
    } catch (e) {
      console.warn('Error marking meal as deleted', e);
    }
  }

  private async vaultCustomMeals(mealSystems: MealSystem[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      const deletedSet = this.getDeletedMealIds();
      const customMeals: Meal[] = [];
      mealSystems.forEach((s) => {
        s.meals.forEach((m) => {
          if (deletedSet.has(m.id)) return; // Explicitly deleted
          const isStandardDefault = isStandardDefaultMealId(m.id);
          if (m.isCustom || !isStandardDefault) {
            if (!customMeals.some((cm) => cm.id === m.id)) {
              customMeals.push({ ...m, isCustom: true });
            }
          }
        });
      });
      // Always persist even if empty to reflect deletions
      const serialized = JSON.stringify(customMeals);
      localStorage.setItem('osama_custom_meals_vault', serialized);
      await set('osama_custom_meals_vault', customMeals);
    } catch (e) {
      console.warn('Error vaulting custom meals', e);
    }
  }

  async removeCustomMealFromVault(mealId: string): Promise<void> {
    if (!this.isBrowser) return;
    try {
      await this.markMealAsDeleted(mealId);
      let customMeals: Meal[] = [];
      const idbVal = await get<Meal[]>('osama_custom_meals_vault');
      if (idbVal && Array.isArray(idbVal)) {
        customMeals = idbVal;
      } else {
        const lsVal = localStorage.getItem('osama_custom_meals_vault');
        if (lsVal) {
          const parsed = JSON.parse(lsVal);
          if (Array.isArray(parsed)) customMeals = parsed;
        }
      }
      const filtered = customMeals.filter((m) => m.id !== mealId);
      localStorage.setItem('osama_custom_meals_vault', JSON.stringify(filtered));
      await set('osama_custom_meals_vault', filtered);
    } catch (e) {
      console.warn('Error removing custom meal from vault', e);
    }
  }

  private async mergeCustomMealsVault(systems: MealSystem[]): Promise<MealSystem[]> {
    if (!this.isBrowser) return systems;
    try {
      const deletedSet = this.getDeletedMealIds();
      let customMeals: Meal[] | null = null;
      const idbVal = await get<Meal[]>('osama_custom_meals_vault');
      if (idbVal && Array.isArray(idbVal)) {
        customMeals = idbVal.filter(
          (cm) => !deletedSet.has(cm.id) && (Boolean(cm.isCustom) || !isStandardDefaultMealId(cm.id))
        );
      } else {
        const lsVal = localStorage.getItem('osama_custom_meals_vault');
        if (lsVal) {
          const parsed = JSON.parse(lsVal);
          if (Array.isArray(parsed)) {
            customMeals = parsed.filter(
              (cm) => !deletedSet.has(cm.id) && (Boolean(cm.isCustom) || !isStandardDefaultMealId(cm.id))
            );
          }
        }
      }

      // Also clean any deleted meals that might be in systems
      const sanitizedSystems = systems.map((sys) => ({
        ...sys,
        meals: sys.meals.filter((m) => !deletedSet.has(m.id)),
      }));

      if (customMeals && customMeals.length > 0) {
        return sanitizedSystems.map((sys) => {
          const missing = customMeals!.filter(
            (cm) => !sys.meals.some((m) => m.id === cm.id)
          );
          if (missing.length > 0) {
            const combined = [...sys.meals, ...missing];
            return {
              ...sys,
              meals: combined.map((m, idx) => ({
                ...m,
                order: idx + 1,
              })),
            };
          }
          return sys;
        });
      }
      return sanitizedSystems;
    } catch (e) {
      console.warn('Error merging custom meals vault', e);
    }
    return systems;
  }

  private async healMealStorage(systems: MealSystem[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      const serialized = JSON.stringify(systems);
      localStorage.setItem('osama_meal_systems', serialized);
      localStorage.setItem('osama_vault_meal_systems', serialized);
      await set('osama_meal_systems', systems);
      await set('osama_vault_meal_systems', systems);
    } catch {
      // Ignore background heal errors
    }
  }

  async saveMealSystems(mealSystems: MealSystem[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      await this.vaultCustomMeals(mealSystems);
      await this.healMealStorage(mealSystems);
    } catch (e) {
      console.warn('Error saving meal systems', e);
    }
  }

  async loadWalkingSessions(): Promise<WalkingSession[]> {
    if (!this.isBrowser) return DEFAULT_WALKING_SESSIONS;
    try {
      const idbVal = await get<WalkingSession[]>('osama_walking_sessions');
      if (idbVal && Array.isArray(idbVal)) return idbVal;

      const lsVal = localStorage.getItem('osama_walking_sessions');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Error reading walking sessions', e);
    }
    return DEFAULT_WALKING_SESSIONS;
  }

  async saveWalkingSessions(sessions: WalkingSession[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem('osama_walking_sessions', JSON.stringify(sessions));
      await set('osama_walking_sessions', sessions);
    } catch (e) {
      console.warn('Error saving walking sessions', e);
    }
  }

  async loadDailyRoutines(): Promise<DailyRoutineItem[]> {
    if (!this.isBrowser) return DEFAULT_DAILY_ROUTINES;
    try {
      let loaded: DailyRoutineItem[] | null = null;
      const idbVal = await get<DailyRoutineItem[]>('osama_daily_routines');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) {
        loaded = idbVal;
      } else {
        const lsVal = localStorage.getItem('osama_daily_routines');
        if (lsVal) {
          const parsed = JSON.parse(lsVal);
          if (Array.isArray(parsed) && parsed.length > 0) {
            loaded = parsed;
          }
        }
      }

      if (loaded) {
        const { routines, migrated } = migrateRoutineCuesFromNotes(loaded);
        if (migrated) {
          await this.saveDailyRoutines(routines);
        }
        return routines;
      }
    } catch (e) {
      console.warn('Error reading daily routines', e);
    }
    return DEFAULT_DAILY_ROUTINES;
  }

  async saveDailyRoutines(routines: DailyRoutineItem[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem('osama_daily_routines', JSON.stringify(routines));
      await set('osama_daily_routines', routines);
    } catch (e) {
      console.warn('Error saving daily routines', e);
    }
  }

  async loadHandGripReps(dateStr?: string): Promise<number> {
    if (!this.isBrowser) return 0;
    try {
      const key = dateStr ? `osama_hand_grip_${dateStr}` : 'osama_hand_grip_today';
      const idbVal = await get<number>(key);
      if (typeof idbVal === 'number' && !isNaN(idbVal)) return idbVal;

      const lsVal = localStorage.getItem(key);
      if (lsVal !== null) {
        const parsed = parseInt(lsVal, 10);
        if (!isNaN(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Error reading hand grip reps', e);
    }
    return 0;
  }

  async saveHandGripReps(reps: number, dateStr?: string): Promise<void> {
    if (!this.isBrowser) return;
    try {
      const key = dateStr ? `osama_hand_grip_${dateStr}` : 'osama_hand_grip_today';
      const sanitized = Math.max(0, Math.min(2000, reps));
      localStorage.setItem(key, String(sanitized));
      await set(key, sanitized);
    } catch (e) {
      console.warn('Error saving hand grip reps', e);
    }
  }

  async loadWorkoutLogs(): Promise<CompletedSessionLog[]> {
    if (!this.isBrowser) return DEFAULT_WORKOUT_LOGS;
    try {
      const idbVal = await get<CompletedSessionLog[]>('osama_workout_logs');
      if (idbVal && Array.isArray(idbVal)) return idbVal;

      const lsVal = localStorage.getItem('osama_workout_logs');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Error reading workout logs', e);
    }
    return DEFAULT_WORKOUT_LOGS;
  }

  async saveWorkoutLogs(logs: CompletedSessionLog[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem('osama_workout_logs', JSON.stringify(logs));
      await set('osama_workout_logs', logs);
    } catch (e) {
      console.warn('Error saving workout logs', e);
    }
  }

  ensureTwoBoxingSessions(
    workouts: BoxingWorkout[],
    flagKey = 'osama_reconciled_boxing_v2'
  ): {
    workouts: BoxingWorkout[];
    migrated: boolean;
    seededSpeed: boolean;
    removedPartnerTemplate: boolean;
  } {
    if (!this.isBrowser) {
      return {
        workouts,
        migrated: false,
        seededSpeed: false,
        removedPartnerTemplate: false,
      };
    }

    try {
      if (localStorage.getItem(flagKey) === '1') {
        return {
          workouts,
          migrated: false,
          seededSpeed: false,
          removedPartnerTemplate: false,
        };
      }
    } catch {
      return {
        workouts,
        migrated: false,
        seededSpeed: false,
        removedPartnerTemplate: false,
      };
    }

    const defaultTemplate =
      DEFAULT_BOXING_WORKOUTS.find((w) => w.id === 'boxing-solo-bag-footwork') ||
      DEFAULT_BOXING_WORKOUTS[0];
    const speedTemplate = createSpeedBoxingWorkoutTemplate();

    const result = reconcileBoxingWorkoutsCatalog(workouts, {
      defaultWorkout: defaultTemplate,
      speedWorkout: speedTemplate,
    });

    try {
      localStorage.setItem(flagKey, '1');
    } catch {
      // Ignore storage quota errors
    }

    return {
      workouts: result.workouts,
      migrated: result.changed,
      seededSpeed: result.seededSpeed,
      removedPartnerTemplate: result.removedPartnerTemplate,
    };
  }

  ensureDefaultBoxingUpdated(
    workouts: BoxingWorkout[],
    flagKey = 'osama_updated_default_boxing_v3'
  ): { workouts: BoxingWorkout[]; migrated: boolean } {
    if (!this.isBrowser) return { workouts, migrated: false };
    try {
      if (localStorage.getItem(flagKey) === '1') {
        return { workouts, migrated: false };
      }
    } catch {
      return { workouts, migrated: false };
    }

    const defaultTemplate =
      DEFAULT_BOXING_WORKOUTS.find((w) => w.id === 'boxing-solo-bag-footwork') ||
      DEFAULT_BOXING_WORKOUTS[0];
    const result = reconcileDefaultBoxingRoutineUpdate(workouts, defaultTemplate);

    try {
      localStorage.setItem(flagKey, '1');
    } catch {
      // Ignore storage quota errors
    }

    return { workouts: result.workouts, migrated: result.changed };
  }

  async loadBoxingWorkouts(): Promise<BoxingWorkout[]> {
    if (!this.isBrowser) return DEFAULT_BOXING_WORKOUTS;
    try {
      const processRaw = (raw: BoxingWorkout[], forceHeal: boolean) => {
        const reconciled = this.ensureTwoBoxingSessions(raw);
        const defaultUpdated = this.ensureDefaultBoxingUpdated(reconciled.workouts);
        const normalized = this.normalizeBoxingWorkouts(defaultUpdated.workouts);
        const separated = migrateBoxingDrillCuesFromNotes(normalized);
        const hasChanges =
          reconciled.migrated || defaultUpdated.migrated || separated.migrated;
        const missingMirror = !localStorage.getItem('osama_boxing_workouts');
        if (forceHeal || hasChanges || missingMirror) {
          void this.healBoxingStorage(separated.workouts);
        }
        return separated.workouts;
      };

      // 1. Primary IndexedDB
      const idbVal = await get<BoxingWorkout[]>('osama_boxing_workouts');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) {
        return processRaw(idbVal, false);
      }

      // 2. Primary LocalStorage
      const lsVal = localStorage.getItem('osama_boxing_workouts');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return processRaw(parsed, true);
        }
      }

      // 3. Vault Backup in IndexedDB
      const vaultIdb = await get<BoxingWorkout[]>('osama_vault_boxing_workouts');
      if (vaultIdb && Array.isArray(vaultIdb) && vaultIdb.length > 0) {
        return processRaw(vaultIdb, true);
      }

      // 4. Vault Backup in LocalStorage
      const vaultLs = localStorage.getItem('osama_vault_boxing_workouts');
      if (vaultLs) {
        const parsed = JSON.parse(vaultLs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return processRaw(parsed, true);
        }
      }
    } catch (e) {
      console.warn('Error reading boxing workouts', e);
    }
    try {
      localStorage.setItem('osama_reconciled_boxing_v2', '1');
      localStorage.setItem('osama_updated_default_boxing_v3', '1');
    } catch {
      // Ignore
    }
    return DEFAULT_BOXING_WORKOUTS;
  }

  private async healBoxingStorage(workouts: BoxingWorkout[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      const serialized = JSON.stringify(workouts);
      localStorage.setItem('osama_boxing_workouts', serialized);
      localStorage.setItem('osama_vault_boxing_workouts', serialized);
      await set('osama_boxing_workouts', workouts);
      await set('osama_vault_boxing_workouts', workouts);
    } catch {
      // Ignore
    }
  }

  async saveBoxingWorkouts(workouts: BoxingWorkout[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      await this.healBoxingStorage(workouts);
    } catch (e) {
      console.warn('Error saving boxing workouts', e);
    }
  }

  async loadBoxingLogs(): Promise<CompletedBoxingLog[]> {
    if (!this.isBrowser) return DEFAULT_BOXING_LOGS;
    try {
      const cleanupIfNeeded = async (raw: CompletedBoxingLog[]) => {
        const cleaned = reconcileBoxingLogsCleanup(raw);
        if (cleaned.changed) {
          await this.saveBoxingLogs(cleaned.logs);
        }
        return cleaned.logs;
      };

      const idbVal = await get<CompletedBoxingLog[]>('osama_boxing_logs');
      if (idbVal && Array.isArray(idbVal)) return await cleanupIfNeeded(idbVal);

      const lsVal = localStorage.getItem('osama_boxing_logs');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed)) return await cleanupIfNeeded(parsed);
      }
    } catch (e) {
      console.warn('Error reading boxing logs', e);
    }
    return DEFAULT_BOXING_LOGS;
  }

  async saveBoxingLogs(logs: CompletedBoxingLog[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem('osama_boxing_logs', JSON.stringify(logs));
      await set('osama_boxing_logs', logs);
    } catch (e) {
      console.warn('Error saving boxing logs', e);
    }
  }

  async loadNutritionLogs(): Promise<CompletedNutritionLog[]> {
    if (!this.isBrowser) return DEFAULT_NUTRITION_LOGS;
    try {
      const idbVal = await get<CompletedNutritionLog[]>('osama_nutrition_logs');
      if (idbVal && Array.isArray(idbVal)) return idbVal;

      const lsVal = localStorage.getItem('osama_nutrition_logs');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Error reading nutrition logs', e);
    }
    return DEFAULT_NUTRITION_LOGS;
  }

  async saveNutritionLogs(logs: CompletedNutritionLog[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem('osama_nutrition_logs', JSON.stringify(logs));
      await set('osama_nutrition_logs', logs);
    } catch (e) {
      console.warn('Error saving nutrition logs', e);
    }
  }

  async loadRoutineLogs(): Promise<CompletedRoutineLog[]> {
    if (!this.isBrowser) return DEFAULT_ROUTINE_LOGS;
    try {
      const idbVal = await get<CompletedRoutineLog[]>('osama_routine_logs');
      if (idbVal && Array.isArray(idbVal)) return idbVal;

      const lsVal = localStorage.getItem('osama_routine_logs');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Error reading routine logs', e);
    }
    return DEFAULT_ROUTINE_LOGS;
  }

  async saveRoutineLogs(logs: CompletedRoutineLog[]): Promise<void> {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem('osama_routine_logs', JSON.stringify(logs));
      await set('osama_routine_logs', logs);
    } catch (e) {
      console.warn('Error saving routine logs', e);
    }
  }

  // Full Database Backup Export as JSON file (cross-platform Blob download)
  getBackupJSONString(payload: {
    settings: AppSettings;
    workoutSystems: WorkoutSystem[];
    mealSystems: MealSystem[];
    walkingSessions: WalkingSession[];
    workoutLogs: CompletedSessionLog[];
    boxingWorkouts?: BoxingWorkout[];
    boxingLogs?: CompletedBoxingLog[];
    nutritionLogs?: CompletedNutritionLog[];
    routineLogs?: CompletedRoutineLog[];
    dailyRoutines?: DailyRoutineItem[];
  }): string {
    return JSON.stringify(payload, null, 2);
  }

  exportFullBackup(payload: {
    settings: AppSettings;
    workoutSystems: WorkoutSystem[];
    mealSystems: MealSystem[];
    walkingSessions: WalkingSession[];
    workoutLogs: CompletedSessionLog[];
    boxingWorkouts?: BoxingWorkout[];
    boxingLogs?: CompletedBoxingLog[];
    nutritionLogs?: CompletedNutritionLog[];
    routineLogs?: CompletedRoutineLog[];
    dailyRoutines?: DailyRoutineItem[];
  }) {
    try {
      const jsonStr = this.getBackupJSONString(payload);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', url);
      downloadAnchor.setAttribute(
        'download',
        `osama_gym_backup_${new Date().toISOString().slice(0, 10)}.json`
      );
      downloadAnchor.style.display = 'none';
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      document.body.removeChild(downloadAnchor);
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      }, 60000);
    } catch (e) {
      console.error('Failed to export full backup:', e);
    }
  }


  inspectBackupSummary(jsonText: string): {
    valid: boolean;
    workoutSystemsCount: number;
    workoutLogsCount: number;
    boxingWorkoutsCount: number;
    boxingLogsCount: number;
    mealSystemsCount: number;
    nutritionLogsCount: number;
    walkingSessionsCount: number;
    dailyRoutinesCount: number;
    routineLogsCount: number;
    hasSettings: boolean;
  } | null {
    try {
      const data = JSON.parse(jsonText);
      if (!data || typeof data !== 'object') return null;
      return {
        valid: true,
        workoutSystemsCount: Array.isArray(data.workoutSystems) ? data.workoutSystems.length : 0,
        workoutLogsCount: Array.isArray(data.workoutLogs) ? data.workoutLogs.length : 0,
        boxingWorkoutsCount: Array.isArray(data.boxingWorkouts) ? data.boxingWorkouts.length : 0,
        boxingLogsCount: Array.isArray(data.boxingLogs) ? data.boxingLogs.length : 0,
        mealSystemsCount: Array.isArray(data.mealSystems) ? data.mealSystems.length : 0,
        nutritionLogsCount: Array.isArray(data.nutritionLogs) ? data.nutritionLogs.length : 0,
        walkingSessionsCount: Array.isArray(data.walkingSessions) ? data.walkingSessions.length : 0,
        dailyRoutinesCount: Array.isArray(data.dailyRoutines) ? data.dailyRoutines.length : 0,
        routineLogsCount: Array.isArray(data.routineLogs) ? data.routineLogs.length : 0,
        hasSettings: Boolean(data.settings && typeof data.settings === 'object'),
      };
    } catch {
      return null;
    }
  }

  // Restore from imported JSON (non-destructive merge: keeps items missing from backup, updates matching items, appends new items)
  async importFullBackup(
    jsonText: string,
    options: {
      includeSettings?: boolean;
      includeWorkouts?: boolean;
      includeBoxing?: boolean;
      includeNutrition?: boolean;
      includeRoutinesAndWalks?: boolean;
    } = {}
  ): Promise<boolean> {
    const includeSettings = options.includeSettings !== false;
    const includeWorkouts = options.includeWorkouts !== false;
    const includeBoxing = options.includeBoxing !== false;
    const includeNutrition = options.includeNutrition !== false;
    const includeRoutinesAndWalks = options.includeRoutinesAndWalks !== false;

    try {
      const data = JSON.parse(jsonText);
      if (includeSettings && data.settings && typeof data.settings === 'object') {
        const existingSettings = await this.loadSettings();
        await this.saveSettings({ ...existingSettings, ...data.settings });
      }
      if (includeWorkouts && Array.isArray(data.workoutSystems)) {
        const existing = await this.loadWorkoutSystems();
        const incomingHasCurrent = data.workoutSystems.some((s: WorkoutSystem) => s.isCurrent);
        const incomingIds = new Set(data.workoutSystems.map((s: WorkoutSystem) => s.id));
        const merged = mergeByKey(existing, data.workoutSystems as WorkoutSystem[], (s) => s.id).map(
          (s) =>
            incomingHasCurrent && !incomingIds.has(s.id) && s.isCurrent
              ? { ...s, isCurrent: false }
              : s
        );
        await this.saveWorkoutSystems(merged);
      }
      if (includeNutrition && Array.isArray(data.mealSystems)) {
        const existing = await this.loadMealSystems();
        const incomingHasCurrent = data.mealSystems.some((m: MealSystem) => m.isCurrent);
        const incomingIds = new Set(data.mealSystems.map((m: MealSystem) => m.id));
        const merged = mergeByKey(existing, data.mealSystems as MealSystem[], (m) => m.id).map(
          (m) =>
            incomingHasCurrent && !incomingIds.has(m.id) && m.isCurrent
              ? { ...m, isCurrent: false }
              : m
        );
        await this.saveMealSystems(merged);
      }
      if (includeRoutinesAndWalks && Array.isArray(data.walkingSessions)) {
        const existing = await this.loadWalkingSessions();
        await this.saveWalkingSessions(
          mergeByKey(existing, data.walkingSessions as WalkingSession[], (w) => w.id)
        );
      }
      if (includeWorkouts && Array.isArray(data.workoutLogs)) {
        const existing = await this.loadWorkoutLogs();
        await this.saveWorkoutLogs(
          mergeByKey(existing, data.workoutLogs as CompletedSessionLog[], (l) => l.id)
        );
      }
      if (includeBoxing && Array.isArray(data.boxingWorkouts)) {
        const existing = await this.loadBoxingWorkouts();
        const merged = mergeByKey(existing, data.boxingWorkouts as BoxingWorkout[], (w) => w.id);
        const defaultTemplate =
          DEFAULT_BOXING_WORKOUTS.find((w) => w.id === 'boxing-solo-bag-footwork') ||
          DEFAULT_BOXING_WORKOUTS[0];
        const reconciled = reconcileBoxingWorkoutsCatalog(merged, {
          defaultWorkout: defaultTemplate,
          speedWorkout: createSpeedBoxingWorkoutTemplate(),
        });
        const separated = migrateBoxingDrillCuesFromNotes(
          this.normalizeBoxingWorkouts(reconciled.workouts)
        );
        await this.saveBoxingWorkouts(separated.workouts);
      }
      if (includeBoxing && Array.isArray(data.boxingLogs)) {
        const existing = await this.loadBoxingLogs();
        const mergedLogs = mergeByKey(
          existing,
          data.boxingLogs as CompletedBoxingLog[],
          (l) => l.id
        );
        const cleanedLogs = reconcileBoxingLogsCleanup(mergedLogs);
        await this.saveBoxingLogs(cleanedLogs.logs);
      }
      if (includeNutrition && Array.isArray(data.nutritionLogs)) {
        const existing = await this.loadNutritionLogs();
        await this.saveNutritionLogs(
          mergeByKey(existing, data.nutritionLogs as CompletedNutritionLog[], (l) => l.date || l.id)
        );
      }
      if (includeRoutinesAndWalks && Array.isArray(data.routineLogs)) {
        const existing = await this.loadRoutineLogs();
        await this.saveRoutineLogs(
          mergeByKey(existing, data.routineLogs as CompletedRoutineLog[], (l) => l.date || l.id)
        );
      }
      if (includeRoutinesAndWalks && Array.isArray(data.dailyRoutines)) {
        const existing = await this.loadDailyRoutines();
        await this.saveDailyRoutines(
          mergeByKey(existing, data.dailyRoutines as DailyRoutineItem[], (r) => r.id)
        );
      }
      if (this.isBrowser) {
        try {
          localStorage.setItem('osama_local_modified', '1');
          localStorage.setItem('osama_pending_backup_restore', '1');
        } catch {
          // Ignore storage errors
        }
      }
      return true;
    } catch (e) {
      console.error('Failed to parse backup JSON', e);
      return false;
    }
  }

  // Request Persistent Storage from the browser to protect IndexedDB against phone storage cleaners
  async requestPersistentStorage(): Promise<boolean> {
    if (this.isBrowser && navigator.storage && navigator.storage.persist) {
      try {
        const isPersisted = await navigator.storage.persisted();
        if (isPersisted) return true;
        return await navigator.storage.persist();
      } catch (e) {
        console.warn('Storage persist request note:', e);
      }
    }
    return false;
  }

  async isStoragePersisted(): Promise<boolean> {
    if (this.isBrowser && navigator.storage && navigator.storage.persisted) {
      try {
        return await navigator.storage.persisted();
      } catch {
        return false;
      }
    }
    return false;
  }
}

export const localDb = new LocalGymDatabase();

import { get, set } from 'idb-keyval';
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
} from './boxing-helpers';
import {
  migrateGymExerciseCuesFromNotes,
  migrateRoutineCuesFromNotes,
} from './notes-warnings-helpers';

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
            name: 'Medium-Grip Lat Pulldown — overhand grip',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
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
            name: 'Seated Cable Row — close triangle handle, neutral grip',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-cb-5-butterfly-machine',
            name: 'Butterfly Machine',
            category: 'chest',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-cb-6-single-arm-cable-row',
            name: 'Single-Arm Cable Row — half-kneeling, D-handle, diagonal high-to-low pull',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-cb-7-rope-face-pull',
            name: 'Rope Face Pull',
            category: 'shoulders',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-cb-8-smith-shrug',
            name: 'Smith Machine Shrug',
            category: 'back',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
        ],
      },
      {
        id: 'day-low-arms-shoulders',
        title: 'Arms & Shoulders',
        order: 2,
        exercises: [
          {
            id: 'ex-low-as-1-machine-shoulder-press',
            name: 'Machine Shoulder Press',
            category: 'shoulders',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-as-2-db-lateral-raise',
            name: 'Dumbbell Lateral Raise',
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
            sets: [],
          },
          {
            id: 'ex-low-as-4-rope-triceps-pushdown',
            name: 'Rope Triceps Pushdown',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-as-5-rope-hammer-curl',
            name: 'Rope Hammer Curl',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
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
            id: 'ex-low-as-8-behind-back-wrist-curl',
            name: 'Behind-the-Back Cable Wrist Curl',
            category: 'arms',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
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
            name: 'Leg Extension',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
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
            name: 'Lying Leg Curl',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
            sets: [],
          },
          {
            id: 'ex-low-la-4-bulgarian-split-squat',
            name: 'Bulgarian Split Squat — include only if it can be performed without big-toe pain',
            category: 'legs',
            targetSets: 0,
            targetReps: 0,
            defaultWeight: 0,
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
            sets: [],
          },
          {
            id: 'ex-low-la-7-hanging-leg-raise',
            name: 'Hanging Leg Raise',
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
      'Default Boxing: Jump Rope, Bag Footwork Warm-Up, Medicine Ball Wall Throws, Weighted Shadow Boxing, Heavy-Bag Speed Bursts, Technique Combinations, Power Rounds, Fight-Pace Rounds, Battle-Rope Finisher, and Abs Circuit.',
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
          'Stay light on the balls of your feet jump low, relax your shoulders keep elbows close',
        partnerAlternativeName: 'Partner Jump Rope Pacing',
        partnerAlternativeCues:
          '3 rounds × 1m (30s rest): R1 Basic bounces, R2 Boxer step, R3 Stepping jump.',
        rounds: [
          {
            id: 'br-fri-1-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo:
              'Round 1: Basic bounces. Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
          },
          {
            id: 'br-fri-1-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo:
              'Round 2: Boxer step. Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
          },
          {
            id: 'br-fri-1-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo:
              'Round 3: Stepping jump. Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
          },
        ],
      },
      {
        id: 'bdrill-fri-2',
        name: 'Bag Footwork Warm-Up',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 45,
        intensity: 'technical',
        comboOrCues:
          'Use both combinations through both rounds:\nJab → cross → pivot out\nSecond combination:\nJab → cross → lead hook → pivot out',
        partnerAlternativeName: 'Partner Glove Footwork & Pivot Drill',
        partnerAlternativeCues:
          'R1 & R2: Jab → cross → pivot out and Jab → cross → lead hook → pivot out cleanly on partner gloves.',
        rounds: [
          {
            id: 'br-fri-2-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 45,
            completed: false,
            focusCombo:
              'Round 1: Use both combinations. Pivot left ~45° on ball of lead foot after the last punch; let rear foot follow without crossing feet.',
          },
          {
            id: 'br-fri-2-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 45,
            completed: false,
            focusCombo:
              'Round 2: Repeat both pivot-out combinations with relaxed hands back to guard.',
          },
        ],
      },
      {
        id: 'bdrill-fri-3',
        name: 'Medicine ball wall throws',
        category: 'shadowboxing',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 45,
        intensity: 'power',
        comboOrCues:
          'Target: Do two rounds in each direction — left, right, left, right (4 rounds total).',
        partnerAlternativeName: 'Partner Medicine Ball Chest-Height Passes',
        partnerAlternativeCues:
          'Stand sideways in boxing stance; rotate through feet, hips, and torso to fire rotational passes to partner (4 × 1m).',
        rounds: [
          {
            id: 'br-fri-3-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
            focusCombo:
              'Stand sideways to the wall in boxing stance. Hold the ball near your rear hip. Turn through your feet, hips, and torso. Throw at chest height, catch, reset, repeat.\nCUE: Turn → throw → catch → reset. Keep your lower back steady.',
          },
          {
            id: 'br-fri-3-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
          },
          {
            id: 'br-fri-3-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
          },
          {
            id: 'br-fri-3-4',
            roundNumber: 4,
            durationSeconds: 60,
            restSeconds: 45,
            completed: false,
          },
        ],
      },
      {
        id: 'bdrill-1793385155797-2eku',
        name: 'Weighted shadow boxing',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'weight_time',
        defaultWeight: 1,
        roundDurationSeconds: 45,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues:
          "Punch smoothly at about 70% speed; hands return to guard, don't lock elbows.",
        partnerAlternativeName: 'Partner Light Dumbbell / Mirror Shadowboxing',
        partnerAlternativeCues:
          'Mirror partner footwork with 1kg light weights at 70% crisp speed; keep hands returning to guard.',
        rounds: [
          {
            id: 'br-1793385155797-0',
            roundNumber: 1,
            durationSeconds: 45,
            restSeconds: 60,
            completed: false,
            weight: 1,
            targetWeight: 1,
            focusCombo: 'Jab → cross',
          },
          {
            id: 'br-1793385155797-1',
            roundNumber: 2,
            durationSeconds: 45,
            restSeconds: 60,
            completed: false,
            weight: 1,
            targetWeight: 1,
            focusCombo: 'Lead hook → rear hook',
          },
          {
            id: 'br-1793385155797-2',
            roundNumber: 3,
            durationSeconds: 45,
            restSeconds: 60,
            completed: false,
            weight: 1,
            targetWeight: 1,
            focusCombo: 'Lead uppercut → rear uppercut',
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
          'HOW TO DO EACH ROUND:\n- 8 seconds: repeat the round’s combination fast and clean.\n- 7 seconds: stop punching, breathe, lightly reset.\n- Repeat 4 times.\nCUE: Fast and clean. Do not push the bag or lock your elbows.',
        partnerAlternativeName: 'Partner Mitts: Speed Burst Intervals',
        partnerAlternativeCues:
          '4 × (8s fast clean combo on mitts + 7s reset): R1 1-1-2-1 | R2 1-2-1(body)-2(head) | R3 1-2(body)-3(head).',
        rounds: [
          {
            id: 'br-fri-4-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1: Double jab → cross → jab.',
          },
          {
            id: 'br-fri-4-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2: Jab → cross → jab to body → cross to head.',
          },
          {
            id: 'br-fri-4-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 3: Jab → cross to body → lead hook to head.',
          },
        ],
      },
      {
        id: 'bdrill-fri-5',
        name: 'Heavy-Bag Technique Combinations',
        category: 'bagwork',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 120,
        restSeconds: 60,
        intensity: 'technical',
        comboOrCues:
          'Use medium power.\nSLIP CUE:\n- Their jab = slip right.\n- Their cross = slip left.\n- Slip small, hands up, then counter immediately.\nSHOVEL-HOOK CUE:\n- Stay close, rear elbow tucked, throw diagonally upward at ~45°, do not drop hand before punching.',
        partnerAlternativeName: 'Partner Pads / Glove Slip-Counter Combos',
        partnerAlternativeCues:
          'Partner feeds light jabs/crosses so slips & rolls are reacted live (4 rounds × 2m).',
        rounds: [
          {
            id: 'br-fri-5-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 1: Jab → slip left to avoid cross → lead hook → cross',
          },
          {
            id: 'br-fri-5-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 2: Jab → cross → slip right to avoid their jab → cross → lead hook',
          },
          {
            id: 'br-fri-5-3',
            roundNumber: 3,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 3: Jab → cross → roll right to avoid their jab → rear hook',
          },
          {
            id: 'br-1793385685534-ow88',
            roundNumber: 4,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 4: Jab → cross → jab → rear shovel hook to head → jab',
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
          'CUE: Throw hard → hands back to guard → take one breath → repeat.',
        partnerAlternativeName: 'Partner Heavy Pad Power Rounds',
        partnerAlternativeCues:
          'Throw hard controlled power combinations onto heavy Thai pads; breathe and reset guard between reps.',
        rounds: [
          {
            id: 'br-fri-6-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo:
              'Round 1: Rear cross → lead hook to body → lead hook to head → rear cross.',
          },
          {
            id: 'br-fri-6-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo:
              'Round 2: Jab → rear shovel hook to body → lead hook to head.',
          },
          {
            id: 'br-1793386000191-3biz',
            roundNumber: 3,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo:
              'Round 3: Jab → cross → lead liver hook → rear cross to head.',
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
          'CUE: The 10 seconds are fast volume, not maximum power. Keep hands up. Make the last burst your fastest clean burst.',
        partnerAlternativeName: 'Partner Technical Pace & Pressure Rounds',
        partnerAlternativeCues:
          '20s controlled footwork & light jabs, 10s clean high-volume combos on mitts/gloves (repeat 4× per round).',
        rounds: [
          {
            id: 'br-fri-7-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 1: 20s light jab and move → 10s double jab → cross. Repeat 4 times.',
          },
          {
            id: 'br-fri-7-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo:
              'Round 2: 20s light jab and move → 10s jab → cross → jab → cross. Repeat 4 times.',
          },
        ],
      },
      {
        id: 'bdrill-fri-8',
        name: 'Battle-Rope Finisher',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'time',
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues:
          'WAVES CUE: Alternate your arms up and down, fast and steady.\nSLAMS CUE: Ropes up → slam down → knees soft → repeat. Do not lean back or use your lower back.',
        rounds: [
          {
            id: 'br-fri-8-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1: Alternating waves',
          },
          {
            id: 'br-fri-8-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2: Double slams.',
          },
        ],
      },
      {
        id: 'bdrill-fri-9',
        name: 'Decline-Bench Crunch',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 18,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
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
        name: 'Hanging leg raise',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 20,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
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
        name: 'Decline-Bench Russian Twist',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'weight_reps',
        defaultWeight: 10,
        defaultReps: 18,
        roundDurationSeconds: 60,
        restSeconds: 120,
        intensity: 'conditioning',
        rounds: [
          {
            id: 'br-fri-10-1',
            roundNumber: 1,
            weight: 5,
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
            weight: 5,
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
        id: 'bdrill-fri-12',
        name: 'Standing weighted blade side bend',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'weight_reps',
        defaultReps: 12,
        defaultWeight: 10,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        rounds: [
          {
            id: 'br-fri-12-1',
            roundNumber: 1,
            reps: 12,
            targetReps: 12,
            weight: 20,
            targetWeight: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
          },
          {
            id: 'br-fri-12-2',
            roundNumber: 2,
            reps: 12,
            targetReps: 12,
            weight: 20,
            targetWeight: 10,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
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
    flagKey = 'osama_seeded_low_intensity_osama_v1'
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

    const cloneTemplate = (): WorkoutSystem => JSON.parse(JSON.stringify(template));
    const existingIdx = systems.findIndex(
      (s) =>
        s.id === 'system-low-intensity-osama' ||
        s.name.trim().toLowerCase() === 'low intensity osama'
    );

    let updated: WorkoutSystem[];
    if (existingIdx >= 0) {
      // Replace ONLY the earlier draft's exercise lists (days); keep all other splits untouched
      updated = systems.map((s, idx) =>
        idx === existingIdx
          ? {
              ...s,
              name: template.name,
              days: cloneTemplate().days,
            }
          : s
      );
    } else {
      // Append alongside existing splits without changing which split is current or touching history
      updated = [...systems, { ...cloneTemplate(), isCurrent: false }];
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
        this.healWorkoutStorage(withLowIntensity.systems);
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
          this.healWorkoutStorage(withLowIntensity.systems);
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
      localStorage.setItem('osama_seeded_low_intensity_osama_v1', '1');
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

  async loadMealSystems(): Promise<MealSystem[]> {
    if (!this.isBrowser) return DEFAULT_MEAL_SYSTEMS;
    try {
      // 1. Primary IndexedDB
      const idbVal = await get<MealSystem[]>('osama_meal_systems');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) {
        const merged = await this.mergeCustomMealsVault(idbVal);
        this.healMealStorage(merged);
        return merged;
      }

      // 2. Primary LocalStorage
      const lsVal = localStorage.getItem('osama_meal_systems');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const merged = await this.mergeCustomMealsVault(parsed);
          this.healMealStorage(merged);
          return merged;
        }
      }

      // 3. Vault Backup in IndexedDB
      const vaultIdb = await get<MealSystem[]>('osama_vault_meal_systems');
      if (vaultIdb && Array.isArray(vaultIdb) && vaultIdb.length > 0) {
        const merged = await this.mergeCustomMealsVault(vaultIdb);
        this.healMealStorage(merged);
        return merged;
      }

      // 4. Vault Backup in LocalStorage
      const vaultLs = localStorage.getItem('osama_vault_meal_systems');
      if (vaultLs) {
        const parsed = JSON.parse(vaultLs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const merged = await this.mergeCustomMealsVault(parsed);
          this.healMealStorage(merged);
          return merged;
        }
      }
    } catch (e) {
      console.warn('Error reading meal systems', e);
    }
    // Fallback: merge with any custom meals stored in dedicated vault
    return await this.mergeCustomMealsVault(DEFAULT_MEAL_SYSTEMS);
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
          const isStandardDefault =
            m.id.startsWith('m-day-') || m.id.startsWith('m-night-');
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
        customMeals = idbVal.filter((cm) => !deletedSet.has(cm.id));
      } else {
        const lsVal = localStorage.getItem('osama_custom_meals_vault');
        if (lsVal) {
          const parsed = JSON.parse(lsVal);
          if (Array.isArray(parsed)) {
            customMeals = parsed.filter((cm) => !deletedSet.has(cm.id));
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

  async loadBoxingWorkouts(): Promise<BoxingWorkout[]> {
    if (!this.isBrowser) return DEFAULT_BOXING_WORKOUTS;
    try {
      const processRaw = (raw: BoxingWorkout[]) => {
        const reconciled = this.ensureTwoBoxingSessions(raw);
        const normalized = this.normalizeBoxingWorkouts(reconciled.workouts);
        this.healBoxingStorage(normalized);
        return normalized;
      };

      // 1. Primary IndexedDB
      const idbVal = await get<BoxingWorkout[]>('osama_boxing_workouts');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) {
        return processRaw(idbVal);
      }

      // 2. Primary LocalStorage
      const lsVal = localStorage.getItem('osama_boxing_workouts');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return processRaw(parsed);
        }
      }

      // 3. Vault Backup in IndexedDB
      const vaultIdb = await get<BoxingWorkout[]>('osama_vault_boxing_workouts');
      if (vaultIdb && Array.isArray(vaultIdb) && vaultIdb.length > 0) {
        return processRaw(vaultIdb);
      }

      // 4. Vault Backup in LocalStorage
      const vaultLs = localStorage.getItem('osama_vault_boxing_workouts');
      if (vaultLs) {
        const parsed = JSON.parse(vaultLs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return processRaw(parsed);
        }
      }
    } catch (e) {
      console.warn('Error reading boxing workouts', e);
    }
    try {
      localStorage.setItem('osama_reconciled_boxing_v2', '1');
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


  // Restore from imported JSON (non-destructive merge: keeps items missing from backup, updates matching items, appends new items)
  async importFullBackup(jsonText: string): Promise<boolean> {
    try {
      const data = JSON.parse(jsonText);
      if (data.settings && typeof data.settings === 'object') {
        const existingSettings = await this.loadSettings();
        await this.saveSettings({ ...existingSettings, ...data.settings });
      }
      if (Array.isArray(data.workoutSystems)) {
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
      if (Array.isArray(data.mealSystems)) {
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
      if (Array.isArray(data.walkingSessions)) {
        const existing = await this.loadWalkingSessions();
        await this.saveWalkingSessions(
          mergeByKey(existing, data.walkingSessions as WalkingSession[], (w) => w.id)
        );
      }
      if (Array.isArray(data.workoutLogs)) {
        const existing = await this.loadWorkoutLogs();
        await this.saveWorkoutLogs(
          mergeByKey(existing, data.workoutLogs as CompletedSessionLog[], (l) => l.id)
        );
      }
      if (Array.isArray(data.boxingWorkouts)) {
        const existing = await this.loadBoxingWorkouts();
        const merged = mergeByKey(existing, data.boxingWorkouts as BoxingWorkout[], (w) => w.id);
        const defaultTemplate =
          DEFAULT_BOXING_WORKOUTS.find((w) => w.id === 'boxing-solo-bag-footwork') ||
          DEFAULT_BOXING_WORKOUTS[0];
        const reconciled = reconcileBoxingWorkoutsCatalog(merged, {
          defaultWorkout: defaultTemplate,
          speedWorkout: createSpeedBoxingWorkoutTemplate(),
        });
        await this.saveBoxingWorkouts(this.normalizeBoxingWorkouts(reconciled.workouts));
      }
      if (Array.isArray(data.boxingLogs)) {
        const existing = await this.loadBoxingLogs();
        const mergedLogs = mergeByKey(
          existing,
          data.boxingLogs as CompletedBoxingLog[],
          (l) => l.id
        );
        const cleanedLogs = reconcileBoxingLogsCleanup(mergedLogs);
        await this.saveBoxingLogs(cleanedLogs.logs);
      }
      if (Array.isArray(data.nutritionLogs)) {
        const existing = await this.loadNutritionLogs();
        await this.saveNutritionLogs(
          mergeByKey(existing, data.nutritionLogs as CompletedNutritionLog[], (l) => l.date || l.id)
        );
      }
      if (Array.isArray(data.routineLogs)) {
        const existing = await this.loadRoutineLogs();
        await this.saveRoutineLogs(
          mergeByKey(existing, data.routineLogs as CompletedRoutineLog[], (l) => l.date || l.id)
        );
      }
      if (Array.isArray(data.dailyRoutines)) {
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

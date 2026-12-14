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

export const DEFAULT_DAILY_ROUTINES: DailyRoutineItem[] = [
  // MORNING ROUTINE
  {
    id: 'dr-m-stretch',
    routineType: 'morning',
    title: 'Full Body Dynamic Stretching',
    category: 'stretching',
    durationMinutes: 10,
    notes: 'Hamstrings, hip flexors, thoracic spine rotations, shoulder dislocates & mobility',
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
    notes: 'Planks (60s), Hanging Leg Raises (15 reps), and Bicycle Crunches (20 reps)',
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
    notes: '500 to 1,000 rope skips for cardio activation, calf elasticity & rhythm',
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
    notes: 'Cat-Cow, Child’s Pose, Pigeon pose, and seated hamstring stretch',
    completed: false,
    order: 1,
  },
  {
    id: 'dr-n-mobility',
    routineType: 'night',
    title: 'Deep Squat Hold & Hip Mobility',
    category: 'mobility',
    durationMinutes: 3,
    notes: 'Deep barefoot primal squat hold with chest tall to open hips, ankles & lower back',
    completed: false,
    order: 2,
  },
  {
    id: 'dr-n-core',
    routineType: 'night',
    title: 'Night Breathing & Light Core Decompression',
    category: 'abs',
    durationMinutes: 5,
    notes: 'Slow diaphragmatic belly breathing with light stomach vacuum holds before sleep',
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
    description: 'Friday Boxing: Jump Rope warm-up, Heavy-Bag Footwork, Cable Power Turns, Heavy-Bag Speed Bursts, Technique Combinations, Power Rounds, Fight-Pace Rounds, Battle-Rope Finisher, and Abs Circuit.',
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
        comboOrCues: 'Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
        notes: 'Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
        rounds: [
          {
            id: 'br-fri-1-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo: 'Round 1: Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
          },
          {
            id: 'br-fri-1-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo: 'Round 2: Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
          },
          {
            id: 'br-fri-1-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 30,
            completed: false,
            focusCombo: 'Round 3: Low jumps, relaxed shoulders, elbows close. Restart immediately after a trip.',
          },
        ],
      },
      {
        id: 'bdrill-fri-2',
        name: 'Heavy-Bag Footwork Warm-Up',
        category: 'bagwork',
        mode: 'solo',
        roundDurationSeconds: 120,
        restSeconds: 30,
        intensity: 'technical',
        comboOrCues: 'Round 1: Light jab and footwork | Round 2: Jab-cross while stepping in, then L-step out',
        notes: 'First round is light jab and footwork. Second round is jab-cross while stepping in, then L-step out. Keep hands at cheeks and chin down.',
        rounds: [
          {
            id: 'br-fri-2-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 30,
            completed: false,
            focusCombo: 'Round 1: Light jab and footwork. Keep hands at cheeks and chin down.',
          },
          {
            id: 'br-fri-2-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 30,
            completed: false,
            focusCombo: 'Round 2: Jab-cross while stepping in, then L-step out. Keep hands at cheeks and chin down.',
          },
        ],
      },
      {
        id: 'bdrill-fri-3',
        name: 'Cable Power Turns',
        category: 'conditioning',
        mode: 'solo',
        roundDurationSeconds: 30,
        restSeconds: 90,
        intensity: 'power',
        comboOrCues: 'Target: 5 controlled fast pulls each round | Turn hips and back foot first, then pull across like a hook',
        warning: 'Avoid twisting from the lower back — rotate hips and back foot first, pull across like a hook.',
        notes: 'Cable at chest height. Turn hips and back foot first, then pull across the body like a hook. Return slowly. Do not twist from the lower back.',
        rounds: [
          {
            id: 'br-fri-3-1',
            roundNumber: 1,
            durationSeconds: 30,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 1 (Target: 5 controlled fast pulls): Cable at chest height. Turn hips and back foot first, pull across body like a hook. Return slowly.',
          },
          {
            id: 'br-fri-3-2',
            roundNumber: 2,
            durationSeconds: 30,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 2 (Target: 5 controlled fast pulls): Cable at chest height. Turn hips and back foot first, pull across body like a hook. Return slowly.',
          },
          {
            id: 'br-fri-3-3',
            roundNumber: 3,
            durationSeconds: 30,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 3 (Target: 5 controlled fast pulls): Cable at chest height. Turn hips and back foot first, pull across body like a hook. Return slowly.',
          },
          {
            id: 'br-fri-3-4',
            roundNumber: 4,
            durationSeconds: 30,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 4 (Target: 5 controlled fast pulls): Cable at chest height. Turn hips and back foot first, pull across body like a hook. Return slowly.',
          },
        ],
      },
      {
        id: 'bdrill-fri-4',
        name: 'Heavy-Bag Speed Bursts',
        category: 'bagwork',
        mode: 'solo',
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues: 'Target: 4 bursts each round (~8s fast and light, then move and reset)',
        notes: 'Each burst is about 8 seconds fast and light, then move and reset. Do not push the bag or lock elbows.',
        rounds: [
          {
            id: 'br-fri-4-1',
            roundNumber: 1,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1 (Target: 4 bursts): ~8 seconds fast and light, then move and reset. Do not push the bag or lock elbows.',
          },
          {
            id: 'br-fri-4-2',
            roundNumber: 2,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2 (Target: 4 bursts): ~8 seconds fast and light, then move and reset. Do not push the bag or lock elbows.',
          },
          {
            id: 'br-fri-4-3',
            roundNumber: 3,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 3 (Target: 4 bursts): ~8 seconds fast and light, then move and reset. Do not push the bag or lock elbows.',
          },
        ],
      },
      {
        id: 'bdrill-fri-5',
        name: 'Heavy-Bag Technique Combinations',
        category: 'bagwork',
        mode: 'solo',
        roundDurationSeconds: 120,
        restSeconds: 60,
        intensity: 'technical',
        comboOrCues: 'R1: Jab → cross → L-step exit | R2: Jab → cross → lead hook → L-step exit | R3: Body jab → cross to head → L-step exit',
        notes: 'Medium power. Hit, exit, reset. The hand that is not punching stays at the chin.',
        rounds: [
          {
            id: 'br-fri-5-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1: Jab → cross → L-step exit. Medium power. Hit, exit, reset. Non-punching hand stays at chin.',
          },
          {
            id: 'br-fri-5-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2: Jab → cross → lead hook → L-step exit. Medium power. Hit, exit, reset. Non-punching hand stays at chin.',
          },
          {
            id: 'br-fri-5-3',
            roundNumber: 3,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 3: Body jab → cross to head → L-step exit. Medium power. Hit, exit, reset. Non-punching hand stays at chin.',
          },
        ],
      },
      {
        id: 'bdrill-fri-6',
        name: 'Heavy-Bag Power Rounds',
        category: 'bagwork',
        mode: 'solo',
        roundDurationSeconds: 120,
        restSeconds: 90,
        intensity: 'power',
        comboOrCues: 'R1: Cross → lead hook → cross → L-step exit | R2: Jab → cross → lead hook → L-step exit',
        notes: 'Hard but controlled punches. Power comes from legs, hips, and foot rotation—not arm swinging.',
        rounds: [
          {
            id: 'br-fri-6-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 1: Cross → lead hook → cross → L-step exit. Hard but controlled punches. Power from legs, hips, and foot rotation.',
          },
          {
            id: 'br-fri-6-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 90,
            completed: false,
            focusCombo: 'Round 2: Jab → cross → lead hook → L-step exit. Hard but controlled punches. Power from legs, hips, and foot rotation.',
          },
        ],
      },
      {
        id: 'bdrill-fri-7',
        name: 'Heavy-Bag Fight-Pace Rounds',
        category: 'bagwork',
        mode: 'solo',
        roundDurationSeconds: 120,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues: 'Target: 4 controlled 10-second bursts each round | Move with hands up, fast clean combinations',
        notes: 'Move around the bag with hands up. Use fast clean combinations in bursts, then reset and move. Speed and balance matter more than wild power.',
        rounds: [
          {
            id: 'br-fri-7-1',
            roundNumber: 1,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1 (Target: 4 controlled 10s bursts): Move around bag with hands up. Fast clean combinations in bursts, then reset and move.',
          },
          {
            id: 'br-fri-7-2',
            roundNumber: 2,
            durationSeconds: 120,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2 (Target: 4 controlled 10s bursts): Fast clean combinations, speed and balance over wild power. Reset and move.',
          },
        ],
      },
      {
        id: 'bdrill-fri-8',
        name: 'Battle-Rope Finisher',
        category: 'conditioning',
        mode: 'solo',
        roundDurationSeconds: 30,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: 'Round 1: Alternating waves | Round 2: Double slams (30s work / 60s rest)',
        notes: 'Knees soft, back flat, chest up. Waves and slams come from legs and hips as well as arms.',
        rounds: [
          {
            id: 'br-fri-8-1',
            roundNumber: 1,
            durationSeconds: 30,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 1: Alternating waves. Knees soft, back flat, chest up. Waves come from legs and hips as well as arms.',
          },
          {
            id: 'br-fri-8-2',
            roundNumber: 2,
            durationSeconds: 30,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Round 2: Double slams. Knees soft, back flat, chest up. Slams come from legs and hips as well as arms.',
          },
        ],
      },
      {
        id: 'bdrill-fri-9',
        name: 'Decline-Bench Crunch',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 15,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: '3 Sets · 15 Reps · Rest 60s between sets',
        notes: 'Feet secured. Curl ribs toward pelvis and lower slowly. Weight may be used when controlled.',
        rounds: [
          {
            id: 'br-fri-9-1',
            roundNumber: 1,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 1 (Target: 15 Reps): Feet secured. Curl ribs toward pelvis and lower slowly. Strict repetitions.',
          },
          {
            id: 'br-fri-9-2',
            roundNumber: 2,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 2 (Target: 15 Reps): Feet secured. Curl ribs toward pelvis, lower slowly. Weight optional when controlled.',
          },
          {
            id: 'br-fri-9-3',
            roundNumber: 3,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 3 (Target: 15 Reps): Full range curl, slow eccentric return. Strict repetitions, no momentum.',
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
        defaultReps: 20,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: '3 Sets · 10kg × 20 Reps · Rest 60s between sets',
        warning: 'Keep feet secured; rotate torso under control through the chest, not just arms or lower back.',
        notes: 'Feet secured. Rotate chest and torso under control, not just the arms. Weight may be used when controlled.',
        rounds: [
          {
            id: 'br-fri-10-1',
            roundNumber: 1,
            weight: 10,
            reps: 20,
            targetWeight: 10,
            targetReps: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 1 (Target: 10kg × 20 Reps): Feet secured. Rotate chest and torso under control, not just the arms.',
          },
          {
            id: 'br-fri-10-2',
            roundNumber: 2,
            weight: 10,
            reps: 20,
            targetWeight: 10,
            targetReps: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 2 (Target: 10kg × 20 Reps): Controlled torso rotation with 10kg plate across midline.',
          },
          {
            id: 'br-fri-10-3',
            roundNumber: 3,
            weight: 10,
            reps: 20,
            targetWeight: 10,
            targetReps: 20,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 3 (Target: 10kg × 20 Reps): Deep oblique contraction, controlled rotation left and right.',
          },
        ],
      },
      {
        id: 'bdrill-fri-11',
        name: 'Flat-Bench Double Crunch',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 15,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: '3 Sets · 15 Reps · Rest 60s between sets',
        notes: 'Bring knees toward chest while curling the upper body upward. Lower both parts slowly. This must stay flat, not decline.',
        rounds: [
          {
            id: 'br-fri-11-1',
            roundNumber: 1,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 1 (Target: 15 Reps): Bring knees toward chest while curling upper body upward. Flat bench only. Lower both parts slowly.',
          },
          {
            id: 'br-fri-11-2',
            roundNumber: 2,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 2 (Target: 15 Reps): Keep bench flat. Squeeze abs at the peak, then lower knees and shoulders under control.',
          },
          {
            id: 'br-fri-11-3',
            roundNumber: 3,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 3 (Target: 15 Reps): Strict repetitions, no momentum, complete abdominal focus.',
          },
        ],
      },
      {
        id: 'bdrill-fri-12',
        name: 'Floor Reverse Crunch / Knee Tuck',
        category: 'conditioning',
        mode: 'solo',
        trackingMode: 'reps',
        defaultReps: 15,
        roundDurationSeconds: 60,
        restSeconds: 60,
        intensity: 'conditioning',
        comboOrCues: '3 Sets · 15 Reps · Rest 60s between sets',
        notes: 'Bring knees toward chest, then gently curl the pelvis upward. Repetitions only; no hold and no swinging.',
        rounds: [
          {
            id: 'br-fri-12-1',
            roundNumber: 1,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 1 (Target: 15 Reps): Bring knees toward chest, gently curl pelvis upward. Repetitions only, no hold and no swinging.',
          },
          {
            id: 'br-fri-12-2',
            roundNumber: 2,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 2 (Target: 15 Reps): Gentle pelvic curl from lower abs. Smooth eccentric lower without touching heels down.',
          },
          {
            id: 'br-fri-12-3',
            roundNumber: 3,
            reps: 15,
            targetReps: 15,
            durationSeconds: 60,
            restSeconds: 60,
            completed: false,
            focusCombo: 'Set 3 (Target: 15 Reps): Strict repetitions only, controlled burn, no swinging.',
          },
        ],
      },
    ],
  },
  {
    id: 'boxing-partner-pads-drills',
    name: 'Partner Pads, Counter Drills & Technical Spar',
    description: 'Complete 2-person boxing session when training with a partner: mirror footwork, pad work combos, Dutch glove-to-glove drills, and controlled sparring.',
    mode: 'partner',
    defaultRoundSeconds: 180,
    defaultRestSeconds: 60,
    drills: [
      {
        id: 'bdrill-p1',
        name: 'Partner Distance Control & Mirror Footwork',
        category: 'footwork',
        mode: 'partner',
        roundDurationSeconds: 180,
        restSeconds: 60,
        intensity: 'technical',
        comboOrCues: 'Partner leads steps forward/back/lateral → Maintain exact 1-step fighting range without crossing feet.',
        partnerAlternativeName: 'Solo Cone / Line Agility Footwork',
        partnerAlternativeCues: 'In-and-out pendulum step + L-step pivots & angle cuts around center line.',
        rounds: [
          { id: 'br-p1-1', roundNumber: 1, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p1-2', roundNumber: 2, durationSeconds: 180, restSeconds: 60, completed: false },
        ],
      },
      {
        id: 'bdrill-p2',
        name: 'Pad / Mitt Work: Sharp Combos & Defense',
        category: 'padwork',
        mode: 'partner',
        roundDurationSeconds: 180,
        restSeconds: 60,
        intensity: 'fast',
        comboOrCues: '1-2-Slip-2-3-2 | Catch partner jab → return 2-3-2 | Pull-counter 2 on partner feint',
        partnerAlternativeName: 'Heavy Bag: Pull-Counter & Combo Flow',
        partnerAlternativeCues: 'Use bag swing to time pull-2-3-2 and slip-rip body combinations.',
        notes: 'Hit the center of the mitts with snap, not pushing.',
        rounds: [
          { id: 'br-p2-1', roundNumber: 1, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p2-2', roundNumber: 2, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p2-3', roundNumber: 3, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p2-4', roundNumber: 4, durationSeconds: 180, restSeconds: 60, completed: false },
        ],
      },
      {
        id: 'bdrill-p3',
        name: 'Glove-to-Glove Partner Counter Drills (Dutch Style)',
        category: 'partner-drill',
        mode: 'partner',
        roundDurationSeconds: 180,
        restSeconds: 60,
        intensity: 'technical',
        comboOrCues: 'A throws 1-2-3 to guard → B blocks & immediately fires 2-3-2 back → A rolls under & counters 3-2.',
        partnerAlternativeName: 'Double-End Bag / Reflex Defense Drill',
        partnerAlternativeCues: 'High guard tight blocks + 3-punch rapid combinations with head off-line.',
        notes: 'Keep tight high guard and eyes open when absorbing on the gloves.',
        rounds: [
          { id: 'br-p3-1', roundNumber: 1, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p3-2', roundNumber: 2, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p3-3', roundNumber: 3, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p3-4', roundNumber: 4, durationSeconds: 180, restSeconds: 60, completed: false },
        ],
      },
      {
        id: 'bdrill-p4',
        name: 'Technical / Controlled Sparring',
        category: 'sparring',
        mode: 'partner',
        roundDurationSeconds: 180,
        restSeconds: 60,
        intensity: 'technical',
        comboOrCues: 'R1: Lead hand (Jab/Lead Hook) only | R2-R3: Open technical sparring at 50% power, 100% speed & IQ',
        partnerAlternativeName: 'High-Pace Visualization Shadowboxing',
        partnerAlternativeCues: '3 rounds championship pace: feints, level changes, check hooks, and ring generalship.',
        rounds: [
          { id: 'br-p4-1', roundNumber: 1, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p4-2', roundNumber: 2, durationSeconds: 180, restSeconds: 60, completed: false },
          { id: 'br-p4-3', roundNumber: 3, durationSeconds: 180, restSeconds: 60, completed: false },
        ],
      },
    ],
  },
];

export const DEFAULT_BOXING_LOGS: CompletedBoxingLog[] = [
  {
    id: 'boxing-log-sample-1',
    workoutId: 'boxing-solo-bag-footwork',
    workoutName: 'Boxing — Power, Speed, Fitness, and Abs',
    mode: 'solo',
    completedAt: '2026-10-04T19:15:00.000Z',
    durationMinutes: 48,
    totalRoundsCompleted: 13,
    totalDrillsCompleted: 4,
    drills: [
      {
        drillId: 'bdrill-1',
        drillName: 'Boxer Skip & Rhythm Jump Rope',
        category: 'warmup',
        mode: 'solo',
        roundsCompleted: 3,
        totalRounds: 3,
        roundDurationSeconds: 180,
        comboOrCues: 'R1: Basic boxer step | R2: High knees + double-unders',
      },
      {
        drillId: 'bdrill-3',
        drillName: 'Heavy Bag: Outside-to-Inside Combinations',
        category: 'bagwork',
        mode: 'solo',
        roundsCompleted: 4,
        totalRounds: 4,
        roundDurationSeconds: 180,
        comboOrCues: '1-2-3(body)-3(head)-2',
      },
    ],
    userNotes: 'Trained solo today. Left hook to the body felt super crisp on the heavy bag.',
  },
];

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
    let migrated = false;
    const updated = systems.map((sys) => ({
      ...sys,
      days: sys.days.map((d) => ({
        ...d,
        exercises: d.exercises.map((ex) => {
          // If exercise has no cues and notes starts with 'Target:' or cues bullet '•', migrate to cues
          if (!ex.cues && ex.notes && (ex.notes.startsWith('Target:') || ex.notes.includes('•'))) {
            migrated = true;
            return {
              ...ex,
              cues: ex.notes,
              notes: undefined,
            };
          }
          return ex;
        }),
      })),
    }));
    return { systems: updated, migrated };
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
      const idbVal = await get<DailyRoutineItem[]>('osama_daily_routines');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) return idbVal;

      const lsVal = localStorage.getItem('osama_daily_routines');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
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

  async loadBoxingWorkouts(): Promise<BoxingWorkout[]> {
    if (!this.isBrowser) return DEFAULT_BOXING_WORKOUTS;
    try {
      // 1. Primary IndexedDB
      const idbVal = await get<BoxingWorkout[]>('osama_boxing_workouts');
      if (idbVal && Array.isArray(idbVal) && idbVal.length > 0) {
        const normalized = this.normalizeBoxingWorkouts(idbVal);
        this.healBoxingStorage(normalized);
        return normalized;
      }

      // 2. Primary LocalStorage
      const lsVal = localStorage.getItem('osama_boxing_workouts');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = this.normalizeBoxingWorkouts(parsed);
          this.healBoxingStorage(normalized);
          return normalized;
        }
      }

      // 3. Vault Backup in IndexedDB
      const vaultIdb = await get<BoxingWorkout[]>('osama_vault_boxing_workouts');
      if (vaultIdb && Array.isArray(vaultIdb) && vaultIdb.length > 0) {
        const normalized = this.normalizeBoxingWorkouts(vaultIdb);
        this.healBoxingStorage(normalized);
        return normalized;
      }

      // 4. Vault Backup in LocalStorage
      const vaultLs = localStorage.getItem('osama_vault_boxing_workouts');
      if (vaultLs) {
        const parsed = JSON.parse(vaultLs);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = this.normalizeBoxingWorkouts(parsed);
          this.healBoxingStorage(normalized);
          return normalized;
        }
      }
    } catch (e) {
      console.warn('Error reading boxing workouts', e);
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
      const idbVal = await get<CompletedBoxingLog[]>('osama_boxing_logs');
      if (idbVal && Array.isArray(idbVal)) return idbVal;

      const lsVal = localStorage.getItem('osama_boxing_logs');
      if (lsVal) {
        const parsed = JSON.parse(lsVal);
        if (Array.isArray(parsed)) return parsed;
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
        await this.saveBoxingWorkouts(
          mergeByKey(existing, data.boxingWorkouts as BoxingWorkout[], (w) => w.id)
        );
      }
      if (Array.isArray(data.boxingLogs)) {
        const existing = await this.loadBoxingLogs();
        await this.saveBoxingLogs(
          mergeByKey(existing, data.boxingLogs as CompletedBoxingLog[], (l) => l.id)
        );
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

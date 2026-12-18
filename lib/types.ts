export type WeightUnit = 'kg' | 'lbs';

export interface ExerciseSet {
  id: string;
  setNumber: number;
  weight: number;
  reps: number;
  completed: boolean;
  previousWeight?: number;
  previousReps?: number;
  rpe?: number;
  notes?: string;
}

export type ExerciseVariant = 'both' | 'session1' | 'session2';

export interface Exercise {
  id: string;
  name: string;
  category: 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core' | 'cardio' | 'other';
  targetSets: number;
  targetReps: number;
  defaultWeight: number;
  cues?: string; // Permanent technique & form execution cues (always saved across workouts)
  notes?: string; // Today's session performance notes (e.g. "Did exercise badly today", resets upon saving workout)
  warning?: string; // 1-week cycle caution warning (e.g. "Left shoulder click on set 2, keep elbows tucked")
  warningCreatedAt?: string; // ISO timestamp or date key when warning was created/edited
  warningCreatedDayId?: string; // e.g. "day-chest-back"
  warningCreatedVariant?: 'session1' | 'session2'; // e.g. "session1" (Sunday) or "session2" (Wednesday)
  warningSessionLogId?: string; // Session ID in which the warning was created/edited
  sets: ExerciseSet[];
  // Custom overload overrides if set (defaults to global settings)
  customRepCeiling?: number;
  customRepStep?: number;
  customWeightStep?: number;
  // Day variation ('both' = appears in all sessions, 'session1' = e.g. Sunday only, 'session2' = e.g. Wednesday only)
  variant?: ExerciseVariant;
  // Soft-disabled per day (hidden from active sessions while preserving all sets, weights, reps, cues, and variant)
  disabled?: boolean;
}

export interface WorkoutDay {
  id: string;
  title: string; // e.g. "Day 1: Chest & Back"
  description?: string;
  order: number;
  exercises: Exercise[];
  hasVariations?: boolean;
  session1Label?: string; // e.g. "Session 1 (Sunday)"
  session2Label?: string; // e.g. "Session 2 (Wednesday)"
  activeVariant?: 'session1' | 'session2';
}

export type WeeklyScheduleColor =
  | 'gold'
  | 'emerald'
  | 'amber'
  | 'sky'
  | 'red'
  | 'violet'
  | 'zinc';

export type WeekdayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface WeeklyScheduleSlot {
  dayKey: WeekdayKey;
  dayLabel: string;
  tag: string;
  color: WeeklyScheduleColor;
  linkedDayId?: string;
  linkedVariant?: 'session1' | 'session2';
}

export interface WorkoutSystem {
  id: string;
  name: string; // e.g. "Osama's Aesthetic Hypertrophy Split"
  description: string;
  isCurrent: boolean;
  createdAt: string;
  days: WorkoutDay[];
  weeklySchedule?: WeeklyScheduleSlot[];
  weeklySummary?: string;
}

export type SessionVibe = 'strong' | 'tired' | 'rushed' | 'deload';

export interface CompletedSessionLog {
  id: string;
  systemId: string;
  systemName: string;
  dayId: string;
  dayTitle: string;
  variant?: 'session1' | 'session2';
  variantLabel?: string;
  completedAt: string;
  startTime?: string; // e.g. "18:00" or "06:00 PM"
  endTime?: string;   // e.g. "19:15" or "07:15 PM"
  durationMinutes: number;
  totalVolume: number; // total kg or lbs lifted
  totalSetsCompleted: number;
  totalRepsCompleted: number;
  sessionVibe?: SessionVibe;
  exercises: {
    exerciseId: string;
    exerciseName: string;
    category: string;
    notes?: string; // Today's session feedback notes
    cues?: string; // Permanent technique cues
    warning?: string; // Active caution warning during this session
    sets: {
      setNumber: number;
      weight: number;
      reps: number;
      completed: boolean;
    }[];
  }[];
  userNotes?: string;
  overloadNotes?: string[];
}

export interface FoodItem {
  id: string;
  name: string;
  portion: string; // e.g. "150g" or "1 cup"
  protein: number; // in grams
  carbs: number;   // in grams
  fats: number;    // in grams
  calories: number;
  consumed: boolean;
  icon?: 'egg' | 'bowl' | 'chicken' | 'meat' | 'fish' | 'fruit' | 'shake' | 'bread' | 'salad';
}

export interface MealOption {
  id: string;
  title: string; // e.g. "Option 1: 4 Scrambled Eggs + 2 Slices Sourdough + 1/2 Avocado"
  foods: FoodItem[];
  isCustom?: boolean;
}

export interface Meal {
  id: string;
  name: string; // e.g. "Meal 1: Breakfast / Pre-Workout"
  scheduledTime: string; // e.g. "08:30 AM"
  order: number;
  foods: FoodItem[];
  options?: MealOption[];
  selectedOptionId?: string;
  consumed?: boolean;
  notes?: string;
  isCustom?: boolean;
}

export interface SupplementItem {
  id: string;
  name: string;
  taken: boolean;
}

export interface MealSystem {
  id: string;
  name: string; // e.g. "Morning Training Routine (4 Meals)"
  description: string;
  isCurrent: boolean;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFats: number;
  meals: Meal[];
  waterCount?: number;
  waterTarget?: number;
  wakeTime?: string;
  sleepTime?: string;
  morningWeight?: number;
  supplements?: SupplementItem[];
}

export interface WalkingSession {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // e.g. "07:30 AM"
  label: string; // e.g. "Morning Fasted Walk", "Post-Lunch Walk"
  durationMinutes: number;
  steps: number;
  distanceKm: number;
  notes?: string;
}

export type AppThemeId =
  | 'gold'
  | 'crimson'
  | 'emerald'
  | 'cobalt'
  | 'violet'
  | 'orange'
  | 'teal'
  | 'rose'
  | 'silver'
  | 'lime'
  | 'sapphire'
  | 'amber'
  | 'fuchsia'
  | 'cyan'
  | 'indigo'
  | 'magma'
  | 'coral'
  | 'mint'
  | 'canary'
  | 'sand'
  | 'olive'
  | 'slate'
  | 'ruby'
  | 'bronze'
  | 'jade'
  | 'lilac';

export interface AppSettings {
  userName: string;
  weightUnit: WeightUnit;
  themeId?: AppThemeId;
  // Smart Progressive Overload rule settings:
  overloadRepStep: number;     // e.g. +2 reps per click
  overloadRepCeiling: number;  // e.g. 12 reps, after which weight increases
  overloadRepFloor: number;    // e.g. 8 reps, reset to this when weight jumps
  overloadWeightStep: number;  // e.g. +2.5 kg or lbs
  // Rest timer settings:
  restTimerEnabled: boolean;   // master switch to enable/disable the rest timer completely
  defaultRestSeconds: number;  // fallback
  restBetweenSetsSeconds: number; // rest between sets (e.g. 90s)
  restBetweenExercisesSeconds: number; // rest between exercises (e.g. 150s)
  autoStartRestOnCheck: boolean; // starts rest timer when a set is checked
  restTimerStartMinimized?: boolean; // keeps auto-started rest timer compacted as floating pill
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  boxingAudioCuesEnabled?: boolean; // halfway round & final 15s sprint cues during boxing rounds
  // Daily targets:
  dailyStepGoal: number;
  dailyWaterGoalMl: number;
}

export type BoxingMode = 'solo' | 'partner';

export type BoxingTrackingMode =
  | 'time'          // Time only (Standard boxing rounds: e.g. 3m work / 1m rest)
  | 'reps'          // Reps only (e.g. 15 reps per set for abs or bodyweight)
  | 'weight_reps'   // Weight & Reps (e.g. 10kg × 20 reps)
  | 'weight_time'   // Weight & Time (e.g. 15kg for 45s hold)
  | 'weight';       // Weight only (e.g. 20kg resistance)

export type BoxingDrillCategory =
  | 'warmup'
  | 'shadowboxing'
  | 'bagwork'
  | 'padwork'
  | 'partner-drill'
  | 'sparring'
  | 'footwork'
  | 'conditioning';

export interface BoxingRound {
  id: string;
  roundNumber: number;
  durationSeconds: number; // e.g. 180 (3 mins) or 60s
  restSeconds: number;     // e.g. 60 (1 min)
  completed: boolean;
  focusCombo?: string;     // optional specific combo or focus for this round
  notes?: string;          // optional specific note for this round/set
  reps?: number;           // Actual reps logged (for reps / weight_reps mode)
  weight?: number;         // Actual weight logged (for weight_reps / weight_time / weight mode)
  targetReps?: number;     // Target reps goal
  targetWeight?: number;   // Target weight goal
}

export interface BoxingDrill {
  id: string;
  name: string;
  category: BoxingDrillCategory;
  mode: BoxingMode; // whether this drill requires a partner or is solo
  trackingMode?: BoxingTrackingMode; // 'time' | 'reps' | 'weight_reps' | 'weight_time' | 'weight' (default 'time')
  defaultReps?: number;              // default target reps when in reps mode
  defaultWeight?: number;            // default target weight when in weight mode
  roundDurationSeconds: number; // default 180s (3:00)
  restSeconds: number;          // default 60s (1:00)
  intensity: 'technical' | 'fast' | 'power' | 'conditioning';
  comboOrCues?: string; // e.g. "1-2-Slip-2-3-2 | Focus on head movement after last punch"
  warning?: string; // e.g. "Keep chin tucked, don't flare elbows on hooks, keep hands up after combo"
  warningCreatedAt?: string;
  warningCreatedWorkoutId?: string;
  warningSessionLogId?: string;
  partnerAlternativeName?: string; // Quick swap if partner joins/leaves
  partnerAlternativeCues?: string;
  notes?: string;
  rounds: BoxingRound[];
}

export interface BoxingWorkout {
  id: string;
  name: string;
  description: string;
  mode: BoxingMode; // 'solo' (No Partner) or 'partner' (With Partner)
  defaultRoundSeconds: number;
  defaultRestSeconds: number;
  drills: BoxingDrill[];
}

export interface CompletedBoxingLog {
  id: string;
  workoutId: string;
  workoutName: string;
  mode: BoxingMode;
  partnerName?: string;
  completedAt: string;
  startTime?: string; // e.g. "18:00" or "06:00 PM"
  endTime?: string;   // e.g. "19:00" or "07:00 PM"
  durationMinutes: number;
  totalRoundsCompleted: number;
  totalDrillsCompleted: number;
  drills: {
    drillId: string;
    drillName: string;
    category: BoxingDrillCategory;
    mode: BoxingMode;
    trackingMode?: BoxingTrackingMode;
    roundsCompleted: number;
    totalRounds: number;
    roundDurationSeconds: number;
    comboOrCues?: string;
    warning?: string;
    notes?: string; // Today's session feedback notes for this drill
    roundDetails?: {
      roundNumber: number;
      completed: boolean;
      focusCombo?: string;
      notes?: string;
    }[];
    repsSummary?: string;
  }[];
  userNotes?: string;
}

export interface CompletedNutritionLog {
  id: string;
  date: string; // YYYY-MM-DD
  completedAt: string; // ISO timestamp
  systemId: string;
  systemName: string;
  routineName?: string;
  wakeTime?: string;  // e.g. "07:30 AM" or "07:30"
  sleepTime?: string; // e.g. "11:30 PM" or "23:30" (bedtime from the night before)
  sleepDurationMinutes?: number; // e.g. 480 (8 hours)
  morningWeight?: number; // e.g. 80.5 kg (optional, empty if not weighed)
  mealsCompletedCount: number;
  totalMealsCount: number;
  totalCalories?: number;
  totalProtein?: number;
  totalCarbs?: number;
  totalFats?: number;
  meals: {
    mealId: string;
    mealName: string;
    scheduledTime: string;
    completed: boolean;
    notes?: string;
    selectedOptionTitle?: string;
    foods: {
      foodId: string;
      name: string;
      portion: string;
      consumed: boolean;
      calories?: number;
      protein?: number;
      carbs?: number;
      fats?: number;
    }[];
  }[];
  waterGlasses: number;
  waterTarget: number;
  supplements: {
    name: string;
    taken: boolean;
  }[];
  userNotes?: string;
}

export type DailyRoutineType = 'morning' | 'night';
export type DailyRoutineTrackingMode = 'time' | 'reps' | 'weight_reps' | 'weight';
export type RoutineTrackingMode = 'time_reps' | 'weight_reps' | DailyRoutineTrackingMode;

export interface DailyRoutineSet {
  id: string;
  setNumber: number;
  durationSeconds?: number;
  restSeconds?: number;
  completed: boolean;
  reps?: number;
  weight?: number;
  targetReps?: number;
  targetWeight?: number;
  notes?: string;
}

export interface DailyRoutineItem {
  id: string;
  routineType: DailyRoutineType;
  title: string;
  category: 'stretching' | 'abs' | 'rope' | 'mobility' | 'weight' | 'conditioning' | 'other';
  trackingMode?: DailyRoutineTrackingMode | RoutineTrackingMode;
  durationMinutes?: number;
  durationSeconds?: number;
  restSeconds?: number;
  weight?: number;
  targetReps?: number;
  targetSets?: number;
  cues?: string;
  notes?: string;
  warning?: string;
  sets?: DailyRoutineSet[];
  completed: boolean;
  isEssential?: boolean; // starred core movement for low-energy / 5-min days
  order: number;
}

export interface HandGripLog {
  date: string; // YYYY-MM-DD
  reps: number; // 0 to 2000
  target: number; // 1000
  completedAt?: string;
}

export interface CompletedRoutineLog {
  id: string;
  date: string; // YYYY-MM-DD
  completedAt: string; // ISO timestamp
  morningCompletedCount: number;
  morningTotalCount: number;
  nightCompletedCount: number;
  nightTotalCount: number;
  handGripReps: number;
  handGripTarget: number;
  totalSetsCompleted: number;
  totalRepsCompleted: number;
  items: {
    id: string;
    title: string;
    routineType: DailyRoutineType;
    category: DailyRoutineItem['category'];
    trackingMode: string;
    completed: boolean;
    targetSets?: number;
    targetReps?: number;
    weight?: number;
    durationMinutes?: number;
    durationSeconds?: number;
    cues?: string;
    warning?: string;
    notes?: string;
    sets?: {
      setNumber: number;
      completed: boolean;
      reps?: number;
      weight?: number;
      durationSeconds?: number;
    }[];
  }[];
  userNotes?: string;
}


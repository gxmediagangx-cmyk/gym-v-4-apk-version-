import {
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  Exercise,
  ExerciseVariant,
  SessionVibe,
  WalkingSession,
  WorkoutDay,
  WorkoutSystem,
} from './types';
import { getTodayDateKey, toLocalDateKey } from './export-ai';

export interface ActiveMomentumSummary {
  streakDays: number;
  activeDaysLast7: number;
  isTodayActive: boolean;
  last7Days: {
    dateKey: string;
    label: string;
    active: boolean;
    modalities: string[];
  }[];
}

export interface WeeklyActivitySummary {
  activeDaysCount: number;
  gymCount: number;
  boxingCount: number;
  walkCount: number;
  walkStepsTotal: number;
  routineCount: number;
  nutritionCount: number;
}

export interface RecommendedNextDay {
  day: WorkoutDay;
  recommendedVariant?: 'session1' | 'session2';
  lastLog?: CompletedSessionLog;
  daysSinceLast: number | null;
  reason: string;
}

export const SESSION_VIBE_OPTIONS: {
  id: SessionVibe;
  label: string;
  emoji: string;
  shortHint: string;
}[] = [
  { id: 'strong', label: 'Strong', emoji: '🔥', shortHint: 'High energy & solid reps' },
  { id: 'tired', label: 'Tired', emoji: '😮‍💨', shortHint: 'Got it done anyway' },
  { id: 'rushed', label: 'Rushed', emoji: '⚡', shortHint: 'Short on time' },
  { id: 'deload', label: 'Deload', emoji: '🛡️', shortHint: 'Lighter recovery focus' },
];

export function getSessionVibeDisplay(vibe?: SessionVibe): {
  label: string;
  emoji: string;
} | null {
  if (!vibe) return null;
  const found = SESSION_VIBE_OPTIONS.find((v) => v.id === vibe);
  return found ? { label: found.label, emoji: found.emoji } : null;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getShortWeekday(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
}

function diffDaysBetweenKeys(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
}

function collectActiveDayModalities(params: {
  workoutLogs: CompletedSessionLog[];
  boxingLogs?: CompletedBoxingLog[];
  nutritionLogs?: CompletedNutritionLog[];
  routineLogs?: CompletedRoutineLog[];
  walkingSessions?: WalkingSession[];
}): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();

  const add = (key: string, modality: string) => {
    if (!key) return;
    const set = map.get(key) || new Set<string>();
    set.add(modality);
    map.set(key, set);
  };

  params.workoutLogs.forEach((l) => add(toLocalDateKey(l.completedAt), 'Gym'));
  (params.boxingLogs || []).forEach((b) => add(toLocalDateKey(b.completedAt), 'Boxing'));
  (params.nutritionLogs || []).forEach((n) => add(n.date, 'Meals'));
  (params.routineLogs || []).forEach((r) => {
    const didSomething =
      r.morningCompletedCount > 0 || r.nightCompletedCount > 0 || (r.handGripReps || 0) > 0;
    if (didSomething) add(r.date, 'Routine');
  });
  (params.walkingSessions || []).forEach((w) => add(w.date, 'Walk'));

  return map;
}

/**
 * Computes non-punishing "Active Momentum Streak" across ALL fitness activities:
 * Gym workouts, boxing rounds, daily walks, saved nutrition days, and routines.
 * Uses the app's 5:00 AM rollover boundary cleanly.
 */
export function computeActiveMomentumStreak(params: {
  workoutLogs: CompletedSessionLog[];
  boxingLogs?: CompletedBoxingLog[];
  nutritionLogs?: CompletedNutritionLog[];
  routineLogs?: CompletedRoutineLog[];
  walkingSessions?: WalkingSession[];
  todayDateKey?: string;
}): ActiveMomentumSummary {
  const todayKey = params.todayDateKey || getTodayDateKey();
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const activeMap = collectActiveDayModalities(params);

  const isTodayActive = activeMap.has(todayKey);
  const isYesterdayActive = activeMap.has(yesterdayKey);

  // Streak counts consecutive days ending today (or yesterday if today hasn't started yet)
  let streakDays = 0;
  let cursor = isTodayActive ? todayKey : isYesterdayActive ? yesterdayKey : null;
  while (cursor && activeMap.has(cursor)) {
    streakDays += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  const last7Days: ActiveMomentumSummary['last7Days'] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const key = shiftDateKey(todayKey, offset);
    const modalities = Array.from(activeMap.get(key) || []);
    last7Days.push({
      dateKey: key,
      label: offset === 0 ? 'Today' : getShortWeekday(key),
      active: modalities.length > 0,
      modalities,
    });
  }

  return {
    streakDays,
    activeDaysLast7: last7Days.filter((d) => d.active).length,
    isTodayActive,
    last7Days,
  };
}

/**
 * Summarizes the past 7 fitness days across every category for the History dashboard.
 */
export function computeWeeklyActivitySummary(params: {
  workoutLogs: CompletedSessionLog[];
  boxingLogs?: CompletedBoxingLog[];
  nutritionLogs?: CompletedNutritionLog[];
  routineLogs?: CompletedRoutineLog[];
  walkingSessions?: WalkingSession[];
  todayDateKey?: string;
}): WeeklyActivitySummary {
  const todayKey = params.todayDateKey || getTodayDateKey();
  const cutoffKey = shiftDateKey(todayKey, -6);

  const inLast7 = (dateKey: string) => dateKey >= cutoffKey && dateKey <= todayKey;

  const gymCount = params.workoutLogs.filter((l) => inLast7(toLocalDateKey(l.completedAt))).length;
  const boxingCount = (params.boxingLogs || []).filter((b) =>
    inLast7(toLocalDateKey(b.completedAt))
  ).length;
  const recentWalks = (params.walkingSessions || []).filter((w) => inLast7(w.date));
  const walkStepsTotal = recentWalks.reduce((sum, w) => sum + (w.steps || 0), 0);
  const routineCount = (params.routineLogs || []).filter((r) => inLast7(r.date)).length;
  const nutritionCount = (params.nutritionLogs || []).filter((n) => inLast7(n.date)).length;

  const momentum = computeActiveMomentumStreak({ ...params, todayDateKey: todayKey });

  return {
    activeDaysCount: momentum.activeDaysLast7,
    gymCount,
    boxingCount,
    walkCount: recentWalks.length,
    walkStepsTotal,
    routineCount,
    nutritionCount,
  };
}

/**
 * Suggests which workout day (and variation) comes next based on saved workoutLogs,
 * without ever locking or restricting the user from picking any other day.
 */
export function getRecommendedNextDay(
  system: WorkoutSystem | null | undefined,
  workoutLogs: CompletedSessionLog[],
  todayDateKey?: string
): RecommendedNextDay | null {
  if (!system || !system.days || system.days.length === 0) return null;

  const todayKey = todayDateKey || getTodayDateKey();
  const sortedLogs = [...workoutLogs].sort((a, b) =>
    b.completedAt.localeCompare(a.completedAt)
  );

  // Find most recent log belonging to this split's days
  const dayIds = new Set(system.days.map((d) => d.id));
  const latestSystemLog = sortedLogs.find(
    (l) => l.systemId === system.id || dayIds.has(l.dayId)
  );

  if (!latestSystemLog) {
    const firstDay = system.days[0];
    return {
      day: firstDay,
      recommendedVariant: firstDay.hasVariations
        ? firstDay.activeVariant || 'session1'
        : undefined,
      daysSinceLast: null,
      reason: 'Start with Day 1 of your split',
    };
  }

  const lastIndex = system.days.findIndex((d) => d.id === latestSystemLog.dayId);
  const nextIndex = lastIndex >= 0 ? (lastIndex + 1) % system.days.length : 0;
  const nextDay = system.days[nextIndex];

  // For the recommended next day, look up the last time THAT specific day was trained to alternate S1/S2
  const lastLogForNextDay = sortedLogs.find((l) => l.dayId === nextDay.id);
  let recommendedVariant: 'session1' | 'session2' | undefined;
  if (nextDay.hasVariations) {
    if (lastLogForNextDay?.variant === 'session1') {
      recommendedVariant = 'session2';
    } else if (lastLogForNextDay?.variant === 'session2') {
      recommendedVariant = 'session1';
    } else {
      recommendedVariant = nextDay.activeVariant || 'session1';
    }
  }

  const daysSinceLast = diffDaysBetweenKeys(toLocalDateKey(latestSystemLog.completedAt), todayKey);
  const cleanLastTitle = latestSystemLog.dayTitle.replace(/^Day\s*\d+:\s*/i, '').split('•')[0].trim();

  const reason =
    daysSinceLast === 0
      ? `Logged ${cleanLastTitle} today — next in rotation`
      : daysSinceLast === 1
      ? `Yesterday was ${cleanLastTitle}`
      : `Last trained ${cleanLastTitle} (${daysSinceLast}d ago)`;

  return {
    day: nextDay,
    recommendedVariant,
    lastLog: latestSystemLog,
    daysSinceLast: Math.max(0, daysSinceLast),
    reason,
  };
}

/**
 * Checks whether a gentle JSON backup reminder should surface in History / Settings.
 */
export function shouldSuggestBackup(
  lastBackupIso: string | null | undefined,
  totalLogsCount: number,
  nowMs: number = Date.now()
): boolean {
  if (totalLogsCount < 5) return false;
  if (!lastBackupIso) return true;
  const lastMs = Date.parse(lastBackupIso);
  if (Number.isNaN(lastMs)) return true;
  const daysElapsed = (nowMs - lastMs) / (1000 * 60 * 60 * 24);
  return daysElapsed >= 21;
}

/**
 * Returns only enabled (non-disabled) exercises for a specific workout day,
 * optionally filtered by session variation ('session1' | 'session2').
 */
export function getActiveExercisesForDay(
  day: Pick<WorkoutDay, 'exercises' | 'hasVariations' | 'activeVariant'>,
  variant?: 'session1' | 'session2'
): Exercise[] {
  const activeOnly = day.exercises.filter((ex) => !ex.disabled);
  if (!day.hasVariations) return activeOnly;
  const targetVariant = variant || day.activeVariant || 'session1';
  return activeOnly.filter(
    (ex) => !ex.variant || ex.variant === 'both' || ex.variant === targetVariant
  );
}

/**
 * Returns all enabled (non-disabled) exercises on a day regardless of variation.
 */
export function getAllEnabledExercisesForDay(
  day: Pick<WorkoutDay, 'exercises'>
): Exercise[] {
  return day.exercises.filter((ex) => !ex.disabled);
}

/**
 * Returns ONLY the disabled exercises belonging strictly to the given workout day.
 * Never mixes exercises from other days.
 */
export function getDisabledExercisesForDay(
  day: Pick<WorkoutDay, 'exercises'>
): Exercise[] {
  return day.exercises.filter((ex) => Boolean(ex.disabled));
}

/**
 * Soft-disables an exercise while preserving 100% of its weights, reps, sets,
 * cues, overload rules, and previous day-variation assignment.
 */
export function setExerciseDisabledState(
  exercise: Exercise,
  disabled: boolean,
  nextVariant?: ExerciseVariant
): Exercise {
  return {
    ...exercise,
    disabled,
    variant: nextVariant !== undefined ? nextVariant : exercise.variant,
  };
}

/**
 * Summarizes the exact set weights and reps saved on a disabled exercise
 * so the user immediately sees where they left off before re-enabling.
 */
export function formatExerciseSavedSnapshot(
  exercise: Pick<Exercise, 'sets' | 'targetSets' | 'targetReps' | 'defaultWeight'>,
  unit: string
): string {
  if (!exercise.sets || exercise.sets.length === 0) {
    return `${exercise.targetSets} sets × ${exercise.targetReps} reps @ ${exercise.defaultWeight}${unit}`;
  }
  const uniqueEntries = new Set(
    exercise.sets.map((s) => `${s.weight}${unit}×${s.reps}`)
  );
  if (uniqueEntries.size === 1) {
    const first = exercise.sets[0];
    return `${exercise.sets.length} sets × ${first.reps} reps @ ${first.weight}${unit}`;
  }
  return exercise.sets
    .map((s, idx) => `S${s.setNumber || idx + 1}: ${s.weight}${unit}×${s.reps}`)
    .join(' · ');
}

const WEEKDAY_ABBR: Record<string, string> = {
  sunday: 'Sun',
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
};

/**
 * Produces a concise, unambiguous short label for a 2x split variation
 * (e.g. "Chest & Back A (Sunday)" -> "Sun", "Arms & Shoulders B (Thursday or Rest)" -> "Thu",
 * "Heavy Day" vs "Light Day" -> "Heavy" / "Light", fallback "S1" / "S2").
 */
export function getShortVariationLabel(
  label: string | undefined,
  slot: 'session1' | 'session2',
  otherLabel?: string
): string {
  const fallback = slot === 'session1' ? 'S1' : 'S2';
  if (!label || !label.trim()) return fallback;

  const lower = label.toLowerCase();
  for (const [dayName, abbr] of Object.entries(WEEKDAY_ABBR)) {
    if (lower.includes(dayName)) {
      return abbr;
    }
  }

  const firstWord = label.trim().split(/\s+/)[0];
  const otherFirstWord = otherLabel?.trim().split(/\s+/)[0];
  if (
    firstWord &&
    firstWord.length <= 9 &&
    firstWord.toLowerCase() !== 'session' &&
    firstWord.toLowerCase() !== (otherFirstWord || '').toLowerCase()
  ) {
    return firstWord;
  }

  // Differentiate matching titles like "Chest & Back A" vs "Chest & Back B"
  if (/\bA\b/.test(label) && (!otherLabel || !/\bA\b/.test(otherLabel))) return 'Day A';
  if (/\bB\b/.test(label) && (!otherLabel || !/\bB\b/.test(otherLabel))) return 'Day B';

  return fallback;
}

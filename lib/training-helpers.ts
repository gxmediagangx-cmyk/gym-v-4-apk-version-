import type {
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  Exercise,
  ExerciseVariant,
  SessionVibe,
  WalkingSession,
  WeeklyScheduleColor,
  WeeklyScheduleSlot,
  WeekdayKey,
  WorkoutDay,
  WorkoutSystem,
} from './types.ts';
import { getTodayDateKey, toLocalDateKey } from './export-ai.ts';

export const EXERCISE_STREAK_RESET_DAYS = 7;

export interface ActiveMomentumSummary {
  streakDays: number;
  activeDaysLast7: number;
  isTodayActive: boolean;
  exerciseResetTriggered: boolean;
  daysSinceLastExercise: number | null;
  last7Days: {
    dateKey: string;
    label: string;
    active: boolean;
    modalities: string[];
  }[];
}

export interface ExerciseStreakRun {
  startDateKey: string;
  endDateKey: string;
  spanDays: number;
  weeksCount: number;
  sessionsCount: number;
  gymCount: number;
  boxingCount: number;
  activeDayKeys: string[];
  isCurrent: boolean;
  endedByInactivity: boolean;
}

export interface WeeklyStreakPoint {
  weekIndex: number;
  label: string;
  rangeLabel: string;
  startDateKey: string;
  endDateKey: string;
  gymCount: number;
  boxingCount: number;
  totalSessions: number;
  activeExerciseDays: number;
  totalMinutes: number;
  totalVolume: number;
  hasExercise: boolean;
  /** True when zero exercise sessions occurred across this full 7-day window */
  isResetWeek: boolean;
}

export interface DailyHeatmapCell {
  dateKey: string;
  weekdayShort: string;
  gymCount: number;
  boxingCount: number;
  exerciseCount: number;
  walkCount: number;
  routineCompleted: boolean;
  nutritionLogged: boolean;
  totalMinutes: number;
  totalVolume: number;
  isToday: boolean;
}

export interface ExerciseStreakAnalytics {
  todayDateKey: string;
  isStreakActive: boolean;
  wasResetByInactivity: boolean;
  lastExerciseDateKey: string | null;
  daysSinceLastExercise: number | null;
  daysUntilReset: number | null;
  currentRunDays: number;
  currentStreakWeeks: number;
  currentStreakSessions: number;
  currentStreakGymCount: number;
  currentStreakBoxingCount: number;
  bestRunDays: number;
  bestStreakWeeks: number;
  bestStreakSessions: number;
  totalExerciseSessions: number;
  totalExerciseDays: number;
  weeklySeries: WeeklyStreakPoint[];
  heatmapDays: DailyHeatmapCell[];
  runs: ExerciseStreakRun[];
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
 * Computes full Exercise Streak analytics (Gym + Boxing) with a strict 7-day
 * inactivity reset rule:
 * - Rest days inside an active training week do NOT break your streak.
 * - If more than 7 calendar days pass without ANY exercise log (meaning 7 full
 *   days elapsed with zero Gym or Boxing sessions logged), the active streak resets to 0.
 */
export function computeExerciseStreakAnalytics(params: {
  workoutLogs: CompletedSessionLog[];
  boxingLogs?: CompletedBoxingLog[];
  nutritionLogs?: CompletedNutritionLog[];
  routineLogs?: CompletedRoutineLog[];
  walkingSessions?: WalkingSession[];
  todayDateKey?: string;
  weeksToShow?: number;
}): ExerciseStreakAnalytics {
  const todayKey = params.todayDateKey || getTodayDateKey();
  const weeksToShow = Math.max(4, params.weeksToShow ?? 12);

  interface DayExerciseBucket {
    gymCount: number;
    boxingCount: number;
    totalMinutes: number;
    totalVolume: number;
  }

  const exerciseByDay = new Map<string, DayExerciseBucket>();
  const ensureDay = (key: string): DayExerciseBucket => {
    const existing = exerciseByDay.get(key);
    if (existing) return existing;
    const fresh: DayExerciseBucket = {
      gymCount: 0,
      boxingCount: 0,
      totalMinutes: 0,
      totalVolume: 0,
    };
    exerciseByDay.set(key, fresh);
    return fresh;
  };

  for (const log of params.workoutLogs) {
    const key = toLocalDateKey(log.completedAt);
    if (!key) continue;
    const bucket = ensureDay(key);
    bucket.gymCount += 1;
    bucket.totalMinutes += log.durationMinutes || 0;
    bucket.totalVolume += log.totalVolume || 0;
  }

  for (const blog of params.boxingLogs || []) {
    const key = toLocalDateKey(blog.completedAt);
    if (!key) continue;
    const bucket = ensureDay(key);
    bucket.boxingCount += 1;
    bucket.totalMinutes += blog.durationMinutes || 0;
  }

  const sortedExerciseDays = Array.from(exerciseByDay.keys()).sort((a, b) => a.localeCompare(b));
  const lastExerciseDateKey =
    sortedExerciseDays.length > 0 ? sortedExerciseDays[sortedExerciseDays.length - 1] : null;
  const daysSinceLastExercise = lastExerciseDateKey
    ? Math.max(0, diffDaysBetweenKeys(lastExerciseDateKey, todayKey))
    : null;

  // More than 7 days since last exercise log = a full 7-day week passed with zero exercise logs -> reset
  const isWithinGraceWindow =
    daysSinceLastExercise !== null && daysSinceLastExercise <= EXERCISE_STREAK_RESET_DAYS;
  const wasResetByInactivity =
    daysSinceLastExercise !== null && daysSinceLastExercise > EXERCISE_STREAK_RESET_DAYS;

  // Group exercise days into contiguous streak runs (reset whenever gap > 7 days)
  const rawRuns: ExerciseStreakRun[] = [];
  let currentGroup: string[] = [];

  const finalizeGroup = (group: string[], isLatestGroup: boolean) => {
    if (group.length === 0) return;
    const startDateKey = group[0];
    const endDateKey = group[group.length - 1];
    const spanDays = Math.max(1, diffDaysBetweenKeys(startDateKey, endDateKey) + 1);
    const weeksCount = Math.max(1, Math.ceil(spanDays / EXERCISE_STREAK_RESET_DAYS));

    let gymCount = 0;
    let boxingCount = 0;
    for (const dayKey of group) {
      const b = exerciseByDay.get(dayKey);
      if (b) {
        gymCount += b.gymCount;
        boxingCount += b.boxingCount;
      }
    }

    const isCurrent = isLatestGroup && isWithinGraceWindow;
    rawRuns.push({
      startDateKey,
      endDateKey,
      spanDays,
      weeksCount,
      sessionsCount: gymCount + boxingCount,
      gymCount,
      boxingCount,
      activeDayKeys: group,
      isCurrent,
      endedByInactivity: !isCurrent,
    });
  };

  for (let i = 0; i < sortedExerciseDays.length; i += 1) {
    const dayKey = sortedExerciseDays[i];
    if (currentGroup.length === 0) {
      currentGroup = [dayKey];
    } else {
      const prevKey = currentGroup[currentGroup.length - 1];
      const gap = diffDaysBetweenKeys(prevKey, dayKey);
      if (gap <= EXERCISE_STREAK_RESET_DAYS) {
        currentGroup.push(dayKey);
      } else {
        finalizeGroup(currentGroup, false);
        currentGroup = [dayKey];
      }
    }
  }
  finalizeGroup(currentGroup, true);

  const activeRun = rawRuns.find((r) => r.isCurrent) || null;
  const bestRunDays = rawRuns.reduce((max, r) => Math.max(max, r.spanDays), 0);
  const bestStreakWeeks = rawRuns.reduce((max, r) => Math.max(max, r.weeksCount), 0);
  const bestStreakSessions = rawRuns.reduce((max, r) => Math.max(max, r.sessionsCount), 0);

  // Build trailing rolling 7-day buckets ending todayKey for the weekly bar/trend graph
  const formatShortRangeDate = (dateKey: string) => {
    const [y, m, d] = dateKey.split('-').map(Number);
    if (!y || !m || !d) return dateKey;
    return `${m}/${d}`;
  };

  const weeklySeries: WeeklyStreakPoint[] = [];
  for (let w = weeksToShow - 1; w >= 0; w -= 1) {
    const endOffset = -(w * 7);
    const startOffset = endOffset - 6;
    const startDateKey = shiftDateKey(todayKey, startOffset);
    const endDateKey = shiftDateKey(todayKey, endOffset);

    let gymCount = 0;
    let boxingCount = 0;
    let activeExerciseDays = 0;
    let totalMinutes = 0;
    let totalVolume = 0;

    for (let dOffset = startOffset; dOffset <= endOffset; dOffset += 1) {
      const dk = shiftDateKey(todayKey, dOffset);
      const b = exerciseByDay.get(dk);
      if (b) {
        gymCount += b.gymCount;
        boxingCount += b.boxingCount;
        activeExerciseDays += 1;
        totalMinutes += b.totalMinutes;
        totalVolume += b.totalVolume;
      }
    }

    const totalSessions = gymCount + boxingCount;
    weeklySeries.push({
      weekIndex: weeksToShow - 1 - w,
      label: w === 0 ? 'This Wk' : `${w}w ago`,
      rangeLabel: `${formatShortRangeDate(startDateKey)}–${formatShortRangeDate(endDateKey)}`,
      startDateKey,
      endDateKey,
      gymCount,
      boxingCount,
      totalSessions,
      activeExerciseDays,
      totalMinutes,
      totalVolume,
      hasExercise: totalSessions > 0,
      isResetWeek: totalSessions === 0,
    });
  }

  // Build 84-day (12 weeks × 7 days) daily heatmap aligned ending at todayKey
  const walkDays = new Set<string>();
  (params.walkingSessions || []).forEach((w) => {
    if (w.date) walkDays.add(w.date);
  });
  const routineDays = new Set<string>();
  (params.routineLogs || []).forEach((r) => {
    if (
      r.morningCompletedCount > 0 ||
      r.nightCompletedCount > 0 ||
      (r.handGripReps || 0) > 0
    ) {
      routineDays.add(r.date);
    }
  });
  const nutritionDays = new Set<string>();
  (params.nutritionLogs || []).forEach((n) => {
    if (n.date) nutritionDays.add(n.date);
  });

  const totalHeatmapDays = weeksToShow * 7;
  const heatmapDays: DailyHeatmapCell[] = [];
  for (let offset = -(totalHeatmapDays - 1); offset <= 0; offset += 1) {
    const dk = shiftDateKey(todayKey, offset);
    const b = exerciseByDay.get(dk);
    const gymCount = b?.gymCount || 0;
    const boxingCount = b?.boxingCount || 0;
    heatmapDays.push({
      dateKey: dk,
      weekdayShort: getShortWeekday(dk),
      gymCount,
      boxingCount,
      exerciseCount: gymCount + boxingCount,
      walkCount: walkDays.has(dk) ? 1 : 0,
      routineCompleted: routineDays.has(dk),
      nutritionLogged: nutritionDays.has(dk),
      totalMinutes: b?.totalMinutes || 0,
      totalVolume: b?.totalVolume || 0,
      isToday: dk === todayKey,
    });
  }

  const totalExerciseSessions =
    params.workoutLogs.length + (params.boxingLogs || []).length;

  return {
    todayDateKey: todayKey,
    isStreakActive: Boolean(activeRun),
    wasResetByInactivity,
    lastExerciseDateKey,
    daysSinceLastExercise,
    daysUntilReset:
      isWithinGraceWindow && daysSinceLastExercise !== null
        ? Math.max(0, EXERCISE_STREAK_RESET_DAYS - daysSinceLastExercise)
        : null,
    currentRunDays: activeRun ? activeRun.spanDays : 0,
    currentStreakWeeks: activeRun ? activeRun.weeksCount : 0,
    currentStreakSessions: activeRun ? activeRun.sessionsCount : 0,
    currentStreakGymCount: activeRun ? activeRun.gymCount : 0,
    currentStreakBoxingCount: activeRun ? activeRun.boxingCount : 0,
    bestRunDays,
    bestStreakWeeks,
    bestStreakSessions,
    totalExerciseSessions,
    totalExerciseDays: sortedExerciseDays.length,
    weeklySeries,
    heatmapDays,
    runs: [...rawRuns].reverse(),
  };
}

/**
 * Computes "Active Momentum Streak" across ALL fitness activities:
 * Gym workouts, boxing rounds, daily walks, saved nutrition days, and routines.
 * Automatically resets to 0 if a full week (7+ days) has passed without any
 * Gym or Boxing exercise log.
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

  const exerciseAnalytics = computeExerciseStreakAnalytics({
    workoutLogs: params.workoutLogs,
    boxingLogs: params.boxingLogs,
    todayDateKey: todayKey,
  });

  const isTodayActive = activeMap.has(todayKey);
  const isYesterdayActive = activeMap.has(yesterdayKey);

  // Streak counts consecutive days ending today (or yesterday if today hasn't started yet)
  let streakDays = 0;
  let cursor = isTodayActive ? todayKey : isYesterdayActive ? yesterdayKey : null;
  while (cursor && activeMap.has(cursor)) {
    streakDays += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  // If 7+ days have passed with no exercise log at all, reset streak counters
  if (exerciseAnalytics.wasResetByInactivity) {
    streakDays = 0;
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
    exerciseResetTriggered: exerciseAnalytics.wasResetByInactivity,
    daysSinceLastExercise: exerciseAnalytics.daysSinceLastExercise,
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

export const WEEKDAY_SLOTS_META: { dayKey: WeekdayKey; dayLabel: string; fullName: string }[] = [
  { dayKey: 'sun', dayLabel: 'Sun', fullName: 'Sunday' },
  { dayKey: 'mon', dayLabel: 'Mon', fullName: 'Monday' },
  { dayKey: 'tue', dayLabel: 'Tue', fullName: 'Tuesday' },
  { dayKey: 'wed', dayLabel: 'Wed', fullName: 'Wednesday' },
  { dayKey: 'thu', dayLabel: 'Thu', fullName: 'Thursday' },
  { dayKey: 'fri', dayLabel: 'Fri', fullName: 'Friday' },
  { dayKey: 'sat', dayLabel: 'Sat', fullName: 'Saturday' },
];

export const WEEKLY_SCHEDULE_COLOR_OPTIONS: {
  id: WeeklyScheduleColor;
  label: string;
  tileClass: string;
  swatchClass: string;
}[] = [
  {
    id: 'gold',
    label: 'Gold',
    tileClass: 'border-[#d4b26f]/45 bg-[#d4b26f]/12 text-[#eed891]',
    swatchClass: 'bg-[#d4b26f]',
  },
  {
    id: 'emerald',
    label: 'Green',
    tileClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
    swatchClass: 'bg-emerald-400',
  },
  {
    id: 'amber',
    label: 'Amber',
    tileClass: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
    swatchClass: 'bg-amber-400',
  },
  {
    id: 'sky',
    label: 'Blue',
    tileClass: 'border-sky-500/35 bg-sky-500/12 text-sky-300',
    swatchClass: 'bg-sky-400',
  },
  {
    id: 'red',
    label: 'Boxing',
    tileClass: 'border-red-500/35 bg-red-500/12 text-red-300',
    swatchClass: 'bg-red-400',
  },
  {
    id: 'violet',
    label: 'Violet',
    tileClass: 'border-violet-500/35 bg-violet-500/12 text-violet-300',
    swatchClass: 'bg-violet-400',
  },
  {
    id: 'zinc',
    label: 'Rest',
    tileClass: 'border-zinc-700/80 bg-zinc-900/70 text-zinc-400',
    swatchClass: 'bg-zinc-500',
  },
];

const VALID_SCHEDULE_COLORS = new Set<WeeklyScheduleColor>([
  'gold',
  'emerald',
  'amber',
  'sky',
  'red',
  'violet',
  'zinc',
]);

export function getWeeklyScheduleTileClasses(color: WeeklyScheduleColor): string {
  return (
    WEEKLY_SCHEDULE_COLOR_OPTIONS.find((c) => c.id === color)?.tileClass ||
    'border-zinc-700/80 bg-zinc-900/70 text-zinc-400'
  );
}

function makeShortScheduleTag(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/^Day\s*\d+:\s*/i, '')
    .replace(/\(.*?\)/g, '')
    .trim();
  const lower = cleaned.toLowerCase();
  if (lower.includes('chest') && lower.includes('back')) return 'Chest/Back';
  if (lower.includes('arms') && lower.includes('shoulder')) return 'Arms/Shld';
  if (lower.includes('legs')) return 'Legs';
  if (lower.includes('push')) return 'Push';
  if (lower.includes('pull')) return 'Pull';
  if (lower.length <= 10) return cleaned;
  return `${cleaned.slice(0, 9).trim()}…`;
}

export function getDefaultWeeklyScheduleForSystem(system: WorkoutSystem): WeeklyScheduleSlot[] {
  if (system.id === 'system-aesthetic-4day') {
    return [
      {
        dayKey: 'sun',
        dayLabel: 'Sun',
        tag: 'Chest A',
        color: 'gold',
        linkedDayId: 'day-chest-back',
        linkedVariant: 'session1',
      },
      {
        dayKey: 'mon',
        dayLabel: 'Mon',
        tag: 'Arms A',
        color: 'emerald',
        linkedDayId: 'day-shoulders-arms',
        linkedVariant: 'session1',
      },
      {
        dayKey: 'tue',
        dayLabel: 'Tue',
        tag: 'Legs',
        color: 'amber',
        linkedDayId: 'day-legs-abs',
      },
      {
        dayKey: 'wed',
        dayLabel: 'Wed',
        tag: 'Chest B',
        color: 'sky',
        linkedDayId: 'day-chest-back',
        linkedVariant: 'session2',
      },
      {
        dayKey: 'thu',
        dayLabel: 'Thu',
        tag: 'Arms B*',
        color: 'emerald',
        linkedDayId: 'day-shoulders-arms',
        linkedVariant: 'session2',
      },
      {
        dayKey: 'fri',
        dayLabel: 'Fri',
        tag: 'Boxing',
        color: 'red',
      },
      {
        dayKey: 'sat',
        dayLabel: 'Sat',
        tag: 'Rest',
        color: 'zinc',
      },
    ];
  }

  const slots: WeeklyScheduleSlot[] = WEEKDAY_SLOTS_META.map((meta) => ({
    dayKey: meta.dayKey,
    dayLabel: meta.dayLabel,
    tag: 'Rest',
    color: 'zinc',
  }));

  const palette: WeeklyScheduleColor[] = ['gold', 'emerald', 'amber', 'sky', 'violet'];
  const assignments: Omit<WeeklyScheduleSlot, 'dayKey' | 'dayLabel'>[] = [];
  system.days.forEach((d, idx) => {
    const baseTag = makeShortScheduleTag(d.title);
    const color = palette[idx % palette.length];
    if (d.hasVariations) {
      assignments.push({
        tag: `${baseTag.slice(0, 6).trim()} A`,
        color,
        linkedDayId: d.id,
        linkedVariant: 'session1',
      });
    } else {
      assignments.push({
        tag: baseTag,
        color,
        linkedDayId: d.id,
      });
    }
  });
  system.days.forEach((d, idx) => {
    if (d.hasVariations) {
      const baseTag = makeShortScheduleTag(d.title);
      assignments.push({
        tag: `${baseTag.slice(0, 6).trim()} B`,
        color: palette[(idx + 2) % palette.length],
        linkedDayId: d.id,
        linkedVariant: 'session2',
      });
    }
  });

  // Spread workouts cleanly on Sun, Mon/Tue, Wed/Thu, reserving Fri for Boxing by default when space allows
  const preferredOrder =
    assignments.length <= 3 ? [0, 2, 4] : [0, 1, 2, 3, 4, 6];
  assignments.slice(0, 6).forEach((item, idx) => {
    const targetDayIdx = preferredOrder[idx] ?? idx;
    slots[targetDayIdx] = {
      ...slots[targetDayIdx],
      ...item,
    };
  });

  // Reserve Friday (index 5) as Boxing when available
  if (slots[5].tag === 'Rest') {
    slots[5] = {
      ...slots[5],
      tag: 'Boxing',
      color: 'red',
    };
  }

  return slots;
}

export function resolveWeeklyScheduleForSystem(system: WorkoutSystem): WeeklyScheduleSlot[] {
  const fallback = getDefaultWeeklyScheduleForSystem(system);
  if (!Array.isArray(system.weeklySchedule) || system.weeklySchedule.length !== 7) {
    return fallback;
  }
  return WEEKDAY_SLOTS_META.map((meta, idx) => {
    const incoming = system.weeklySchedule?.[idx];
    if (!incoming || typeof incoming.tag !== 'string') return fallback[idx];
    return {
      dayKey: meta.dayKey,
      dayLabel: meta.dayLabel,
      tag: incoming.tag.trim() || 'Rest',
      color: VALID_SCHEDULE_COLORS.has(incoming.color) ? incoming.color : 'zinc',
      linkedDayId: typeof incoming.linkedDayId === 'string' ? incoming.linkedDayId : undefined,
      linkedVariant:
        incoming.linkedVariant === 'session1' || incoming.linkedVariant === 'session2'
          ? incoming.linkedVariant
          : undefined,
    };
  });
}

export function shiftWeeklySchedule(
  slots: WeeklyScheduleSlot[],
  delta: 1 | -1
): WeeklyScheduleSlot[] {
  if (slots.length !== 7) return slots;
  const n = slots.length;
  return WEEKDAY_SLOTS_META.map((meta, targetIdx) => {
    const sourceIdx = (targetIdx - delta + n) % n;
    const src = slots[sourceIdx];
    return {
      dayKey: meta.dayKey,
      dayLabel: meta.dayLabel,
      tag: src.tag,
      color: src.color,
      linkedDayId: src.linkedDayId,
      linkedVariant: src.linkedVariant,
    };
  });
}

export function swapWeeklyScheduleSlots(
  slots: WeeklyScheduleSlot[],
  idxA: number,
  idxB: number
): WeeklyScheduleSlot[] {
  if (
    slots.length !== 7 ||
    idxA < 0 ||
    idxA >= 7 ||
    idxB < 0 ||
    idxB >= 7 ||
    idxA === idxB
  ) {
    return slots;
  }
  return WEEKDAY_SLOTS_META.map((meta, idx) => {
    const sourceIdx = idx === idxA ? idxB : idx === idxB ? idxA : idx;
    const src = slots[sourceIdx];
    return {
      dayKey: meta.dayKey,
      dayLabel: meta.dayLabel,
      tag: src.tag,
      color: src.color,
      linkedDayId: src.linkedDayId,
      linkedVariant: src.linkedVariant,
    };
  });
}

export interface WeeklySchedulePresetOption {
  id: string;
  tag: string;
  color: WeeklyScheduleColor;
  linkedDayId?: string;
  linkedVariant?: 'session1' | 'session2';
}

export function buildQuickSchedulePresetsForSystem(
  system: WorkoutSystem
): WeeklySchedulePresetOption[] {
  const presets: WeeklySchedulePresetOption[] = [];
  const palette: WeeklyScheduleColor[] = ['gold', 'emerald', 'amber', 'sky', 'violet'];

  system.days.forEach((day, idx) => {
    const color = palette[idx % palette.length];
    const clean = makeShortScheduleTag(day.title);
    const shortBase = clean.includes('Chest')
      ? 'Chest'
      : clean.includes('Arms')
      ? 'Arms'
      : clean;

    if (day.hasVariations) {
      presets.push({
        id: `${day.id}-s1`,
        tag: `${shortBase} A`,
        color,
        linkedDayId: day.id,
        linkedVariant: 'session1',
      });
      presets.push({
        id: `${day.id}-s2`,
        tag: `${shortBase} B`,
        color: color === 'gold' ? 'sky' : color,
        linkedDayId: day.id,
        linkedVariant: 'session2',
      });
    } else {
      presets.push({
        id: day.id,
        tag: clean,
        color,
        linkedDayId: day.id,
      });
    }
  });

  presets.push(
    { id: 'preset-boxing', tag: 'Boxing', color: 'red' },
    { id: 'preset-speed-boxing', tag: 'Speed Box', color: 'violet' },
    { id: 'preset-rest', tag: 'Rest', color: 'zinc' }
  );

  return presets;
}

export function summarizeWeeklySchedule(slots: WeeklyScheduleSlot[]): string {
  let gymCount = 0;
  let boxingCount = 0;
  let restCount = 0;
  let otherCount = 0;

  slots.forEach((s) => {
    const lower = s.tag.trim().toLowerCase();
    if (!lower || lower === 'rest' || lower === 'off') {
      restCount += 1;
    } else if (lower.includes('box') || s.color === 'red') {
      boxingCount += 1;
    } else if (s.linkedDayId || s.color !== 'zinc') {
      gymCount += 1;
    } else {
      otherCount += 1;
    }
  });

  const parts: string[] = [];
  if (gymCount > 0) parts.push(`${gymCount} Gym`);
  if (boxingCount > 0) parts.push(`${boxingCount} Boxing`);
  if (otherCount > 0) parts.push(`${otherCount} Active`);
  parts.push(`${restCount} Rest`);
  return parts.join(' • ');
}

/**
 * Updates an existing WorkoutSystem's days/exercises to a revised template while preserving
 * user-logged sets, weights, reps, notes, warnings, active selection, and custom weekly schedule
 * for any exercise IDs that still exist in the template.
 */
export function mergeUpdatedWorkoutTemplatePreservingProgress(
  existingSystem: WorkoutSystem | undefined,
  updatedTemplate: WorkoutSystem
): WorkoutSystem {
  const clonedTemplate: WorkoutSystem = JSON.parse(JSON.stringify(updatedTemplate));
  if (!existingSystem) return clonedTemplate;

  const existingById = new Map<string, Exercise>();
  existingSystem.days.forEach((d) => {
    d.exercises.forEach((ex) => {
      existingById.set(ex.id, ex);
    });
  });

  const mergedDays: WorkoutDay[] = clonedTemplate.days.map((templateDay) => ({
    ...templateDay,
    exercises: templateDay.exercises.map((templateEx) => {
      const prev = existingById.get(templateEx.id);
      if (!prev) return templateEx;

      const hasLoggedProgress =
        (prev.sets && prev.sets.length > 0) ||
        prev.defaultWeight > 0 ||
        prev.targetSets > 0 ||
        prev.targetReps > 0;

      return {
        ...templateEx,
        targetSets: hasLoggedProgress ? prev.targetSets : templateEx.targetSets,
        targetReps: hasLoggedProgress ? prev.targetReps : templateEx.targetReps,
        defaultWeight: hasLoggedProgress ? prev.defaultWeight : templateEx.defaultWeight,
        sets: hasLoggedProgress && prev.sets ? JSON.parse(JSON.stringify(prev.sets)) : templateEx.sets,
        notes: prev.notes || templateEx.notes,
        warning: prev.warning || templateEx.warning,
        cues: templateEx.cues || prev.cues,
        disabled: prev.disabled ?? templateEx.disabled,
        variant: prev.variant ?? templateEx.variant,
      };
    }),
  }));

  return {
    ...existingSystem,
    name: clonedTemplate.name,
    description: clonedTemplate.description,
    days: mergedDays,
  };
}


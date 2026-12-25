import type {
  BoxingWorkout,
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  MealSystem,
  SessionVibe,
  WorkoutDay,
  WorkoutSystem,
} from './types.ts';
import { toLocalDateKey } from './export-ai.ts';
import { toSafeFirestoreDocId } from './firebase-sync-helpers.ts';
import { hasMealSystemProgress } from './nutrition-helpers.ts';
import {
  resolveBoxingDrillsOnSessionComplete,
  resolveGymExercisesOnSessionComplete,
} from './notes-warnings-helpers.ts';
import { getActiveExercisesForDay } from './training-helpers.ts';
import {
  calculateMinutesBetweenTimes,
  calculateSleepDuration,
  formatTimeTo12h,
} from './utils.ts';

const VALID_SESSION_VIBES = new Set<SessionVibe>(['strong', 'tired', 'rushed', 'deload']);
const AUTO_SAVE_NOTE_PREFIX = 'Auto-saved at 5:00 AM rollover';

export interface AutoSaveDailyMetrics {
  wakeTime?: string;
  sleepTime?: string;
  morningWeight?: string;
}

export interface AutoSaveWorkoutDraft {
  sessionNotes?: string;
  sessionVibe?: SessionVibe;
  startTime?: string;
  variant?: 'session1' | 'session2';
}

export interface AutoSaveBoxingDraft {
  partnerName?: string;
  sessionNotes?: string;
  startTime?: string;
}

function clampString(value: string, maxLen: number): string {
  if (value.length <= maxLen) return value;
  return value.slice(0, maxLen);
}

function safeNonNegativeNumber(value: number | undefined | null, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return value;
}

/**
 * Returns an ISO timestamp that always resolves to `dateKey` in Africa/Cairo
 * regardless of standard time (UTC+2) or DST (UTC+3).
 */
export function buildRolloverCompletedAtIso(dateKey: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return `${dateKey}T20:00:00.000Z`;
  }
  return new Date().toISOString();
}

function combineAutoSaveNotes(existingNote: string | undefined, reason = AUTO_SAVE_NOTE_PREFIX): string {
  const trimmed = (existingNote || '').trim();
  if (!trimmed) return reason;
  if (trimmed.includes(AUTO_SAVE_NOTE_PREFIX)) return clampString(trimmed, 5000);
  return clampString(`${trimmed}\n(${reason})`, 5000);
}

function scoreMealSystemProgress(system: MealSystem): number {
  let score = 0;
  for (const meal of system.meals) {
    if (meal.consumed || (meal.foods.length > 0 && meal.foods.every((f) => f.consumed))) {
      score += 10;
    } else if (meal.foods.some((f) => f.consumed)) {
      score += 2;
    }
  }
  if ((system.waterCount ?? 0) > 0) score += 1;
  score += (system.supplements || []).filter((s) => s.taken).length;
  return score;
}

function formatScheduledTimeForLog(timeStr?: string): string {
  if (!timeStr) return '08:00 AM';
  return formatTimeTo12h(timeStr) || timeStr;
}

/**
 * Deduplicates an array of logs by `id`, keeping the first occurrence (newest first ordering).
 */
export function dedupeLogsById<T extends { id: string }>(logs: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const log of logs) {
    const key = log.id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(log);
  }
  return result;
}

/**
 * Deduplicates date-keyed logs (`CompletedNutritionLog`, `CompletedRoutineLog`) by `date`,
 * keeping the first occurrence (newest/latest ordering).
 */
export function dedupeLogsByDate<T extends { date: string }>(logs: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const log of logs) {
    const key = log.date;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(log);
  }
  return result;
}

/**
 * Inserts or replaces a log by `id` at the front of the list so rapid taps or retries
 * can never create duplicate workout/boxing entries.
 */
export function upsertLogById<T extends { id: string }>(logs: T[], next: T): T[] {
  return [next, ...logs.filter((item) => item.id !== next.id)];
}

/**
 * Inserts or replaces a daily log (`nutritionLogs` / `routineLogs`) by `date` at the front,
 * keeping at most one report per fitness day.
 */
export function upsertLogByDate<T extends { date: string }>(logs: T[], next: T): T[] {
  return [next, ...logs.filter((item) => item.date !== next.date)];
}

/**
 * Builds an auto-saved `CompletedNutritionLog` for a previous fitness day right before
 * rollover wipes meal checks, water, and supplements.
 * Returns `null` if:
 * - `dateKey` is missing/invalid
 * - A report for `dateKey` already exists (never overwrites or duplicates a manual save!)
 * - No meal routine has any actual progress (`hasMealSystemProgress === false`)
 */
export function buildAutoSavedNutritionLog(params: {
  mealSystems: MealSystem[];
  dateKey: string;
  existingLogs: CompletedNutritionLog[];
  metrics?: AutoSaveDailyMetrics;
  preferredSystemId?: string;
}): CompletedNutritionLog | null {
  const { mealSystems, dateKey, existingLogs, metrics, preferredSystemId } = params;
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  if (!Array.isArray(mealSystems) || mealSystems.length === 0) return null;

  // Never duplicate or overwrite an already-saved report for this date
  if (existingLogs.some((log) => log.date === dateKey)) return null;

  const withProgress = mealSystems.filter(hasMealSystemProgress);
  if (withProgress.length === 0) return null;

  let chosen =
    (preferredSystemId ? withProgress.find((s) => s.id === preferredSystemId) : undefined) ||
    withProgress.find((s) => s.isCurrent);

  if (!chosen) {
    chosen = [...withProgress].sort(
      (a, b) => scoreMealSystemProgress(b) - scoreMealSystemProgress(a)
    )[0];
  }

  const rawWake = (metrics?.wakeTime ?? chosen.wakeTime ?? '').trim();
  const rawSleep = (metrics?.sleepTime ?? chosen.sleepTime ?? '').trim();
  const rawWeight = String(metrics?.morningWeight ?? chosen.morningWeight ?? '').trim();
  const parsedWeight = rawWeight ? parseFloat(rawWeight) : NaN;
  const sleepDur = rawSleep && rawWake ? calculateSleepDuration(rawSleep, rawWake) : null;

  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFats = 0;
  let completedMealsCount = 0;

  const mappedMeals = chosen.meals.slice(0, 40).map((m) => {
    const activeOpt = m.options?.find((o) => o.id === m.selectedOptionId);
    const isDone = Boolean(m.consumed) || (m.foods.length > 0 && m.foods.every((f) => f.consumed));
    if (isDone) completedMealsCount += 1;

    const foods = m.foods.map((f) => {
      const consumed = Boolean(f.consumed || isDone);
      if (consumed) {
        totalCalories += safeNonNegativeNumber(f.calories);
        totalProtein += safeNonNegativeNumber(f.protein);
        totalCarbs += safeNonNegativeNumber(f.carbs);
        totalFats += safeNonNegativeNumber(f.fats);
      }
      return {
        foodId: f.id,
        name: f.name,
        portion: f.portion,
        consumed,
        calories: f.calories,
        protein: f.protein,
        carbs: f.carbs,
        fats: f.fats,
      };
    });

    return {
      mealId: m.id,
      mealName: m.name,
      scheduledTime: formatScheduledTimeForLog(m.scheduledTime),
      completed: isDone,
      ...(m.notes ? { notes: m.notes } : {}),
      ...(activeOpt?.title || m.foods[0]?.name
        ? { selectedOptionTitle: activeOpt?.title || m.foods[0]?.name }
        : {}),
      foods,
    };
  });

  const supplements = (chosen.supplements || []).slice(0, 40).map((s) => ({
    name: s.name,
    taken: Boolean(s.taken),
  }));

  const safeDocId = toSafeFirestoreDocId(dateKey);

  const log: CompletedNutritionLog = {
    id: safeDocId,
    date: dateKey,
    completedAt: buildRolloverCompletedAtIso(dateKey),
    systemId: clampString(chosen.id, 128),
    systemName: clampString(chosen.name, 160),
    routineName: clampString(chosen.name, 160),
    ...(rawWake ? { wakeTime: clampString(formatTimeTo12h(rawWake), 32) } : {}),
    ...(rawSleep ? { sleepTime: clampString(formatTimeTo12h(rawSleep), 32) } : {}),
    ...(sleepDur ? { sleepDurationMinutes: sleepDur.totalMinutes } : {}),
    ...(!Number.isNaN(parsedWeight) && parsedWeight > 0
      ? { morningWeight: parsedWeight }
      : {}),
    mealsCompletedCount: completedMealsCount,
    totalMealsCount: mappedMeals.length,
    totalCalories: Math.round(totalCalories),
    totalProtein: Math.round(totalProtein),
    totalCarbs: Math.round(totalCarbs),
    totalFats: Math.round(totalFats),
    meals: mappedMeals,
    waterGlasses: safeNonNegativeNumber(chosen.waterCount, 0),
    waterTarget: safeNonNegativeNumber(chosen.waterTarget, 12),
    supplements,
    userNotes: AUTO_SAVE_NOTE_PREFIX,
  };

  return log;
}

function dayHasCompletedSets(day: WorkoutDay): boolean {
  return day.exercises.some((ex) => ex.sets.some((s) => Boolean(s.completed)));
}

function determineWorkoutVariantForRollover(
  day: WorkoutDay,
  draftVariant?: 'session1' | 'session2'
): 'session1' | 'session2' {
  if (!day.hasVariations) return 'session1';
  if (draftVariant === 'session1' || draftVariant === 'session2') return draftVariant;

  // Prefer the variant that actually has completed sets checked
  const s1Completed = getActiveExercisesForDay(day, 'session1').reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
    0
  );
  const s2Completed = getActiveExercisesForDay(day, 'session2').reduce(
    (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
    0
  );
  if (s2Completed > s1Completed) return 'session2';
  if (s1Completed > s2Completed) return 'session1';
  return day.activeVariant || 'session1';
}

/**
 * Finds every gym workout day with completed sets on rollover, builds a deduplicated
 * `CompletedSessionLog` for any day that wasn't already saved on `dateKey`, and resets
 * completed sets + temporary session notes (while preserving caution warnings!).
 */
export function buildAutoSavedWorkoutLogsAndReset(params: {
  workoutSystems: WorkoutSystem[];
  dateKey: string;
  existingLogs: CompletedSessionLog[];
  draftsByDayId?: Record<string, AutoSaveWorkoutDraft>;
  /** Optional filter: only inspect systems whose ID is in this set (for stale cloud sync). */
  onlySystemIds?: Set<string>;
}): {
  autoLogs: CompletedSessionLog[];
  workoutSystems: WorkoutSystem[];
  changed: boolean;
} {
  const { workoutSystems, dateKey, existingLogs, draftsByDayId = {}, onlySystemIds } = params;
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return { autoLogs: [], workoutSystems, changed: false };
  }

  const autoLogs: CompletedSessionLog[] = [];
  const existingIds = new Set(existingLogs.map((l) => l.id));
  const existingDayDates = new Set(
    existingLogs.map((l) => `${l.dayId}::${toLocalDateKey(l.completedAt)}`)
  );

  let changed = false;

  const nextSystems = workoutSystems.map((sys) => {
    if (onlySystemIds && !onlySystemIds.has(sys.id)) return sys;

    let systemChanged = false;
    const nextDays = sys.days.map((day) => {
      if (!dayHasCompletedSets(day)) return day;

      systemChanged = true;
      changed = true;

      const draft = draftsByDayId[day.id];
      const safeDayId = toSafeFirestoreDocId(day.id);
      const autoLogId = toSafeFirestoreDocId(`auto-gym-${dateKey}-${safeDayId}`);
      const alreadyLogged =
        existingIds.has(autoLogId) || existingDayDates.has(`${day.id}::${dateKey}`);

      const chosenVariant = determineWorkoutVariantForRollover(day, draft?.variant);

      if (!alreadyLogged) {
        let visibleExercises = getActiveExercisesForDay(day, chosenVariant);
        let hasCompletedInVisible = visibleExercises.some((ex) =>
          ex.sets.some((s) => Boolean(s.completed))
        );
        // Fallback if user checked sets on a disabled or alternate-variant exercise
        if (!hasCompletedInVisible) {
          visibleExercises = day.exercises.filter((ex) =>
            ex.sets.some((s) => Boolean(s.completed))
          );
          hasCompletedInVisible = visibleExercises.length > 0;
        }

        if (hasCompletedInVisible) {
          let totalVolume = 0;
          let totalSetsDone = 0;
          let totalRepsDone = 0;

          const mappedExercises = visibleExercises.slice(0, 50).map((ex) => {
            ex.sets.forEach((s) => {
              if (s.completed) {
                const w = safeNonNegativeNumber(s.weight);
                const r = safeNonNegativeNumber(s.reps);
                totalVolume += w * r;
                totalSetsDone += 1;
                totalRepsDone += r;
              }
            });
            return {
              exerciseId: ex.id,
              exerciseName: ex.name,
              category: ex.category,
              ...(ex.cues ? { cues: ex.cues } : {}),
              ...(ex.notes ? { notes: ex.notes } : {}),
              ...(ex.warning ? { warning: ex.warning } : {}),
              sets: ex.sets.map((s) => ({
                setNumber: s.setNumber,
                weight: s.weight,
                reps: s.reps,
                completed: Boolean(s.completed),
              })),
            };
          });

          if (totalSetsDone > 0) {
            const activeVariantLabel =
              chosenVariant === 'session1'
                ? day.session1Label || 'Session 1'
                : day.session2Label || 'Session 2';
            const dayTitle = day.hasVariations
              ? `${day.title} • ${activeVariantLabel}`
              : day.title;

            const startTimeFormatted = draft?.startTime
              ? clampString(formatTimeTo12h(draft.startTime), 32)
              : undefined;
            const computedDuration = draft?.startTime
              ? calculateMinutesBetweenTimes(draft.startTime, '23:59')
              : 0;
            const durationMinutes =
              computedDuration > 0 && computedDuration <= 300 ? computedDuration : 45;
            const validVibe =
              draft?.sessionVibe && VALID_SESSION_VIBES.has(draft.sessionVibe)
                ? draft.sessionVibe
                : undefined;

            const log: CompletedSessionLog = {
              id: autoLogId,
              systemId: clampString(sys.id, 128),
              systemName: clampString(sys.name, 160),
              dayId: clampString(day.id, 128),
              dayTitle: clampString(dayTitle, 200),
              ...(day.hasVariations ? { variant: chosenVariant } : {}),
              ...(day.hasVariations
                ? { variantLabel: clampString(activeVariantLabel, 120) }
                : {}),
              completedAt: buildRolloverCompletedAtIso(dateKey),
              ...(startTimeFormatted ? { startTime: startTimeFormatted } : {}),
              durationMinutes,
              totalVolume: Math.round(totalVolume),
              totalSetsCompleted: totalSetsDone,
              totalRepsCompleted: totalRepsDone,
              exercises: mappedExercises,
              ...(validVibe ? { sessionVibe: validVibe } : {}),
              userNotes: combineAutoSaveNotes(draft?.sessionNotes),
            };

            autoLogs.push(log);
            existingIds.add(autoLogId);
            existingDayDates.add(`${day.id}::${dateKey}`);
          }
        }
      }

      // Always reset completed sets on rollover after saving (or if already saved)
      // while preserving active caution warnings (pass autoLogId so warnings aren't prematurely cleared).
      const resetExercises = resolveGymExercisesOnSessionComplete({
        exercises: day.exercises,
        day,
        completedLogId: autoLogId,
        completedVariant: day.hasVariations ? chosenVariant : undefined,
      }).map((ex, idx) => ({
        ...ex,
        // Protect warnings from being wiped during an unattended rollover — only manual completion clears old warnings
        warning: day.exercises[idx]?.warning,
        warningCreatedAt: day.exercises[idx]?.warningCreatedAt,
        warningCreatedDayId: day.exercises[idx]?.warningCreatedDayId,
        warningCreatedVariant: day.exercises[idx]?.warningCreatedVariant,
        warningSessionLogId: day.exercises[idx]?.warningSessionLogId,
      }));

      return { ...day, exercises: resetExercises };
    });

    return systemChanged ? { ...sys, days: nextDays } : sys;
  });

  return {
    autoLogs,
    workoutSystems: changed ? nextSystems : workoutSystems,
    changed,
  };
}

function boxingWorkoutHasCompletedRounds(workout: BoxingWorkout): boolean {
  return workout.drills.some((d) => d.rounds.some((r) => Boolean(r.completed)));
}

/**
 * Finds every boxing workout with completed rounds on rollover, builds a deduplicated
 * `CompletedBoxingLog` if not already logged on `dateKey`, and resets completed rounds +
 * temporary notes (while preserving caution warnings!).
 */
export function buildAutoSavedBoxingLogsAndReset(params: {
  boxingWorkouts: BoxingWorkout[];
  dateKey: string;
  existingLogs: CompletedBoxingLog[];
  draftsByWorkoutId?: Record<string, AutoSaveBoxingDraft>;
  weightUnit?: string;
  onlyWorkoutIds?: Set<string>;
}): {
  autoLogs: CompletedBoxingLog[];
  boxingWorkouts: BoxingWorkout[];
  changed: boolean;
} {
  const {
    boxingWorkouts,
    dateKey,
    existingLogs,
    draftsByWorkoutId = {},
    weightUnit = 'kg',
    onlyWorkoutIds,
  } = params;
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return { autoLogs: [], boxingWorkouts, changed: false };
  }

  const autoLogs: CompletedBoxingLog[] = [];
  const existingIds = new Set(existingLogs.map((l) => l.id));
  const existingWorkoutDates = new Set(
    existingLogs.map((l) => `${l.workoutId}::${toLocalDateKey(l.completedAt)}`)
  );

  let changed = false;

  const nextWorkouts = boxingWorkouts.map((workout) => {
    if (onlyWorkoutIds && !onlyWorkoutIds.has(workout.id)) return workout;
    if (!boxingWorkoutHasCompletedRounds(workout)) return workout;

    changed = true;
    const draft = draftsByWorkoutId[workout.id];
    const safeWorkoutId = toSafeFirestoreDocId(workout.id);
    const autoLogId = toSafeFirestoreDocId(`auto-box-${dateKey}-${safeWorkoutId}`);
    const alreadyLogged =
      existingIds.has(autoLogId) || existingWorkoutDates.has(`${workout.id}::${dateKey}`);

    if (!alreadyLogged) {
      let totalRoundsCompleted = 0;
      const mappedDrills = workout.drills.slice(0, 50).map((d) => {
        const roundsDone = d.rounds.filter((r) => Boolean(r.completed)).length;
        totalRoundsCompleted += roundsDone;
        return {
          drillId: d.id,
          drillName: d.name,
          category: d.category,
          mode: d.mode,
          trackingMode: d.trackingMode || 'time',
          roundsCompleted: roundsDone,
          totalRounds: d.rounds.length,
          roundDurationSeconds: d.roundDurationSeconds,
          ...(d.comboOrCues ? { comboOrCues: d.comboOrCues } : {}),
          ...(d.warning?.trim() ? { warning: d.warning.trim() } : {}),
          ...(d.notes?.trim() ? { notes: d.notes.trim() } : {}),
          roundDetails: d.rounds.map((r) => ({
            roundNumber: r.roundNumber,
            completed: Boolean(r.completed),
            ...(r.focusCombo?.trim() ? { focusCombo: r.focusCombo.trim() } : {}),
            ...(r.notes?.trim() ? { notes: r.notes.trim() } : {}),
          })),
          ...(d.trackingMode === 'reps' || d.trackingMode === 'weight_reps'
            ? {
                repsSummary: `${d.rounds.length} sets × ${d.defaultReps || d.rounds[0]?.reps || 15} reps${
                  d.defaultWeight ? ` @ ${d.defaultWeight}${weightUnit}` : ''
                }`,
              }
            : d.trackingMode === 'weight'
              ? {
                  repsSummary: `${d.rounds.length} sets @ ${d.defaultWeight || d.rounds[0]?.weight || 0}${weightUnit}`,
                }
              : {}),
        };
      });

      if (totalRoundsCompleted > 0) {
        const startTimeFormatted = draft?.startTime
          ? clampString(formatTimeTo12h(draft.startTime), 32)
          : undefined;
        const computedDuration = draft?.startTime
          ? calculateMinutesBetweenTimes(draft.startTime, '23:59')
          : 0;
        const durationMinutes =
          computedDuration > 0 && computedDuration <= 300 ? computedDuration : 45;
        const partnerTrimmed = (draft?.partnerName || '').trim();

        const log: CompletedBoxingLog = {
          id: autoLogId,
          workoutId: clampString(workout.id, 128),
          workoutName: clampString(workout.name, 160),
          mode: workout.mode === 'partner' ? 'partner' : 'solo',
          ...(workout.mode === 'partner' && partnerTrimmed
            ? { partnerName: clampString(partnerTrimmed, 120) }
            : {}),
          completedAt: buildRolloverCompletedAtIso(dateKey),
          ...(startTimeFormatted ? { startTime: startTimeFormatted } : {}),
          durationMinutes,
          totalRoundsCompleted,
          totalDrillsCompleted: mappedDrills.length,
          drills: mappedDrills,
          userNotes: combineAutoSaveNotes(draft?.sessionNotes),
        };

        autoLogs.push(log);
        existingIds.add(autoLogId);
        existingWorkoutDates.add(`${workout.id}::${dateKey}`);
      }
    }

    const resetDrills = resolveBoxingDrillsOnSessionComplete({
      drills: workout.drills,
      completedWorkoutId: workout.id,
      currentSessionLogId: autoLogId,
    }).map((d, idx) => ({
      ...d,
      // Keep active caution warnings intact during unattended rollover
      warning: workout.drills[idx]?.warning,
      warningCreatedAt: workout.drills[idx]?.warningCreatedAt,
      warningCreatedWorkoutId: workout.drills[idx]?.warningCreatedWorkoutId,
      warningSessionLogId: workout.drills[idx]?.warningSessionLogId,
    }));

    return { ...workout, drills: resetDrills };
  });

  return {
    autoLogs,
    boxingWorkouts: changed ? nextWorkouts : boxingWorkouts,
    changed,
  };
}

export type RoutineLogDeduped = CompletedRoutineLog[];

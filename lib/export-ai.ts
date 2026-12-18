import type {
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  DailyRoutineItem,
  MealSystem,
  WalkingSession,
  WorkoutSystem,
} from './types.ts';
import { getBoxingSessionKind } from './boxing-helpers.ts';
import { calculateSleepDuration, formatTimeTo12h } from './utils.ts';

const NUTRITION_TIMEZONE = 'Africa/Cairo';

function toCairoNutritionDateKey(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: NUTRITION_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const year = parseInt(parts.find((p) => p.type === 'year')?.value || '', 10);
    const month = parseInt(parts.find((p) => p.type === 'month')?.value || '', 10);
    const day = parseInt(parts.find((p) => p.type === 'day')?.value || '', 10);
    const rawHour = parseInt(parts.find((p) => p.type === 'hour')?.value || '', 10);
    const hour = rawHour === 24 ? 0 : rawHour;

    if (!isNaN(year) && !isNaN(month) && !isNaN(day) && !isNaN(hour)) {
      const shifted = new Date(Date.UTC(year, month - 1, day));
      if (hour < 5) {
        shifted.setUTCDate(shifted.getUTCDate() - 1);
      }
      const sy = shifted.getUTCFullYear();
      const sm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
      const sd = String(shifted.getUTCDate()).padStart(2, '0');
      return `${sy}-${sm}-${sd}`;
    }
  } catch {
    // Fallback to device local clock if Intl timeZone is unavailable
  }

  const local = new Date(date.getTime());
  if (local.getHours() < 5) {
    local.setDate(local.getDate() - 1);
  }
  const year = local.getFullYear();
  const month = String(local.getMonth() + 1).padStart(2, '0');
  const day = String(local.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converts a date or ISO string to the nutrition/fitness date key (YYYY-MM-DD).
 * Day rollover happens at 5:00 AM in Africa/Cairo.
 * Hours from 00:00 to 04:59 belong to the previous nutrition day.
 */
export function toLocalDateKey(isoOrDate: string): string {
  if (!isoOrDate) return getTodayDateKey();
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return isoOrDate.slice(0, 10);
  return toCairoNutritionDateKey(d);
}

/**
 * Returns today's active nutrition/fitness date key (YYYY-MM-DD).
 * The day starts at 5:00 AM (Africa/Cairo).
 * Meals, workouts, and logs recorded between 00:00 and 04:59 belong to the previous day's cycle.
 */
export function getTodayDateKey(): string {
  return toCairoNutritionDateKey(new Date());
}

export function formatReadableDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function resolveSleepAndWeightForDate(params: {
  dateKey: string;
  isToday: boolean;
  savedDayNutrition?: CompletedNutritionLog;
  currentMealSystem?: MealSystem | null;
}): {
  wakeTime?: string;
  sleepTime?: string;
  morningWeight?: number;
} {
  const { dateKey, isToday, savedDayNutrition, currentMealSystem } = params;

  let rawWake = savedDayNutrition?.wakeTime;
  let rawSleep = savedDayNutrition?.sleepTime;
  let morningWeight = savedDayNutrition?.morningWeight;

  if (isToday && typeof window !== 'undefined') {
    try {
      if (!rawWake) {
        rawWake =
          localStorage.getItem(`osama_nutrition_wake_time_${dateKey}`) ||
          localStorage.getItem('osama_nutrition_wake_time') ||
          undefined;
      }
      if (!rawSleep) {
        rawSleep =
          localStorage.getItem(`osama_nutrition_sleep_time_${dateKey}`) ||
          localStorage.getItem('osama_nutrition_sleep_time') ||
          undefined;
      }
      if (morningWeight === undefined) {
        const rawWeight = localStorage.getItem(`osama_nutrition_morning_weight_${dateKey}`);
        if (rawWeight && !isNaN(parseFloat(rawWeight))) {
          morningWeight = parseFloat(rawWeight);
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  if (!rawWake && isToday && currentMealSystem?.wakeTime) {
    rawWake = currentMealSystem.wakeTime;
  }
  if (!rawSleep && isToday && currentMealSystem?.sleepTime) {
    rawSleep = currentMealSystem.sleepTime;
  }

  const wakeTime = rawWake ? formatTimeTo12h(rawWake) : undefined;
  const sleepTime = rawSleep ? formatTimeTo12h(rawSleep) : undefined;

  return { wakeTime, sleepTime, morningWeight };
}

/**
 * Generates a pure Gym & Boxing report (zero nutrition, zero false skipped meals).
 * Perfect for sending to private coach trainer right after gym.
 */
export function generateGymReportText(params: {
  dateKey: string;
  userName?: string;
  unit?: string;
  workoutLogs: CompletedSessionLog[];
  boxingLogs?: CompletedBoxingLog[];
  workoutSystems?: WorkoutSystem[];
}): string {
  const {
    dateKey,
    userName = 'Osama',
    unit = 'kg',
    workoutLogs,
    boxingLogs = [],
    workoutSystems = [],
  } = params;

  const readableDate = formatReadableDateKey(dateKey);
  const isToday = dateKey === getTodayDateKey();
  const dayWorkouts = workoutLogs.filter((l) => toLocalDateKey(l.completedAt) === dateKey);
  const dayBoxing = boxingLogs.filter((l) => toLocalDateKey(l.completedAt) === dateKey);

  const lines: string[] = [];
  lines.push(`=========================================`);
  lines.push(`🏋️ GYM & BOXING REPORT — ${userName.toUpperCase()}`);
  lines.push(`Date: ${readableDate}`);
  lines.push(`=========================================`);
  lines.push(``);

  // 1. GYM SESSIONS
  lines.push(`1. GYM SESSIONS (DONE vs MISSED)`);
  lines.push(`-----------------------------------------`);
  if (dayWorkouts.length > 0) {
    dayWorkouts.forEach((w) => {
      const timeInfo = (w.startTime || w.endTime)
        ? ` • Time: ${w.startTime || '?'} → ${w.endTime || '?'}`
        : '';
      const vibeInfo = w.sessionVibe ? ` • Vibe: ${w.sessionVibe.toUpperCase()}` : '';
      lines.push(`[DONE] Gym Workout: ${w.dayTitle} (${w.durationMinutes} min${timeInfo} | ${w.totalVolume.toLocaleString()} ${unit} volume${vibeInfo})`);
      if (w.startTime && w.endTime) {
        lines.push(`  • Timing: Started at ${w.startTime} | Finished at ${w.endTime} (Duration: ${w.durationMinutes} min)`);
      } else if (w.startTime) {
        lines.push(`  • Timing: Started at ${w.startTime} (Duration: ${w.durationMinutes} min)`);
      }
      const doneExercises: string[] = [];
      const skippedExercises: string[] = [];

      w.exercises.forEach((ex) => {
        const completedSets = ex.sets.filter((s) => s.completed);
        const missedSets = ex.sets.length - completedSets.length;
        const exCue =
          ex.cues ||
          workoutSystems
            .flatMap((s) => s.days)
            .flatMap((d) => d.exercises)
            .find(
              (e) =>
                e.id === ex.exerciseId ||
                e.name.toLowerCase() === ex.exerciseName.toLowerCase()
            )?.cues;
        const cueSuffix = exCue ? ` [Cue: "${exCue}"]` : '';
        const warningSuffix = ex.warning ? ` [⚠️ CAUTION WARNING: "${ex.warning}"]` : '';
        const noteSuffix = ex.notes ? ` [Today's Note: "${ex.notes}"]` : '';
        const detailsSuffix = `${cueSuffix}${warningSuffix}${noteSuffix}`;

        if (completedSets.length > 0) {
          const perSetStr = completedSets
            .map((s) => `S${s.setNumber}: ${s.weight}${unit}×${s.reps}`)
            .join(', ');
          doneExercises.push(`  • Done: ${ex.exerciseName} (${perSetStr})${detailsSuffix}`);
          if (missedSets > 0) {
            skippedExercises.push(`  • Skipped Sets: ${ex.exerciseName} (${missedSets} set${missedSets > 1 ? 's' : ''} not done)`);
          }
        } else {
          skippedExercises.push(`  • Didn't Do: ${ex.exerciseName} (0/${ex.sets.length} sets)${detailsSuffix}`);
        }
      });

      if (doneExercises.length > 0) lines.push(...doneExercises);
      if (skippedExercises.length > 0) lines.push(...skippedExercises);
      if (w.userNotes) lines.push(`  • Workout Note: "${w.userNotes}"`);
      if (w.overloadNotes && w.overloadNotes.length > 0) {
        lines.push(`  • Progressive Overload Milestones:`);
        w.overloadNotes.forEach((note) => lines.push(`    - ${note}`));
      }
    });
  } else {
    lines.push(`[DIDN'T DO] No gym workout session logged on ${readableDate}.`);
    if (isToday && workoutSystems.length > 0) {
      const currentSys = workoutSystems.find((s) => s.isCurrent) || workoutSystems[0];
      const scheduledDayId = currentSys?.weeklySchedule?.[new Date().getDay()]?.linkedDayId;
      const activeDay =
        (scheduledDayId ? currentSys?.days.find((d) => d.id === scheduledDayId) : undefined) ||
        currentSys?.days[0];
      const plannedActive = activeDay?.exercises.filter((ex) => !ex.disabled) || [];
      if (activeDay && plannedActive.length > 0) {
        lines.push(`  Current Routine (${activeDay.title}):`);
        plannedActive.forEach((ex) => {
          const cue = ex.cues ? ` [Cue: "${ex.cues}"]` : '';
          const note = ex.notes ? ` [Today's Note: "${ex.notes}"]` : '';
          const warn = ex.warning ? ` [⚠️ CAUTION: "${ex.warning}"]` : '';
          lines.push(`  • Planned: ${ex.name} (${ex.targetSets} sets × ${ex.targetReps} reps @ ${ex.defaultWeight}${unit})${cue}${warn}${note}`);
        });
      }
    }
  }

  lines.push(``);

  // 2. BOXING TRAININGS
  lines.push(`2. BOXING TRAININGS (DONE vs MISSED)`);
  lines.push(`-----------------------------------------`);
  if (dayBoxing.length > 0) {
    dayBoxing.forEach((b) => {
      const kind = getBoxingSessionKind(b);
      const versionTag =
        kind === 'speed' ? 'Speed Boxing' : kind === 'default' ? 'Default Boxing' : 'Boxing';
      const modeLabel = b.mode === 'partner' ? 'Partner Session' : 'Solo Session';
      const windowStr = b.startTime && b.endTime ? ` | ${b.startTime} → ${b.endTime}` : '';
      lines.push(`[DONE] ${versionTag}: ${b.workoutName} (${modeLabel}${windowStr} | ${b.durationMinutes} min | ${b.totalRoundsCompleted} rounds)`);
      b.drills.forEach((d) => {
        const comboStr = d.comboOrCues ? ` [Focus/Combo: "${d.comboOrCues}"]` : '';
        const warningStr = d.warning ? ` [⚠️ CAUTION: "${d.warning}"]` : '';
        const noteStr = d.notes ? ` [Today's Note: "${d.notes}"]` : '';
        const detailsSuffix = `${comboStr}${warningStr}${noteStr}`;
        const progressMetric = d.repsSummary
          ? `${d.roundsCompleted}/${d.totalRounds} sets · ${d.repsSummary}`
          : `${d.roundsCompleted}/${d.totalRounds} rounds`;
        if (d.roundsCompleted >= d.totalRounds && d.totalRounds > 0) {
          lines.push(`  • Done: ${d.drillName} (${progressMetric})${detailsSuffix}`);
        } else if (d.roundsCompleted > 0) {
          lines.push(`  • Partial: ${d.drillName} (${progressMetric} done, ${d.totalRounds - d.roundsCompleted} skipped)${detailsSuffix}`);
        } else {
          lines.push(`  • Didn't Do: ${d.drillName} (0/${d.totalRounds} ${d.repsSummary ? `sets · ${d.repsSummary}` : 'rounds'})${detailsSuffix}`);
        }

        if (d.roundDetails && d.roundDetails.some((r) => r.focusCombo || r.notes)) {
          d.roundDetails.forEach((r) => {
            if (r.focusCombo || r.notes) {
              const rCombo = r.focusCombo ? ` Combo: "${r.focusCombo}"` : '';
              const rNote = r.notes ? ` Note: "${r.notes}"` : '';
              lines.push(`    - Round ${r.roundNumber} (${r.completed ? 'Done' : 'Skipped'}):${rCombo}${rNote}`);
            }
          });
        }
      });
      if (b.userNotes) lines.push(`  • Boxing Note: "${b.userNotes}"`);
    });
  } else {
    lines.push(`[DIDN'T DO] No boxing workout session logged on ${readableDate}.`);
  }

  return lines.join('\n');
}

/**
 * Generates a pure Nutrition report (meals eaten, replacement choices, custom off-menu entries, water & supplements).
 * Decoupled from gym sessions so coaches get a crystal-clear diet update.
 */
export function generateNutritionReportText(params: {
  dateKey: string;
  userName?: string;
  unit?: string;
  nutritionLogs: CompletedNutritionLog[];
  currentMealSystem?: MealSystem | null;
  walkingSessions?: WalkingSession[];
}): string {
  const {
    dateKey,
    userName = 'Osama',
    unit = 'kg',
    nutritionLogs,
    currentMealSystem,
    walkingSessions = [],
  } = params;

  const readableDate = formatReadableDateKey(dateKey);
  const savedDayNutrition = nutritionLogs.find((n) => n.date === dateKey);
  const isToday = dateKey === getTodayDateKey();
  const dayWalks = walkingSessions.filter((w) => w.date === dateKey);

  const lines: string[] = [];
  lines.push(`=========================================`);
  lines.push(`🥗 NUTRITION & DIETARY REPORT — ${userName.toUpperCase()}`);
  lines.push(`Date: ${readableDate}`);
  const routineTitle =
    savedDayNutrition?.routineName ||
    savedDayNutrition?.systemName ||
    currentMealSystem?.name ||
    'Aesthetic Protocol Routine';
  lines.push(`Routine: ${routineTitle}`);
  lines.push(`=========================================`);
  lines.push(``);

  lines.push(`1. MEALS & REPLACEMENTS CONSUMED`);
  lines.push(`-----------------------------------------`);

  if (savedDayNutrition) {
    lines.push(`Status: Day Completed & Saved (${savedDayNutrition.mealsCompletedCount}/${savedDayNutrition.totalMealsCount} meals eaten)`);
    lines.push(``);
    savedDayNutrition.meals.forEach((m) => {
      const statusTag = m.completed ? '[ATE]' : '[SKIPPED/FORGOTTEN]';
      const optStr = m.selectedOptionTitle ? ` | Choice: ${m.selectedOptionTitle}` : '';
      lines.push(`${statusTag} ${m.mealName} [${m.scheduledTime}]${optStr}`);
      const eatenFoods = m.foods.filter((f) => f.consumed);
      if (eatenFoods.length > 0) {
        lines.push(`  • Foods Eaten: ${eatenFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
      }
      const missedFoods = m.foods.filter((f) => !f.consumed);
      if (missedFoods.length > 0) {
        lines.push(`  • Foods Skipped: ${missedFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
      }
      if (m.notes) {
        lines.push(`  • Note: "${m.notes}"`);
      }
    });
  } else if (isToday && currentMealSystem) {
    lines.push(`Status: Current Day in Progress`);
    lines.push(``);
    currentMealSystem.meals.forEach((m) => {
      const selectedOpt = m.options?.find((o) => o.id === m.selectedOptionId);
      const isComplete = m.consumed || (m.foods.length > 0 && m.foods.every((f) => f.consumed));
      const hasPartial = !isComplete && m.foods.some((f) => f.consumed);
      const statusTag = isComplete ? '[ATE]' : hasPartial ? '[PARTIAL]' : '[PENDING / UPCOMING]';
      const optStr = selectedOpt ? ` | Choice: ${selectedOpt.title}` : '';
      lines.push(`${statusTag} ${m.name} [${m.scheduledTime}]${optStr}`);

      const eatenFoods = m.foods.filter((f) => f.consumed);
      if (eatenFoods.length > 0) {
        lines.push(`  • Foods Eaten: ${eatenFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
      }
      if (!isComplete) {
        const remainingFoods = m.foods.filter((f) => !f.consumed);
        if (remainingFoods.length > 0) {
          lines.push(`  • Planned / Pending: ${remainingFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
        }
      }
      if (m.notes) {
        lines.push(`  • Note: "${m.notes}"`);
      }
    });
  } else {
    lines.push(`• No nutrition log saved for this day yet.`);
  }

  lines.push(``);

  // 2. WATER HYDRATION
  lines.push(`2. HYDRATION`);
  lines.push(`-----------------------------------------`);
  const waterGlasses = savedDayNutrition
    ? savedDayNutrition.waterGlasses
    : isToday && currentMealSystem
    ? currentMealSystem.waterCount ?? 0
    : 0;
  const waterTarget = savedDayNutrition
    ? savedDayNutrition.waterTarget
    : isToday && currentMealSystem
    ? currentMealSystem.waterTarget ?? 8
    : 8;

  lines.push(
    `Water: ${waterGlasses}/${waterTarget} glasses (${waterGlasses * 250} ml)${
      waterGlasses >= waterTarget
        ? ' — Daily Hydration Goal Reached! 💧'
        : ` (${Math.max(0, waterTarget - waterGlasses)} glasses remaining)`
    }`
  );

  lines.push(``);

  // 3. SUPPLEMENTS
  lines.push(`3. SUPPLEMENTS`);
  lines.push(`-----------------------------------------`);
  const supsSource = savedDayNutrition
    ? savedDayNutrition.supplements
    : isToday && currentMealSystem
    ? currentMealSystem.supplements || []
    : [];

  if (supsSource.length > 0) {
    const taken = supsSource.filter((s) => s.taken).map((s) => s.name);
    const notTaken = supsSource.filter((s) => !s.taken).map((s) => s.name);
    lines.push(`Taken: ${taken.length > 0 ? taken.join(', ') : 'None'}`);
    if (notTaken.length > 0) {
      lines.push(`Pending / Missed: ${notTaken.join(', ')}`);
    }
  } else {
    lines.push(`None tracked.`);
  }

  // 4. BODY WEIGHT, SLEEP & WAKE SCHEDULE
  const { wakeTime, sleepTime, morningWeight } = resolveSleepAndWeightForDate({
    dateKey,
    isToday,
    savedDayNutrition,
    currentMealSystem,
  });

  const sleepDuration = calculateSleepDuration(sleepTime, wakeTime);

  if (isToday || wakeTime || sleepTime || morningWeight !== undefined) {
    lines.push(``);
    lines.push(`4. BODY WEIGHT & SLEEP SCHEDULE (LAST NIGHT & TODAY)`);
    lines.push(`-----------------------------------------`);
    if (morningWeight !== undefined) {
      lines.push(`• Morning Weight: ${morningWeight} ${unit}`);
    } else {
      lines.push(`• Morning Weight: Not logged today (optional)`);
    }
    if (sleepTime) lines.push(`• Slept At (Night Before): ${sleepTime}`);
    lines.push(`• Wake-Up Time (Today): ${wakeTime || 'Not logged yet'}`);
    if (sleepDuration) lines.push(`• Total Sleep Duration: ${sleepDuration.formatted}`);
  }

  // 5. WALKS
  if (dayWalks.length > 0) {
    lines.push(``);
    lines.push(`5. WALKING & CARDIO`);
    lines.push(`-----------------------------------------`);
    const totalSteps = dayWalks.reduce((acc, w) => acc + w.steps, 0);
    const totalKm = dayWalks.reduce((acc, w) => acc + w.distanceKm, 0);
    lines.push(
      `${totalSteps.toLocaleString()} steps (${totalKm.toFixed(1)} km across ${dayWalks.length} walk${
        dayWalks.length > 1 ? 's' : ''
      })`
    );
  }

  return lines.join('\n');
}

/**
 * Generates a dedicated, instant-copyable Daily Routines & Habits report
 * covering Morning Routine, Night Routine, and 2,000 Hand Grip Reps.
 */
export function generateRoutinesReportText(params: {
  dateKey: string;
  userName?: string;
  routines?: DailyRoutineItem[];
  handGripReps?: number;
  routineLogs?: CompletedRoutineLog[];
}): string {
  const {
    dateKey,
    userName = 'Osama',
    routines = [],
    handGripReps = 0,
    routineLogs = [],
  } = params;

  const readableDate = formatReadableDateKey(dateKey);
  const savedLog = routineLogs.find((r) => r.date === dateKey);

  // If we have a saved log for this date, construct report from the persistent log entry
  if (savedLog) {
    const lines: string[] = [];
    lines.push(`=========================================`);
    lines.push(`🌅 DAILY ROUTINES & HABITS REPORT — ${userName.toUpperCase()}`);
    lines.push(`Date: ${readableDate}`);
    lines.push(`=========================================`);
    lines.push(``);

    // 1. Hand grip
    lines.push(`1. HAND GRIP REPS TRACKER (قبضة اليد)`);
    lines.push(`-----------------------------------------`);
    const grip = savedLog.handGripReps || 0;
    const gripPercent = Math.min(100, Math.round((grip / 1000) * 100));
    lines.push(`• Total Reps: ${grip.toLocaleString()} reps (Daily Target: 1,000 | Max: 2,000)`);
    lines.push(`• Status: ${grip >= 1000 ? '🎯 Target Achieved!' : `${grip.toLocaleString()}/1,000 reps (${gripPercent}%)`}`);
    lines.push(``);

    // 2. Morning
    const morningItems = savedLog.items.filter((i) => i.routineType === 'morning');
    const morningDone = morningItems.filter((i) => i.completed);
    lines.push(`2. MORNING ROUTINE (STRETCHING, ABS & ROPE)`);
    lines.push(`-----------------------------------------`);
    lines.push(`Progress: ${morningDone.length}/${morningItems.length} movements completed`);
    morningItems.forEach((item) => {
      const status = item.completed ? `[DONE]` : `[DIDN'T DO]`;
      const cueStr = item.cues ? ` [Cue: "${item.cues}"]` : '';
      const noteStr = item.notes ? ` [Today's Note: "${item.notes}"]` : '';
      const warnStr = item.warning ? ` [⚠️ CAUTION: "${item.warning}"]` : '';
      lines.push(`${status} ${item.title} (${item.category.toUpperCase()})${cueStr}${noteStr}${warnStr}`);
    });
    lines.push(``);

    // 3. Night
    const nightItems = savedLog.items.filter((i) => i.routineType === 'night');
    const nightDone = nightItems.filter((i) => i.completed);
    lines.push(`3. NIGHT ROUTINE (DECOMPRESSION & MOBILITY)`);
    lines.push(`-----------------------------------------`);
    lines.push(`Progress: ${nightDone.length}/${nightItems.length} movements completed`);
    nightItems.forEach((item) => {
      const status = item.completed ? `[DONE]` : `[DIDN'T DO]`;
      const cueStr = item.cues ? ` [Cue: "${item.cues}"]` : '';
      const noteStr = item.notes ? ` [Today's Note: "${item.notes}"]` : '';
      const warnStr = item.warning ? ` [⚠️ CAUTION: "${item.warning}"]` : '';
      lines.push(`${status} ${item.title} (${item.category.toUpperCase()})${cueStr}${noteStr}${warnStr}`);
    });
    lines.push(``);

    if (savedLog.userNotes) {
      lines.push(`• Routine Reflection: "${savedLog.userNotes}"`);
      lines.push(``);
    }

    lines.push(`=========================================`);
    lines.push(`Summary: Morning: ${morningDone.length}/${morningItems.length} | Night: ${nightDone.length}/${nightItems.length} | Grip: ${grip.toLocaleString()}/1,000 reps`);
    lines.push(`=========================================`);
    return lines.join('\n');
  }

  const isToday = dateKey === getTodayDateKey();
  const morningItems = isToday ? routines.filter((r) => r.routineType === 'morning') : [];
  const nightItems = isToday ? routines.filter((r) => r.routineType === 'night') : [];
  const effectiveGripReps = isToday ? handGripReps : 0;

  const morningDone = morningItems.filter((r) => r.completed);
  const nightDone = nightItems.filter((r) => r.completed);

  const lines: string[] = [];
  lines.push(`=========================================`);
  lines.push(`🌅 DAILY ROUTINES & HABITS REPORT — ${userName.toUpperCase()}`);
  lines.push(`Date: ${readableDate}`);
  lines.push(`=========================================`);
  lines.push(``);

  if (!isToday) {
    lines.push(`• No saved daily routine log recorded for ${readableDate}.`);
    return lines.join('\n');
  }

  // 1. HAND GRIP REPS TRACKER
  lines.push(`1. HAND GRIP REPS TRACKER (قبضة اليد)`);
  lines.push(`-----------------------------------------`);
  const target = 1000;
  const max = 2000;
  const gripPercent = Math.min(100, Math.round((effectiveGripReps / target) * 100));
  const gripStatus = effectiveGripReps >= max
    ? `🏆 MAXIMUM 2,000 GOAL HIT (${effectiveGripReps.toLocaleString()} / 2,000 reps - 100% of Max)`
    : effectiveGripReps >= target
    ? `🎯 DAILY TARGET ACHIEVED (${effectiveGripReps.toLocaleString()} / 1,000 reps - ${gripPercent}%)`
    : effectiveGripReps > 0
    ? `⚡ In Progress: ${effectiveGripReps.toLocaleString()} / 1,000 reps (${(target - effectiveGripReps).toLocaleString()} reps remaining)`
    : `[NOT DONE] 0 / 1,000 reps recorded today.`;
  lines.push(`• Total Reps: ${effectiveGripReps.toLocaleString()} reps (Daily Target: 1,000 | Max: 2,000)`);
  lines.push(`• Status: ${gripStatus}`);
  lines.push(``);

  // 2. MORNING ROUTINE
  lines.push(`2. MORNING ROUTINE (STRETCHING, ABS & ROPE)`);
  lines.push(`-----------------------------------------`);
  lines.push(`Progress: ${morningDone.length}/${morningItems.length} movements completed`);
  if (morningItems.length === 0) {
    lines.push(`(No morning routine items configured)`);
  } else {
    morningItems.forEach((item) => {
      const status = item.completed ? `[DONE]` : `[DIDN'T DO]`;
      const isWeight = item.trackingMode === 'weight_reps' || item.trackingMode === 'weight';
      const isReps = item.trackingMode === 'reps' || item.trackingMode === 'weight_reps';
      let specs = '';
      if (isWeight) {
        specs = `${item.targetSets || item.sets?.length || 3} sets × ${item.targetReps || 15} reps @ ${item.weight || 0}kg`;
      } else if (isReps) {
        specs = `${item.targetSets || item.sets?.length || 3} sets × ${item.targetReps || 15} reps`;
      } else {
        const dur = item.durationMinutes ? `${item.durationMinutes} min` : '';
        const sr = (item.targetSets || item.sets?.length) && item.targetReps
          ? `${item.targetSets || item.sets?.length}s × ${item.targetReps}r`
          : item.targetReps ? `${item.targetReps} reps` : '';
        specs = [dur, sr].filter(Boolean).join(' · ');
      }
      const cueStr = item.cues ? ` [Cue: "${item.cues}"]` : '';
      const noteStr = item.notes ? ` [Today's Note: "${item.notes}"]` : '';
      const warnStr = item.warning ? ` [⚠️ CAUTION: "${item.warning}"]` : '';
      lines.push(`${status} ${item.title} (${item.category.toUpperCase()}${specs ? ` | ${specs}` : ''})${cueStr}${noteStr}${warnStr}`);
    });
  }
  lines.push(``);

  // 3. NIGHT ROUTINE
  lines.push(`3. NIGHT ROUTINE (DECOMPRESSION & MOBILITY)`);
  lines.push(`-----------------------------------------`);
  lines.push(`Progress: ${nightDone.length}/${nightItems.length} movements completed`);
  if (nightItems.length === 0) {
    lines.push(`(No night routine items configured)`);
  } else {
    nightItems.forEach((item) => {
      const status = item.completed ? `[DONE]` : `[DIDN'T DO]`;
      const isWeight = item.trackingMode === 'weight_reps' || item.trackingMode === 'weight';
      const isReps = item.trackingMode === 'reps' || item.trackingMode === 'weight_reps';
      let specs = '';
      if (isWeight) {
        specs = `${item.targetSets || item.sets?.length || 3} sets × ${item.targetReps || 15} reps @ ${item.weight || 0}kg`;
      } else if (isReps) {
        specs = `${item.targetSets || item.sets?.length || 3} sets × ${item.targetReps || 15} reps`;
      } else {
        const dur = item.durationMinutes ? `${item.durationMinutes} min` : '';
        const sr = (item.targetSets || item.sets?.length) && item.targetReps
          ? `${item.targetSets || item.sets?.length}s × ${item.targetReps}r`
          : item.targetReps ? `${item.targetReps} reps` : '';
        specs = [dur, sr].filter(Boolean).join(' · ');
      }
      const cueStr = item.cues ? ` [Cue: "${item.cues}"]` : '';
      const noteStr = item.notes ? ` [Today's Note: "${item.notes}"]` : '';
      const warnStr = item.warning ? ` [⚠️ CAUTION: "${item.warning}"]` : '';
      lines.push(`${status} ${item.title} (${item.category.toUpperCase()}${specs ? ` | ${specs}` : ''})${cueStr}${noteStr}${warnStr}`);
    });
  }
  lines.push(``);
  lines.push(`=========================================`);
  lines.push(`Summary: Morning: ${morningDone.length}/${morningItems.length} | Night: ${nightDone.length}/${nightItems.length} | Grip: ${effectiveGripReps.toLocaleString()}/1,000 reps`);
  lines.push(`=========================================`);

  return lines.join('\n');
}

/**
 * Generates a clean, instant-copyable text report for a specific day (YYYY-MM-DD)
 * showing Gym + Boxing + Nutrition + Routines when ready for a full unified daily summary.
 */
export function generateDailyReportText(params: {
  dateKey: string;
  userName?: string;
  unit?: string;
  workoutLogs: CompletedSessionLog[];
  boxingLogs: CompletedBoxingLog[];
  nutritionLogs: CompletedNutritionLog[];
  currentMealSystem?: MealSystem | null;
  workoutSystems?: WorkoutSystem[];
  walkingSessions?: WalkingSession[];
  routines?: DailyRoutineItem[];
  handGripReps?: number;
  routineLogs?: CompletedRoutineLog[];
}): string {
  const {
    dateKey,
    userName = 'Osama',
    unit = 'kg',
    workoutLogs,
    boxingLogs,
    nutritionLogs,
    currentMealSystem,
    walkingSessions = [],
    routines = [],
    handGripReps = 0,
    routineLogs = [],
  } = params;

  const readableDate = formatReadableDateKey(dateKey);
  const dayWorkouts = workoutLogs.filter((l) => toLocalDateKey(l.completedAt) === dateKey);
  const dayBoxing = boxingLogs.filter((l) => toLocalDateKey(l.completedAt) === dateKey);
  const savedDayNutrition = nutritionLogs.find((n) => n.date === dateKey);
  const savedRoutineLog = routineLogs.find((r) => r.date === dateKey);
  const isToday = dateKey === getTodayDateKey();
  const dayWalks = walkingSessions.filter((w) => w.date === dateKey);

  const lines: string[] = [];
  lines.push(`=========================================`);
  lines.push(`📋 COMBINED DAILY REPORT — ${userName.toUpperCase()}`);
  lines.push(`Date: ${readableDate}`);
  lines.push(`=========================================`);
  lines.push(``);

  // 1. GYM & BOXING TRAININGS (DONE vs DIDN'T DO)
  lines.push(`1. TRAININGS (DONE vs MISSED)`);
  lines.push(`-----------------------------------------`);

  if (dayWorkouts.length > 0) {
    dayWorkouts.forEach((w) => {
      const timeInfo = (w.startTime || w.endTime)
        ? ` • Time: ${w.startTime || '?'} → ${w.endTime || '?'}`
        : '';
      const vibeInfo = w.sessionVibe ? ` • Vibe: ${w.sessionVibe.toUpperCase()}` : '';
      lines.push(`[DONE] Gym Workout: ${w.dayTitle} (${w.durationMinutes} min${timeInfo} | ${w.totalVolume.toLocaleString()} ${unit}${vibeInfo})`);
      if (w.startTime && w.endTime) {
        lines.push(`  • Timing: Started at ${w.startTime} | Finished at ${w.endTime} (Duration: ${w.durationMinutes} min)`);
      } else if (w.startTime) {
        lines.push(`  • Timing: Started at ${w.startTime} (Duration: ${w.durationMinutes} min)`);
      }
      const doneExercises: string[] = [];
      const skippedExercises: string[] = [];

      w.exercises.forEach((ex) => {
        const completedSets = ex.sets.filter((s) => s.completed);
        const missedSets = ex.sets.length - completedSets.length;
        const exCue =
          ex.cues ||
          (params.workoutSystems || [])
            .flatMap((s) => s.days)
            .flatMap((d) => d.exercises)
            .find(
              (e) =>
                e.id === ex.exerciseId ||
                e.name.toLowerCase() === ex.exerciseName.toLowerCase()
            )?.cues;
        const cueSuffix = exCue ? ` [Cue: "${exCue}"]` : '';
        const warningSuffix = ex.warning ? ` [⚠️ CAUTION WARNING: "${ex.warning}"]` : '';
        const noteSuffix = ex.notes ? ` [Today's Note: "${ex.notes}"]` : '';
        const detailsSuffix = `${cueSuffix}${warningSuffix}${noteSuffix}`;

        if (completedSets.length > 0) {
          const perSetStr = completedSets
            .map((s) => `S${s.setNumber}: ${s.weight}${unit}×${s.reps}`)
            .join(', ');
          doneExercises.push(`  • Done: ${ex.exerciseName} (${perSetStr})${detailsSuffix}`);
          if (missedSets > 0) {
            skippedExercises.push(`  • Skipped Sets: ${ex.exerciseName} (${missedSets} set${missedSets > 1 ? 's' : ''} not done)`);
          }
        } else {
          skippedExercises.push(`  • Didn't Do: ${ex.exerciseName} (0/${ex.sets.length} sets)${detailsSuffix}`);
        }
      });

      if (doneExercises.length > 0) {
        lines.push(...doneExercises);
      }
      if (skippedExercises.length > 0) {
        lines.push(...skippedExercises);
      }
      if (w.userNotes) {
        lines.push(`  • Workout Note: "${w.userNotes}"`);
      }
      if (w.overloadNotes && w.overloadNotes.length > 0) {
        lines.push(`  • Progressive Overload Milestones:`);
        w.overloadNotes.forEach((note) => lines.push(`    - ${note}`));
      }
    });
  } else {
    lines.push(`[DIDN'T DO] Gym Workout: No gym workout logged on this day.`);
    if (isToday && params.workoutSystems && params.workoutSystems.length > 0) {
      const currentSys = params.workoutSystems.find((s) => s.isCurrent) || params.workoutSystems[0];
      const scheduledDayId = currentSys?.weeklySchedule?.[new Date().getDay()]?.linkedDayId;
      const activeDay =
        (scheduledDayId ? currentSys?.days.find((d) => d.id === scheduledDayId) : undefined) ||
        currentSys?.days[0];
      const plannedActive = activeDay?.exercises.filter((ex) => !ex.disabled) || [];
      if (activeDay && plannedActive.length > 0) {
        lines.push(`  Planned Routine (${activeDay.title}):`);
        plannedActive.forEach((ex) => {
          const cue = ex.cues ? ` [Cue: "${ex.cues}"]` : '';
          const note = ex.notes ? ` [Today's Note: "${ex.notes}"]` : '';
          const warn = ex.warning ? ` [⚠️ CAUTION: "${ex.warning}"]` : '';
          lines.push(`  • Planned: ${ex.name} (${ex.targetSets} sets × ${ex.targetReps} reps @ ${ex.defaultWeight}${unit})${cue}${warn}${note}`);
        });
      }
    }
  }

  lines.push(``);

  if (dayBoxing.length > 0) {
    dayBoxing.forEach((b) => {
      const kind = getBoxingSessionKind(b);
      const versionTag =
        kind === 'speed' ? 'Speed Boxing' : kind === 'default' ? 'Default Boxing' : 'Boxing';
      const modeLabel = b.mode === 'partner' ? 'Partner Session' : 'Solo Session';
      const windowStr = b.startTime && b.endTime ? ` | ${b.startTime} → ${b.endTime}` : '';
      lines.push(`[DONE] ${versionTag}: ${b.workoutName} (${modeLabel}${windowStr} | ${b.durationMinutes} min | ${b.totalRoundsCompleted} rounds)`);
      b.drills.forEach((d) => {
        const comboStr = d.comboOrCues ? ` [Focus/Combo: "${d.comboOrCues}"]` : '';
        const warningStr = d.warning ? ` [⚠️ CAUTION: "${d.warning}"]` : '';
        const noteStr = d.notes ? ` [Today's Note: "${d.notes}"]` : '';
        const detailsSuffix = `${comboStr}${warningStr}${noteStr}`;
        const progressMetric = d.repsSummary
          ? `${d.roundsCompleted}/${d.totalRounds} sets · ${d.repsSummary}`
          : `${d.roundsCompleted}/${d.totalRounds} rounds`;
        if (d.roundsCompleted >= d.totalRounds && d.totalRounds > 0) {
          lines.push(`  • Done: ${d.drillName} (${progressMetric})${detailsSuffix}`);
        } else if (d.roundsCompleted > 0) {
          lines.push(`  • Partial: ${d.drillName} (${progressMetric} done, ${d.totalRounds - d.roundsCompleted} skipped)${detailsSuffix}`);
        } else {
          lines.push(`  • Didn't Do: ${d.drillName} (0/${d.totalRounds} ${d.repsSummary ? `sets · ${d.repsSummary}` : 'rounds'})${detailsSuffix}`);
        }

        if (d.roundDetails && d.roundDetails.some((r) => r.focusCombo || r.notes)) {
          d.roundDetails.forEach((r) => {
            if (r.focusCombo || r.notes) {
              const rCombo = r.focusCombo ? ` Combo: "${r.focusCombo}"` : '';
              const rNote = r.notes ? ` Note: "${r.notes}"` : '';
              lines.push(`    - Round ${r.roundNumber} (${r.completed ? 'Done' : 'Skipped'}):${rCombo}${rNote}`);
            }
          });
        }
      });
      if (b.userNotes) {
        lines.push(`  • Boxing Note: "${b.userNotes}"`);
      }
    });
  } else {
    lines.push(`[DIDN'T DO] Boxing Training: No boxing session logged on this day.`);
  }

  lines.push(``);

  // 2. NUTRITION: MEALS EATEN vs PENDING / SKIPPED
  lines.push(`2. NUTRITION (MEALS & REPLACEMENTS)`);
  lines.push(`-----------------------------------------`);

  if (savedDayNutrition) {
    lines.push(`Status: Day Completed & Saved (${savedDayNutrition.mealsCompletedCount}/${savedDayNutrition.totalMealsCount} meals eaten)`);
    savedDayNutrition.meals.forEach((m) => {
      const statusTag = m.completed ? '[ATE]' : '[SKIPPED/FORGOTTEN]';
      const optStr = m.selectedOptionTitle ? ` (${m.selectedOptionTitle})` : '';
      const mealNote =
        m.notes ||
        (isToday
          ? currentMealSystem?.meals.find((cm) => cm.id === m.mealId || cm.name === m.mealName)?.notes
          : undefined);
      const noteStr = mealNote ? ` [Note: "${mealNote}"]` : '';
      lines.push(`  ${statusTag} ${m.mealName} [${m.scheduledTime}]${optStr}${noteStr}`);
      const eatenFoods = m.foods.filter((f) => f.consumed);
      if (eatenFoods.length > 0) {
        lines.push(`    • Foods Eaten: ${eatenFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
      }
      const missedFoods = m.foods.filter((f) => !f.consumed);
      if (missedFoods.length > 0) {
        lines.push(`    • Foods Skipped: ${missedFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
      }
    });
  } else if (isToday && currentMealSystem) {
    lines.push(`Status: Day in Progress (Unfinished meals are pending, not skipped)`);
    currentMealSystem.meals.forEach((m) => {
      const selectedOpt = m.options?.find((o) => o.id === m.selectedOptionId);
      const isComplete = m.consumed || (m.foods.length > 0 && m.foods.every((f) => f.consumed));
      const hasPartial = !isComplete && m.foods.some((f) => f.consumed);
      const statusTag = isComplete ? '[ATE]' : hasPartial ? '[PARTIAL]' : '[PENDING LATER TODAY]';
      const optStr = selectedOpt ? ` — Choice: ${selectedOpt.title}` : '';
      const noteStr = m.notes ? ` [Note: "${m.notes}"]` : '';
      lines.push(`  ${statusTag} ${m.name} [${m.scheduledTime}]${optStr}${noteStr}`);
      const eatenFoods = m.foods.filter((f) => f.consumed);
      if (hasPartial && eatenFoods.length > 0) {
        lines.push(`    • Foods Eaten: ${eatenFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
      }
      if (hasPartial) {
        const remainingFoods = m.foods.filter((f) => !f.consumed);
        if (remainingFoods.length > 0) {
          lines.push(`    • Remaining: ${remainingFoods.map((f) => `${f.name} (${f.portion})`).join(', ')}`);
        }
      }
    });
  } else {
    lines.push(`  • No nutrition log saved for this date.`);
  }

  lines.push(``);

  // 3. WATER, SUPPLEMENTS & WALKING
  lines.push(`3. WATER, SUPPLEMENTS & WALKING`);
  lines.push(`-----------------------------------------`);

  if (savedDayNutrition || isToday) {
    const waterGlasses = savedDayNutrition
      ? savedDayNutrition.waterGlasses
      : currentMealSystem?.waterCount ?? 0;
    const waterTarget = savedDayNutrition
      ? savedDayNutrition.waterTarget
      : currentMealSystem?.waterTarget ?? 8;
    const remainingGlasses = Math.max(0, waterTarget - waterGlasses);

    lines.push(
      `Water: ${waterGlasses}/${waterTarget} glasses (${waterGlasses * 250} ml)${
        remainingGlasses === 0
          ? ' — Goal Hit! 💧'
          : savedDayNutrition
          ? ` — Missed ${remainingGlasses} glass${remainingGlasses > 1 ? 'es' : ''}`
          : ` (${remainingGlasses} glass${remainingGlasses > 1 ? 'es' : ''} remaining today)`
      }`
    );
  } else {
    lines.push(`Water: No hydration log saved for this date.`);
  }

  const supsSource = savedDayNutrition
    ? savedDayNutrition.supplements
    : isToday && currentMealSystem
    ? (currentMealSystem.supplements || []).map((s) => ({
        name: s.name,
        taken: s.taken,
      }))
    : [];

  if (supsSource.length > 0) {
    const takenSups = supsSource.filter((s) => s.taken).map((s) => s.name);
    const missedSups = supsSource.filter((s) => !s.taken).map((s) => s.name);
    lines.push(`Supplements Taken: ${takenSups.length > 0 ? takenSups.join(', ') : 'None'}`);
    if (missedSups.length > 0) {
      lines.push(
        `${savedDayNutrition ? 'Supplements Missed' : 'Pending Supplements'}: ${missedSups.join(', ')}`
      );
    }
  }

  if (dayWalks.length > 0) {
    const totalSteps = dayWalks.reduce((acc, w) => acc + w.steps, 0);
    const totalKm = dayWalks.reduce((acc, w) => acc + w.distanceKm, 0);
    lines.push(
      `Walking / Cardio: ${totalSteps.toLocaleString()} steps (${totalKm.toFixed(1)} km across ${dayWalks.length} walk${dayWalks.length > 1 ? 's' : ''})`
    );
  }

  // 4. BODY WEIGHT, SLEEP & WAKE SCHEDULE
  const { wakeTime, sleepTime, morningWeight } = resolveSleepAndWeightForDate({
    dateKey,
    isToday,
    savedDayNutrition,
    currentMealSystem,
  });

  const sleepDuration = calculateSleepDuration(sleepTime, wakeTime);

  if (isToday || wakeTime || sleepTime || morningWeight !== undefined) {
    lines.push(``);
    lines.push(`4. BODY WEIGHT & SLEEP SCHEDULE (LAST NIGHT & TODAY)`);
    lines.push(`-----------------------------------------`);
    if (morningWeight !== undefined) {
      lines.push(`• Morning Weight: ${morningWeight} ${unit}`);
    } else {
      lines.push(`• Morning Weight: Not logged today (optional)`);
    }
    if (sleepTime) lines.push(`• Slept At (Night Before): ${sleepTime}`);
    lines.push(`• Wake-Up Time (Today): ${wakeTime || 'Not logged yet'}`);
    if (sleepDuration) lines.push(`• Total Sleep Duration: ${sleepDuration.formatted}`);
  }

  // 5. DAILY ROUTINES & HAND GRIP REPS
  const hasTodayLiveRoutines = isToday && (routines.length > 0 || handGripReps > 0);
  if (savedRoutineLog || hasTodayLiveRoutines) {
    lines.push(``);
    lines.push(`5. DAILY ROUTINES & HAND GRIP (MORNING & NIGHT)`);
    lines.push(`-----------------------------------------`);
    const activeGripReps = savedRoutineLog ? savedRoutineLog.handGripReps : handGripReps;
    const target = 1000;
    const max = 2000;
    const gripStatus = activeGripReps >= max
      ? `🏆 Maximum 2,000 reps reached (100% of max)`
      : activeGripReps >= target
      ? `🎯 Target achieved (${activeGripReps.toLocaleString()} / 1,000 reps)`
      : activeGripReps > 0
      ? `⚡ ${activeGripReps.toLocaleString()} / 1,000 reps (${(target - activeGripReps).toLocaleString()} remaining)`
      : `0 / 1,000 reps recorded today`;
    lines.push(`• Hand Grip Reps: ${gripStatus}`);

    if (savedRoutineLog) {
      lines.push(`• Saved Progress: Morning ${savedRoutineLog.morningCompletedCount}/${savedRoutineLog.morningTotalCount} | Night ${savedRoutineLog.nightCompletedCount}/${savedRoutineLog.nightTotalCount}`);
      savedRoutineLog.items.forEach((item) => {
        const status = item.completed ? '[DONE]' : '[DIDN\'T DO]';
        const note = item.notes ? ` [Note: "${item.notes}"]` : '';
        const cue = item.cues ? ` [Cue: "${item.cues}"]` : '';
        const warn = item.warning ? ` [⚠️ CAUTION: "${item.warning}"]` : '';
        lines.push(`  ${status} ${item.title} (${item.category.toUpperCase()})${cue}${note}${warn}`);
      });
      if (savedRoutineLog.userNotes) {
        lines.push(`  • Routine Note: "${savedRoutineLog.userNotes}"`);
      }
    } else if (hasTodayLiveRoutines) {
      const morningItems = routines.filter((r) => r.routineType === 'morning');
      const nightItems = routines.filter((r) => r.routineType === 'night');
      if (morningItems.length > 0) {
        const mDone = morningItems.filter((r) => r.completed).length;
        lines.push(`• Morning Routine: ${mDone}/${morningItems.length} movements completed`);
        morningItems.forEach((item) => {
          const status = item.completed ? '[DONE]' : '[DIDN\'T DO]';
          const metricParts: string[] = [];
          if (item.targetSets && item.targetReps) metricParts.push(`${item.targetSets}×${item.targetReps}`);
          else if (item.targetReps) metricParts.push(`${item.targetReps} reps`);
          if (item.weight) metricParts.push(`${item.weight}${unit}`);
          if (item.durationMinutes) metricParts.push(`${item.durationMinutes}m`);
          else if (item.durationSeconds) metricParts.push(`${item.durationSeconds}s`);
          const metricStr = metricParts.length > 0 ? ` · ${metricParts.join(' ')}` : '';
          const note = item.notes ? ` [Note: "${item.notes}"]` : '';
          const cue = item.cues ? ` [Cue: "${item.cues}"]` : '';
          const warn = item.warning ? ` [⚠️ CAUTION: "${item.warning}"]` : '';
          lines.push(`  ${status} ${item.title} (${item.category.toUpperCase()}${metricStr})${cue}${note}${warn}`);
        });
      }
      if (nightItems.length > 0) {
        const nDone = nightItems.filter((r) => r.completed).length;
        lines.push(`• Night Routine: ${nDone}/${nightItems.length} movements completed`);
        nightItems.forEach((item) => {
          const status = item.completed ? '[DONE]' : '[DIDN\'T DO]';
          const metricParts: string[] = [];
          if (item.targetSets && item.targetReps) metricParts.push(`${item.targetSets}×${item.targetReps}`);
          else if (item.targetReps) metricParts.push(`${item.targetReps} reps`);
          if (item.weight) metricParts.push(`${item.weight}${unit}`);
          if (item.durationMinutes) metricParts.push(`${item.durationMinutes}m`);
          else if (item.durationSeconds) metricParts.push(`${item.durationSeconds}s`);
          const metricStr = metricParts.length > 0 ? ` · ${metricParts.join(' ')}` : '';
          const note = item.notes ? ` [Note: "${item.notes}"]` : '';
          const cue = item.cues ? ` [Cue: "${item.cues}"]` : '';
          const warn = item.warning ? ` [⚠️ CAUTION: "${item.warning}"]` : '';
          lines.push(`  ${status} ${item.title} (${item.category.toUpperCase()}${metricStr})${cue}${note}${warn}`);
        });
      }
    }
  } else if (isToday) {
    lines.push(``);
    lines.push(`5. DAILY ROUTINES & HAND GRIP (MORNING & NIGHT)`);
    lines.push(`-----------------------------------------`);
    lines.push(`• No routines or hand grip reps logged today yet.`);
  }

  return lines.join('\n');
}

export function generateAIPromptMarkdown(
  logs: CompletedSessionLog[],
  userName: string = 'Osama',
  unit: string = 'kg',
  boxingLogs: CompletedBoxingLog[] = [],
  nutritionLogs: CompletedNutritionLog[] = [],
  currentMealSystem?: MealSystem | null,
  walkingSessions: WalkingSession[] = [],
  workoutSystems: WorkoutSystem[] = [],
  routineLogs: CompletedRoutineLog[] = [],
  routines: DailyRoutineItem[] = [],
  handGripReps: number = 0
): string {
  const todayReport = generateDailyReportText({
    dateKey: getTodayDateKey(),
    userName,
    unit,
    workoutLogs: logs,
    boxingLogs,
    nutritionLogs,
    currentMealSystem,
    workoutSystems,
    walkingSessions,
    routines,
    handGripReps,
    routineLogs,
  });

  let md = `# FULL TRAINING & NUTRITION REPORT FOR ${userName.toUpperCase()}\n\n`;
  md += `${todayReport}\n\n`;
  md += `---\n\n`;
  md += `## RECENT GYM SESSIONS (${logs.length}):\n\n`;

  logs.slice(0, 10).forEach((session, sIdx) => {
    const sDate = new Date(session.completedAt).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    md += `### Session ${sIdx + 1}: ${session.dayTitle} (${sDate})\n`;
    const vibeStr = session.sessionVibe ? ` | **Feel:** ${session.sessionVibe}` : '';
    md += `- **Program:** ${session.systemName} | **Duration:** ${session.durationMinutes} min | **Volume:** ${session.totalVolume.toLocaleString()} ${unit}${vibeStr}\n`;
    if (session.userNotes) {
      md += `- **Notes:** "${session.userNotes}"\n`;
    }

    session.exercises.forEach((ex, exIdx) => {
      const doneSets = ex.sets.filter((s) => s.completed);
      const missedCount = ex.sets.length - doneSets.length;
      const setsStr = doneSets
        .map((s) => `Set ${s.setNumber}: ${s.weight}${unit} × ${s.reps}`)
        .join(' | ');
      const exCue =
        ex.cues ||
        workoutSystems
          .flatMap((s) => s.days)
          .flatMap((d) => d.exercises)
          .find(
            (e) =>
              e.id === ex.exerciseId ||
              e.name.toLowerCase() === ex.exerciseName.toLowerCase()
          )?.cues;
      const cueStr = exCue ? ` — *Form Cue: "${exCue}"*` : '';
      const noteStr = ex.notes ? ` — *Session Note: "${ex.notes}"*` : '';
      md += `${exIdx + 1}. **${ex.exerciseName}**: ${setsStr || 'Skipped (0 sets)'}${
        missedCount > 0 && doneSets.length > 0 ? ` (${missedCount} set skipped)` : ''
      }${cueStr}${noteStr}\n`;
    });
    md += `\n`;
  });

  if (boxingLogs && boxingLogs.length > 0) {
    md += `---\n\n`;
    md += `## RECENT BOXING SESSIONS (${boxingLogs.length}):\n\n`;
    boxingLogs.slice(0, 10).forEach((bSession, bIdx) => {
      const bDate = new Date(bSession.completedAt).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      md += `### Boxing ${bIdx + 1}: ${bSession.workoutName} (${bDate})\n`;
      md += `- **Mode:** ${bSession.mode === 'partner' ? 'Partner' : 'Solo'} | **Duration:** ${bSession.durationMinutes} min | **Rounds:** ${bSession.totalRoundsCompleted}\n`;
      bSession.drills.forEach((d, dIdx) => {
        const comboStr = d.comboOrCues ? ` — *Focus/Combo: "${d.comboOrCues}"*` : '';
        const warningStr = d.warning ? ` — *⚠️ Caution: "${d.warning}"*` : '';
        const noteStr = d.notes ? ` — *Session Note: "${d.notes}"*` : '';
        md += `${dIdx + 1}. **${d.drillName}**: ${d.roundsCompleted}/${d.totalRounds} rounds (${Math.round(d.roundDurationSeconds / 60)}m)${comboStr}${warningStr}${noteStr}\n`;
      });
      md += `\n`;
    });
  }

  if (nutritionLogs && nutritionLogs.length > 0) {
    md += `---\n\n`;
    md += `## SAVED NUTRITION DAYS (${nutritionLogs.length}):\n\n`;
    nutritionLogs.slice(0, 10).forEach((nLog) => {
      md += `### ${formatReadableDateKey(nLog.date)}\n`;
      md += `- **Meals (${nLog.mealsCompletedCount}/${nLog.totalMealsCount} Completed):**\n`;
      nLog.meals.forEach((m) => {
        const status = m.completed ? '✓ Ate' : '✗ Skipped';
        const opt = m.selectedOptionTitle ? ` (${m.selectedOptionTitle})` : '';
        const mealNote =
          m.notes ||
          currentMealSystem?.meals.find(
            (cm) => cm.id === m.mealId || cm.name === m.mealName
          )?.notes;
        const noteStr = mealNote ? ` — *Note: "${mealNote}"*` : '';
        md += `  - ${status}: **${m.mealName}** [${m.scheduledTime}]${opt}${noteStr}\n`;
      });
      md += `- **Water Drank:** ${nLog.waterGlasses}/${nLog.waterTarget} glasses (${nLog.waterGlasses * 250} ml)\n\n`;
    });
  }

  return md;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  // 1. Try modern navigator.clipboard
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      console.warn('navigator.clipboard.writeText failed, using fallback', e);
    }
  }

  // 2. Fallback to hidden textarea with execCommand
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      textarea.setAttribute('readonly', '');
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      const successful = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (successful) return true;
    } catch (err) {
      console.error('execCommand copy fallback failed', err);
    }
  }

  return false;
}

export function downloadFile(content: string, filename: string, mimeType: string) {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Keep object URL alive for 60 seconds so mobile browsers have time to finish downloading
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }, 60000);
  } catch (e) {
    console.error('Failed to download file:', e);
  }
}


export function downloadLogsAsJSON(
  logs: CompletedSessionLog[],
  userName: string = 'Osama',
  boxingLogs: CompletedBoxingLog[] = [],
  nutritionLogs: CompletedNutritionLog[] = [],
  workoutSystems: WorkoutSystem[] = [],
  mealSystems: MealSystem[] = [],
  routineLogs: CompletedRoutineLog[] = []
) {
  const data = {
    exportedFor: userName,
    exportedAt: new Date().toISOString(),
    format: 'AI-Studio-Gym-Analytics-v2',
    workoutLogs: logs,
    boxingLogs,
    nutritionLogs,
    routineLogs,
    currentWorkoutSystems: workoutSystems,
    currentMealSystems: mealSystems,
  };
  const jsonStr = JSON.stringify(data, null, 2);
  downloadFile(
    jsonStr,
    `osama_full_logs_${new Date().toISOString().slice(0, 10)}.json`,
    'application/json'
  );
}

export function downloadLogsAsMarkdown(
  logs: CompletedSessionLog[],
  userName: string = 'Osama',
  unit: string = 'kg',
  boxingLogs: CompletedBoxingLog[] = [],
  nutritionLogs: CompletedNutritionLog[] = [],
  currentMealSystem?: MealSystem | null,
  workoutSystems: WorkoutSystem[] = [],
  routineLogs: CompletedRoutineLog[] = [],
  walkingSessions: WalkingSession[] = [],
  routines: DailyRoutineItem[] = [],
  handGripReps: number = 0
) {
  const md = generateAIPromptMarkdown(
    logs,
    userName,
    unit,
    boxingLogs,
    nutritionLogs,
    currentMealSystem,
    walkingSessions,
    workoutSystems,
    routineLogs,
    routines,
    handGripReps
  );
  downloadFile(
    md,
    `osama_report_${new Date().toISOString().slice(0, 10)}.md`,
    'text/markdown'
  );
}

export function downloadLogsAsCSV(logs: CompletedSessionLog[], unit: string = 'kg') {
  const rows: string[] = [];
  rows.push(
    ['Date', 'System', 'Day', 'Exercise', 'Category', 'Set', `Weight (${unit})`, 'Reps', 'Completed', 'Volume'].join(',')
  );

  logs.forEach((session) => {
    const dateStr = session.completedAt.slice(0, 10);
    session.exercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        const vol = s.completed ? s.weight * s.reps : 0;
        rows.push(
          [
            `"${dateStr}"`,
            `"${session.systemName.replace(/"/g, '""')}"`,
            `"${session.dayTitle.replace(/"/g, '""')}"`,
            `"${ex.exerciseName.replace(/"/g, '""')}"`,
            `"${ex.category}"`,
            s.setNumber,
            s.weight,
            s.reps,
            s.completed ? 'YES' : 'NO',
            vol,
          ].join(',')
        );
      });
    });
  });

  downloadFile(
    rows.join('\n'),
    `osama_workouts_${new Date().toISOString().slice(0, 10)}.csv`,
    'text/csv'
  );
}

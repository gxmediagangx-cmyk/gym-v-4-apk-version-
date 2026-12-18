import type {
  BoxingDrill,
  BoxingWorkout,
  DailyRoutineItem,
  Exercise,
  WorkoutDay,
  WorkoutSystem,
} from './types';

export interface RoutineWarningMeta {
  createdDateKey: string;
  sessionId: string;
}

export type RoutineWarningMetaMap = Record<string, RoutineWarningMeta>;

const STOCK_ROUTINE_NOTES_TO_CONCISE_CUES: Record<string, string> = {
  'Hamstrings, hip flexors, thoracic spine rotations, shoulder dislocates & mobility':
    '• Hamstrings & hip flexors\n• Thoracic rotations & shoulder dislocates',
  'Planks (60s), Hanging Leg Raises (15 reps), and Bicycle Crunches (20 reps)':
    '• Plank: 60s hold\n• Hanging Leg Raises: 15 reps\n• Bicycle Crunches: 20 reps',
  '500 to 1,000 rope skips for cardio activation, calf elasticity & rhythm':
    '• 500–1,000 skips · Light balls of feet\n• Focus on calf elasticity & steady rhythm',
  'Cat-Cow, Child’s Pose, Pigeon pose, and seated hamstring stretch':
    "• Cat-Cow & Child's Pose\n• Pigeon pose & seated hamstring stretch",
  "Cat-Cow, Child's Pose, Pigeon pose, and seated hamstring stretch":
    "• Cat-Cow & Child's Pose\n• Pigeon pose & seated hamstring stretch",
  'Deep barefoot primal squat hold with chest tall to open hips, ankles & lower back':
    '• Barefoot deep squat hold · Chest tall\n• Open hips, ankles & decompress lower back',
  'Slow diaphragmatic belly breathing with light stomach vacuum holds before sleep':
    '• Slow nasal belly breathing\n• Light stomach vacuum holds before sleep',
};

/**
 * Separates legacy static how-to cues accidentally stored inside `notes` on DailyRoutineItems
 * into concise permanent `cues` while leaving real user session notes intact.
 */
export function migrateRoutineCuesFromNotes(routines: DailyRoutineItem[]): {
  routines: DailyRoutineItem[];
  migrated: boolean;
} {
  let migrated = false;
  const updated = routines.map((item) => {
    const rawNotes = item.notes?.trim();
    if (!item.cues && rawNotes) {
      const stockMapped = STOCK_ROUTINE_NOTES_TO_CONCISE_CUES[rawNotes];
      if (stockMapped) {
        migrated = true;
        return {
          ...item,
          cues: stockMapped,
          notes: undefined,
        };
      }
      if (rawNotes.startsWith('Target:') || rawNotes.includes('•')) {
        migrated = true;
        return {
          ...item,
          cues: rawNotes,
          notes: undefined,
        };
      }
    }
    return item;
  });
  return { routines: updated, migrated };
}

/**
 * Separates legacy cue strings stored inside `Exercise.notes` without erasing user-written notes.
 */
export function migrateGymExerciseCuesFromNotes(systems: WorkoutSystem[]): {
  systems: WorkoutSystem[];
  migrated: boolean;
} {
  let migrated = false;
  const updated = systems.map((sys) => ({
    ...sys,
    days: sys.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((ex) => {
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

function normalizeTextForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/[•\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Separates legacy static cues or accidental exact/prefix cue duplicates out of
 * temporary `BoxingDrill.notes` into permanent `comboOrCues`, preserving real user notes.
 */
export function migrateBoxingDrillCuesFromNotes(workouts: BoxingWorkout[]): {
  workouts: BoxingWorkout[];
  migrated: boolean;
} {
  let migrated = false;
  const updated = workouts.map((workout) => ({
    ...workout,
    drills: workout.drills.map((drill) => {
      const rawNotes = drill.notes?.trim();
      if (!rawNotes) return drill;

      const rawCombo = drill.comboOrCues?.trim();
      if (rawCombo) {
        const normNotes = normalizeTextForComparison(rawNotes);
        const normCombo = normalizeTextForComparison(rawCombo);
        if (normNotes && normNotes === normCombo) {
          migrated = true;
          return {
            ...drill,
            notes: undefined,
          };
        }
        return drill;
      }

      if (rawNotes.startsWith('Target:') || rawNotes.includes('•')) {
        migrated = true;
        return {
          ...drill,
          comboOrCues: rawNotes,
          notes: undefined,
        };
      }

      return drill;
    }),
  }));

  return { workouts: updated, migrated };
}

/**
 * Resets temporary pre-training/session `notes` when rolling into a new fitness day (after 5:00 AM),
 * while strictly preserving permanent `cues`, `comboOrCues`, `focusCombo`, and active caution `warning`s.
 */
export function rolloverTemporaryNotesForNewDay(params: {
  workoutSystems: WorkoutSystem[];
  boxingWorkouts: BoxingWorkout[];
  dailyRoutines: DailyRoutineItem[];
  lastDateKey: string | null | undefined;
  todayDateKey: string;
}): {
  shouldClearDrafts: boolean;
  nextLastDateKey: string;
  workoutsChanged: boolean;
  boxingChanged: boolean;
  routinesChanged: boolean;
  workoutSystems: WorkoutSystem[];
  boxingWorkouts: BoxingWorkout[];
  dailyRoutines: DailyRoutineItem[];
} {
  const { workoutSystems, boxingWorkouts, dailyRoutines, lastDateKey, todayDateKey } = params;

  if (!lastDateKey) {
    return {
      shouldClearDrafts: false,
      nextLastDateKey: todayDateKey,
      workoutsChanged: false,
      boxingChanged: false,
      routinesChanged: false,
      workoutSystems,
      boxingWorkouts,
      dailyRoutines,
    };
  }

  if (lastDateKey === todayDateKey) {
    return {
      shouldClearDrafts: false,
      nextLastDateKey: todayDateKey,
      workoutsChanged: false,
      boxingChanged: false,
      routinesChanged: false,
      workoutSystems,
      boxingWorkouts,
      dailyRoutines,
    };
  }

  let workoutsChanged = false;
  const nextWorkoutSystems: WorkoutSystem[] = workoutSystems.map((sys) => ({
    ...sys,
    days: sys.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((ex) => {
        if (ex.notes && ex.notes.trim().length > 0) {
          workoutsChanged = true;
          return { ...ex, notes: '' };
        }
        return ex;
      }),
    })),
  }));

  let boxingChanged = false;
  const nextBoxingWorkouts: BoxingWorkout[] = boxingWorkouts.map((w) => ({
    ...w,
    drills: w.drills.map((d) => {
      const hasDrillNotes = Boolean(d.notes && d.notes.trim().length > 0);
      const hasRoundNotes = d.rounds.some((r) => Boolean(r.notes && r.notes.trim().length > 0));
      if (!hasDrillNotes && !hasRoundNotes) return d;
      boxingChanged = true;
      return {
        ...d,
        notes: undefined,
        rounds: d.rounds.map((r) => (r.notes ? { ...r, notes: undefined } : r)),
      };
    }),
  }));

  let routinesChanged = false;
  const nextDailyRoutines: DailyRoutineItem[] = dailyRoutines.map((item) => {
    const hasNotes = Boolean(item.notes && item.notes.trim().length > 0);
    const hasSetNotes = item.sets?.some((s) => Boolean(s.notes && s.notes.trim().length > 0));
    if (!hasNotes && !hasSetNotes) return item;
    routinesChanged = true;
    return {
      ...item,
      notes: undefined,
      sets: item.sets?.map((s) => (s.notes ? { ...s, notes: undefined } : s)),
    };
  });

  return {
    shouldClearDrafts: true,
    nextLastDateKey: todayDateKey,
    workoutsChanged,
    boxingChanged,
    routinesChanged,
    workoutSystems: nextWorkoutSystems,
    boxingWorkouts: nextBoxingWorkouts,
    dailyRoutines: nextDailyRoutines,
  };
}

/**
 * Resolves Gym Exercise warnings & resets temporary session notes upon saving a completed gym session:
 * - Temporary `notes` always clears to `''` (`cues` stays intact).
 * - Caution `warning` created inside THIS session stays protected for the next cycle;
 *   warnings from a prior session on this matching day/variant auto-clear now that you trained again.
 */
export function resolveGymExercisesOnSessionComplete(params: {
  exercises: Exercise[];
  day: Pick<WorkoutDay, 'id' | 'hasVariations'>;
  completedLogId: string;
  completedVariant?: 'session1' | 'session2';
}): Exercise[] {
  const { exercises, day, completedLogId, completedVariant } = params;
  return exercises.map((ex) => {
    let updatedWarning = ex.warning;
    let updatedWarningCreatedAt = ex.warningCreatedAt;
    let updatedWarningCreatedDayId = ex.warningCreatedDayId;
    let updatedWarningCreatedVariant = ex.warningCreatedVariant;
    let updatedWarningSessionLogId = ex.warningSessionLogId;

    if (ex.warning) {
      const isCreatedInThisSession = ex.warningSessionLogId === completedLogId;
      const isMatchingDay = !ex.warningCreatedDayId || ex.warningCreatedDayId === day.id;
      const isMatchingVariant =
        !day.hasVariations ||
        !ex.warningCreatedVariant ||
        ex.warningCreatedVariant === completedVariant;

      if (!isCreatedInThisSession && isMatchingDay && isMatchingVariant) {
        updatedWarning = undefined;
        updatedWarningCreatedAt = undefined;
        updatedWarningCreatedDayId = undefined;
        updatedWarningCreatedVariant = undefined;
        updatedWarningSessionLogId = undefined;
      }
    }

    return {
      ...ex,
      notes: '',
      warning: updatedWarning,
      warningCreatedAt: updatedWarningCreatedAt,
      warningCreatedDayId: updatedWarningCreatedDayId,
      warningCreatedVariant: updatedWarningCreatedVariant,
      warningSessionLogId: updatedWarningSessionLogId,
      sets: ex.sets.map((s) => ({ ...s, completed: false })),
    };
  });
}

/**
 * Resolves Boxing Drill warnings, resets temporary session notes, and unchecks completed rounds
 * upon completing a Boxing session:
 * - Temporary `notes` (and per-round notes) reset (`comboOrCues` & `focusCombo` stay intact).
 * - Caution `warning` created during THIS session stays visible for your next matching boxing session;
 *   warnings from an earlier session for this workout auto-clear now that you trained again.
 */
export function resolveBoxingDrillsOnSessionComplete(params: {
  drills: BoxingDrill[];
  completedWorkoutId: string;
  currentSessionLogId: string;
}): BoxingDrill[] {
  const { drills, completedWorkoutId, currentSessionLogId } = params;
  return drills.map((d) => {
    let updatedWarning = d.warning;
    let updatedWarningCreatedAt = d.warningCreatedAt;
    let updatedWarningCreatedWorkoutId = d.warningCreatedWorkoutId;
    let updatedWarningSessionLogId = d.warningSessionLogId;

    if (d.warning) {
      const isCreatedInThisSession = d.warningSessionLogId === currentSessionLogId;
      const isMatchingWorkout =
        !d.warningCreatedWorkoutId || d.warningCreatedWorkoutId === completedWorkoutId;

      if (!isCreatedInThisSession && isMatchingWorkout) {
        updatedWarning = undefined;
        updatedWarningCreatedAt = undefined;
        updatedWarningCreatedWorkoutId = undefined;
        updatedWarningSessionLogId = undefined;
      }
    }

    return {
      ...d,
      notes: undefined,
      warning: updatedWarning,
      warningCreatedAt: updatedWarningCreatedAt,
      warningCreatedWorkoutId: updatedWarningCreatedWorkoutId,
      warningSessionLogId: updatedWarningSessionLogId,
      rounds: d.rounds.map((r) => ({
        ...r,
        notes: undefined,
        completed: false,
      })),
    };
  });
}

/**
 * Resolves Daily Routine warnings on save:
 * - Protects warnings created/edited today during the current cycle so Morning save doesn't wipe a warning before Night.
 * - Clears any warning that originated on a prior fitness day once the user completes & saves routines again today.
 */
export function resolveRoutineWarningsOnSave(params: {
  routines: DailyRoutineItem[];
  warningMeta: RoutineWarningMetaMap;
  todayDateKey: string;
  currentSessionId: string;
}): {
  routines: DailyRoutineItem[];
  nextWarningMeta: RoutineWarningMetaMap;
  clearedCount: number;
} {
  const { routines, warningMeta, todayDateKey, currentSessionId } = params;
  const nextWarningMeta: RoutineWarningMetaMap = { ...warningMeta };
  let clearedCount = 0;

  const nextRoutines = routines.map((item) => {
    if (!item.warning) {
      if (nextWarningMeta[item.id]) {
        delete nextWarningMeta[item.id];
      }
      return item;
    }

    const meta = nextWarningMeta[item.id];
    const isFromPriorDay = Boolean(
      meta?.createdDateKey && meta.createdDateKey !== todayDateKey
    );
    const isFromPriorSessionSameDay = Boolean(
      meta && meta.createdDateKey === todayDateKey && meta.sessionId !== currentSessionId
    );

    if (isFromPriorDay || (!meta && !item.warning.trim())) {
      clearedCount += 1;
      delete nextWarningMeta[item.id];
      return { ...item, warning: undefined };
    }

    if (!meta && isFromPriorSessionSameDay === false) {
      // Legacy routine warning with no tracked creation date: preserve for one cycle then clear next day
      nextWarningMeta[item.id] = {
        createdDateKey: todayDateKey,
        sessionId: currentSessionId,
      };
    }

    return item;
  });

  return { routines: nextRoutines, nextWarningMeta, clearedCount };
}

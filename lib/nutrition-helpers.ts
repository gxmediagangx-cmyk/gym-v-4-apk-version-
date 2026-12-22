import type { Meal, MealOption, MealSystem } from './types';

export const NUTRITION_PLAN_MIGRATION_FLAG_V2 = 'osama_migrated_nutrition_plan_v2';
export const NUTRITION_PLAN_MIGRATION_FLAG_V3 = 'osama_migrated_nutrition_plan_v3';

export const STANDARD_DEFAULT_ROUTINE_IDS = [
  'routine-day-training',
  'routine-night-training',
  'routine-rest-day',
] as const;

export const STANDARD_DEFAULT_MEAL_PREFIXES = ['m-day-', 'm-night-', 'm-rest-'] as const;

const LEGACY_DEFAULT_OPTION_ID_PATTERN = /^opt-[dn]\d+-\d+$/;

export function isStandardDefaultMealId(mealId: string): boolean {
  return STANDARD_DEFAULT_MEAL_PREFIXES.some((prefix) => mealId.startsWith(prefix));
}

/**
 * Detects whether a mealSystems array still contains old un-migrated default meals
 * (e.g. legacy numeric option IDs like `opt-d1-1`..`opt-d1-10`, old 3-egg default title,
 * or missing `routine-rest-day` alongside `routine-day-training`).
 */
export function hasLegacyNutritionDefaults(systems: MealSystem[]): boolean {
  if (!Array.isArray(systems) || systems.length === 0) return true;

  const hasDay = systems.some((s) => s.id === 'routine-day-training');
  const hasRest = systems.some((s) => s.id === 'routine-rest-day');
  if (hasDay && !hasRest) return true;

  for (const sys of systems) {
    for (const meal of sys.meals || []) {
      if (!isStandardDefaultMealId(meal.id)) continue;
      for (const opt of meal.options || []) {
        if (!opt.isCustom && LEGACY_DEFAULT_OPTION_ID_PATTERN.test(opt.id)) {
          return true;
        }
        if (
          !opt.isCustom &&
          opt.title.includes('3 scrambled whole eggs + 1 medium baladi bread loaf')
        ) {
          return true;
        }
      }
      if (
        meal.id === 'm-day-1' &&
        (meal.notes || '').trim() === 'Protein + carbohydrates' &&
        meal.foods.some((f) => f.name.toLowerCase().includes('3 scrambled whole eggs'))
      ) {
        return true;
      }
    }
  }

  return false;
}

export function cloneMealSystem(system: MealSystem): MealSystem {
  return {
    ...system,
    supplements: (system.supplements || []).map((s) => ({ ...s })),
    meals: system.meals.map((m) => ({
      ...m,
      foods: m.foods.map((f) => ({ ...f })),
      options: m.options?.map((o) => ({
        ...o,
        foods: o.foods.map((f) => ({ ...f })),
      })),
    })),
  };
}

export function cloneDefaultMealSystems(defaults: MealSystem[]): MealSystem[] {
  return defaults.map((s) => cloneMealSystem(s));
}

function isCustomMealOption(option: MealOption): boolean {
  return Boolean(option.isCustom) || option.id.startsWith('opt-custom-');
}

function mergeCustomOptionsIntoMeal(defaultMeal: Meal, existingMeal?: Meal): Meal {
  if (!existingMeal) return defaultMeal;

  const existingCustomOptions = (existingMeal.options || []).filter((opt) => {
    if (!isCustomMealOption(opt)) return false;
    // Skip old legacy placeholder "custom meal" options that only had empty manual-entry stub text
    if (
      opt.foods.length === 1 &&
      opt.foods[0].calories === 0 &&
      opt.foods[0].protein === 0 &&
      (opt.foods[0].name.includes('إدخال يدوي') || opt.foods[0].name.toLowerCase().includes('manual entry'))
    ) {
      return false;
    }
    return true;
  });

  if (existingCustomOptions.length === 0) return defaultMeal;

  const existingIds = new Set((defaultMeal.options || []).map((o) => o.id));
  const uniqueCustom = existingCustomOptions
    .filter((o) => !existingIds.has(o.id))
    .map((o) => ({
      ...o,
      isCustom: true,
      foods: o.foods.map((f) => ({ ...f })),
    }));

  if (uniqueCustom.length === 0) return defaultMeal;

  return {
    ...defaultMeal,
    options: [...(defaultMeal.options || []), ...uniqueCustom],
  };
}

/**
 * Performs a safe one-time migration from older default nutrition routines to the new 3-routine defaults.
 * - Replaces legacy default meals (`m-day-*`, `m-night-*`) with the new defaults.
 * - Adds `routine-rest-day` if missing.
 * - Preserves user-created custom meals, user-added custom options, hydration/sleep/weight state,
 *   supplements, active routine choice, and any user-created routines with custom IDs.
 * - Respects `deletedMealIds` so intentionally deleted meals are never resurrected.
 * - Never mutates `defaults` or touches historical `nutritionLogs`.
 */
export function reconcileNutritionPlanDefaults(
  existingSystems: MealSystem[],
  defaults: MealSystem[],
  deletedMealIds?: Set<string>
): { systems: MealSystem[]; changed: boolean } {
  const deleted = deletedMealIds || new Set<string>();
  const clonedDefaults = cloneDefaultMealSystems(defaults);

  if (!existingSystems || existingSystems.length === 0) {
    return { systems: clonedDefaults, changed: true };
  }

  const existingById = new Map<string, MealSystem>();
  existingSystems.forEach((sys) => {
    existingById.set(sys.id, sys);
  });

  const previousCurrentId = existingSystems.find((s) => s.isCurrent)?.id;

  // Gather any user-created custom meals from existing routines (avoid duplicating across routines)
  const customMealsByRoutineId = new Map<string, Meal[]>();
  const unmatchedCustomMeals: Meal[] = [];
  const defaultRoutineIdSet = new Set<string>(STANDARD_DEFAULT_ROUTINE_IDS);

  existingSystems.forEach((sys) => {
    const customMeals = sys.meals
      .filter((m) => !deleted.has(m.id) && (Boolean(m.isCustom) || !isStandardDefaultMealId(m.id)))
      .map((m) => ({
        ...m,
        isCustom: true,
        foods: m.foods.map((f) => ({ ...f })),
        options: m.options?.map((o) => ({
          ...o,
          foods: o.foods.map((f) => ({ ...f })),
        })),
      }));

    if (customMeals.length > 0) {
      if (defaultRoutineIdSet.has(sys.id)) {
        customMealsByRoutineId.set(sys.id, customMeals);
      } else {
        unmatchedCustomMeals.push(...customMeals);
      }
    }
  });

  const nextSystems: MealSystem[] = clonedDefaults.map((defSys) => {
    const existing = existingById.get(defSys.id);

    const existingMealsById = new Map<string, Meal>();
    existing?.meals.forEach((m) => existingMealsById.set(m.id, m));

    const migratedMeals = defSys.meals
      .filter((m) => !deleted.has(m.id))
      .map((m) => mergeCustomOptionsIntoMeal(m, existingMealsById.get(m.id)));

    const preservedCustom = customMealsByRoutineId.get(defSys.id) || [];
    const seenIds = new Set(migratedMeals.map((m) => m.id));
    const uniquePreserved = preservedCustom.filter((m) => !seenIds.has(m.id));
    const combinedMeals = [...migratedMeals, ...uniquePreserved].map((m, idx) => ({
      ...m,
      order: idx + 1,
    }));

    return {
      ...defSys,
      isCurrent: previousCurrentId ? defSys.id === previousCurrentId : defSys.isCurrent,
      waterCount: existing?.waterCount ?? defSys.waterCount ?? 0,
      waterTarget: existing?.waterTarget ?? defSys.waterTarget ?? 12,
      wakeTime: existing?.wakeTime ?? defSys.wakeTime,
      sleepTime: existing?.sleepTime ?? defSys.sleepTime,
      morningWeight: existing?.morningWeight ?? defSys.morningWeight,
      supplements: existing?.supplements
        ? existing.supplements.map((s) => ({ ...s }))
        : defSys.supplements || [],
      meals: combinedMeals,
    };
  });

  // Preserve any completely custom user-created routines (outside the 3 standard default IDs)
  const customRoutines = existingSystems
    .filter((s) => !defaultRoutineIdSet.has(s.id))
    .map((s) => ({
      ...cloneMealSystem(s),
      isCurrent: previousCurrentId === s.id,
      meals: s.meals.filter((m) => !deleted.has(m.id)),
    }));

  if (customRoutines.length > 0) {
    nextSystems.push(...customRoutines);
  } else if (unmatchedCustomMeals.length > 0 && nextSystems[0]) {
    const existingIds = new Set(nextSystems[0].meals.map((m) => m.id));
    const extra = unmatchedCustomMeals.filter((m) => !existingIds.has(m.id));
    if (extra.length > 0) {
      nextSystems[0] = {
        ...nextSystems[0],
        meals: [...nextSystems[0].meals, ...extra].map((m, idx) => ({
          ...m,
          order: idx + 1,
        })),
      };
    }
  }

  // Ensure exactly one active routine
  if (!nextSystems.some((s) => s.isCurrent) && nextSystems.length > 0) {
    nextSystems[0] = { ...nextSystems[0], isCurrent: true };
  }

  return { systems: nextSystems, changed: true };
}

/**
 * Returns true if the active meal routine has any logged progress (checked meal,
 * checked food, water > 0, or any supplement marked taken).
 */
export function hasMealSystemProgress(system: MealSystem): boolean {
  if ((system.waterCount ?? 0) > 0) return true;
  if ((system.supplements || []).some((s) => s.taken)) return true;
  return system.meals.some(
    (m) => Boolean(m.consumed) || m.foods.some((f) => Boolean(f.consumed))
  );
}

/**
 * Resets a meal routine's daily completion state after saving a report or manual reset.
 * - Unchecks every meal (`consumed: false`), food item (`consumed: false`), and option food item.
 * - Resets `waterCount` to 0 and marks all supplements `taken: false`.
 * - If a meal currently has an off-menu custom option selected and at least one standard option
 *   exists, switches the displayed selection back to the first standard option while keeping the
 *   custom option preserved in `options` (unchecked) so no user-saved food options are deleted.
 * - Never mutates the input system and preserves custom meals, notes, wake/sleep/weight.
 */
export function resetMealSystemChecks(system: MealSystem): MealSystem {
  return {
    ...system,
    waterCount: 0,
    supplements: (system.supplements || []).map((s) => ({ ...s, taken: false })),
    meals: system.meals.map((m) => {
      const resetOptions = m.options?.map((opt) => ({
        ...opt,
        foods: opt.foods.map((f) => ({ ...f, consumed: false })),
      }));

      const selectedOpt = resetOptions?.find((opt) => opt.id === m.selectedOptionId);
      const firstStandardOpt = resetOptions?.find((opt) => !isCustomMealOption(opt));

      if (selectedOpt && isCustomMealOption(selectedOpt) && firstStandardOpt) {
        return {
          ...m,
          consumed: false,
          selectedOptionId: firstStandardOpt.id,
          options: resetOptions,
          foods: firstStandardOpt.foods.map((f) => ({ ...f, consumed: false })),
        };
      }

      return {
        ...m,
        consumed: false,
        options: resetOptions,
        foods: m.foods.map((f) => ({ ...f, consumed: false })),
      };
    }),
  };
}

export const NUTRITION_LAST_RESET_DATE_KEY = 'osama_nutrition_last_reset_date';

/**
 * Returns true when the last recorded nutrition reset date belongs to a previous fitness day.
 */
export function shouldAutoResetMealsForNewDay(
  lastDateKey: string | null | undefined,
  todayDateKey: string
): boolean {
  if (!lastDateKey) return false;
  return lastDateKey !== todayDateKey;
}

/**
 * Returns true when any meal routine in the array has logged progress or an active off-menu selection.
 */
export function hasAnyMealSystemsProgress(systems: MealSystem[]): boolean {
  return systems.some(hasMealSystemProgress);
}

/**
 * Resets daily completion state across ALL meal routines (meals, foods, option foods,
 * waterCount, supplements, and active off-menu custom selections).
 * Returns `{ systems, changed }` without mutating untouched routines.
 */
export function resetAllMealSystemsChecks(systems: MealSystem[]): {
  systems: MealSystem[];
  changed: boolean;
} {
  let changed = false;
  const nextSystems = systems.map((sys) => {
    const hasSelectedCustom = sys.meals.some((m) => {
      const selectedOpt = m.options?.find((opt) => opt.id === m.selectedOptionId);
      const hasStandard = m.options?.some((opt) => !isCustomMealOption(opt));
      return Boolean(selectedOpt && isCustomMealOption(selectedOpt) && hasStandard);
    });
    if (!hasMealSystemProgress(sys) && !hasSelectedCustom) {
      return sys;
    }
    changed = true;
    return resetMealSystemChecks(sys);
  });

  return { systems: changed ? nextSystems : systems, changed };
}



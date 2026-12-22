import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MEAL_SYSTEMS } from './default-meals.ts';
import {
  cloneDefaultMealSystems,
  hasAnyMealSystemsProgress,
  hasLegacyNutritionDefaults,
  hasMealSystemProgress,
  isStandardDefaultMealId,
  NUTRITION_LAST_RESET_DATE_KEY,
  reconcileNutritionPlanDefaults,
  resetAllMealSystemsChecks,
  resetMealSystemChecks,
  shouldAutoResetMealsForNewDay,
  STANDARD_DEFAULT_ROUTINE_IDS,
} from './nutrition-helpers.ts';
import { generateNutritionReportText, toLocalDateKey } from './export-ai.ts';
import type { CompletedNutritionLog, MealSystem } from './types.ts';

test('DEFAULT_MEAL_SYSTEMS defines all 3 routines with 5 meals each and safe targets', () => {
  assert.equal(DEFAULT_MEAL_SYSTEMS.length, 3);
  assert.deepEqual(
    DEFAULT_MEAL_SYSTEMS.map((s) => s.id),
    [...STANDARD_DEFAULT_ROUTINE_IDS]
  );

  for (const sys of DEFAULT_MEAL_SYSTEMS) {
    assert.equal(sys.meals.length, 5, `${sys.id} should have 5 meals`);
    assert.equal(sys.targetCalories, 0, `${sys.id} must not enforce calorie ceiling`);
    assert.equal(sys.targetProtein, 0, `${sys.id} must not enforce protein ceiling`);
    assert.equal(sys.targetCarbs, 0, `${sys.id} must not enforce carb ceiling`);
    assert.equal(sys.targetFats, 0, `${sys.id} must not enforce fat ceiling`);
    assert.equal(sys.waterCount, 0, `${sys.id} starts at 0 water glasses`);
    assert.equal((sys.supplements || []).length, 0, `${sys.id} has no compulsory supplements`);

    for (const meal of sys.meals) {
      assert.equal(
        isStandardDefaultMealId(meal.id),
        true,
        `${meal.id} should be recognized as a standard default meal ID`
      );
      assert.equal(Boolean(meal.consumed), false, `${meal.id} must not start consumed`);
      for (const food of meal.foods) {
        assert.equal(Boolean(food.consumed), false, `${food.id} must not start consumed`);
      }
    }
  }
});

test('DEFAULT_MEAL_SYSTEMS obeys all Egyptian household & teen nutrition rules', () => {
  for (const sys of DEFAULT_MEAL_SYSTEMS) {
    for (const meal of sys.meals) {
      const options = meal.options || [];
      for (const opt of options) {
        const optionText = [
          opt.title,
          ...opt.foods.map((f) => `${f.name} ${f.portion}`),
        ]
          .join(' ')
          .toLowerCase();

        assert.equal(
          /\bthighs?\b/.test(optionText.replace(/\bno thighs?\b/g, '')),
          false,
          `Chicken thighs are forbidden in ${opt.id}: ${optionText}`
        );
        assert.equal(
          /protein bar/.test(optionText),
          false,
          `Protein bars are forbidden in ${opt.id}: ${optionText}`
        );

        // Fried potatoes must never be measured with tablespoons
        for (const food of opt.foods) {
          const foodText = `${food.name} ${food.portion}`.toLowerCase();
          if (foodText.includes('fried potato')) {
            assert.equal(
              /tbsp|tablespoon|spoon/.test(foodText),
              false,
              `Fried potatoes must not use tablespoons in ${food.id}: ${foodText}`
            );
          }
          // Check whole eggs never exceed 3 per food line
          if (foodText.includes('egg')) {
            const numMatch = food.portion.match(/\b(\d+)\b/);
            if (numMatch) {
              assert.ok(
                parseInt(numMatch[1], 10) <= 3,
                `Eggs exceed 3 in ${food.id}: ${food.portion}`
              );
            }
          }
        }

        // Macarona bil bechamel must not auto-add extra rice
        if (optionText.includes('bechamel')) {
          assert.equal(
            opt.foods.some((f) => /\brice\b/i.test(f.name)),
            false,
            `Bechamel option ${opt.id} must not automatically add extra rice`
          );
        }

        // Burger option must not auto-add extra separate bread
        if (optionText.includes('burger')) {
          assert.equal(
            opt.foods.some((f) => /baladi/i.test(f.name)),
            false,
            `Burger option ${opt.id} must not automatically add extra baladi bread`
          );
        }
      }
    }
  }
});

test('reconcileNutritionPlanDefaults migrates once, preserves custom data, respects deletions, and never mutates defaults', () => {
  const defaultsSnapshot = JSON.stringify(DEFAULT_MEAL_SYSTEMS);

  const legacySystems: MealSystem[] = [
    {
      id: 'routine-day-training',
      name: 'Old Day',
      description: 'Old',
      isCurrent: false,
      targetCalories: 2700,
      targetProtein: 130,
      targetCarbs: 300,
      targetFats: 80,
      waterCount: 6,
      waterTarget: 14,
      wakeTime: '09:00 AM',
      sleepTime: '01:00 AM',
      morningWeight: 68.5,
      supplements: [{ id: 'sup-1', name: 'Vitamin D', taken: true }],
      meals: [
        {
          id: 'm-day-1',
          name: 'Old Breakfast',
          scheduledTime: '08:00 AM',
          order: 1,
          foods: [],
          options: [
            {
              id: 'opt-custom-eggs',
              title: 'My Favorite Custom Omelette',
              isCustom: true,
              foods: [
                {
                  id: 'f-cust-1',
                  name: 'Eggs with green pepper',
                  portion: '2 eggs',
                  calories: 180,
                  protein: 13,
                  carbs: 2,
                  fats: 12,
                  consumed: false,
                },
              ],
            },
            {
              id: 'opt-custom-legacy-stub',
              title: 'Custom',
              isCustom: true,
              foods: [
                {
                  id: 'f-stub',
                  name: 'إدخال يدوي',
                  portion: '1 serving',
                  calories: 0,
                  protein: 0,
                  carbs: 0,
                  fats: 0,
                  consumed: false,
                },
              ],
            },
          ],
        },
        {
          id: 'm-user-late-shake',
          name: 'Custom Homemade Milk & Banana',
          scheduledTime: 'After study',
          order: 2,
          isCustom: true,
          foods: [],
        },
      ],
    },
    {
      id: 'routine-night-training',
      name: 'Old Night',
      description: 'Old',
      isCurrent: true,
      targetCalories: 2700,
      targetProtein: 130,
      targetCarbs: 300,
      targetFats: 80,
      waterCount: 4,
      waterTarget: 12,
      supplements: [],
      meals: [
        {
          id: 'm-night-1',
          name: 'Old Night Breakfast',
          scheduledTime: '11:00 AM',
          order: 1,
          foods: [],
        },
      ],
    },
    {
      id: 'routine-ramadan-custom',
      name: 'My Custom Routine',
      description: 'User created',
      isCurrent: false,
      targetCalories: 0,
      targetProtein: 0,
      targetCarbs: 0,
      targetFats: 0,
      waterCount: 0,
      waterTarget: 12,
      supplements: [],
      meals: [
        {
          id: 'm-ramadan-1',
          name: 'Suhoor',
          scheduledTime: 'Before Fajr',
          order: 1,
          isCustom: true,
          foods: [],
        },
      ],
    },
  ];

  const deletedMealIds = new Set<string>(['m-rest-5']);
  const { systems, changed } = reconcileNutritionPlanDefaults(
    legacySystems,
    DEFAULT_MEAL_SYSTEMS,
    deletedMealIds
  );

  assert.equal(changed, true);
  // All 3 standard routines + the custom routine
  assert.equal(systems.length, 4);
  assert.equal(systems.find((s) => s.id === 'routine-night-training')?.isCurrent, true);

  const day = systems.find((s) => s.id === 'routine-day-training')!;
  assert.equal(day.waterCount, 6);
  assert.equal(day.waterTarget, 14);
  assert.equal(day.wakeTime, '09:00 AM');
  assert.equal(day.morningWeight, 68.5);
  assert.equal((day.supplements || []).length, 1);
  assert.ok(day.meals.some((m) => m.id === 'm-user-late-shake'));

  const dayMeal1 = day.meals.find((m) => m.id === 'm-day-1')!;
  assert.ok(dayMeal1.options?.some((o) => o.id === 'opt-custom-eggs'));
  assert.equal(
    dayMeal1.options?.some((o) => o.id === 'opt-custom-legacy-stub'),
    false,
    'Legacy empty manual-entry stub should be skipped'
  );

  const rest = systems.find((s) => s.id === 'routine-rest-day')!;
  assert.ok(rest);
  assert.equal(
    rest.meals.some((m) => m.id === 'm-rest-5'),
    false,
    'Deleted meal ID must not be resurrected'
  );

  assert.ok(systems.some((s) => s.id === 'routine-ramadan-custom'));
  assert.equal(
    JSON.stringify(DEFAULT_MEAL_SYSTEMS),
    defaultsSnapshot,
    'DEFAULT_MEAL_SYSTEMS must never be mutated'
  );
});

test('cloneDefaultMealSystems returns deep independent copies', () => {
  const cloned = cloneDefaultMealSystems(DEFAULT_MEAL_SYSTEMS);
  cloned[0].meals[0].name = 'Edited by user';
  cloned[0].meals[0].foods[0].name = 'Edited food';
  assert.notEqual(DEFAULT_MEAL_SYSTEMS[0].meals[0].name, 'Edited by user');
  assert.notEqual(DEFAULT_MEAL_SYSTEMS[0].meals[0].foods[0].name, 'Edited food');
});

test('toLocalDateKey applies 5:00 AM rollover in Africa/Cairo timezone', () => {
  // 1:00 AM Cairo (+02:00) on Dec 18 belongs to Dec 17
  assert.equal(toLocalDateKey('2026-12-18T01:00:00+02:00'), '2026-12-17');
  // 4:59 AM Cairo (+02:00) on Dec 18 belongs to Dec 17
  assert.equal(toLocalDateKey('2026-12-18T04:59:00+02:00'), '2026-12-17');
  // 5:00 AM Cairo (+02:00) on Dec 18 starts Dec 18
  assert.equal(toLocalDateKey('2026-12-18T05:00:00+02:00'), '2026-12-18');
  // 23:30 UTC on Dec 17 = 01:30 AM Cairo on Dec 18 -> Dec 17
  assert.equal(toLocalDateKey('2026-12-17T23:30:00Z'), '2026-12-17');
  // 03:00 UTC on Dec 18 = 05:00 AM Cairo on Dec 18 -> Dec 18
  assert.equal(toLocalDateKey('2026-12-18T03:00:00Z'), '2026-12-18');
});

test('hasLegacyNutritionDefaults catches old backup/screenshot defaults and allows clean v3 plan', () => {
  assert.equal(hasLegacyNutritionDefaults(DEFAULT_MEAL_SYSTEMS), false);

  const edited = cloneDefaultMealSystems(DEFAULT_MEAL_SYSTEMS);
  edited[0].meals[0].options![0].title = 'My Edited Breakfast';
  edited[0].meals[0].options!.push({
    id: 'opt-custom-99',
    title: 'Custom Oats',
    isCustom: true,
    foods: [],
  });
  assert.equal(hasLegacyNutritionDefaults(edited), false);

  const legacyFromBackup: MealSystem[] = [
    {
      id: 'routine-day-training',
      name: 'Day Training Routine',
      description: 'For training from 3:00 PM to 5:00 PM',
      isCurrent: true,
      targetCalories: 0,
      targetProtein: 0,
      targetCarbs: 0,
      targetFats: 0,
      waterCount: 8,
      waterTarget: 12,
      supplements: [],
      meals: [
        {
          id: 'm-day-1',
          name: 'Breakfast',
          scheduledTime: '9:30 AM',
          order: 1,
          selectedOptionId: 'opt-d1-1',
          notes: 'Protein + carbohydrates',
          foods: [
            {
              id: 'f-d1-1-1',
              name: '3 scrambled whole eggs',
              portion: '3 whole eggs',
              calories: 215,
              protein: 18,
              carbs: 1,
              fats: 15,
              consumed: false,
            },
          ],
          options: [
            {
              id: 'opt-d1-1',
              title: '3 scrambled whole eggs + 1 medium baladi bread loaf + 1 teaspoon butter or samna',
              foods: [],
            },
          ],
        },
      ],
    },
  ];

  assert.equal(hasLegacyNutritionDefaults(legacyFromBackup), true);

  const migrated = reconcileNutritionPlanDefaults(legacyFromBackup, DEFAULT_MEAL_SYSTEMS);
  assert.equal(hasLegacyNutritionDefaults(migrated.systems), false);
  const migratedDay = migrated.systems.find((s) => s.id === 'routine-day-training')!;
  assert.equal(migratedDay.waterCount, 8);
  assert.equal(migratedDay.meals[0].options?.length, 6);
  assert.equal(migratedDay.meals[0].selectedOptionId, 'opt-d1-a');
  assert.ok(migrated.systems.some((s) => s.id === 'routine-rest-day'));
});

test('hasMealSystemProgress and resetMealSystemChecks clear checks, water, supplements, and off-menu selections cleanly', () => {
  const base = cloneDefaultMealSystems(DEFAULT_MEAL_SYSTEMS)[0];
  assert.equal(hasMealSystemProgress(base), false);

  // Water alone counts as progress
  const waterOnly: MealSystem = { ...base, waterCount: 3 };
  assert.equal(hasMealSystemProgress(waterOnly), true);

  // Supplement alone counts as progress
  const supOnly: MealSystem = {
    ...base,
    supplements: [{ id: 'sup-1', name: 'Creatine', taken: true }],
  };
  assert.equal(hasMealSystemProgress(supOnly), true);

  // Build a heavily checked day with meal-level consumed, food-level consumed, and off-menu custom meal
  const customFood = {
    id: 'f-custom-999',
    name: 'Shawarma sandwich',
    portion: '1 large',
    calories: 500,
    protein: 28,
    carbs: 45,
    fats: 20,
    consumed: true,
  };
  const customOpt = {
    id: 'opt-custom-999',
    title: 'Custom: Shawarma sandwich',
    isCustom: true,
    foods: [customFood],
  };

  const dirty: MealSystem = {
    ...base,
    waterCount: 9,
    supplements: [{ id: 'sup-1', name: 'Vitamin D', taken: true }],
    meals: base.meals.map((m, idx) => {
      if (idx === 0) {
        return {
          ...m,
          consumed: true,
          foods: m.foods.map((f) => ({ ...f, consumed: true })),
        };
      }
      if (idx === 1) {
        return {
          ...m,
          consumed: true,
          selectedOptionId: customOpt.id,
          options: [...(m.options || []), customOpt],
          foods: [customFood],
        };
      }
      return m;
    }),
  };

  const dirtySnapshot = JSON.stringify(dirty);
  assert.equal(hasMealSystemProgress(dirty), true);

  const reset = resetMealSystemChecks(dirty);

  // Immutability check
  assert.equal(JSON.stringify(dirty), dirtySnapshot);

  // Reset assertions
  assert.equal(hasMealSystemProgress(reset), false);
  assert.equal(reset.waterCount, 0);
  assert.equal(reset.supplements![0].taken, false);
  assert.equal(reset.meals[0].consumed, false);
  assert.ok(reset.meals[0].foods.every((f) => !f.consumed));

  // Off-menu custom option reverts display to first standard option while preserving custom option unchecked
  const meal2 = reset.meals[1];
  const firstStandard = meal2.options!.find((o) => !o.isCustom && !o.id.startsWith('opt-custom-'))!;
  assert.equal(meal2.consumed, false);
  assert.equal(meal2.selectedOptionId, firstStandard.id);
  assert.ok(meal2.options!.some((o) => o.id === customOpt.id));
  assert.equal(meal2.options!.find((o) => o.id === customOpt.id)!.foods[0].consumed, false);
  assert.deepEqual(
    meal2.foods.map((f) => f.id),
    firstStandard.foods.map((f) => f.id)
  );
  assert.ok(meal2.foods.every((f) => !f.consumed));

  // Ensure a meal with NO standard options keeps its foods unchecked
  const customOnlyMeal: MealSystem = {
    ...base,
    meals: [
      {
        id: 'm-custom-only',
        name: 'Late Shake',
        scheduledTime: 'Before bed',
        order: 1,
        consumed: true,
        selectedOptionId: customOpt.id,
        options: [customOpt],
        foods: [{ ...customFood, consumed: true }],
      },
    ],
  };
  const customOnlyReset = resetMealSystemChecks(customOnlyMeal);
  assert.equal(customOnlyReset.meals[0].consumed, false);
  assert.equal(customOnlyReset.meals[0].foods[0].consumed, false);
  assert.equal(customOnlyReset.meals[0].foods[0].name, 'Shawarma sandwich');

  // Verify saved nutrition report still preserves everything even after live board is reset
  const dateKey = '2026-12-22';
  const savedLog: CompletedNutritionLog = {
    id: `nutr-${dateKey}-1`,
    date: dateKey,
    completedAt: '2026-12-22T20:00:00Z',
    systemId: dirty.id,
    systemName: dirty.name,
    routineName: dirty.name,
    mealsCompletedCount: 2,
    totalMealsCount: dirty.meals.length,
    waterGlasses: 9,
    waterTarget: dirty.waterTarget ?? 12,
    supplements: [{ name: 'Vitamin D', taken: true }],
    meals: [
      {
        mealId: dirty.meals[1].id,
        mealName: dirty.meals[1].name,
        scheduledTime: dirty.meals[1].scheduledTime,
        completed: true,
        selectedOptionTitle: customOpt.title,
        foods: [{ foodId: customFood.id, name: customFood.name, portion: customFood.portion, consumed: true }],
      },
    ],
  };
  const reportText = generateNutritionReportText({
    dateKey,
    userName: 'Osama',
    nutritionLogs: [savedLog],
    currentMealSystem: reset,
  });
  assert.ok(reportText.includes('Day Completed & Saved (2/5 meals eaten)'));
  assert.ok(reportText.includes('Shawarma sandwich'));
  assert.ok(reportText.includes('Water: 9/12 glasses'));
  assert.ok(reportText.includes('Taken: Vitamin D'));
});

test('shouldAutoResetMealsForNewDay only resets when a previous fitness day key differs from today', () => {
  assert.equal(typeof NUTRITION_LAST_RESET_DATE_KEY, 'string');
  assert.equal(shouldAutoResetMealsForNewDay(null, '2026-12-22'), false);
  assert.equal(shouldAutoResetMealsForNewDay(undefined, '2026-12-22'), false);
  assert.equal(shouldAutoResetMealsForNewDay('', '2026-12-22'), false);
  assert.equal(shouldAutoResetMealsForNewDay('2026-12-22', '2026-12-22'), false);
  assert.equal(shouldAutoResetMealsForNewDay('2026-12-21', '2026-12-22'), true);
});

test('hasAnyMealSystemsProgress and resetAllMealSystemsChecks reset all routines immutably', () => {
  const cleanSystems = cloneDefaultMealSystems(DEFAULT_MEAL_SYSTEMS);
  assert.equal(hasAnyMealSystemsProgress(cleanSystems), false);

  const cleanResult = resetAllMealSystemsChecks(cleanSystems);
  assert.equal(cleanResult.changed, false);
  assert.equal(cleanResult.systems, cleanSystems);

  const customOpt = {
    id: 'opt-custom-koshary',
    title: 'Custom: Koshary',
    isCustom: true,
    foods: [
      {
        id: 'f-custom-koshary',
        name: 'Koshary bowl',
        portion: '1 medium bowl',
        calories: 520,
        protein: 16,
        carbs: 90,
        fats: 10,
        consumed: false,
      },
    ],
  };

  const dirtySystems = cleanSystems.map((sys, idx) => {
    if (idx === 0) {
      return {
        ...sys,
        waterCount: 7,
        supplements: [{ id: 'sup-day', name: 'Creatine', taken: true }],
        meals: sys.meals.map((m, mIdx) =>
          mIdx === 0
            ? { ...m, consumed: true, foods: m.foods.map((f) => ({ ...f, consumed: true })) }
            : m
        ),
      };
    }
    if (idx === 1) {
      // Only an active off-menu custom selection (unchecked) should still revert & mark changed
      return {
        ...sys,
        meals: sys.meals.map((m, mIdx) =>
          mIdx === 0
            ? {
                ...m,
                selectedOptionId: customOpt.id,
                options: [...(m.options || []), customOpt],
                foods: [{ ...customOpt.foods[0] }],
              }
            : m
        ),
      };
    }
    return sys;
  });

  const beforeSnapshot = JSON.stringify(dirtySystems);
  assert.equal(hasAnyMealSystemsProgress(dirtySystems), true);

  const resetResult = resetAllMealSystemsChecks(dirtySystems);
  assert.equal(resetResult.changed, true);
  assert.equal(JSON.stringify(dirtySystems), beforeSnapshot, 'Input array must not be mutated');
  assert.equal(hasAnyMealSystemsProgress(resetResult.systems), false);

  // Routine 0 (daytime) cleared
  assert.equal(resetResult.systems[0].waterCount, 0);
  assert.equal(resetResult.systems[0].supplements![0].taken, false);
  assert.equal(resetResult.systems[0].meals[0].consumed, false);
  assert.ok(resetResult.systems[0].meals[0].foods.every((f) => !f.consumed));

  // Routine 1 (night) reverted off-menu selection back to first standard option while preserving custom option
  const nightMeal1 = resetResult.systems[1].meals[0];
  const firstStandard = nightMeal1.options!.find((o) => !o.isCustom && !o.id.startsWith('opt-custom-'))!;
  assert.equal(nightMeal1.selectedOptionId, firstStandard.id);
  assert.ok(nightMeal1.options!.some((o) => o.id === customOpt.id));

  // Routine 2 (rest) untouched reference
  assert.equal(resetResult.systems[2], dirtySystems[2]);
});



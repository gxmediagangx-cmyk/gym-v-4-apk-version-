import type { FoodItem, Meal, MealOption, MealSystem } from './types';

/**
 * NUTRITION PLAN — OSAMA (Egyptian Household Food)
 *
 * Routines:
 * 1. Daytime Training (`routine-day-training`) — daytime/early-evening workouts (10–12, 1–3, 3–5, 6–8 PM)
 * 2. Night Training (`routine-night-training`) — evening/late workouts (6–8 PM, 10 PM–12 AM, 11 PM–1 AM)
 * 3. Rest Day (`routine-rest-day`) — recovery & growth with carbs and protein preserved
 *
 * Notes & Safety Rules:
 * - Target calories/macros are intentionally 0 (no enforced ceilings or weight-loss targets).
 *   Previous unverified estimates (2,700 kcal training / 2,400 kcal rest / 120–130 g protein)
 *   are not enforced; adjust portions to hunger and training needs.
 * - Max 3 whole eggs per meal; milk ~250 ml; gebna areesh ~60 g; household portions.
 * - Never measure fried potatoes with tablespoons (use fist-sized reference).
 * - No chicken thighs, no protein bars, no compulsory supplements.
 * - No extra rice automatically added to macarona bil bechamel; no extra bread added to a burger.
 * - Nutrition day runs 5:00 AM – 4:59 AM (Africa/Cairo).
 * - Nothing is marked consumed by default; select/edit options freely.
 */

type FoodInput = Omit<FoodItem, 'id' | 'consumed'>;

const f = (
  id: string,
  name: string,
  portion: string,
  calories: number,
  protein: number,
  carbs: number,
  fats: number,
  icon: NonNullable<FoodItem['icon']>
): FoodItem => ({
  id,
  name,
  portion,
  calories,
  protein,
  carbs,
  fats,
  icon,
  consumed: false,
});

const makeFoods = (prefix: string, items: FoodInput[]): FoodItem[] =>
  items.map((item, idx) =>
    f(`${prefix}-${idx + 1}`, item.name, item.portion, item.calories, item.protein, item.carbs, item.fats, item.icon || 'bowl')
  );

const makeOption = (
  id: string,
  title: string,
  items: FoodInput[],
  isCustom?: boolean
): MealOption => ({
  id,
  title,
  foods: makeFoods(id, items),
  ...(isCustom ? { isCustom: true } : {}),
});

const makeMeal = (params: {
  id: string;
  name: string;
  scheduledTime: string;
  order: number;
  notes: string;
  options: MealOption[];
}): Meal => {
  const firstOpt = params.options[0];
  return {
    id: params.id,
    name: params.name,
    scheduledTime: params.scheduledTime,
    order: params.order,
    notes: params.notes,
    selectedOptionId: firstOpt?.id,
    consumed: false,
    foods: firstOpt ? firstOpt.foods.map((item) => ({ ...item, consumed: false })) : [],
    options: params.options,
  };
};

// Shared household food building blocks (realistic Egyptian household estimates)
const EGGS_2: FoodInput = {
  name: 'Whole scrambled eggs',
  portion: '2 whole eggs',
  calories: 145,
  protein: 12,
  carbs: 1,
  fats: 10,
  icon: 'egg',
};

const COOKING_FAT_NORMAL: FoodInput = {
  name: 'Butter, samna, or cooking oil',
  portion: 'Normal cooking amount',
  calories: 45,
  protein: 0,
  carbs: 0,
  fats: 5,
  icon: 'bowl',
};

const BALADI_1: FoodInput = {
  name: 'Baladi bread',
  portion: '1 baladi loaf',
  calories: 250,
  protein: 8,
  carbs: 50,
  fats: 2,
  icon: 'bread',
};

const BALADI_HALF_TO_ONE: FoodInput = {
  name: 'Baladi bread',
  portion: '1/2 to 1 baladi loaf',
  calories: 190,
  protein: 6,
  carbs: 38,
  fats: 1,
  icon: 'bread',
};

const BALADI_HALF: FoodInput = {
  name: 'Baladi bread',
  portion: '1/2 baladi loaf',
  calories: 125,
  protein: 4,
  carbs: 25,
  fats: 1,
  icon: 'bread',
};

const FUL_BOWL: FoodInput = {
  name: 'Ful medames',
  portion: '1 usual household bowl',
  calories: 220,
  protein: 13,
  carbs: 35,
  fats: 3,
  icon: 'bowl',
};

const OIL_OR_TAHINI: FoodInput = {
  name: 'Oil or tahini (if normally added)',
  portion: 'Usual drizzle (optional)',
  calories: 50,
  protein: 1,
  carbs: 1,
  fats: 5,
  icon: 'bowl',
};

const GEBNA_AREESH_60: FoodInput = {
  name: 'Gebna areesh',
  portion: '~60 g serving',
  calories: 65,
  protein: 10,
  carbs: 2,
  fats: 1,
  icon: 'bowl',
};

const MILK_250: FoodInput = {
  name: 'Milk',
  portion: '~250 ml glass',
  calories: 150,
  protein: 8,
  carbs: 12,
  fats: 8,
  icon: 'shake',
};

const BOILED_POTATOES_2: FoodInput = {
  name: 'Boiled potatoes',
  portion: '2 medium boiled potatoes',
  calories: 240,
  protein: 5,
  carbs: 54,
  fats: 0,
  icon: 'salad',
};

const TOMATO_CUCUMBER: FoodInput = {
  name: 'Tomato or cucumber (if available)',
  portion: 'Side serving (optional)',
  calories: 25,
  protein: 1,
  carbs: 5,
  fats: 0,
  icon: 'salad',
};

const AVAILABLE_VEG: FoodInput = {
  name: 'Available vegetables (cucumber, tomato, molokheya, fasolia)',
  portion: 'Household side serving',
  calories: 45,
  protein: 2,
  carbs: 8,
  fats: 0,
  icon: 'salad',
};

const RICE_VERMICELLI_6: FoodInput = {
  name: 'Rice with vermicelli',
  portion: '~6 standard tbsp (start; more if hungry)',
  calories: 230,
  protein: 5,
  carbs: 45,
  fats: 3,
  icon: 'bowl',
};

const MACARONI_6: FoodInput = {
  name: 'Plain cooked macaroni',
  portion: '~6 standard tbsp (start)',
  calories: 220,
  protein: 7,
  carbs: 43,
  fats: 2,
  icon: 'bowl',
};

const BAKERY_CHEESE_SANDWICH: FoodInput = {
  name: 'Small bakery cheese sandwich',
  portion: '1 small sandwich',
  calories: 290,
  protein: 9,
  carbs: 42,
  fats: 9,
  icon: 'bread',
};

const SEASONAL_FRUIT: FoodInput = {
  name: 'Seasonal fruit (mango, orange, or dates)',
  portion: '1 serving (if available)',
  calories: 110,
  protein: 1,
  carbs: 27,
  fats: 0,
  icon: 'fruit',
};

const CUSTOM_PLACEHOLDER_ITEM: FoodInput = {
  name: 'Custom food (edit portion & description)',
  portion: 'Actual household amount eaten',
  calories: 0,
  protein: 0,
  carbs: 0,
  fats: 0,
  icon: 'bowl',
};

// Shared Family Lunch Options (A–I) — reused with unique IDs per routine
function buildFamilyLunchOptions(prefix: string): MealOption[] {
  return [
    makeOption(`${prefix}-a`, 'Option A — Chicken Breast & Rice', [
      {
        name: 'Chicken breast',
        portion: '1 usual breast portion (no thighs)',
        calories: 230,
        protein: 43,
        carbs: 0,
        fats: 5,
        icon: 'chicken',
      },
      RICE_VERMICELLI_6,
      AVAILABLE_VEG,
    ]),
    makeOption(`${prefix}-b`, 'Option B — Meat & Rice', [
      {
        name: 'Household beef / meat',
        portion: '2 medium pieces (or 3 smaller)',
        calories: 290,
        protein: 36,
        carbs: 0,
        fats: 15,
        icon: 'meat',
      },
      RICE_VERMICELLI_6,
      AVAILABLE_VEG,
    ]),
    makeOption(`${prefix}-c`, 'Option C — Kofta Meal', [
      {
        name: 'Kofta',
        portion: '~4 small pieces (depending on size)',
        calories: 310,
        protein: 28,
        carbs: 4,
        fats: 20,
        icon: 'meat',
      },
      {
        name: 'Rice, macaroni, or baladi bread',
        portion: '~6 tbsp rice/macaroni or 1 loaf',
        calories: 235,
        protein: 6,
        carbs: 46,
        fats: 3,
        icon: 'bowl',
      },
      AVAILABLE_VEG,
    ]),
    makeOption(`${prefix}-d`, 'Option D — Fish Meal', [
      {
        name: 'Fish',
        portion: '1 usual household portion',
        calories: 220,
        protein: 34,
        carbs: 0,
        fats: 9,
        icon: 'fish',
      },
      {
        name: 'Rice or baladi bread',
        portion: '~6 tbsp rice or 1 loaf',
        calories: 235,
        protein: 6,
        carbs: 46,
        fats: 3,
        icon: 'bowl',
      },
      AVAILABLE_VEG,
    ]),
    makeOption(`${prefix}-e`, 'Option E — Macarona Bil Bechamel', [
      {
        name: 'Macarona bil bechamel (includes meat inside)',
        portion: '1 usual serving (no extra rice)',
        calories: 460,
        protein: 20,
        carbs: 48,
        fats: 20,
        icon: 'bowl',
      },
      AVAILABLE_VEG,
    ]),
    makeOption(`${prefix}-f`, 'Option F — Burger or Sandwich', [
      {
        name: 'Burger or sandwich (bread counted in meal)',
        portion: '1 usual burger/sandwich (no extra bread)',
        calories: 430,
        protein: 24,
        carbs: 38,
        fats: 20,
        icon: 'meat',
      },
      {
        name: 'Extra available food (optional for hunger)',
        portion: 'Only if still hungry',
        calories: 0,
        protein: 0,
        carbs: 0,
        fats: 0,
        icon: 'salad',
      },
    ]),
    makeOption(`${prefix}-g`, 'Option G — Fried Potatoes Meal', [
      {
        name: 'Fried potatoes',
        portion: 'Fist-sized portion (starting reference)',
        calories: 280,
        protein: 3,
        carbs: 36,
        fats: 14,
        icon: 'salad',
      },
      {
        name: 'Available chicken, meat, eggs, or family protein',
        portion: 'Usual served portion',
        calories: 220,
        protein: 26,
        carbs: 1,
        fats: 12,
        icon: 'chicken',
      },
      AVAILABLE_VEG,
    ]),
    makeOption(`${prefix}-h`, 'Option H — Lentils', [
      {
        name: 'Cooked lentils',
        portion: '1 usual household serving',
        calories: 230,
        protein: 15,
        carbs: 38,
        fats: 2,
        icon: 'bowl',
      },
      {
        name: 'Rice or baladi bread',
        portion: '~6 tbsp rice or 1/2–1 loaf',
        calories: 220,
        protein: 6,
        carbs: 44,
        fats: 2,
        icon: 'bread',
      },
      AVAILABLE_VEG,
    ]),
    makeOption(
      `${prefix}-i`,
      'Option I — Custom Family Lunch',
      [
        {
          name: 'Custom family lunch (actual cooked meal)',
          portion: 'Pieces, household spoons, or plate description',
          calories: 0,
          protein: 0,
          carbs: 0,
          fats: 0,
          icon: 'bowl',
        },
      ],
      true
    ),
  ];
}

export const DEFAULT_MEAL_SYSTEMS: MealSystem[] = [
  // =========================================================================
  // ROUTINE 1 — DAYTIME TRAINING
  // =========================================================================
  {
    id: 'routine-day-training',
    name: 'Daytime Training',
    description:
      'For daytime or early evening workouts (10 AM–12 PM, 1–3 PM, 3–5 PM, or 6–8 PM). 4 meals + optional 5th snack. Flexible timing relative to waking & training.',
    isCurrent: true,
    targetCalories: 0,
    targetProtein: 0,
    targetCarbs: 0,
    targetFats: 0,
    waterCount: 0,
    waterTarget: 12,
    supplements: [],
    meals: [
      makeMeal({
        id: 'm-day-1',
        name: 'Meal 1 — Breakfast',
        scheduledTime: 'After waking',
        order: 1,
        notes:
          'Eat after waking when practical. Max 3 whole eggs/meal. Alternatives only — pick one option. If training starts shortly after waking, this can also serve as pre-workout.',
        options: [
          makeOption('opt-d1-a', 'Option A — Scrambled Eggs', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_1,
            TOMATO_CUCUMBER,
          ]),
          makeOption('opt-d1-b', 'Option B — Ful Breakfast', [
            FUL_BOWL,
            BALADI_1,
            OIL_OR_TAHINI,
            TOMATO_CUCUMBER,
          ]),
          makeOption('opt-d1-c', 'Option C — Gebna Areesh Breakfast', [
            GEBNA_AREESH_60,
            BALADI_1,
            { ...MILK_250, portion: '~250 ml milk (optional)' },
            TOMATO_CUCUMBER,
          ]),
          makeOption('opt-d1-d', 'Option D — Boiled Potatoes', [
            BOILED_POTATOES_2,
            {
              name: 'Eggs (2 whole), ful bowl, or gebna areesh (~60 g)',
              portion: 'Pick 1 protein serving',
              calories: 145,
              protein: 12,
              carbs: 1,
              fats: 10,
              icon: 'egg',
            },
            { ...MILK_250, portion: '~250 ml milk (optional)' },
          ]),
          makeOption('opt-d1-e', 'Option E — Quick Breakfast', [
            {
              name: 'Baladi bread with gebna areesh (or bakery cheese sandwich)',
              portion: '1/2 to 1 loaf (~60 g gebna)',
              calories: 255,
              protein: 16,
              carbs: 39,
              fats: 3,
              icon: 'bread',
            },
            { ...MILK_250, portion: '~250 ml milk (if available)' },
          ]),
          makeOption('opt-d1-f', 'Option F — Custom', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-day-2',
        name: 'Meal 2 — Midday / Pre-Workout',
        scheduledTime: '~3–4h after breakfast',
        order: 2,
        notes:
          'Allow ~1.5–3 hours before training when practical. If training begins shortly after waking, breakfast counts as pre-workout — skip forcing an extra meal.',
        options: [
          makeOption('opt-d2-a', 'Option A — Rice and Protein', [
            RICE_VERMICELLI_6,
            {
              name: 'Available chicken breast, meat, fish, or lentils',
              portion: 'Usual household serving',
              calories: 225,
              protein: 30,
              carbs: 2,
              fats: 10,
              icon: 'chicken',
            },
            AVAILABLE_VEG,
          ]),
          makeOption('opt-d2-b', 'Option B — Macaroni and Protein', [
            MACARONI_6,
            {
              name: 'Available meat, chicken breast, or household protein',
              portion: 'Usual household serving',
              calories: 225,
              protein: 30,
              carbs: 2,
              fats: 10,
              icon: 'meat',
            },
            {
              name: 'Tomato sauce (if served)',
              portion: 'Light household spoonful',
              calories: 35,
              protein: 1,
              carbs: 6,
              fats: 1,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-d2-c', 'Option C — Sandwich', [
            BALADI_1,
            {
              name: 'Ful or gebna areesh filling',
              portion: '1 usual filling (~60 g gebna or ful)',
              calories: 145,
              protein: 11,
              carbs: 18,
              fats: 3,
              icon: 'bowl',
            },
            TOMATO_CUCUMBER,
          ]),
          makeOption('opt-d2-d', 'Option D — Potatoes', [
            BOILED_POTATOES_2,
            {
              name: 'Ful, eggs (2 whole), or gebna areesh',
              portion: 'Pick 1 protein serving',
              calories: 145,
              protein: 12,
              carbs: 1,
              fats: 10,
              icon: 'egg',
            },
            { ...MILK_250, portion: '~250 ml milk (optional)' },
          ]),
          makeOption('opt-d2-e', 'Option E — Quick Meal', [
            BAKERY_CHEESE_SANDWICH,
            { ...MILK_250, portion: '~250 ml milk (if wanted)' },
            SEASONAL_FRUIT,
          ]),
          makeOption('opt-d2-f', 'Option F — Custom', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-day-3',
        name: 'Meal 3 — Family Lunch / Post-Workout',
        scheduledTime: 'Post-workout / Family time',
        order: 3,
        notes:
          'Eat available family food. Rice starts ~6 standard tbsp (1 large serving spoon ≈ 2–3 std tbsp). No chicken thighs. Never measure fried potatoes in tbsp (use fist-sized reference). Do not add extra rice to macarona bil bechamel or bread to a burger.',
        options: buildFamilyLunchOptions('opt-d3'),
      }),
      makeMeal({
        id: 'm-day-4',
        name: 'Meal 4 — Evening Meal',
        scheduledTime: '~3–4h after lunch',
        order: 4,
        notes: 'Adjust portion based on hunger and the rest of the day.',
        options: [
          makeOption('opt-d4-a', 'Option A — Eggs & Bread', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_HALF_TO_ONE,
          ]),
          makeOption('opt-d4-b', 'Option B — Ful & Bread', [
            FUL_BOWL,
            BALADI_HALF_TO_ONE,
            OIL_OR_TAHINI,
          ]),
          makeOption('opt-d4-c', 'Option C — Gebna Areesh & Bread', [
            GEBNA_AREESH_60,
            BALADI_HALF_TO_ONE,
            { ...MILK_250, portion: '~250 ml milk (optional)' },
          ]),
          makeOption('opt-d4-d', 'Option D — Boiled Potatoes & Milk', [
            BOILED_POTATOES_2,
            { ...MILK_250, portion: '~250 ml milk (if wanted)' },
            {
              name: 'Bread or available food (if still hungry)',
              portion: 'Optional extra',
              calories: 0,
              protein: 0,
              carbs: 0,
              fats: 0,
              icon: 'bread',
            },
          ]),
          makeOption('opt-d4-e', 'Option E — Leftover Family Lunch', [
            {
              name: 'Leftover family lunch',
              portion: 'Log actual food and household amount',
              calories: 400,
              protein: 28,
              carbs: 40,
              fats: 14,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-d4-f', 'Option F — Quick Sandwich', [
            BAKERY_CHEESE_SANDWICH,
            {
              name: 'Milk or seasonal fruit (if available)',
              portion: 'Optional side',
              calories: 130,
              protein: 4,
              carbs: 19,
              fats: 4,
              icon: 'fruit',
            },
          ]),
          makeOption('opt-d4-g', 'Option G — Custom Meal', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-day-5',
        name: 'Meal 5 — Optional Snack',
        scheduledTime: 'Optional when hungry',
        order: 5,
        notes:
          'Use when hungry, on long days, or before a long gap. Tea/sugar: specify actual spoon size or description. Homemade juice: include added sugar if reported.',
        options: [
          makeOption('opt-d5-a', 'Option A — Milk & Fruit', [MILK_250, SEASONAL_FRUIT]),
          makeOption('opt-d5-b', 'Option B — Half Baladi Loaf & Gebna Areesh', [
            BALADI_HALF,
            GEBNA_AREESH_60,
          ]),
          makeOption('opt-d5-c', 'Option C — Boiled Potatoes', [
            {
              name: 'Boiled potatoes',
              portion: '1–2 medium boiled potatoes',
              calories: 180,
              protein: 4,
              carbs: 40,
              fats: 0,
              icon: 'salad',
            },
            {
              name: 'Available protein/side food',
              portion: 'Optional household side',
              calories: 90,
              protein: 8,
              carbs: 2,
              fats: 5,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-d5-d', 'Option D — Small Bakery Cheese Sandwich', [
            BAKERY_CHEESE_SANDWICH,
          ]),
          makeOption('opt-d5-e', 'Option E — Seasonal Fruit & Milk', [
            SEASONAL_FRUIT,
            { ...MILK_250, portion: '~250 ml milk or available food' },
          ]),
          makeOption('opt-d5-f', 'Option F — Tea with Milk & Sugar', [
            {
              name: 'Tea with milk & sugar (note actual spoon size)',
              portion: '1 cup + food alongside if needed',
              calories: 90,
              protein: 3,
              carbs: 14,
              fats: 3,
              icon: 'shake',
            },
          ]),
          makeOption('opt-d5-g', 'Option G — Custom Snack', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
    ],
  },

  // =========================================================================
  // ROUTINE 2 — NIGHT TRAINING
  // =========================================================================
  {
    id: 'routine-night-training',
    name: 'Night Training',
    description:
      'For evening or late workouts (6–8 PM, 10 PM–midnight, or 11 PM–1 AM). 4 meals + 5th post-workout option. Meals between 12:00–4:59 AM belong to the previous nutrition day (Africa/Cairo).',
    isCurrent: false,
    targetCalories: 0,
    targetProtein: 0,
    targetCarbs: 0,
    targetFats: 0,
    waterCount: 0,
    waterTarget: 12,
    supplements: [],
    meals: [
      makeMeal({
        id: 'm-night-1',
        name: 'Meal 1 — Breakfast',
        scheduledTime: 'After waking',
        order: 1,
        notes: 'Eat after waking when practical. Max 3 whole eggs/meal.',
        options: [
          makeOption('opt-n1-a', 'Option A — Scrambled Eggs', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_1,
            TOMATO_CUCUMBER,
          ]),
          makeOption('opt-n1-b', 'Option B — Ful Breakfast', [
            FUL_BOWL,
            BALADI_1,
            OIL_OR_TAHINI,
          ]),
          makeOption('opt-n1-c', 'Option C — Gebna Areesh Breakfast', [
            GEBNA_AREESH_60,
            BALADI_1,
            { ...MILK_250, portion: '~250 ml milk (optional)' },
          ]),
          makeOption('opt-n1-d', 'Option D — Boiled Potatoes', [
            BOILED_POTATOES_2,
            {
              name: 'Eggs (2 whole), ful, or gebna areesh (~60 g)',
              portion: 'Pick 1 protein serving',
              calories: 145,
              protein: 12,
              carbs: 1,
              fats: 10,
              icon: 'egg',
            },
          ]),
          makeOption('opt-n1-e', 'Option E — Small Bakery Cheese Sandwich', [
            BAKERY_CHEESE_SANDWICH,
            { ...MILK_250, portion: '~250 ml milk (optional)' },
          ]),
          makeOption('opt-n1-f', 'Option F — Custom Breakfast', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-night-2',
        name: 'Meal 2 — Midday Meal',
        scheduledTime: '~3–4h after breakfast',
        order: 2,
        notes: 'Flexible midday meal before family lunch.',
        options: [
          makeOption('opt-n2-a', 'Option A — Ful & Baladi Bread', [
            FUL_BOWL,
            BALADI_1,
            OIL_OR_TAHINI,
          ]),
          makeOption('opt-n2-b', 'Option B — Eggs & Bread', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_1,
          ]),
          makeOption('opt-n2-c', 'Option C — Gebna Areesh & Bread', [
            GEBNA_AREESH_60,
            BALADI_1,
            { ...MILK_250, portion: '~250 ml milk (optional)' },
          ]),
          makeOption('opt-n2-d', 'Option D — Boiled Potatoes & Protein', [
            BOILED_POTATOES_2,
            {
              name: 'Available protein food',
              portion: 'Eggs, ful, gebna areesh, or meat',
              calories: 145,
              protein: 12,
              carbs: 1,
              fats: 10,
              icon: 'egg',
            },
          ]),
          makeOption('opt-n2-e', 'Option E — Portion of Family Meal (if ready)', [
            {
              name: 'Portion of family meal',
              portion: 'Household serving if ready',
              calories: 400,
              protein: 28,
              carbs: 40,
              fats: 14,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-n2-f', 'Option F — Custom Meal', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-night-3',
        name: 'Meal 3 — Family Lunch',
        scheduledTime: 'Family meal time',
        order: 3,
        notes:
          'Same family lunch choices as Daytime Training. Rice/macaroni start ~6 standard tbsp. Include vegetables when available. Adjust to hunger & training needs.',
        options: buildFamilyLunchOptions('opt-n3'),
      }),
      makeMeal({
        id: 'm-night-4',
        name: 'Meal 4 — Pre-Workout Meal',
        scheduledTime: '~1.5–3h before training',
        order: 4,
        notes:
          'Avoid forcing a large meal right before training. Pick familiar foods that sit comfortably.',
        options: [
          makeOption('opt-n4-a', 'Option A — Rice with Vermicelli & Chicken/Meat', [
            RICE_VERMICELLI_6,
            {
              name: 'Available chicken breast or meat',
              portion: 'Comfortable portion',
              calories: 220,
              protein: 32,
              carbs: 0,
              fats: 9,
              icon: 'chicken',
            },
          ]),
          makeOption('opt-n4-b', 'Option B — Plain Macaroni & Protein', [
            MACARONI_6,
            {
              name: 'Available protein',
              portion: 'Comfortable portion',
              calories: 220,
              protein: 30,
              carbs: 1,
              fats: 9,
              icon: 'meat',
            },
          ]),
          makeOption('opt-n4-c', 'Option C — Baladi Bread with Ful or Gebna Areesh', [
            BALADI_1,
            {
              name: 'Ful or gebna areesh',
              portion: '1 usual serving',
              calories: 145,
              protein: 11,
              carbs: 18,
              fats: 3,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-n4-d', 'Option D — Boiled Potatoes & 2 Whole Eggs', [
            BOILED_POTATOES_2,
            EGGS_2,
          ]),
          makeOption('opt-n4-e', 'Option E — Small Cheese Sandwich & Milk', [
            BAKERY_CHEESE_SANDWICH,
            { ...MILK_250, portion: '~250 ml milk (if tolerated)' },
          ]),
          makeOption('opt-n4-f', 'Option F — Familiar Family Meal', [
            {
              name: 'Familiar family meal',
              portion: 'Comfortable pre-workout portion',
              calories: 380,
              protein: 24,
              carbs: 42,
              fats: 12,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-n4-g', 'Option G — Custom Pre-Workout Meal', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-night-5',
        name: 'Meal 5 — Post-Workout',
        scheduledTime: 'After training if hungry',
        order: 5,
        notes:
          'Eat if hungry or last meal was hours ago. Do not force a large meal when full, and do not skip just because training ended after midnight.',
        options: [
          makeOption('opt-n5-a', 'Option A — Leftover Family Food', [
            {
              name: 'Leftover family food',
              portion: 'Normal portion',
              calories: 400,
              protein: 28,
              carbs: 40,
              fats: 14,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-n5-b', 'Option B — 2 Whole Scrambled Eggs & Bread', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_1,
          ]),
          makeOption('opt-n5-c', 'Option C — Gebna Areesh & Bread', [
            GEBNA_AREESH_60,
            BALADI_HALF_TO_ONE,
          ]),
          makeOption('opt-n5-d', 'Option D — 250 ml Milk & Bread / Snack', [
            MILK_250,
            {
              name: 'Baladi bread or available snack',
              portion: '1/2–1 loaf or light snack',
              calories: 190,
              protein: 6,
              carbs: 38,
              fats: 1,
              icon: 'bread',
            },
          ]),
          makeOption('opt-n5-e', 'Option E — Boiled Potatoes & Protein', [
            BOILED_POTATOES_2,
            {
              name: 'Available protein food',
              portion: 'Eggs, ful, gebna areesh, or leftover meat',
              calories: 145,
              protein: 12,
              carbs: 1,
              fats: 10,
              icon: 'egg',
            },
          ]),
          makeOption('opt-n5-f', 'Option F — Custom Post-Workout Meal', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
    ],
  },

  // =========================================================================
  // ROUTINE 3 — REST DAY
  // =========================================================================
  {
    id: 'routine-rest-day',
    name: 'Rest Day',
    description:
      '4 balanced meals (~3–4h apart) + optional 5th snack. Rest days still need enough food for growth and recovery — do not skip meals or remove carbs automatically.',
    isCurrent: false,
    targetCalories: 0,
    targetProtein: 0,
    targetCarbs: 0,
    targetFats: 0,
    waterCount: 0,
    waterTarget: 12,
    supplements: [],
    meals: [
      makeMeal({
        id: 'm-rest-1',
        name: 'Meal 1 — Breakfast',
        scheduledTime: 'After waking',
        order: 1,
        notes: 'Keep balanced protein & carbs on rest days.',
        options: [
          makeOption('opt-r1-a', 'Option A — Scrambled Eggs & Baladi Loaf', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_1,
          ]),
          makeOption('opt-r1-b', 'Option B — Ful & Baladi Loaf', [
            FUL_BOWL,
            BALADI_1,
            OIL_OR_TAHINI,
          ]),
          makeOption('opt-r1-c', 'Option C — Gebna Areesh & Bread', [
            GEBNA_AREESH_60,
            BALADI_1,
          ]),
          makeOption('opt-r1-d', 'Option D — Boiled Potatoes with Eggs or Ful', [
            BOILED_POTATOES_2,
            {
              name: 'Eggs (2 whole) or ful bowl',
              portion: 'Pick 1 protein serving',
              calories: 145,
              protein: 12,
              carbs: 1,
              fats: 10,
              icon: 'egg',
            },
          ]),
          makeOption('opt-r1-e', 'Option E — Custom Breakfast', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-rest-2',
        name: 'Meal 2 — Midday',
        scheduledTime: '~3–4h after breakfast',
        order: 2,
        notes: 'Flexible midday meal adjusted to hunger.',
        options: [
          makeOption('opt-r2-a', 'Option A — Ful Sandwich', [BALADI_1, FUL_BOWL]),
          makeOption('opt-r2-b', 'Option B — Gebna Areesh Sandwich', [BALADI_1, GEBNA_AREESH_60]),
          makeOption('opt-r2-c', 'Option C — 2 Whole Eggs & Bread', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_1,
          ]),
          makeOption('opt-r2-d', 'Option D — Boiled Potatoes & Available Food', [
            BOILED_POTATOES_2,
            {
              name: 'Available protein/side food',
              portion: 'Eggs, ful, or gebna areesh',
              calories: 145,
              protein: 12,
              carbs: 1,
              fats: 10,
              icon: 'egg',
            },
          ]),
          makeOption('opt-r2-e', 'Option E — Custom Meal', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-rest-3',
        name: 'Meal 3 — Family Lunch',
        scheduledTime: 'Family meal time',
        order: 3,
        notes:
          'Eat available family lunch. Keep rice, bread, or potatoes available. Never measure fried potatoes in tablespoons (fist-sized reference).',
        options: buildFamilyLunchOptions('opt-r3'),
      }),
      makeMeal({
        id: 'm-rest-4',
        name: 'Meal 4 — Evening Meal',
        scheduledTime: '~3–4h after lunch',
        order: 4,
        notes: 'Do not skip meals to compensate for earlier eating.',
        options: [
          makeOption('opt-r4-a', 'Option A — Eggs & Bread', [
            EGGS_2,
            COOKING_FAT_NORMAL,
            BALADI_HALF_TO_ONE,
          ]),
          makeOption('opt-r4-b', 'Option B — Ful & Bread', [
            FUL_BOWL,
            BALADI_HALF_TO_ONE,
            OIL_OR_TAHINI,
          ]),
          makeOption('opt-r4-c', 'Option C — Gebna Areesh & Bread', [
            GEBNA_AREESH_60,
            BALADI_HALF_TO_ONE,
          ]),
          makeOption('opt-r4-d', 'Option D — Boiled Potatoes & Milk', [
            BOILED_POTATOES_2,
            MILK_250,
            {
              name: 'Other food (if still hungry)',
              portion: 'Optional extra',
              calories: 0,
              protein: 0,
              carbs: 0,
              fats: 0,
              icon: 'bread',
            },
          ]),
          makeOption('opt-r4-e', 'Option E — Leftover Family Food', [
            {
              name: 'Leftover family food',
              portion: 'Log actual food and amount',
              calories: 400,
              protein: 28,
              carbs: 40,
              fats: 14,
              icon: 'bowl',
            },
          ]),
          makeOption('opt-r4-f', 'Option F — Custom Meal', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
      makeMeal({
        id: 'm-rest-5',
        name: 'Meal 5 — Optional Snack',
        scheduledTime: 'Optional when hungry',
        order: 5,
        notes: 'Optional recovery snack when hungry.',
        options: [
          makeOption('opt-r5-a', 'Option A — Milk', [MILK_250]),
          makeOption('opt-r5-b', 'Option B — Seasonal Fruit', [SEASONAL_FRUIT]),
          makeOption('opt-r5-c', 'Option C — Bread with Cheese', [BALADI_HALF, GEBNA_AREESH_60]),
          makeOption('opt-r5-d', 'Option D — Small Bakery Cheese Sandwich', [
            BAKERY_CHEESE_SANDWICH,
          ]),
          makeOption('opt-r5-e', 'Option E — Custom Snack', [CUSTOM_PLACEHOLDER_ITEM], true),
        ],
      }),
    ],
  },
];

'use client';

import React, { useState, useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';
import {
  MealSystem,
  Meal,
  MealOption,
  FoodItem,
  SupplementItem,
  WalkingSession,
  AppSettings,
  CompletedNutritionLog,
} from '@/lib/types';
import { AddWalkModal } from './AddWalkModal';
import {
  UtensilsCrossed,
  Footprints,
  Plus,
  Check,
  Trash2,
  Clock,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Droplets,
  Egg,
  Soup,
  Drumstick,
  Beef,
  Fish,
  Apple,
  CupSoda,
  Salad,
  Sandwich,
  Calendar,
  Pencil,
  X,
  Trophy,
  Sparkles,
  Copy,
  RotateCcw,
  AlertTriangle,
  FileText,
  Sun,
  Moon,
  BedDouble,
  Scale,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { formatSafeNumber, formatTimeTo12h, formatTimeTo24h, formatSafeDate, calculateSleepDuration } from '@/lib/utils';
import { soundManager } from '@/lib/sound';
import { getTodayDateKey, formatReadableDateKey, generateNutritionReportText } from '@/lib/export-ai';
import { DEFAULT_MEAL_SYSTEMS } from '@/lib/default-meals';
import {
  cloneDefaultMealSystems,
  hasAnyMealSystemsProgress,
  hasMealSystemProgress,
  resetAllMealSystemsChecks,
  resetMealSystemChecks,
} from '@/lib/nutrition-helpers';
import { localDb } from '@/lib/storage';
import { firebaseSync } from '@/lib/firebase-sync';

interface MealSystemViewProps {
  mealSystems: MealSystem[];
  walkingSessions: WalkingSession[];
  nutritionLogs?: CompletedNutritionLog[];
  settings: AppSettings;
  onUpdateMealSystems: (updated: MealSystem[], options?: { immediate?: boolean }) => void;
  onUpdateWalkingSessions: (updated: WalkingSession[]) => void;
  onSaveNutritionLog?: (log: CompletedNutritionLog) => void;
  onDeleteNutritionLog?: (logId: string) => void;
  onDailyMetricsChange?: () => void;
  syncRevision?: number;
}

const FOOD_ICON_OPTIONS: {
  id: NonNullable<FoodItem['icon']>;
  label: string;
}[] = [
  { id: 'egg', label: 'Eggs' },
  { id: 'bowl', label: 'Bowl / Oats / Rice' },
  { id: 'chicken', label: 'Chicken / Poultry' },
  { id: 'meat', label: 'Steak / Beef' },
  { id: 'fish', label: 'Fish / Seafood' },
  { id: 'fruit', label: 'Fruit / Carbs' },
  { id: 'shake', label: 'Shake / Drink' },
  { id: 'salad', label: 'Greens / Veggies' },
  { id: 'bread', label: 'Bread / Wrap' },
];

function guessFoodIcon(name: string, explicitIcon?: FoodItem['icon']): NonNullable<FoodItem['icon']> {
  if (explicitIcon) return explicitIcon;
  const lower = name.toLowerCase();
  if (lower.includes('egg') || lower.includes('omelet')) return 'egg';
  if (lower.includes('chicken') || lower.includes('turkey')) return 'chicken';
  if (lower.includes('beef') || lower.includes('steak') || lower.includes('meat')) return 'meat';
  if (lower.includes('salmon') || lower.includes('tuna') || lower.includes('fish')) return 'fish';
  if (lower.includes('whey') || lower.includes('shake') || lower.includes('coffee') || lower.includes('milk')) return 'shake';
  if (lower.includes('banana') || lower.includes('berry') || lower.includes('apple') || lower.includes('fruit')) return 'fruit';
  if (lower.includes('salad') || lower.includes('veggie') || lower.includes('avocado') || lower.includes('potato')) return 'salad';
  if (lower.includes('bread') || lower.includes('toast') || lower.includes('cake')) return 'bread';
  return 'bowl';
}

function FoodCategoryIcon({
  iconType,
  className = 'w-4 h-4',
}: {
  iconType: NonNullable<FoodItem['icon']>;
  className?: string;
}) {
  switch (iconType) {
    case 'egg':
      return <Egg className={className} />;
    case 'chicken':
      return <Drumstick className={className} />;
    case 'meat':
      return <Beef className={className} />;
    case 'fish':
      return <Fish className={className} />;
    case 'fruit':
      return <Apple className={className} />;
    case 'shake':
      return <CupSoda className={className} />;
    case 'salad':
      return <Salad className={className} />;
    case 'bread':
      return <Sandwich className={className} />;
    case 'bowl':
    default:
      return <Soup className={className} />;
  }
}

function formatDisplayTime(timeStr: string): string {
  if (!timeStr) return 'Flexible';
  const trimmed = timeStr.trim();
  if (!trimmed) return 'Flexible';
  if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
    const [hStr, m] = trimmed.split(':');
    const h = parseInt(hStr, 10);
    if (!isNaN(h) && h >= 0 && h <= 23) {
      const suffix = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${String(h12).padStart(2, '0')}:${m} ${suffix}`;
    }
  }
  return trimmed;
}

export const MealSystemView: React.FC<MealSystemViewProps> = ({
  mealSystems,
  walkingSessions,
  nutritionLogs = [],
  settings,
  onUpdateMealSystems,
  onUpdateWalkingSessions,
  onSaveNutritionLog,
  onDeleteNutritionLog,
  onDailyMetricsChange,
  syncRevision = 0,
}) => {
  const currentSystem = mealSystems.find((s) => s.isCurrent) || mealSystems[0] || null;

  // Top mode: Nutrition vs Walking
  const [sectionTab, setSectionTab] = useState<'nutrition' | 'walking'>('nutrition');
  // Sub-view inside Nutrition matching the screenshot: Today | Routine | History
  const [nutritionSubTab, setNutritionSubTab] = useState<'today' | 'routine' | 'history'>('today');
  const [savedToast, setSavedToast] = useState(false);
  const [copiedNutritionToast, setCopiedNutritionToast] = useState(false);

  // Full Meal Editor Sheet / Screen state (matches the 3rd & 4th phone screens in the user's screenshot)
  const [editorState, setEditorState] = useState<{
    isOpen: boolean;
    mode: 'add' | 'edit';
    mealId?: string;
    name: string;
    scheduledTime: string;
    foods: FoodItem[];
    notes: string;
    position: number;
  } | null>(null);

  // Inline new food row inside the editor or quick add
  const [isAddingFoodInEditor, setIsAddingFoodInEditor] = useState(false);
  const [draftFoodName, setDraftFoodName] = useState('');
  const [draftFoodPortion, setDraftFoodPortion] = useState('');
  const [draftFoodIcon, setDraftFoodIcon] = useState<NonNullable<FoodItem['icon']>>('egg');

  // Supplement adder state
  const [isAddingSupplement, setIsAddingSupplement] = useState(false);
  const [newSupplementName, setNewSupplementName] = useState('');

  // Custom Off-Menu Meal Modal state
  const [customMealModal, setCustomMealModal] = useState<{
    isOpen: boolean;
    mealId: string;
    mealName: string;
    optionTitle: string;
    foodName: string;
    portion: string;
    calories: string;
    protein: string;
    carbs: string;
    fats: string;
  } | null>(null);

  const [recentCustomFoods, setRecentCustomFoods] = useState<{
    foodName: string;
    portion: string;
    calories: string;
    protein: string;
    carbs: string;
    fats: string;
  }[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('osama_recent_custom_foods');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore
      }
    }
    return [];
  });

  // Full Meal Option Editor Modal State (Add brand-new option or edit an existing option)
  const [optionEditorModal, setOptionEditorModal] = useState<{
    isOpen: boolean;
    mode: 'add' | 'edit';
    mealId: string;
    mealName: string;
    optionId?: string;
    title: string;
    foods: {
      id: string;
      name: string;
      portion: string;
      icon: NonNullable<FoodItem['icon']>;
      protein: number;
      carbs: number;
      fats: number;
      calories: number;
    }[];
  } | null>(null);

  // Draft food row inside Option Editor Modal
  const [optDraftFoodName, setOptDraftFoodName] = useState('');
  const [optDraftFoodPortion, setOptDraftFoodPortion] = useState('');
  const [optDraftFoodIcon, setOptDraftFoodIcon] = useState<NonNullable<FoodItem['icon']>>('bowl');
  const [optDraftProtein, setOptDraftProtein] = useState('');
  const [optDraftCarbs, setOptDraftCarbs] = useState('');
  const [optDraftFats, setOptDraftFats] = useState('');
  const [optDraftCalories, setOptDraftCalories] = useState('');

  // Delete Option Confirmation Modal State
  const [deleteOptionConfirm, setDeleteOptionConfirm] = useState<{
    mealId: string;
    optionId: string;
    optionTitle: string;
  } | null>(null);

  // Delete Meal Confirmation Modal State (replaces window.confirm)
  const [deleteMealConfirm, setDeleteMealConfirm] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // Restore Default Meals Confirmation Modal State (replaces window.confirm)
  const [isRestoreDefaultConfirmOpen, setIsRestoreDefaultConfirmOpen] = useState(false);

  // Guard against accidentally overwriting today's saved report with an empty reset board
  const [isOverwriteEmptyConfirmOpen, setIsOverwriteEmptyConfirmOpen] = useState(false);

  // Explicit confirmation modal for Reset Day (resets all checked meals, foods, water & supplements across routines)
  const [isResetDayConfirmOpen, setIsResetDayConfirmOpen] = useState(false);
  const [resetToast, setResetToast] = useState(false);

  // Quick inline food adder for active option in a meal
  const [quickAddFoodMealId, setQuickAddFoodMealId] = useState<string | null>(null);
  const [quickFoodName, setQuickFoodName] = useState('');
  const [quickFoodPortion, setQuickFoodPortion] = useState('');
  const [quickFoodCalories, setQuickFoodCalories] = useState('');
  const [quickFoodProtein, setQuickFoodProtein] = useState('');

  // Accordion drawer state for alternative replacement options per meal (collapsed by default to save space)
  const [expandedReplacements, setExpandedReplacements] = useState<Record<string, boolean>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('osama_meal_expanded_options');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
        }
      } catch {
        // ignore
      }
    }
    return {};
  });

  // Collapse state for each meal's active/eaten food items checklist (open by default until user collapses)
  const [collapsedFoods, setCollapsedFoods] = useState<Record<string, boolean>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('osama_meal_collapsed_foods');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>;
        }
      } catch {
        // ignore
      }
    }
    return {};
  });

  // Expand state for saved Nutrition History day cards (collapsed by default to save space)
  const [expandedHistoryLogs, setExpandedHistoryLogs] = useState<Record<string, boolean>>({});

  // Quick inline manual note editor per meal
  const [editingMealNoteId, setEditingMealNoteId] = useState<string | null>(null);
  const [draftMealNoteText, setDraftMealNoteText] = useState('');

  // Walk modal state
  const [isAddWalkOpen, setIsAddWalkOpen] = useState(false);

  // Wake-up Time & Sleep Time tracking
  const [wakeTime, setWakeTime] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const today = getTodayDateKey();
        const savedToday = localStorage.getItem(`osama_nutrition_wake_time_${today}`);
        if (savedToday) return formatTimeTo24h(savedToday);
        const saved = localStorage.getItem('osama_nutrition_wake_time');
        if (saved) return formatTimeTo24h(saved);
      } catch {
        // Ignore storage errors
      }
    }
    return formatTimeTo24h(currentSystem?.wakeTime || '07:30');
  });

  // Last night's bedtime (the sleep time of the day before)
  const [sleepTime, setSleepTime] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const today = getTodayDateKey();
        const savedToday = localStorage.getItem(`osama_nutrition_sleep_time_${today}`);
        if (savedToday) return formatTimeTo24h(savedToday);
        const saved = localStorage.getItem('osama_nutrition_sleep_time');
        if (saved) return formatTimeTo24h(saved);
      } catch {
        // Ignore storage errors
      }
    }
    return formatTimeTo24h(currentSystem?.sleepTime || '23:30');
  });

  // Morning Body Weight tracking (Optional, starts completely empty each morning — never forces a default or carries over yesterday's number)
  const [morningWeight, setMorningWeight] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const today = getTodayDateKey();
        const saved = localStorage.getItem(`osama_nutrition_morning_weight_${today}`);
        if (saved !== null) return saved;
      } catch {
        // Ignore storage errors
      }
    }
    return '';
  });

  // Refresh wake/sleep/weight when cloud restore or backup import increments syncRevision
  useEffect(() => {
    if (syncRevision === 0 || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      try {
        const today = getTodayDateKey();
        const savedWake = localStorage.getItem(`osama_nutrition_wake_time_${today}`);
        if (savedWake) setWakeTime(formatTimeTo24h(savedWake));
        const savedSleep = localStorage.getItem(`osama_nutrition_sleep_time_${today}`);
        if (savedSleep) setSleepTime(formatTimeTo24h(savedSleep));
        const savedWeight = localStorage.getItem(`osama_nutrition_morning_weight_${today}`);
        setMorningWeight(savedWeight ?? '');
      } catch {
        // Ignore
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [syncRevision]);

  // Calculate actual sleep duration between last night's bedtime and today's wake-up time with zero lag
  const sleepDuration = useMemo(
    () => calculateSleepDuration(sleepTime, wakeTime),
    [sleepTime, wakeTime]
  );

  if (!currentSystem) {
    return <div className="p-8 text-center text-zinc-500">No nutrition routine found.</div>;
  }

  const waterTarget = currentSystem.waterTarget || 8;
  const waterCount = Math.min(waterTarget, Math.max(0, currentSystem.waterCount ?? 0));
  const supplements: SupplementItem[] = currentSystem.supplements || [
    { id: 'sup-1', name: 'Creatine 5g', taken: false },
    { id: 'sup-2', name: 'Multivitamin', taken: false },
  ];

  const updateCurrentSystem = (
    updater: (sys: MealSystem) => MealSystem,
    options?: { immediate?: boolean }
  ) => {
    const updatedSystems = mealSystems.map((s) =>
      s.id === currentSystem.id ? updater(s) : s
    );
    onUpdateMealSystems(updatedSystems, options);
  };

  const persistExpandedReplacements = (next: Record<string, boolean>) => {
    setExpandedReplacements(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('osama_meal_expanded_options', JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const persistCollapsedFoods = (next: Record<string, boolean>) => {
    setCollapsedFoods(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('osama_meal_collapsed_foods', JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  // Toggle drawer for replacements/options
  const toggleReplacementsDrawer = (mealId: string) => {
    soundManager.playClickPop();
    persistExpandedReplacements({
      ...expandedReplacements,
      [mealId]: !(expandedReplacements[mealId] ?? false),
    });
  };

  // Toggle active/eaten food items checklist inside a meal card
  const toggleMealFoodsCollapse = (mealId: string) => {
    soundManager.playClickPop();
    persistCollapsedFoods({
      ...collapsedFoods,
      [mealId]: !(collapsedFoods[mealId] ?? false),
    });
  };

  // Bulk collapse/expand controls for current routine
  const handleToggleAllFoods = (collapse: boolean) => {
    soundManager.playClickPop();
    const next: Record<string, boolean> = { ...collapsedFoods };
    currentSystem.meals.forEach((m) => {
      next[m.id] = collapse;
    });
    persistCollapsedFoods(next);
  };

  const handleToggleAllOptions = (expand: boolean) => {
    soundManager.playClickPop();
    const next: Record<string, boolean> = { ...expandedReplacements };
    currentSystem.meals.forEach((m) => {
      next[m.id] = expand;
    });
    persistExpandedReplacements(next);
  };

  const handleToggleEatenMealsCollapse = (collapse: boolean) => {
    soundManager.playClickPop();
    const nextFoods: Record<string, boolean> = { ...collapsedFoods };
    const nextOpts: Record<string, boolean> = { ...expandedReplacements };
    currentSystem.meals.forEach((m) => {
      const done = m.consumed || (m.foods.length > 0 && m.foods.every((f) => f.consumed));
      if (done) {
        nextFoods[m.id] = collapse;
        if (collapse) nextOpts[m.id] = false;
      }
    });
    persistCollapsedFoods(nextFoods);
    if (collapse) persistExpandedReplacements(nextOpts);
  };

  // Quick manual note editing for meals
  const handleStartEditMealNote = (mealId: string, currentNotes?: string) => {
    soundManager.playClickPop();
    setEditingMealNoteId(mealId);
    setDraftMealNoteText(currentNotes || '');
  };

  const handleSaveMealNote = (mealId: string, newNotes: string) => {
    soundManager.playClickPop();
    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) =>
        m.id === mealId ? { ...m, notes: newNotes.trim() || undefined } : m
      ),
    }));
    setEditingMealNoteId(null);
  };

  // Switch active eating routine (Morning Training vs Evening Training)
  const handleSwitchRoutine = (targetId: string) => {
    soundManager.playClickPop();
    const updated = mealSystems.map((s) => ({
      ...s,
      isCurrent: s.id === targetId,
    }));
    onUpdateMealSystems(updated);
  };

  // Select a replacement option for a meal
  const handleSelectOption = (mealId: string, optionId: string) => {
    soundManager.playClickPop();
    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) => {
        if (m.id !== mealId) return m;
        const opt = m.options?.find((o) => o.id === optionId);
        if (!opt) return m;
        const isMealConsumed = m.consumed || (m.foods.length > 0 && m.foods.every((f) => f.consumed));
        return {
          ...m,
          selectedOptionId: optionId,
          foods: opt.foods.map((f) => ({
            ...f,
            consumed: isMealConsumed,
          })),
        };
      }),
    }));
  };

  // Save custom off-menu meal option and immediately select it
  const handleSaveCustomMealOption = () => {
    if (!customMealModal || !customMealModal.foodName.trim()) return;
    soundManager.playOverloadLevelUp();

    const cal = parseInt(customMealModal.calories, 10) || 0;
    const pro = parseInt(customMealModal.protein, 10) || 0;
    const carb = parseInt(customMealModal.carbs, 10) || 0;
    const fat = parseInt(customMealModal.fats, 10) || 0;
    const foodName = customMealModal.foodName.trim();
    const portion = customMealModal.portion.trim() || '1 serving';
    const optTitle =
      customMealModal.optionTitle.trim() ||
      `Custom: ${foodName}${portion ? ` (${portion})` : ''}`;

    const newOptId = `opt-custom-${Date.now()}`;
    const customFood: FoodItem = {
      id: `f-custom-${Date.now()}`,
      name: foodName,
      portion,
      icon: guessFoodIcon(foodName),
      protein: pro,
      carbs: carb,
      fats: fat,
      calories: cal,
      consumed: true,
    };

    const newOption: MealOption = {
      id: newOptId,
      title: optTitle,
      foods: [customFood],
      isCustom: true,
    };

    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) => {
        if (m.id !== customMealModal.mealId) return m;
        const existing = m.options || [];
        return {
          ...m,
          consumed: true,
          selectedOptionId: newOptId,
          options: [...existing, newOption],
          foods: [customFood],
        };
      }),
    }));

    const updatedRecent = [
      {
        foodName,
        portion,
        calories: String(cal),
        protein: String(pro),
        carbs: String(carb),
        fats: String(fat),
      },
      ...recentCustomFoods.filter(
        (item) => item.foodName.toLowerCase() !== foodName.toLowerCase()
      ),
    ].slice(0, 6);
    setRecentCustomFoods(updatedRecent);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('osama_recent_custom_foods', JSON.stringify(updatedRecent));
      } catch {
        // ignore
      }
    }

    setCustomMealModal(null);
  };

  // Open modal to add a brand-new alternative option to a meal
  const handleOpenAddOption = (meal: Meal) => {
    soundManager.playClickPop();
    const existingOptions =
      meal.options && meal.options.length > 0
        ? meal.options
        : [
            {
              id: `opt-std-${meal.id}`,
              title: `Standard: ${meal.foods.map((f) => f.name).join(' + ') || meal.name}`,
              foods: meal.foods,
            },
          ];
    const nextIdx = existingOptions.length + 1;

    setOptionEditorModal({
      isOpen: true,
      mode: 'add',
      mealId: meal.id,
      mealName: meal.name,
      title: `Option ${nextIdx}: `,
      foods: [
        {
          id: `f-${Date.now()}-1`,
          name: '',
          portion: '',
          icon: 'egg',
          protein: 0,
          carbs: 0,
          fats: 0,
          calories: 0,
        },
      ],
    });
    setOptDraftFoodName('');
    setOptDraftFoodPortion('');
    setOptDraftProtein('');
    setOptDraftCarbs('');
    setOptDraftFats('');
    setOptDraftCalories('');
    setOptDraftFoodIcon('bowl');
  };

  // Open modal to edit an existing option of a meal
  const handleOpenEditOption = (meal: Meal, option: MealOption) => {
    soundManager.playClickPop();
    setOptionEditorModal({
      isOpen: true,
      mode: 'edit',
      mealId: meal.id,
      mealName: meal.name,
      optionId: option.id,
      title: option.title,
      foods: option.foods.map((f) => ({
        id: f.id,
        name: f.name,
        portion: f.portion,
        icon: f.icon || guessFoodIcon(f.name),
        protein: f.protein || 0,
        carbs: f.carbs || 0,
        fats: f.fats || 0,
        calories: f.calories || 0,
      })),
    });
    setOptDraftFoodName('');
    setOptDraftFoodPortion('');
    setOptDraftProtein('');
    setOptDraftCarbs('');
    setOptDraftFats('');
    setOptDraftCalories('');
    setOptDraftFoodIcon('bowl');
  };

  // Save the Option modal (either adding or editing an option)
  const handleSaveOptionModal = () => {
    if (!optionEditorModal || !optionEditorModal.title.trim()) return;

    // Filter valid foods
    const foodsList = optionEditorModal.foods.filter((f) => f.name.trim().length > 0);

    // If user has a pending draft food row typed in, include it
    if (optDraftFoodName.trim()) {
      const pro = parseInt(optDraftProtein, 10) || 0;
      const carb = parseInt(optDraftCarbs, 10) || 0;
      const fat = parseInt(optDraftFats, 10) || 0;
      const cal = parseInt(optDraftCalories, 10) || (pro * 4 + carb * 4 + fat * 9);
      foodsList.push({
        id: `f-${Date.now()}`,
        name: optDraftFoodName.trim(),
        portion: optDraftFoodPortion.trim() || '1 serving',
        icon: optDraftFoodIcon,
        protein: pro,
        carbs: carb,
        fats: fat,
        calories: cal,
      });
    }

    if (foodsList.length === 0) {
      foodsList.push({
        id: `f-${Date.now()}`,
        name: optionEditorModal.title.trim(),
        portion: '1 serving',
        icon: guessFoodIcon(optionEditorModal.title),
        protein: 0,
        carbs: 0,
        fats: 0,
        calories: 0,
      });
    }

    const title = optionEditorModal.title.trim();
    const targetMealId = optionEditorModal.mealId;

    if (optionEditorModal.mode === 'add') {
      soundManager.playOverloadLevelUp();
      const newOptionId = `opt-${Date.now()}`;
      const newOption: MealOption = {
        id: newOptionId,
        title,
        foods: foodsList.map((f) => ({
          ...f,
          consumed: false,
        })),
        isCustom: true,
      };

      updateCurrentSystem((sys) => ({
        ...sys,
        meals: sys.meals.map((m) => {
          if (m.id !== targetMealId) return m;
          const currentOptions =
            m.options && m.options.length > 0
              ? m.options
              : [
                  {
                    id: `opt-std-${m.id}`,
                    title: `Standard: ${m.foods.map((f) => f.name).join(' + ') || m.name}`,
                    foods: m.foods,
                  },
                ];
          return {
            ...m,
            selectedOptionId: newOptionId,
            options: [...currentOptions, newOption],
            foods: newOption.foods,
          };
        }),
      }));
    } else if (optionEditorModal.mode === 'edit' && optionEditorModal.optionId) {
      soundManager.playClickPop();
      const targetOptId = optionEditorModal.optionId;

      updateCurrentSystem((sys) => ({
        ...sys,
        meals: sys.meals.map((m) => {
          if (m.id !== targetMealId) return m;
          const currentOptions =
            m.options && m.options.length > 0
              ? m.options
              : [
                  {
                    id: `opt-std-${m.id}`,
                    title: `Standard: ${m.foods.map((f) => f.name).join(' + ') || m.name}`,
                    foods: m.foods,
                  },
                ];

          const updatedOptions = currentOptions.map((opt) => {
            if (opt.id !== targetOptId) return opt;
            return {
              ...opt,
              title,
              foods: foodsList.map((f, idx) => {
                const existingFood = opt.foods.find((ef) => ef.id === f.id) || opt.foods[idx];
                return {
                  ...f,
                  consumed: existingFood ? existingFood.consumed : false,
                };
              }),
            };
          });

          // If this option is currently active, update meal.foods
          const isActive = (m.selectedOptionId || currentOptions[0]?.id) === targetOptId;
          const updatedActiveOpt = updatedOptions.find((o) => o.id === targetOptId);

          return {
            ...m,
            options: updatedOptions,
            foods: isActive && updatedActiveOpt ? updatedActiveOpt.foods : m.foods,
          };
        }),
      }));
    }

    setOptionEditorModal(null);
  };

  // Open confirmation to delete an option
  const handlePromptDeleteOption = (mealId: string, optionId: string, optionTitle: string) => {
    soundManager.playClickPop();
    setDeleteOptionConfirm({
      mealId,
      optionId,
      optionTitle,
    });
  };

  // Execute deletion of an option
  const handleConfirmDeleteOption = () => {
    if (!deleteOptionConfirm) return;
    const { mealId, optionId } = deleteOptionConfirm;
    soundManager.playClickPop();

    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) => {
        if (m.id !== mealId) return m;
        const currentOptions =
          m.options && m.options.length > 0
            ? m.options
            : [
                {
                  id: `opt-std-${m.id}`,
                  title: `Standard: ${m.foods.map((f) => f.name).join(' + ') || m.name}`,
                  foods: m.foods,
                },
              ];

        // Safeguard: Do not delete if only 1 option exists
        if (currentOptions.length <= 1) {
          return m;
        }

        const remainingOptions = currentOptions.filter((o) => o.id !== optionId);
        let nextSelectedId = m.selectedOptionId;
        let nextFoods = m.foods;

        // If active option was deleted, switch to the first remaining option
        if (m.selectedOptionId === optionId || !remainingOptions.some((o) => o.id === m.selectedOptionId)) {
          nextSelectedId = remainingOptions[0].id;
          nextFoods = remainingOptions[0].foods.map((f) => ({ ...f, consumed: false }));
        }

        return {
          ...m,
          selectedOptionId: nextSelectedId,
          options: remainingOptions,
          foods: nextFoods,
        };
      }),
    }));

    setDeleteOptionConfirm(null);
  };

  // Delete a specific food item from the active option & meal
  const handleDeleteFoodFromActiveOption = (mealId: string, foodId: string) => {
    soundManager.playClickPop();
    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) => {
        if (m.id !== mealId) return m;
        const updatedFoods = m.foods.filter((f) => f.id !== foodId);

        // Also update the active option's foods array if options exist
        const activeOptId = m.selectedOptionId || (m.options && m.options[0]?.id);
        const updatedOptions = m.options?.map((opt) => {
          if (opt.id === activeOptId) {
            return {
              ...opt,
              foods: opt.foods.filter((f) => f.id !== foodId),
            };
          }
          return opt;
        });

        return {
          ...m,
          foods: updatedFoods,
          options: updatedOptions || m.options,
        };
      }),
    }));
  };

  // Quick add food item to the active option & meal
  const handleQuickAddFoodToActiveOption = (mealId: string) => {
    if (!quickFoodName.trim()) return;
    soundManager.playClickPop();

    const cal = parseInt(quickFoodCalories, 10) || 0;
    const pro = parseInt(quickFoodProtein, 10) || 0;
    const newFood: FoodItem = {
      id: `f-${Date.now()}`,
      name: quickFoodName.trim(),
      portion: quickFoodPortion.trim() || '1 serving',
      icon: guessFoodIcon(quickFoodName),
      protein: pro,
      carbs: 0,
      fats: 0,
      calories: cal || pro * 4,
      consumed: false,
    };

    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) => {
        if (m.id !== mealId) return m;
        const updatedFoods = [...m.foods, newFood];

        const activeOptId = m.selectedOptionId || (m.options && m.options[0]?.id);
        const updatedOptions =
          m.options && m.options.length > 0
            ? m.options.map((opt) => {
                if (opt.id === activeOptId) {
                  return {
                    ...opt,
                    foods: [...opt.foods, newFood],
                  };
                }
                return opt;
              })
            : [
                {
                  id: `opt-std-${m.id}`,
                  title: m.name,
                  foods: updatedFoods,
                },
              ];

        return {
          ...m,
          foods: updatedFoods,
          options: updatedOptions,
        };
      }),
    }));

    setQuickFoodName('');
    setQuickFoodPortion('');
    setQuickFoodCalories('');
    setQuickFoodProtein('');
    setQuickAddFoodMealId(null);
  };

  // Toggle single food item consumed
  const handleToggleFood = (mealId: string, foodId: string) => {
    soundManager.playClickPop();
    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) => {
        if (m.id !== mealId) return m;
        const nextFoods = m.foods.map((f) =>
          f.id === foodId ? { ...f, consumed: !f.consumed } : f
        );
        return {
          ...m,
          consumed: nextFoods.length > 0 && nextFoods.every((f) => f.consumed),
          foods: nextFoods,
        };
      }),
    }));
  };

  // Toggle entire meal completed
  const handleToggleEntireMeal = (meal: Meal) => {
    soundManager.playClickPop();
    const isAllDone = meal.consumed || (meal.foods.length > 0 && meal.foods.every((f) => f.consumed));
    const nextState = !isAllDone;
    updateCurrentSystem((sys) => ({
      ...sys,
      meals: sys.meals.map((m) =>
        m.id === meal.id
          ? {
              ...m,
              consumed: nextState,
              foods: m.foods.map((f) => ({ ...f, consumed: nextState })),
            }
          : m
      ),
    }));
    // When marking a meal eaten, auto-collapse its replacement options drawer so the card stays tidy
    if (nextState && (expandedReplacements[meal.id] ?? false)) {
      persistExpandedReplacements({
        ...expandedReplacements,
        [meal.id]: false,
      });
    }
  };

  // Reorder / Move meal up or down in current routine
  const handleMoveMeal = (mealId: string, direction: 'up' | 'down') => {
    soundManager.playClickPop();
    updateCurrentSystem((sys) => {
      const meals = [...sys.meals];
      const index = meals.findIndex((m) => m.id === mealId);
      if (index === -1) return sys;
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= meals.length) return sys;

      const temp = meals[index];
      meals[index] = meals[targetIndex];
      meals[targetIndex] = temp;

      return {
        ...sys,
        meals: meals.map((m, idx) => ({ ...m, order: idx + 1 })),
      };
    });
  };

  const handleSetMealPosition = (mealId: string, newPosition: number) => {
    soundManager.playClickPop();
    updateCurrentSystem((sys) => {
      const meals = [...sys.meals];
      const currentIndex = meals.findIndex((m) => m.id === mealId);
      if (currentIndex === -1) return sys;
      const [moved] = meals.splice(currentIndex, 1);
      const targetIdx = Math.max(0, Math.min(meals.length, newPosition - 1));
      meals.splice(targetIdx, 0, moved);

      return {
        ...sys,
        meals: meals.map((m, idx) => ({ ...m, order: idx + 1 })),
      };
    });
  };

  // Open Meal Editor (for existing meal or new meal)
  const openEditMeal = (meal: Meal) => {
    soundManager.playClickPop();
    setIsAddingFoodInEditor(false);
    setDraftFoodName('');
    setDraftFoodPortion('');
    const currentPos = currentSystem.meals.findIndex((m) => m.id === meal.id) + 1;
    setEditorState({
      isOpen: true,
      mode: 'edit',
      mealId: meal.id,
      name: meal.name,
      scheduledTime: formatDisplayTime(meal.scheduledTime),
      foods: meal.foods.map((f) => ({ ...f })),
      notes: meal.notes || '',
      position: currentPos > 0 ? currentPos : meal.order || 1,
    });
  };

  const openAddMeal = () => {
    soundManager.playClickPop();
    const nextNum = currentSystem.meals.length + 1;
    setIsAddingFoodInEditor(true);
    setDraftFoodName('');
    setDraftFoodPortion('');
    setEditorState({
      isOpen: true,
      mode: 'add',
      name: `Meal ${nextNum}`,
      scheduledTime: '12:00 PM',
      foods: [],
      notes: '',
      position: nextNum,
    });
  };

  const handleSaveEditorMeal = () => {
    if (!editorState || !editorState.name.trim()) return;
    soundManager.playClickPop();

    // If user typed a food in the draft input and didn't click "+ Add Food" yet, include it automatically
    const finalFoods = [...editorState.foods];
    if (draftFoodName.trim()) {
      finalFoods.push({
        id: `f-${Date.now()}`,
        name: draftFoodName.trim(),
        portion: draftFoodPortion.trim() || '1 serving',
        icon: draftFoodIcon,
        protein: 0,
        carbs: 0,
        fats: 0,
        calories: 0,
        consumed: false,
      });
    }

    const targetPos = editorState.position || 1;

    if (editorState.mode === 'edit' && editorState.mealId) {
      updateCurrentSystem((sys) => {
        const meals = [...sys.meals];
        const oldIndex = meals.findIndex((m) => m.id === editorState.mealId);
        if (oldIndex === -1) return sys;

        const updatedMeal: Meal = {
          ...meals[oldIndex],
          name: editorState.name.trim(),
          scheduledTime: formatDisplayTime(editorState.scheduledTime),
          foods: finalFoods,
          notes: editorState.notes.trim() || undefined,
          isCustom: true,
        };

        meals.splice(oldIndex, 1);
        const newIndex = Math.max(0, Math.min(meals.length, targetPos - 1));
        meals.splice(newIndex, 0, updatedMeal);

        return {
          ...sys,
          meals: meals.map((m, idx) => ({ ...m, order: idx + 1 })),
        };
      });
    } else {
      const newMeal: Meal = {
        id: `meal-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: editorState.name.trim(),
        scheduledTime: formatDisplayTime(editorState.scheduledTime),
        order: targetPos,
        foods: finalFoods,
        notes: editorState.notes.trim() || undefined,
        isCustom: true,
      };

      updateCurrentSystem((sys) => {
        const meals = [...sys.meals];
        const newIndex = Math.max(0, Math.min(meals.length, targetPos - 1));
        meals.splice(newIndex, 0, newMeal);
        return {
          ...sys,
          meals: meals.map((m, idx) => ({ ...m, order: idx + 1 })),
        };
      });
    }

    setEditorState(null);
    setIsAddingFoodInEditor(false);
    setDraftFoodName('');
    setDraftFoodPortion('');
  };

  const handleExecuteDeleteMeal = async (mealId: string) => {
    soundManager.playClickPop();
    // 1. Permanently remove from vault and register tombstone in storage
    await localDb.removeCustomMealFromVault(mealId);
    // 2. Remove meal from ALL routines and re-index order so it never resurrects
    const updated = mealSystems.map((sys) => ({
      ...sys,
      meals: sys.meals
        .filter((m) => m.id !== mealId)
        .map((m, idx) => ({ ...m, order: idx + 1 })),
    }));
    onUpdateMealSystems(updated);
    setDeleteMealConfirm(null);
    setEditorState(null);
  };

  // Water glass click handler
  const handleSelectWaterGlass = (glassIndex: number) => {
    soundManager.playClickPop();
    // Clicking the current last filled glass decrements by 1; otherwise sets to glassIndex + 1
    const nextWater = waterCount === glassIndex + 1 ? glassIndex : glassIndex + 1;
    updateCurrentSystem((sys) => ({
      ...sys,
      waterCount: nextWater,
      waterTarget,
    }));
  };

  // Supplements handlers
  const handleToggleSupplement = (supId: string) => {
    soundManager.playClickPop();
    const nextSups = supplements.map((s) =>
      s.id === supId ? { ...s, taken: !s.taken } : s
    );
    updateCurrentSystem((sys) => ({
      ...sys,
      supplements: nextSups,
    }));
  };

  const handleAddSupplement = () => {
    if (!newSupplementName.trim()) return;
    soundManager.playClickPop();
    const nextSups: SupplementItem[] = [
      ...supplements,
      {
        id: `sup-${Date.now()}`,
        name: newSupplementName.trim(),
        taken: false,
      },
    ];
    updateCurrentSystem((sys) => ({
      ...sys,
      supplements: nextSups,
    }));
    setNewSupplementName('');
    setIsAddingSupplement(false);
  };

  const handleDeleteSupplement = (supId: string) => {
    soundManager.playClickPop();
    const nextSups = supplements.filter((s) => s.id !== supId);
    updateCurrentSystem((sys) => ({
      ...sys,
      supplements: nextSups,
    }));
  };

  const handleResetDayChecks = () => {
    soundManager.playClickPop();
    setIsResetDayConfirmOpen(true);
  };

  const handleConfirmResetDay = () => {
    soundManager.playClickPop();
    const { systems: resetSystems } = resetAllMealSystemsChecks(mealSystems);
    onUpdateMealSystems(resetSystems, { immediate: true });
    persistExpandedReplacements({});
    persistCollapsedFoods({});
    setEditingMealNoteId(null);
    setIsResetDayConfirmOpen(false);
    setResetToast(true);
    setTimeout(() => setResetToast(false), 2500);
  };

  const handleResetToPlanDefaults = () => {
    soundManager.playClickPop();
    setIsRestoreDefaultConfirmOpen(true);
  };

  const handleConfirmResetDefaults = () => {
    setIsRestoreDefaultConfirmOpen(false);
    void localDb.clearDeletedMealIds();
    onUpdateMealSystems(cloneDefaultMealSystems(DEFAULT_MEAL_SYSTEMS));
    soundManager.playOverloadLevelUp();
    try {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#d4b26f', '#eed891', '#ffffff'],
      });
    } catch {
      // Ignore
    }
  };

  // Walking handlers
  const handleAddWalk = (walk: WalkingSession) => {
    onUpdateWalkingSessions([walk, ...walkingSessions]);
  };

  const handleDeleteWalk = (walkId: string) => {
    onUpdateWalkingSessions(walkingSessions.filter((w) => w.id !== walkId));
    soundManager.playClickPop();
  };

  // Active fitness date (starts at 5:00 AM, so late-night meals after 12:00 AM stay with yesterday's cycle)
  const todayStr = getTodayDateKey();
  const todayWalks = walkingSessions.filter((w) => w.date === todayStr);
  const todaySteps = todayWalks.reduce((acc, w) => acc + w.steps, 0);
  const todayDistance = todayWalks.reduce((acc, w) => acc + w.distanceKm, 0);
  const stepGoal = settings.dailyStepGoal || 10000;
  const stepPercent = Math.min(100, Math.round((todaySteps / stepGoal) * 100));

  // Formatted date like "Tue, Oct 24" deterministically safe for SSR
  const formattedTodayDate = formatSafeDate(todayStr, { withWeekday: true });

  // Meal completion stats
  const totalMealsCount = currentSystem.meals.length;
  const completedMealsCount = currentSystem.meals.filter(
    (m) => m.consumed || (m.foods.length > 0 && m.foods.every((f) => f.consumed))
  ).length;
  const hasProgress = hasMealSystemProgress(currentSystem);
  const hasAnyProgress = hasAnyMealSystemsProgress(mealSystems);
  const savedTodayLog = nutritionLogs.find((n) => n.date === todayStr);
  const anyFoodsExpanded = currentSystem.meals.some((m) => !(collapsedFoods[m.id] ?? false));
  const anyOptionsExpanded = currentSystem.meals.some((m) => Boolean(expandedReplacements[m.id]));
  const eatenMealsList = currentSystem.meals.filter(
    (m) => m.consumed || (m.foods.length > 0 && m.foods.every((f) => f.consumed))
  );
  const anyEatenExpanded = eatenMealsList.some((m) => !(collapsedFoods[m.id] ?? false));

  // Wake-up Time & Sleep Time handlers
  const handleWakeTimeChange = (newVal: string) => {
    setWakeTime(newVal);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('osama_nutrition_wake_time', newVal);
        const today = getTodayDateKey();
        localStorage.setItem(`osama_nutrition_wake_time_${today}`, newVal);
        firebaseSync.queueDailyStateSync(today, { wakeTime: newVal });
      } catch {
        // Ignore storage errors
      }
    }
    onDailyMetricsChange?.();
  };

  const handleSleepTimeChange = (newVal: string) => {
    setSleepTime(newVal);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('osama_nutrition_sleep_time', newVal);
        const today = getTodayDateKey();
        localStorage.setItem(`osama_nutrition_sleep_time_${today}`, newVal);
        firebaseSync.queueDailyStateSync(today, { sleepTime: newVal });
      } catch {
        // Ignore storage errors
      }
    }
    onDailyMetricsChange?.();
  };

  const handleMorningWeightChange = (newVal: string) => {
    setMorningWeight(newVal);
    if (typeof window !== 'undefined') {
      try {
        const today = getTodayDateKey();
        if (newVal.trim()) {
          localStorage.setItem(`osama_nutrition_morning_weight_${today}`, newVal.trim());
          firebaseSync.queueDailyStateSync(today, { morningWeight: newVal.trim() });
        } else {
          localStorage.removeItem(`osama_nutrition_morning_weight_${today}`);
          firebaseSync.queueDailyStateSync(today, { morningWeight: '' });
        }
      } catch {
        // Ignore storage errors
      }
    }
    onDailyMetricsChange?.();
  };

  const commitFinishNutritionDay = () => {
    const dateKey = getTodayDateKey();
    const parsedWeight = morningWeight.trim() ? parseFloat(morningWeight.trim()) : undefined;
    const sleepDur = calculateSleepDuration(sleepTime, wakeTime);
    const log: CompletedNutritionLog = {
      id: `nutr-${dateKey}-${Date.now()}`,
      date: dateKey,
      completedAt: new Date().toISOString(),
      systemId: currentSystem.id,
      systemName: currentSystem.name,
      routineName: currentSystem.name,
      wakeTime: formatTimeTo12h(wakeTime),
      sleepTime: formatTimeTo12h(sleepTime),
      sleepDurationMinutes: sleepDur?.totalMinutes,
      morningWeight: parsedWeight && !isNaN(parsedWeight) ? parsedWeight : undefined,
      mealsCompletedCount: completedMealsCount,
      totalMealsCount,
      meals: currentSystem.meals.map((m) => {
        const activeOpt = m.options?.find((o) => o.id === m.selectedOptionId);
        const isDone = m.consumed || (m.foods.length > 0 && m.foods.every((f) => f.consumed));
        return {
          mealId: m.id,
          mealName: m.name,
          scheduledTime: formatDisplayTime(m.scheduledTime),
          completed: isDone,
          notes: m.notes,
          selectedOptionTitle: activeOpt?.title || (m.foods[0] ? m.foods[0].name : undefined),
          foods: m.foods.map((f) => ({
            foodId: f.id,
            name: f.name,
            portion: f.portion,
            consumed: Boolean(f.consumed || isDone),
            calories: f.calories,
            protein: f.protein,
            carbs: f.carbs,
            fats: f.fats,
          })),
        };
      }),
      waterGlasses: waterCount,
      waterTarget,
      supplements: supplements.map((s) => ({
        name: s.name,
        taken: s.taken,
      })),
    };

    try {
      confetti({
        particleCount: 65,
        spread: 65,
        origin: { y: 0.75 },
        colors: ['#d4b26f', '#eed891', '#70b8ff', '#ffffff'],
      });
    } catch {
      // Ignore
    }

    soundManager.playOverloadLevelUp();
    // Save the permanent report snapshot first, then immediately reset ALL routines & push to cloud right away
    onSaveNutritionLog?.(log);
    const { systems: resetSystems } = resetAllMealSystemsChecks(mealSystems);
    onUpdateMealSystems(resetSystems, { immediate: true });
    persistExpandedReplacements({});
    persistCollapsedFoods({});
    setEditingMealNoteId(null);
    setIsOverwriteEmptyConfirmOpen(false);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  const handleFinishNutritionDay = () => {
    // Protect an already-saved report for today from being accidentally overwritten by an empty reset board
    if (!hasProgress && savedTodayLog) {
      soundManager.playClickPop();
      setIsOverwriteEmptyConfirmOpen(true);
      return;
    }
    commitFinishNutritionDay();
  };

  return (
    <div className="space-y-4 pb-32">
      {/* Top Mode Switcher: Nutrition vs Walking & Cardio */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#121217] p-1 border border-white/[0.06]">
        <button
          type="button"
          onClick={() => setSectionTab('nutrition')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition min-h-[42px] cursor-pointer ${
            sectionTab === 'nutrition'
              ? 'bg-[#d4b26f] text-black shadow-sm font-extrabold'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <UtensilsCrossed className="w-4 h-4" />
          <span>Nutrition</span>
        </button>

        <button
          type="button"
          onClick={() => setSectionTab('walking')}
          className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition min-h-[42px] cursor-pointer ${
            sectionTab === 'walking'
              ? 'bg-[#d4b26f] text-black shadow-sm font-extrabold'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Footprints className="w-4 h-4" />
          <span>Walking & Cardio</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* NUTRITION VIEW (EXACTLY AS IN SCREENSHOT — NO CALORIE COUNTING)       */}
      {/* ===================================================================== */}
      {sectionTab === 'nutrition' && (
        <div className="space-y-4 animate-in fade-in">
          {/* Quick Routine Toggle Switch (Morning vs Evening) */}
          <div className="rounded-3xl border border-white/[0.08] bg-[#121217] p-3.5 sm:p-4 shadow-lg">
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                Active Eating Routine
              </span>
              <span className="font-mono text-xs font-bold text-[#eed891]">
                {currentSystem.meals.length} Flexible Meals
              </span>
            </div>

            <div
              className={`grid gap-1.5 rounded-2xl bg-[#0b0b0e] p-1.5 border border-white/[0.06] ${
                mealSystems.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              {mealSystems.map((sys) => {
                const lower = `${sys.id} ${sys.name}`.toLowerCase();
                const isRest = lower.includes('rest');
                const isNight = !isRest && (lower.includes('night') || sys.name.includes('الليلي'));
                const isSelected = sys.id === currentSystem.id;
                return (
                  <button
                    key={sys.id}
                    type="button"
                    onClick={() => handleSwitchRoutine(sys.id)}
                    className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-black transition cursor-pointer min-h-[48px] sm:min-h-[44px] touch-manipulation ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#d4b26f] to-[#eed891] text-black shadow-md font-black'
                        : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    {isRest ? (
                      <BedDouble className="w-4 h-4 shrink-0" />
                    ) : isNight ? (
                      <Moon className="w-4 h-4 shrink-0" />
                    ) : (
                      <Sun className="w-4 h-4 shrink-0" />
                    )}
                    <span className="truncate max-w-full leading-tight text-center">
                      {sys.name}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-start justify-between px-1 gap-2 flex-wrap">
              <span className="text-[11px] text-zinc-400 font-medium leading-snug flex-1 min-w-[200px]">
                {currentSystem.description ||
                  'Flexible timing relative to waking & training. Household portions.'}
              </span>
              <button
                type="button"
                onClick={handleResetToPlanDefaults}
                className="flex items-center gap-1 text-[11px] font-bold text-[#eed891] hover:text-white transition cursor-pointer shrink-0"
                title="Restore Osama's default Daytime Training, Night Training, and Rest Day routines"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset to Plan Meals</span>
              </button>
            </div>
          </div>

          {/* Header & Segmented Tabs: Today | Routine | History */}
          <div className="rounded-3xl border border-white/[0.08] bg-[#121217] p-4 sm:p-5 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Nutrition
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5 font-medium">
                  {currentSystem.name} · Day starts 5:00 AM (Africa/Cairo) · 1 glass = 250 ml
                </p>
                <p className="text-[10px] text-zinc-500 mt-0.5">
                  Household guides only — no calorie ceilings enforced. Adjust to hunger &amp; training.
                </p>
              </div>
              <button
                type="button"
                onClick={openAddMeal}
                className="flex items-center gap-1.5 rounded-xl border border-[#d4b26f]/50 bg-[#d4b26f]/20 px-3 py-2 text-xs font-black text-[#eed891] hover:bg-[#d4b26f] hover:text-black transition cursor-pointer shadow-sm active:scale-95"
                title="Add New Meal"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>+ Add Meal</span>
              </button>
            </div>

            {/* Today | Routine | History Pill Tabs */}
            <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-xl bg-[#0b0b0e] p-1 border border-white/[0.06]">
              {(['today', 'routine', 'history'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    soundManager.playClickPop();
                    setNutritionSubTab(tab);
                  }}
                  className={`rounded-lg py-2 text-xs font-bold capitalize transition cursor-pointer ${
                    nutritionSubTab === tab
                      ? 'bg-gradient-to-b from-[#e3c482] to-[#c8a35c] text-black font-extrabold shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* Date Bar & Reset / Progress */}
            <div className="mt-4 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-zinc-100">
                <Calendar className="w-4 h-4 text-[#d4b26f]" />
                <span suppressHydrationWarning>{formattedTodayDate}</span>
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-white/[0.05] px-2.5 py-1 font-mono text-xs font-bold text-[#eed891]">
                  {completedMealsCount}/{totalMealsCount} Meals
                </span>
                <button
                  type="button"
                  onClick={handleResetDayChecks}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                    resetToast
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : hasAnyProgress
                      ? 'border-amber-500/40 bg-amber-500/15 text-[#eed891] hover:bg-amber-500/25'
                      : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'
                  }`}
                  title="Uncheck all meals, foods, water, and supplements across all routines for today"
                >
                  {resetToast ? (
                    <>
                      <Check className="w-3 h-3 stroke-[3]" />
                      <span>Cleared!</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Day</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* ----------------------------------------------------------------- */}
          {/* TAB 1: TODAY VIEW (Daily Meal Cards + Replacements Drawer)        */}
          {/* ----------------------------------------------------------------- */}
          {nutritionSubTab === 'today' && (
            <div className="space-y-3.5">
              {/* Wake-Up Time Morning Logger */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#14141a] px-4 py-3 shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                    <Sun className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400 block truncate">
                      Wake-Up Time
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#eed891]">
                        {formatTimeTo12h(wakeTime) || 'Set wake time'}
                      </span>
                      {sleepDuration && (
                        <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 font-mono">
                          🌙 {sleepDuration.formatted} sleep
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="text-[10px] uppercase font-bold text-zinc-500 cursor-pointer">Time:</label>
                  <input
                    type="time"
                    value={wakeTime}
                    onChange={(e) => handleWakeTimeChange(e.target.value)}
                    className="rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1 font-mono text-xs font-bold text-white focus:border-[#d4b26f] focus:outline-none cursor-pointer"
                  />
                </div>
              </div>

              {/* Morning Body Weight Logger (Optional, starts empty each morning — never forces a default or carries over previous numbers) */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#14141a] px-4 py-3 shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                    <Scale className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400 block">
                      Morning Weight (Optional)
                    </span>
                    <span className="font-mono text-xs font-bold text-white">
                      {morningWeight ? `${morningWeight} ${settings.weightUnit || 'kg'}` : 'Not weighed yet (blank)'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      step="0.1"
                      min="20"
                      max="300"
                      placeholder="e.g. 80.5"
                      value={morningWeight}
                      onChange={(e) => handleMorningWeightChange(e.target.value)}
                      className="w-24 sm:w-28 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1 text-right font-mono text-xs font-bold text-white placeholder-zinc-600 focus:border-[#d4b26f] focus:outline-none"
                    />
                    <span className="ml-1 text-[11px] font-bold text-zinc-500 pointer-events-none">
                      {settings.weightUnit || 'kg'}
                    </span>
                  </div>
                  {morningWeight && (
                    <button
                      type="button"
                      onClick={() => handleMorningWeightChange('')}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400 transition cursor-pointer"
                      title="Clear morning weight"
                      aria-label="Clear morning weight"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Slept At (Night Before) Logger */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#14141a] px-4 py-3 shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                    <Moon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-black uppercase tracking-wider text-zinc-400 block truncate">
                      Slept At (Night Before)
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-white">
                        {formatTimeTo12h(sleepTime) || 'Set sleep time'}
                      </span>
                      {sleepDuration && (
                        <span className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300 font-mono">
                          🌙 {sleepDuration.formatted} sleep
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="text-[10px] uppercase font-bold text-zinc-500 cursor-pointer">Time:</label>
                  <input
                    type="time"
                    value={sleepTime}
                    onChange={(e) => handleSleepTimeChange(e.target.value)}
                    className="rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1 font-mono text-xs font-bold text-white focus:border-[#d4b26f] focus:outline-none cursor-pointer"
                  />
                </div>
              </div>

              {/* Bulk Collapse / Show Controls Bar */}
              <div className="flex items-center gap-1.5 flex-wrap rounded-2xl border border-white/[0.08] bg-[#14141a] p-2 shadow-sm">
                <button
                  type="button"
                  onClick={() => handleToggleAllFoods(anyFoodsExpanded)}
                  className="flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-white/10 bg-[#1b1b22] px-2.5 py-2 text-[11px] font-bold text-zinc-200 hover:border-[#d4b26f]/40 hover:text-[#eed891] transition cursor-pointer"
                >
                  {anyFoodsExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5 shrink-0 text-[#d4b26f]" />
                      <span>Hide Food</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#d4b26f]" />
                      <span>Show Food</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleAllOptions(!anyOptionsExpanded)}
                  className="flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#d4b26f]/30 bg-[#d4b26f]/10 px-2.5 py-2 text-[11px] font-bold text-[#eed891] hover:bg-[#d4b26f]/20 transition cursor-pointer"
                >
                  {anyOptionsExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      <span>Hide Options</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      <span>Show Options</span>
                    </>
                  )}
                </button>

                {completedMealsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleToggleEatenMealsCollapse(anyEatenExpanded)}
                    className="flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-2 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer"
                  >
                    {anyEatenExpanded ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                        <span>Hide Eaten ({completedMealsCount})</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        <span>Show Eaten ({completedMealsCount})</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Meal Cards List */}
              {currentSystem.meals.map((meal, index) => {
                const isMealComplete =
                  meal.consumed || (meal.foods.length > 0 && meal.foods.every((f) => f.consumed));
                const isPartiallyConsumed =
                  !isMealComplete && meal.foods.some((f) => f.consumed);

                // Determine options available for this meal
                const mealOptions =
                  meal.options && meal.options.length > 0
                    ? meal.options
                    : [
                        {
                          id: `opt-std-${meal.id}`,
                          title: `Standard: ${meal.foods.map((f) => f.name).join(' + ') || meal.name}`,
                          foods: meal.foods,
                        },
                      ];

                const activeOptionId = meal.selectedOptionId || mealOptions[0]?.id;
                const activeOption =
                  mealOptions.find((o) => o.id === activeOptionId) || mealOptions[0];

                const optCalories =
                  activeOption?.foods.reduce((acc, f) => acc + (f.calories || 0), 0) || 0;
                const optProtein =
                  activeOption?.foods.reduce((acc, f) => acc + (f.protein || 0), 0) || 0;
                const optCarbs =
                  activeOption?.foods.reduce((acc, f) => acc + (f.carbs || 0), 0) || 0;
                const optFats =
                  activeOption?.foods.reduce((acc, f) => acc + (f.fats || 0), 0) || 0;

                const isExpanded = expandedReplacements[meal.id] ?? false;
                const isFoodCollapsed = collapsedFoods[meal.id] ?? false;
                const checkedFoodsCount = meal.foods.filter((f) => f.consumed || isMealComplete).length;

                return (
                  <div
                    key={meal.id}
                    className={`rounded-2xl border transition-all overflow-hidden ${
                      isMealComplete
                        ? 'border-[#d4b26f]/40 bg-[#14141a]'
                        : 'border-white/[0.08] bg-[#14141a]'
                    }`}
                  >
                    {/* Card Header Row: Checkbox + Meal Title + Order Controls + Edit */}
                    <div className="flex items-center justify-between gap-2 px-3.5 sm:px-4 pt-3.5 pb-2.5 border-b border-white/[0.05]">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => handleToggleEntireMeal(meal)}
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition cursor-pointer touch-manipulation ${
                            isMealComplete
                              ? 'border-[#d4b26f] bg-[#d4b26f] text-black shadow-[0_0_10px_rgba(212,178,111,0.3)]'
                              : isPartiallyConsumed
                              ? 'border-[#d4b26f]/60 bg-[#d4b26f]/20 text-[#eed891]'
                              : 'border-white/25 bg-transparent hover:border-[#d4b26f]/60'
                          }`}
                          aria-label={`Mark ${meal.name} complete`}
                        >
                          <Check
                            className={`w-4 h-4 stroke-[3] transition-transform ${
                              isMealComplete ? 'scale-100' : 'scale-0'
                            }`}
                          />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <span className="font-mono text-[10px] font-black text-[#eed891] bg-[#d4b26f]/15 border border-[#d4b26f]/30 px-1.5 py-0.5 rounded">
                              #{index + 1}
                            </span>
                            <h3 className="text-[15px] sm:text-base font-black text-white truncate">
                              {meal.name}
                            </h3>
                            {isMealComplete && (
                              <span className="rounded-md bg-[#d4b26f]/15 px-1.5 py-0.5 text-[10px] font-black text-[#eed891] uppercase">
                                ✓ Eaten
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-xs text-zinc-400">
                            <span className="font-mono text-zinc-300 font-semibold">
                              {formatDisplayTime(meal.scheduledTime)}
                            </span>
                            {activeOption && (
                              <>
                                <span className="text-zinc-600">·</span>
                                <span className="truncate text-[#eed891] text-[11px] font-semibold">
                                  {activeOption.title}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {/* Up / Down Reorder buttons */}
                        <div className="flex items-center gap-0.5 rounded-lg bg-black/50 p-0.5 border border-white/[0.08]">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveMeal(meal.id, 'up')}
                            className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 hover:text-[#eed891] hover:bg-white/10 disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
                            title="Move this meal earlier in day (Up)"
                            aria-label="Move meal up"
                          >
                            <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                          <button
                            type="button"
                            disabled={index === currentSystem.meals.length - 1}
                            onClick={() => handleMoveMeal(meal.id, 'down')}
                            className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 hover:text-[#eed891] hover:bg-white/10 disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
                            title="Move this meal later in day (Down)"
                            aria-label="Move meal down"
                          >
                            <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (editingMealNoteId === meal.id) {
                              setEditingMealNoteId(null);
                            } else {
                              handleStartEditMealNote(meal.id, meal.notes);
                            }
                          }}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer ${
                            meal.notes
                              ? 'bg-[#d4b26f]/20 text-[#eed891] border border-[#d4b26f]/40'
                              : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                          }`}
                          title={meal.notes ? 'View / Edit Meal Note' : 'Add Note to Meal'}
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteMealConfirm({ id: meal.id, name: meal.name })}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                          title="Delete this meal from routine"
                          aria-label={`Delete ${meal.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditMeal(meal)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.05] transition cursor-pointer"
                          title="Edit Meal Template"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Quick Collapse / Show Bar for Food Items & Options */}
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-[#101016] border-b border-white/[0.05]">
                      <button
                        type="button"
                        onClick={() => toggleMealFoodsCollapse(meal.id)}
                        aria-expanded={!isFoodCollapsed}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          isMealComplete
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                            : 'border-white/10 bg-white/[0.04] text-zinc-200 hover:border-[#d4b26f]/40 hover:text-[#eed891]'
                        }`}
                      >
                        {isFoodCollapsed ? (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {isFoodCollapsed
                            ? isMealComplete
                              ? `Show Eaten (${checkedFoodsCount}/${meal.foods.length})`
                              : `Show Food (${checkedFoodsCount}/${meal.foods.length})`
                            : isMealComplete
                            ? 'Hide Eaten'
                            : 'Hide Food'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleReplacementsDrawer(meal.id)}
                        aria-expanded={isExpanded}
                        className="flex items-center gap-1.5 rounded-lg border border-[#d4b26f]/35 bg-[#d4b26f]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#eed891] hover:bg-[#d4b26f]/20 transition cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {isExpanded
                            ? `Hide Options (${mealOptions.length})`
                            : `Show Options (${mealOptions.length})`}
                        </span>
                      </button>
                    </div>

                    {/* Macro Chips for Currently Selected Option */}
                    {!isFoodCollapsed && (optCalories > 0 || optProtein > 0) && (
                      <div className="flex items-center gap-2 px-4 py-2 bg-black/25 text-[11px] font-mono text-zinc-300 border-b border-white/[0.04] overflow-x-auto no-scrollbar">
                        <span className="font-bold text-[#eed891]">{optCalories} kcal</span>
                        <span className="text-zinc-600">|</span>
                        <span className="text-emerald-400 font-semibold">{optProtein}g Protein</span>
                        <span className="text-zinc-600">|</span>
                        <span className="text-amber-400 font-semibold">{optCarbs}g Carbs</span>
                        <span className="text-zinc-600">|</span>
                        <span className="text-rose-400 font-semibold">{optFats}g Fats</span>
                      </div>
                    )}

                    {/* Foods Checklist in Selected Option */}
                    {!isFoodCollapsed && (
                    <div className="px-4 py-3 space-y-1.5">
                      <div className="text-[11px] font-black uppercase tracking-wider text-zinc-400 mb-1 flex items-center justify-between">
                        <span>{isMealComplete ? 'What You Ate:' : 'What to Eat:'}</span>
                        <span className="text-[10px] font-normal text-zinc-500">Tap item to check off</span>
                      </div>
                      {meal.foods.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => openEditMeal(meal)}
                          className="w-full rounded-xl border border-dashed border-white/10 py-2.5 text-center text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer"
                        >
                          + Tap to add foods to this meal
                        </button>
                      ) : (
                        meal.foods.map((food) => {
                          const iconKey = guessFoodIcon(food.name, food.icon);
                          return (
                            <div
                              key={food.id}
                              onClick={() => handleToggleFood(meal.id, food.id)}
                              className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[0.03] transition cursor-pointer select-none"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition ${
                                    food.consumed
                                      ? 'border-[#d4b26f] bg-[#d4b26f] text-black'
                                      : 'border-white/25 bg-[#1b1b22]'
                                  }`}
                                >
                                  <Check
                                    className={`w-3.5 h-3.5 stroke-[3] transition-transform ${
                                      food.consumed ? 'scale-100' : 'scale-0'
                                    }`}
                                  />
                                </div>

                                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-[#d4b26f]">
                                  <FoodCategoryIcon iconType={iconKey} className="w-3.5 h-3.5" />
                                </div>

                                <div className="min-w-0 flex-1 flex items-baseline gap-1.5 flex-wrap">
                                  <span
                                    className={`text-xs sm:text-sm font-semibold transition ${
                                      food.consumed ? 'text-zinc-300 line-through opacity-70' : 'text-zinc-100'
                                    }`}
                                  >
                                    {food.name}
                                  </span>
                                  {food.portion && (
                                    <span className="text-xs text-zinc-400">
                                      ({food.portion})
                                    </span>
                                  )}
                                </div>
                              </div>

                              {(food.calories > 0 || food.protein > 0) && (
                                <span className="font-mono text-[11px] text-zinc-500 shrink-0">
                                  {food.calories ? `${food.calories} kcal` : `${food.protein}g P`}
                                </span>
                              )}

                              {/* Delete food item from active option */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteFoodFromActiveOption(meal.id, food.id);
                                }}
                                className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer opacity-70 hover:opacity-100 shrink-0"
                                title="Remove food from active option"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })
                      )}

                      {/* Inline Quick Add Food to Current Option */}
                      {quickAddFoodMealId === meal.id ? (
                        <div className="mt-2 rounded-xl border border-[#d4b26f]/30 bg-[#0b0b0e] p-3 space-y-2">
                          <div className="text-[10px] font-black uppercase tracking-wider text-[#eed891] flex items-center justify-between">
                            <span>Add Food to Current Option</span>
                            <span className="text-zinc-500 font-normal">Active Choice</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={quickFoodName}
                              onChange={(e) => setQuickFoodName(e.target.value)}
                              placeholder="Food name (e.g. 1 Boiled Egg, Whey Shake)"
                              className="w-full rounded-xl border border-white/15 bg-[#14141a] px-3.5 py-3 text-base font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[46px]"
                            />
                            <input
                              type="text"
                              value={quickFoodPortion}
                              onChange={(e) => setQuickFoodPortion(e.target.value)}
                              placeholder="Portion (e.g. 50g / 1 scoop)"
                              className="w-full rounded-xl border border-white/15 bg-[#14141a] px-3.5 py-3 text-base font-semibold text-white focus:border-[#d4b26f] focus:outline-none min-h-[46px]"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              value={quickFoodCalories}
                              onChange={(e) => setQuickFoodCalories(e.target.value)}
                              placeholder="Calories (kcal)"
                              className="rounded-xl border border-white/10 bg-[#14141a] px-3 py-2.5 text-base text-white focus:border-[#d4b26f] focus:outline-none font-mono min-h-[44px]"
                            />
                            <input
                              type="number"
                              value={quickFoodProtein}
                              onChange={(e) => setQuickFoodProtein(e.target.value)}
                              placeholder="Protein (g)"
                              className="rounded-xl border border-white/10 bg-[#14141a] px-3 py-2.5 text-base text-white focus:border-[#d4b26f] focus:outline-none font-mono min-h-[44px]"
                            />
                          </div>
                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setQuickAddFoodMealId(null)}
                              className="rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:text-white"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAddFoodToActiveOption(meal.id)}
                              className="rounded-lg bg-[#d4b26f] px-3 py-1 text-xs font-bold text-black hover:bg-[#e2c487]"
                            >
                              Add Item
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between flex-wrap gap-1.5 mt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setQuickAddFoodMealId(meal.id);
                              setQuickFoodName('');
                              setQuickFoodPortion('');
                              setQuickFoodCalories('');
                              setQuickFoodProtein('');
                            }}
                            className="flex items-center gap-1.5 text-[11px] font-semibold text-[#eed891] hover:text-[#fae5b5] px-2 py-1 rounded-md hover:bg-white/[0.04] transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Food Item to Current Option</span>
                          </button>

                          {!meal.notes && editingMealNoteId !== meal.id && (
                            <button
                              type="button"
                              onClick={() => handleStartEditMealNote(meal.id, '')}
                              className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-[#eed891] px-2 py-1 rounded-md hover:bg-white/[0.04] transition cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#d4b26f]" />
                              <span>+ Note</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Meal Note Display Banner */}
                      {meal.notes && editingMealNoteId !== meal.id && (
                        <div
                          onClick={() => handleStartEditMealNote(meal.id, meal.notes)}
                          className="mt-2.5 flex items-start justify-between gap-2 rounded-xl border border-[#d4b26f]/25 bg-[#101016] px-3 py-2 text-xs hover:border-[#d4b26f]/40 transition cursor-pointer select-none group"
                          title="Tap to edit note"
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <FileText className="w-3.5 h-3.5 text-[#d4b26f] shrink-0 mt-0.5" />
                            <div className="min-w-0 flex-1">
                              <span className="text-[10px] font-black uppercase tracking-wider text-[#eed891]/80 block mb-0.5">
                                Meal Note / Instructions
                              </span>
                              <p className="leading-snug break-words text-zinc-300 font-medium">
                                {meal.notes}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartEditMealNote(meal.id, meal.notes);
                            }}
                            className="p-1 rounded text-zinc-500 hover:text-[#eed891] transition shrink-0 opacity-70 group-hover:opacity-100"
                            title="Edit note"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      {/* Inline Meal Note Editor */}
                      {editingMealNoteId === meal.id && (
                        <div className="mt-2.5 rounded-xl border border-[#d4b26f]/35 bg-[#0e0e14] p-3 space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-[#eed891]">
                            <span className="flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-[#d4b26f]" />
                              <span>Meal Note / Cooking Instructions</span>
                            </span>
                            {meal.notes && (
                              <button
                                type="button"
                                onClick={() => handleSaveMealNote(meal.id, '')}
                                className="text-[10px] text-rose-400 hover:text-rose-300 hover:underline"
                              >
                                Delete Note
                              </button>
                            )}
                          </div>
                          <textarea
                            value={draftMealNoteText}
                            onChange={(e) => setDraftMealNoteText(e.target.value)}
                            placeholder="e.g. Cook eggs in olive oil, drink whey 30 min before gym, take with plenty of water..."
                            rows={3}
                            autoFocus
                            className="w-full rounded-xl border border-white/15 bg-zinc-950 p-3.5 text-base font-medium text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none min-h-[76px]"
                          />
                          <div className="flex justify-end gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => setEditingMealNoteId(null)}
                              className="rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:text-white"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveMealNote(meal.id, draftMealNoteText)}
                              className="rounded-lg bg-[#d4b26f] px-3 py-1 text-xs font-bold text-black hover:bg-[#e2c487]"
                            >
                              Save Note
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    )}

                    {/* Replacements Header & Expandable Radio List */}
                    <div className={`bg-[#0f0f14]/80 ${isExpanded ? 'border-t border-white/[0.06] p-3 sm:p-4' : 'px-3.5 py-2 border-t border-white/[0.04]'}`}>
                      <div className={`flex items-center gap-2 flex-wrap ${isExpanded ? 'justify-between' : 'justify-end'}`}>
                        {isExpanded && (
                          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                            Pick 1 option ({mealOptions.length})
                          </span>
                        )}

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenAddOption(meal)}
                            className="flex items-center gap-1 rounded-lg border border-[#d4b26f]/40 bg-[#d4b26f]/15 px-2.5 py-1 text-[11px] font-bold text-[#eed891] hover:bg-[#d4b26f] hover:text-black transition cursor-pointer shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Option</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              soundManager.playClickPop();
                              setCustomMealModal({
                                isOpen: true,
                                mealId: meal.id,
                                mealName: meal.name,
                                optionTitle: '',
                                foodName: '',
                                portion: '',
                                calories: '',
                                protein: '',
                                carbs: '',
                                fats: '',
                              });
                            }}
                            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.08] hover:text-white transition cursor-pointer shrink-0"
                          >
                            <span>Off-Menu</span>
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="mt-3 space-y-2">
                          {mealOptions.map((opt) => {
                            const isSelected = opt.id === activeOptionId;
                            const optCal = opt.foods.reduce((acc, f) => acc + (f.calories || 0), 0);
                            const optPro = opt.foods.reduce((acc, f) => acc + (f.protein || 0), 0);
                            const optCarb = opt.foods.reduce((acc, f) => acc + (f.carbs || 0), 0);
                            const optFat = opt.foods.reduce((acc, f) => acc + (f.fats || 0), 0);

                            return (
                              <div
                                key={opt.id}
                                onClick={() => handleSelectOption(meal.id, opt.id)}
                                className={`flex items-start gap-3 rounded-xl border p-2.5 transition cursor-pointer select-none ${
                                  isSelected
                                    ? 'border-[#d4b26f] bg-[#d4b26f]/10 shadow-[0_0_12px_rgba(212,178,111,0.12)]'
                                    : 'border-white/[0.06] bg-[#14141a] hover:border-white/20'
                                }`}
                              >
                                {/* Radio Indicator */}
                                <div
                                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition ${
                                    isSelected
                                      ? 'border-[#d4b26f] bg-[#d4b26f]'
                                      : 'border-white/30 bg-transparent'
                                  }`}
                                >
                                  {isSelected && <div className="h-1.5 w-1.5 rounded-full bg-black" />}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={`text-xs font-bold leading-snug ${
                                        isSelected ? 'text-[#eed891]' : 'text-zinc-200'
                                      }`}
                                    >
                                      {opt.title}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {opt.isCustom && (
                                        <span className="shrink-0 rounded bg-white/[0.08] px-1.5 py-0.5 text-[9px] font-black uppercase text-zinc-400">
                                          Custom
                                        </span>
                                      )}
                                      {/* Edit Option Button */}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenEditOption(meal, opt);
                                        }}
                                        className="p-1 rounded-md text-zinc-400 hover:text-[#eed891] hover:bg-white/[0.08] transition cursor-pointer"
                                        title="Edit this option"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      {/* Delete Option Button */}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handlePromptDeleteOption(meal.id, opt.id, opt.title);
                                        }}
                                        className="p-1 rounded-md text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                        title="Delete this option"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Food items breakdown */}
                                  <div className="mt-1 text-[11px] text-zinc-400 leading-tight">
                                    {opt.foods.map((f) => `${f.name} (${f.portion})`).join(' + ')}
                                  </div>

                                  {/* Macro breakdown chip */}
                                  {(optCal > 0 || optPro > 0) && (
                                    <div className="mt-1.5 flex items-center gap-2 font-mono text-[10px] text-zinc-400 flex-wrap">
                                      {optCal > 0 && <span className="font-semibold text-zinc-300">{optCal} kcal</span>}
                                      {optPro > 0 && <span>P: {optPro}g</span>}
                                      {optCarb > 0 && <span>C: {optCarb}g</span>}
                                      {optFat > 0 && <span>F: {optFat}g</span>}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          {/* + Add Option bottom button */}
                          <button
                            type="button"
                            onClick={() => handleOpenAddOption(meal)}
                            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#d4b26f]/30 bg-[#14141a]/60 py-2.5 text-xs font-bold text-[#eed891] hover:bg-[#d4b26f]/10 transition cursor-pointer mt-2"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add New Option to {meal.name}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* + Add Meal Gold Button */}
              <button
                type="button"
                onClick={openAddMeal}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-[#d4b26f]/50 bg-gradient-to-r from-[#d4b26f]/20 to-[#eed891]/20 py-4 text-sm font-black text-[#eed891] hover:text-white hover:border-[#d4b26f] hover:bg-[#d4b26f]/30 active:scale-[0.98] transition cursor-pointer shadow-lg"
              >
                <Plus className="w-5 h-5 stroke-[3]" />
                <span>+ Add Meal to Today&apos;s Routine</span>
              </button>

              {/* WATER TRACKER CARD (8 Glasses) */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#14141a] p-4 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm sm:text-base font-extrabold text-white">Water</span>
                    <span className="font-mono text-xs sm:text-sm font-bold text-zinc-400">
                      {waterCount}/{waterTarget} glasses
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#6ab0ff]">
                    {waterCount * 250} ml
                  </span>
                </div>

                <div className="grid grid-cols-8 gap-1.5 sm:gap-2">
                  {Array.from({ length: waterTarget }).map((_, idx) => {
                    const isFilled = idx < waterCount;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectWaterGlass(idx)}
                        className={`flex flex-col items-center justify-center h-11 rounded-xl border transition active:scale-90 cursor-pointer ${
                          isFilled
                            ? 'border-[#4a9eff]/50 bg-[#4a9eff]/20 text-[#70b8ff] shadow-[0_0_12px_rgba(74,158,255,0.2)]'
                            : 'border-white/10 bg-[#1b1b22] text-zinc-600 hover:border-white/20'
                        }`}
                        title={`Glass ${idx + 1}`}
                      >
                        <Droplets
                          className={`w-4 h-4 transition ${
                            isFilled ? 'fill-[#70b8ff]/40 text-[#70b8ff]' : 'text-zinc-600'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SUPPLEMENTS CHECKLIST CARD */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#14141a] p-4 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm sm:text-base font-extrabold text-white">
                    Supplements
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAddingSupplement(!isAddingSupplement)}
                    className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#1b1b22] px-2.5 py-1 text-xs font-bold text-[#eed891] hover:border-[#d4b26f]/40 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                {isAddingSupplement && (
                  <div className="mb-3 flex items-center gap-2">
                    <input
                      type="text"
                      value={newSupplementName}
                      onChange={(e) => setNewSupplementName(e.target.value)}
                      placeholder="e.g. Creatine 5g, Omega-3, Zinc"
                      className="flex-1 rounded-xl border border-white/15 bg-[#0b0b0e] px-3 py-2 text-xs sm:text-sm text-white focus:border-[#d4b26f] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddSupplement}
                      className="rounded-xl bg-[#d4b26f] px-3.5 py-2 text-xs font-extrabold text-black cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  {supplements.map((sup) => (
                    <div
                      key={sup.id}
                      className={`group flex items-center gap-2.5 rounded-xl border px-3 py-2 transition cursor-pointer select-none ${
                        sup.taken
                          ? 'border-[#d4b26f]/40 bg-[#d4b26f]/10 text-white'
                          : 'border-white/10 bg-[#1b1b22] text-zinc-300'
                      }`}
                      onClick={() => handleToggleSupplement(sup.id)}
                    >
                      <div
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition ${
                          sup.taken
                            ? 'border-[#d4b26f] bg-[#d4b26f] text-black'
                            : 'border-white/25 bg-transparent'
                        }`}
                      >
                        <Check
                          className={`w-3.5 h-3.5 stroke-[3] transition-transform ${
                            sup.taken ? 'scale-100' : 'scale-0'
                          }`}
                        />
                      </div>
                      <span className="text-xs sm:text-sm font-semibold">{sup.name}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSupplement(sup.id);
                        }}
                        className="ml-1 text-zinc-500 hover:text-rose-400 opacity-60 group-hover:opacity-100 transition"
                        title="Remove supplement"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* SLEEP & BEDTIME SCHEDULE CARD */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#14141a] p-4 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                      <Moon className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-sm font-extrabold text-white block">
                        Morning Weight & Sleep Schedule
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        Body weight & circadian timing exported in your daily report
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Morning Weight */}
                  <div className="rounded-xl border border-white/[0.06] bg-[#0c0c10] p-3">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-400/90">
                      <Scale className="w-3.5 h-3.5 text-sky-400" />
                      Morning Weight (Optional)
                    </label>
                    <div className="mt-1.5 relative flex items-center">
                      <input
                        type="number"
                        step="0.1"
                        min="20"
                        max="300"
                        placeholder="e.g. 80.5"
                        value={morningWeight}
                        onChange={(e) => handleMorningWeightChange(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white font-mono font-bold focus:border-[#d4b26f] focus:outline-none pr-8"
                      />
                      <span className="absolute right-3 text-[11px] font-bold text-zinc-500 pointer-events-none">
                        {settings.weightUnit || 'kg'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-400 font-mono">
                      {morningWeight ? `${morningWeight} ${settings.weightUnit || 'kg'}` : 'Optional (empty)'}
                    </div>
                  </div>

                  {/* Wake-Up Time */}
                  <div className="rounded-xl border border-white/[0.06] bg-[#0c0c10] p-3">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400/90">
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                      Wake-Up Time
                    </label>
                    <input
                      type="time"
                      value={wakeTime}
                      onChange={(e) => handleWakeTimeChange(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white font-mono font-bold focus:border-[#d4b26f] focus:outline-none"
                    />
                    <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                      <span>{formatTimeTo12h(wakeTime)}</span>
                      {sleepDuration && (
                        <span className="text-amber-300 font-bold">{sleepDuration.formatted} sleep</span>
                      )}
                    </div>
                  </div>

                  {/* Slept At (Night Before) */}
                  <div className="rounded-xl border border-white/[0.06] bg-[#0c0c10] p-3">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-400/90">
                      <Moon className="w-3.5 h-3.5 text-indigo-400" />
                      Slept At (Night Before)
                    </label>
                    <input
                      type="time"
                      value={sleepTime}
                      onChange={(e) => handleSleepTimeChange(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white font-mono font-bold focus:border-[#d4b26f] focus:outline-none"
                    />
                    <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                      <span>{formatTimeTo12h(sleepTime)}</span>
                      {sleepDuration && (
                        <span className="text-[#eed891] font-bold">{sleepDuration.formatted} sleep</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* FINISH & SAVE NUTRITION DAY BUTTON */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleFinishNutritionDay}
                  className="flex h-12 w-full items-center justify-between gap-2 whitespace-nowrap rounded-2xl bg-[#d4b26f] px-3.5 text-xs font-black uppercase tracking-wide text-black shadow-xl hover:bg-[#e2c487] active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/15 text-black">
                      {savedToast ? (
                        <Check className="h-4 w-4 stroke-[3]" />
                      ) : (
                        <Trophy className="h-4 w-4 stroke-[2.5]" />
                      )}
                    </div>
                    <span className="truncate">
                      {savedToast
                        ? 'Saved & Board Reset!'
                        : 'Save Nutrition Day'}
                    </span>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-lg bg-black/15 px-2.5 py-1 font-mono text-[11px] font-black text-black">
                    {completedMealsCount}/{totalMealsCount} Meals · {waterCount}/{waterTarget} Water
                  </span>
                </button>

                {/* Instant Copy Nutrition Report (Decoupled from gym) */}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const text = generateNutritionReportText({
                        dateKey: getTodayDateKey(),
                        userName: settings.userName,
                        nutritionLogs,
                        currentMealSystem: currentSystem,
                        walkingSessions,
                      });
                      await navigator.clipboard.writeText(text);
                      setCopiedNutritionToast(true);
                      soundManager.playClickPop();
                      setTimeout(() => setCopiedNutritionToast(false), 2200);
                    } catch {
                      // Fallback
                    }
                  }}
                  className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[#70b8ff]/40 bg-[#70b8ff]/15 px-3 text-xs font-black uppercase text-[#9ed0ff] hover:bg-[#70b8ff]/25 active:scale-[0.98] transition cursor-pointer"
                >
                  {copiedNutritionToast ? (
                    <>
                      <Check className="h-4 w-4 stroke-[3]" />
                      <span>Nutrition Report Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 stroke-[2.5]" />
                      <span>Copy Nutrition Report (Text for Coach)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------------- */}
          {/* TAB 2: ROUTINE VIEW (Manage & Reorder Daily Meal Template)        */}
          {/* ----------------------------------------------------------------- */}
          {nutritionSubTab === 'routine' && (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-white/[0.08] bg-[#14141a] p-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#d4b26f]">
                  Daily Meal Structure
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Tap any meal below to customize its scheduled time, whole foods, portions, or notes.
                </p>
              </div>

              {/* Timing Variations Guide */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#14141a] p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#eed891]">
                  ملاحظات توقيت التمرين (Timing Variations)
                </div>
                <div className="text-xs text-zinc-300 space-y-1.5 leading-relaxed">
                  <p>
                    <span className="font-bold text-white">للتمرين من ٦:٠٠ إلى ٨:٠٠ مساءً:</span> وجبة قبل التمرين الساعة ٤:٠٠ م، ووجبة بعد التمرين / العشاء الساعة ٨:١٥ م (مع استخدام وجبة الغداء العائلي متى توفرت أو كوجبة بعد التمرين).
                  </p>
                  <p>
                    <span className="font-bold text-white">للتمرين النادر من ١:٠٠ إلى ٣:٠٠ مساءً:</span> الفطار الساعة ٩:٠٠ ص، وجبة قبل التمرين ١١:٠٠ ص، وجبة الغداء العائلي / بعد التمرين ٣:٣٠ م، والوجبة الأخيرة بين ٨:٠٠ و ٩:٠٠ م.
                  </p>
                </div>
              </div>

              {currentSystem.meals.map((meal, index) => (
                <div
                  key={meal.id}
                  className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#14141a] p-4 hover:border-[#d4b26f]/40 transition"
                >
                  <div
                    onClick={() => openEditMeal(meal)}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-[#1b1b22] px-2.5 py-0.5 font-mono text-xs font-bold text-[#eed891] border border-white/10">
                        #{index + 1} · {formatDisplayTime(meal.scheduledTime)}
                      </span>
                      <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                        {meal.name}
                      </h3>
                      {meal.isCustom && (
                        <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[9px] font-black uppercase text-zinc-400">
                          Custom
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {meal.foods.map((f) => (
                        <span
                          key={f.id}
                          className="inline-flex items-center gap-1 rounded-lg bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-300 border border-white/[0.05]"
                        >
                          <FoodCategoryIcon
                            iconType={guessFoodIcon(f.name, f.icon)}
                            className="w-3 h-3 text-[#d4b26f]"
                          />
                          <span>{f.name}</span>
                          <span className="text-zinc-500">({f.portion})</span>
                        </span>
                      ))}
                    </div>
                    {meal.notes && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-zinc-400">
                        <FileText className="w-3 h-3 text-[#d4b26f] shrink-0" />
                        <span className="truncate italic text-zinc-400">Note: {meal.notes}</span>
                      </div>
                    )}
                  </div>

                  <div className="ml-3 flex items-center gap-1.5 shrink-0">
                    {/* Up / Down Reorder buttons */}
                    <div className="flex flex-col gap-0.5 rounded-lg bg-black/50 p-0.5 border border-white/[0.08]">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveMeal(meal.id, 'up');
                        }}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:text-[#eed891] hover:bg-white/10 disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
                        title="Move meal earlier in routine (Up)"
                      >
                        <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                      <button
                        type="button"
                        disabled={index === currentSystem.meals.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveMeal(meal.id, 'down');
                        }}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:text-[#eed891] hover:bg-white/10 disabled:opacity-20 disabled:pointer-events-none transition cursor-pointer"
                        title="Move meal later in routine (Down)"
                      >
                        <ArrowDown className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteMealConfirm({ id: meal.id, name: meal.name });
                      }}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      title="Delete this meal from routine"
                      aria-label={`Delete ${meal.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditMeal(meal)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                      title="Edit Meal Template"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={openAddMeal}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#d4b26f] py-3.5 text-xs sm:text-sm font-black uppercase text-black shadow-md hover:bg-[#e2c487] transition cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>Add New Meal to Routine</span>
              </button>
            </div>
          )}

          {/* ----------------------------------------------------------------- */}
          {/* TAB 3: HISTORY / SUMMARY VIEW                                     */}
          {/* ----------------------------------------------------------------- */}
          {nutritionSubTab === 'history' && (
            <div className="space-y-3.5">
              {(() => {
                const showSavedSummary = !hasProgress && Boolean(savedTodayLog);
                const summaryMealsDone = showSavedSummary
                  ? savedTodayLog!.mealsCompletedCount
                  : completedMealsCount;
                const summaryMealsTotal = showSavedSummary
                  ? savedTodayLog!.totalMealsCount
                  : totalMealsCount;
                const summaryWater = showSavedSummary
                  ? savedTodayLog!.waterGlasses
                  : waterCount;
                const summaryWaterTarget = showSavedSummary
                  ? savedTodayLog!.waterTarget
                  : waterTarget;
                const summarySups = showSavedSummary
                  ? savedTodayLog!.supplements
                  : supplements;
                return (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#14141a] p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-[#d4b26f]">
                          {showSavedSummary
                            ? "Today's Saved Report · Board Reset"
                            : "Today's Adherence"}
                        </div>
                        <div className="text-lg font-black text-white mt-0.5">
                          {summaryMealsDone} of {summaryMealsTotal} Meals Completed
                        </div>
                      </div>
                      <div className="text-right font-mono text-2xl font-black text-[#eed891]">
                        {summaryMealsTotal > 0
                          ? Math.round((summaryMealsDone / summaryMealsTotal) * 100)
                          : 0}
                        %
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-white/[0.06] bg-[#1b1b22] p-3.5">
                        <div className="text-xs text-zinc-400 font-semibold">Water Intake</div>
                        <div className="mt-1 font-mono text-lg font-black text-[#70b8ff]">
                          {summaryWater} / {summaryWaterTarget} glasses
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-[#1b1b22] p-3.5">
                        <div className="text-xs text-zinc-400 font-semibold">Supplements</div>
                        <div className="mt-1 font-mono text-lg font-black text-[#eed891]">
                          {summarySups.filter((s) => s.taken).length} / {summarySups.length} taken
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Saved Nutrition Days List */}
              <div className="space-y-2.5">
                <div className="px-1 text-xs font-black uppercase tracking-wider text-zinc-400">
                  Saved Nutrition Days ({nutritionLogs.length})
                </div>

                {nutritionLogs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                    No saved nutrition days yet. Tap &quot;Finish &amp; Save Nutrition Day&quot; on the Today tab to log your day!
                  </div>
                ) : (
                  nutritionLogs.map((nLog) => {
                    const eaten = nLog.meals.filter((m) => m.completed);
                    const missed = nLog.meals.filter((m) => !m.completed);
                    const isLogExpanded = Boolean(expandedHistoryLogs[nLog.id]);
                    return (
                      <div
                        key={nLog.id}
                        className="rounded-2xl border border-white/[0.08] bg-[#14141a] p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-extrabold text-white">
                              {formatReadableDateKey(nLog.date)}
                            </div>
                            <div className="text-xs font-mono text-zinc-400 mt-0.5">
                              {nLog.mealsCompletedCount}/{nLog.totalMealsCount} Meals Eaten ·{' '}
                              <span className="text-[#70b8ff]">
                                {nLog.waterGlasses}/{nLog.waterTarget} Water
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClickPop();
                                setExpandedHistoryLogs((prev) => ({
                                  ...prev,
                                  [nLog.id]: !isLogExpanded,
                                }));
                              }}
                              aria-expanded={isLogExpanded}
                              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-bold text-[#eed891] hover:bg-white/[0.08] transition cursor-pointer"
                            >
                              {isLogExpanded ? (
                                <>
                                  <ChevronUp className="w-3.5 h-3.5" />
                                  <span>Hide</span>
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                  <span>Show</span>
                                </>
                              )}
                            </button>

                            {onDeleteNutritionLog && (
                              <button
                                type="button"
                                onClick={() => onDeleteNutritionLog(nLog.id)}
                                className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                                title="Delete nutrition day"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isLogExpanded && (
                          <div className="grid grid-cols-1 gap-1.5 text-xs pt-2 border-t border-white/[0.05]">
                            {eaten.length > 0 && (
                              <div className="text-emerald-300/90 space-y-1">
                                <strong className="text-emerald-400 block">
                                  Ate ({eaten.length}):
                                </strong>
                                {eaten.map((m) => (
                                  <div key={m.mealId} className="pl-2 text-zinc-200">
                                    • <span className="font-semibold">{m.mealName}</span>
                                    {m.selectedOptionTitle ? (
                                      <span className="text-zinc-400"> — {m.selectedOptionTitle}</span>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            )}
                            {missed.length > 0 && (
                              <div className="text-rose-300/90 pt-1">
                                <strong className="text-rose-400">Forgot/Skipped ({missed.length}):</strong>{' '}
                                {missed.map((m) => m.mealName).join(', ')}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* FULL MEAL EDITOR MODAL / SCREEN (3rd & 4th Screens in User Image)     */}
      {/* ===================================================================== */}
      {editorState && editorState.isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#121217] p-5 pb-10 sm:pb-6 shadow-2xl text-white max-h-[92vh] overflow-y-auto">
            {/* Top Bar: < Cancel | Add Meal / Edit Meal | Save */}
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditorState(null)}
                className="flex items-center gap-1 text-sm font-semibold text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Cancel</span>
              </button>

              <h3 className="text-base font-extrabold text-white">
                {editorState.mode === 'add' ? 'Add Meal' : 'Edit Meal'}
              </h3>

              <button
                type="button"
                onClick={handleSaveEditorMeal}
                className="rounded-xl bg-gradient-to-b from-[#e3c482] to-[#c8a35c] px-4 py-1.5 text-xs sm:text-sm font-extrabold text-black shadow-sm hover:brightness-105 transition cursor-pointer"
              >
                Save
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Meal Name Input Box - Large text field for mobile ergonomics */}
              <div className="rounded-2xl border border-white/10 bg-[#181820] p-4">
                <label className="block text-xs font-black uppercase tracking-wider text-[#eed891] mb-1.5">
                  Meal Title *
                </label>
                <input
                  type="text"
                  value={editorState.name}
                  onChange={(e) =>
                    setEditorState({ ...editorState, name: e.target.value })
                  }
                  placeholder="e.g. Meal 1: Breakfast or Post-Workout Meal"
                  className="w-full rounded-xl border border-white/15 bg-[#121217] px-4 py-3.5 text-base sm:text-lg font-black text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none min-h-[50px]"
                />
              </div>

              {/* Flexible Timing Input Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-[#181820] px-4 py-3.5">
                <div>
                  <span className="text-sm font-bold text-zinc-200 block">Timing</span>
                  <span className="text-[11px] text-zinc-400">Relative to waking/training or clock time</span>
                </div>
                <div className="flex items-center gap-2 sm:min-w-[230px]">
                  <input
                    type="text"
                    value={editorState.scheduledTime}
                    onChange={(e) =>
                      setEditorState({
                        ...editorState,
                        scheduledTime: e.target.value,
                      })
                    }
                    placeholder="e.g. After waking or 09:30 AM"
                    className="w-full rounded-xl bg-[#0b0b0e] border border-white/15 px-3 py-2 text-sm font-bold text-[#eed891] placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none"
                  />
                </div>
              </div>

              {/* Order / Position in Day Selector */}
              <div className="rounded-2xl border border-white/10 bg-[#181820] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-bold text-white block">Meal Order &amp; Position</span>
                    <span className="text-[11px] text-zinc-400">Where this meal sits in your daily routine</span>
                  </div>
                  <select
                    value={editorState.position}
                    onChange={(e) =>
                      setEditorState({
                        ...editorState,
                        position: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    className="rounded-xl bg-[#0b0b0e] border border-[#d4b26f]/40 px-3 py-2 font-mono text-sm font-bold text-[#eed891] focus:border-[#d4b26f] focus:outline-none cursor-pointer"
                  >
                    {Array.from({
                      length:
                        editorState.mode === 'add'
                          ? currentSystem.meals.length + 1
                          : currentSystem.meals.length,
                    }).map((_, i) => (
                      <option key={i + 1} value={i + 1} className="bg-[#121217] text-white">
                        {i === 0
                          ? '1st Meal (Start of Day)'
                          : i === 1
                          ? '2nd Meal'
                          : i === 2
                          ? '3rd Meal'
                          : `${i + 1}th Meal`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditorState({ ...editorState, position: 1 })}
                    className={`flex-1 rounded-xl py-2 px-2 text-xs font-bold transition border cursor-pointer ${
                      editorState.position === 1
                        ? 'border-[#d4b26f] bg-[#d4b26f]/20 text-[#eed891]'
                        : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                    }`}
                  >
                    Make 1st Meal
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEditorState({
                        ...editorState,
                        position:
                          editorState.mode === 'add'
                            ? currentSystem.meals.length + 1
                            : currentSystem.meals.length,
                      })
                    }
                    className={`flex-1 rounded-xl py-2 px-2 text-xs font-bold transition border cursor-pointer ${
                      editorState.position ===
                      (editorState.mode === 'add'
                        ? currentSystem.meals.length + 1
                        : currentSystem.meals.length)
                        ? 'border-[#d4b26f] bg-[#d4b26f]/20 text-[#eed891]'
                        : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white'
                    }`}
                  >
                    Make Last Meal
                  </button>
                </div>
              </div>

              {/* Foods Section Card with Generous Text Inputs */}
              <div className="rounded-2xl border border-white/10 bg-[#181820] p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-extrabold text-white">Foods in This Meal</div>
                  <span className="text-[11px] text-zinc-400 font-mono">
                    {editorState.foods.length} items
                  </span>
                </div>

                {/* Existing Foods List inside Editor */}
                <div className="space-y-3">
                  {editorState.foods.map((food, idx) => {
                    const iconKey = guessFoodIcon(food.name, food.icon);
                    return (
                      <div
                        key={food.id}
                        className="rounded-xl border border-white/[0.1] bg-[#121217] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              const currentIndex = FOOD_ICON_OPTIONS.findIndex(
                                (o) => o.id === iconKey
                              );
                              const nextIcon =
                                FOOD_ICON_OPTIONS[
                                  (currentIndex + 1) % FOOD_ICON_OPTIONS.length
                                ].id;
                              const nextFoods = editorState.foods.map((item, i) =>
                                i === idx ? { ...item, icon: nextIcon } : item
                              );
                              setEditorState({ ...editorState, foods: nextFoods });
                            }}
                            className="flex items-center gap-1.5 rounded-lg bg-[#d4b26f]/15 px-2.5 py-1 text-[#eed891] border border-[#d4b26f]/30 text-xs font-bold cursor-pointer"
                            title="Tap to change food icon"
                          >
                            <FoodCategoryIcon iconType={iconKey} className="w-3.5 h-3.5" />
                            <span className="capitalize">{iconKey}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const nextFoods = editorState.foods.filter(
                                (_, i) => i !== idx
                              );
                              setEditorState({ ...editorState, foods: nextFoods });
                            }}
                            className="flex items-center gap-1 text-xs text-zinc-500 hover:text-rose-400 transition cursor-pointer px-2 py-1 rounded"
                            title="Remove food"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>

                        {/* Large, Easy-to-Type Food Inputs on Mobile */}
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                              Food Item
                            </label>
                            <input
                              type="text"
                              value={food.name}
                              onChange={(e) => {
                                const nextFoods = editorState.foods.map((item, i) =>
                                  i === idx ? { ...item, name: e.target.value } : item
                                );
                                setEditorState({ ...editorState, foods: nextFoods });
                              }}
                              placeholder="e.g. Scrambled Eggs, Chicken Breast, Oats..."
                              className="w-full rounded-xl bg-[#1b1b24] px-4 py-3 text-base font-bold text-white border border-white/10 focus:border-[#d4b26f] focus:outline-none min-h-[46px]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                              Portion / Grams / Pieces
                            </label>
                            <input
                              type="text"
                              value={food.portion}
                              onChange={(e) => {
                                const nextFoods = editorState.foods.map((item, i) =>
                                  i === idx ? { ...item, portion: e.target.value } : item
                                );
                                setEditorState({ ...editorState, foods: nextFoods });
                              }}
                              placeholder="e.g. 4 large eggs, 200g cooked, 1 cup..."
                              className="w-full rounded-xl bg-[#1b1b24] px-4 py-3 text-base font-semibold text-zinc-200 border border-white/10 focus:border-[#d4b26f] focus:outline-none min-h-[46px]"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* New Food Form (if open) */}
                {isAddingFoodInEditor && (
                  <div className="rounded-xl border-2 border-[#d4b26f]/50 bg-[#121217] p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-[#eed891]">
                        Add Food Item
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                        {FOOD_ICON_OPTIONS.slice(0, 6).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraftFoodIcon(opt.id)}
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer ${
                              draftFoodIcon === opt.id
                                ? 'border-[#d4b26f] bg-[#d4b26f] text-black'
                                : 'border-white/10 bg-[#1b1b22] text-zinc-400'
                            }`}
                            title={opt.label}
                          >
                            <FoodCategoryIcon iconType={opt.id} className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                          Food Name *
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 4 Whole Eggs, Grilled Salmon, White Rice..."
                          value={draftFoodName}
                          onChange={(e) => setDraftFoodName(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#1b1b24] px-4 py-3.5 text-base font-bold text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none min-h-[48px]"
                          autoFocus
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                          Portion / Serving Size
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 200g, 4 pieces, 1 cup..."
                          value={draftFoodPortion}
                          onChange={(e) => setDraftFoodPortion(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#1b1b24] px-4 py-3.5 text-base font-semibold text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none min-h-[48px]"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingFoodInEditor(false);
                          setDraftFoodName('');
                          setDraftFoodPortion('');
                        }}
                        className="px-3.5 py-2 text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!draftFoodName.trim()) return;
                          const newItem: FoodItem = {
                            id: `f-${Date.now()}`,
                            name: draftFoodName.trim(),
                            portion: draftFoodPortion.trim() || '1 serving',
                            icon: draftFoodIcon,
                            protein: 0,
                            carbs: 0,
                            fats: 0,
                            calories: 0,
                            consumed: false,
                          };
                          setEditorState({
                            ...editorState,
                            foods: [...editorState.foods, newItem],
                          });
                          setDraftFoodName('');
                          setDraftFoodPortion('');
                          setIsAddingFoodInEditor(false);
                        }}
                        className="rounded-xl bg-[#d4b26f] px-4 py-2 text-xs font-black uppercase text-black hover:bg-[#e2c487] cursor-pointer"
                      >
                        + Add Item
                      </button>
                    </div>
                  </div>
                )}

                {/* Gold Outlined "+ Add Food" Button matching Screenshot */}
                <button
                  type="button"
                  onClick={() => {
                    if (isAddingFoodInEditor && draftFoodName.trim()) {
                      const newItem: FoodItem = {
                        id: `f-${Date.now()}`,
                        name: draftFoodName.trim(),
                        portion: draftFoodPortion.trim() || '1 serving',
                        icon: draftFoodIcon,
                        protein: 0,
                        carbs: 0,
                        fats: 0,
                        calories: 0,
                        consumed: false,
                      };
                      setEditorState({
                        ...editorState,
                        foods: [...editorState.foods, newItem],
                      });
                      setDraftFoodName('');
                      setDraftFoodPortion('');
                    } else {
                      setIsAddingFoodInEditor(true);
                    }
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#d4b26f]/50 bg-[#d4b26f]/10 py-3.5 text-xs sm:text-sm font-extrabold text-[#eed891] hover:bg-[#d4b26f]/20 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>+ Add Another Food to This Meal</span>
                </button>
              </div>

              {/* Notes Section with Large Text Field */}
              <div className="rounded-2xl border border-white/10 bg-[#181820] p-4 space-y-2">
                <label className="block text-xs font-black uppercase tracking-wider text-[#eed891]">
                  Meal Notes &amp; Cooking Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={editorState.notes}
                  onChange={(e) =>
                    setEditorState({ ...editorState, notes: e.target.value })
                  }
                  placeholder="e.g. Cook eggs in 1 tsp olive oil, drink whey 30 min before workout..."
                  className="w-full rounded-xl border border-white/15 bg-[#121217] p-3.5 text-base font-medium text-zinc-100 placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none resize-none min-h-[76px]"
                />
              </div>

              {/* Delete Meal button if editing */}
              {editorState.mode === 'edit' && editorState.mealId && (
                <button
                  type="button"
                  onClick={() => {
                    if (editorState.mealId) {
                      setDeleteMealConfirm({
                        id: editorState.mealId,
                        name: editorState.name || 'this meal',
                      });
                    }
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 py-3.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Meal from Routine</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* WALKING & CARDIO TAB                                                  */}
      {/* ===================================================================== */}
      {sectionTab === 'walking' && (
        <div className="space-y-4 animate-in fade-in">
          <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-5 shadow-sm text-center">
            <div className="text-[10px] font-black uppercase tracking-wider text-[#d4b26f]">
              Daily Step Goal
            </div>

            <div className="my-3">
              <span suppressHydrationWarning className="font-mono text-4xl font-black text-white">
                {formatSafeNumber(todaySteps)}
              </span>
              <span suppressHydrationWarning className="font-mono text-sm text-zinc-500 block mt-1">
                of {formatSafeNumber(stepGoal)} target steps
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#d4b26f] to-[#eed891] rounded-full transition-all duration-300"
                style={{ width: `${stepPercent}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/[0.05] pt-3 text-left">
              <div>
                <div className="text-[10px] uppercase text-zinc-500 font-bold">Total Distance</div>
                <div className="font-mono text-base font-bold text-white mt-0.5">
                  {todayDistance.toFixed(1)} km
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase text-zinc-500 font-bold">Completion</div>
                <div className="font-mono text-base font-bold text-[#eed891] mt-0.5">
                  {stepPercent}%
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsAddWalkOpen(true)}
              className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#d4b26f] py-3 text-xs font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Log Walk or Cardio Session</span>
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="px-1 text-xs font-black uppercase tracking-wider text-zinc-400">
              Today&apos;s Walk Logs ({todayWalks.length})
            </div>

            {todayWalks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center text-xs sm:text-sm text-zinc-500">
                No walks recorded today. Tap &quot;Log Walk&quot; above to track your daily steps!
              </div>
            ) : (
              todayWalks.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#121217] p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#181820] text-[#d4b26f] font-mono text-xs border border-[#d4b26f]/20">
                      <Clock className="w-4 h-4" />
                    </div>

                    <div>
                      <div className="text-sm font-bold text-white">{w.label}</div>
                      <div className="text-xs text-zinc-400 font-mono mt-0.5">
                        {w.time} · {w.durationMinutes} min · {w.distanceKm} km
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      suppressHydrationWarning
                      className="font-mono text-xs sm:text-sm font-bold text-[#eed891]"
                    >
                      +{formatSafeNumber(w.steps)} steps
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteWalk(w.id)}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Custom Off-Menu Meal Modal */}
      {customMealModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3.5 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white max-h-[92vh] overflow-y-auto no-scrollbar">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#d4b26f]/15 text-[#d4b26f] shadow-inner">
                  <Plus className="h-4 w-4 stroke-[3]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                    Custom Off-Menu Meal
                  </h3>
                  <p className="text-xs text-[#eed891] font-mono font-bold">
                    {customMealModal.mealName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomMealModal(null)}
                className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-white/[0.06] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-2.5 text-xs text-zinc-400 leading-relaxed">
              Ate something off-menu? Type what you ate or tap a quick estimate below — no exact weighing needed.
            </p>

            {/* 1-Tap Quick Off-Menu Estimates (Guilt-free fast tracking) */}
            <div className="mt-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-wider text-[#d4b26f]">
                1-Tap Quick Estimate Presets
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: 'Rough Outside Meal (~600 kcal)',
                    foodName: 'Rough Outside Meal (Home/Out)',
                    portion: '1 regular plate',
                    calories: '600',
                    protein: '35',
                    carbs: '60',
                    fats: '22',
                  },
                  {
                    label: 'Protein Shake / Snack (~250 kcal)',
                    foodName: 'Quick Protein Shake / Light Snack',
                    portion: '1 serving',
                    calories: '250',
                    protein: '30',
                    carbs: '12',
                    fats: '6',
                  },
                  {
                    label: 'Clean Restaurant Plate (~750 kcal)',
                    foodName: 'Clean Grilled Meat + Rice Plate',
                    portion: '1 generous plate',
                    calories: '750',
                    protein: '45',
                    carbs: '70',
                    fats: '25',
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      soundManager.playClickPop();
                      setCustomMealModal({
                        ...customMealModal,
                        foodName: preset.foodName,
                        portion: preset.portion,
                        calories: preset.calories,
                        protein: preset.protein,
                        carbs: preset.carbs,
                        fats: preset.fats,
                      });
                    }}
                    className="rounded-xl border border-[#d4b26f]/30 bg-[#d4b26f]/10 hover:bg-[#d4b26f]/20 px-2.5 py-1.5 text-[11px] font-bold text-[#eed891] transition active:scale-95 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {recentCustomFoods.length > 0 && (
                <div className="pt-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Recent Custom Foods:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentCustomFoods.map((item) => (
                      <button
                        key={item.foodName}
                        type="button"
                        onClick={() => {
                          soundManager.playClickPop();
                          setCustomMealModal({
                            ...customMealModal,
                            foodName: item.foodName,
                            portion: item.portion,
                            calories: item.calories,
                            protein: item.protein,
                            carbs: item.carbs,
                            fats: item.fats,
                          });
                        }}
                        className="rounded-lg border border-white/10 bg-zinc-900 hover:border-[#d4b26f]/40 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition cursor-pointer"
                      >
                        {item.foodName} ({item.calories} kcal)
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-3.5 space-y-3.5">
              {/* WHAT DID YOU EAT? * (Primary, enlarged, prominent field) */}
              <div className="rounded-2xl border-2 border-[#d4b26f]/40 bg-black/60 p-4 space-y-2 shadow-md">
                <label className="block text-xs sm:text-sm font-black uppercase tracking-wider text-[#eed891] flex items-center justify-between">
                  <span>WHAT DID YOU EAT? *</span>
                  <span className="text-[11px] text-zinc-400 font-normal lowercase tracking-normal">
                    (main meal item)
                  </span>
                </label>
                <textarea
                  rows={3}
                  value={customMealModal.foodName}
                  onChange={(e) =>
                    setCustomMealModal({ ...customMealModal, foodName: e.target.value })
                  }
                  placeholder="e.g. Grilled Salmon fillet with white rice, baked sweet potato, and avocado salad..."
                  className="w-full rounded-xl border border-white/15 bg-[#0b0b0e] p-4 text-base sm:text-lg font-bold text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none leading-relaxed transition resize-none min-h-[96px]"
                  autoFocus
                />
              </div>

              {/* Portion and Option Title Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                    Portion / Serving
                  </label>
                  <input
                    type="text"
                    value={customMealModal.portion}
                    onChange={(e) =>
                      setCustomMealModal({ ...customMealModal, portion: e.target.value })
                    }
                    placeholder="e.g. 250g fillet or 1 large plate"
                    className="w-full rounded-xl border border-white/15 bg-[#0b0b0e] px-4 py-3.5 text-base font-semibold text-white focus:border-[#d4b26f] focus:outline-none min-h-[48px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                    Option Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={customMealModal.optionTitle}
                    onChange={(e) =>
                      setCustomMealModal({ ...customMealModal, optionTitle: e.target.value })
                    }
                    placeholder="e.g. Dining Out: Salmon"
                    className="w-full rounded-xl border border-white/15 bg-[#0b0b0e] px-4 py-3.5 text-base font-semibold text-white focus:border-[#d4b26f] focus:outline-none min-h-[48px]"
                  />
                </div>
              </div>

              {/* Macro Estimates Row */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  Estimated Nutrition (Optional)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  <div className="rounded-xl border border-white/10 bg-[#0b0b0e] p-2 text-center">
                    <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-0.5">
                      Calories
                    </label>
                    <input
                      type="number"
                      value={customMealModal.calories}
                      onChange={(e) =>
                        setCustomMealModal({ ...customMealModal, calories: e.target.value })
                      }
                      placeholder="kcal"
                      className="w-full bg-transparent p-1 text-center text-sm sm:text-base font-mono font-bold text-white focus:outline-none"
                    />
                  </div>
                  <div className="rounded-xl border border-emerald-500/30 bg-[#0b0b0e] p-2 text-center">
                    <label className="block text-[10px] font-bold uppercase text-emerald-400 mb-0.5">
                      Protein
                    </label>
                    <input
                      type="number"
                      value={customMealModal.protein}
                      onChange={(e) =>
                        setCustomMealModal({ ...customMealModal, protein: e.target.value })
                      }
                      placeholder="g"
                      className="w-full bg-transparent p-1 text-center text-sm sm:text-base font-mono font-bold text-emerald-300 focus:outline-none"
                    />
                  </div>
                  <div className="rounded-xl border border-amber-500/30 bg-[#0b0b0e] p-2 text-center">
                    <label className="block text-[10px] font-bold uppercase text-amber-400 mb-0.5">
                      Carbs
                    </label>
                    <input
                      type="number"
                      value={customMealModal.carbs}
                      onChange={(e) =>
                        setCustomMealModal({ ...customMealModal, carbs: e.target.value })
                      }
                      placeholder="g"
                      className="w-full bg-transparent p-1 text-center text-sm sm:text-base font-mono font-bold text-amber-300 focus:outline-none"
                    />
                  </div>
                  <div className="rounded-xl border border-rose-500/30 bg-[#0b0b0e] p-2 text-center">
                    <label className="block text-[10px] font-bold uppercase text-rose-400 mb-0.5">
                      Fats
                    </label>
                    <input
                      type="number"
                      value={customMealModal.fats}
                      onChange={(e) =>
                        setCustomMealModal({ ...customMealModal, fats: e.target.value })
                      }
                      placeholder="g"
                      className="w-full bg-transparent p-1 text-center text-sm sm:text-base font-mono font-bold text-rose-300 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setCustomMealModal(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-3 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] active:scale-95 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCustomMealOption}
                className="flex-1 rounded-xl bg-[#d4b26f] py-3 text-xs font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer shadow-md"
              >
                Save &amp; Select
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Option Editor Modal (Add new option or edit existing option) */}
      {optionEditorModal && optionEditorModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3.5 sm:p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white max-h-[90vh] overflow-y-auto no-scrollbar">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d4b26f]/15 text-[#d4b26f]">
                  {optionEditorModal.mode === 'add' ? (
                    <Plus className="h-4 w-4" />
                  ) : (
                    <Pencil className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                    {optionEditorModal.mode === 'add' ? 'Add Meal Option' : 'Edit Meal Option'}
                  </h3>
                  <p className="text-[11px] text-[#eed891] font-mono">
                    {optionEditorModal.mealName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOptionEditorModal(null)}
                className="text-zinc-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Option Title */}
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-[#eed891] mb-1.5">
                  Option Title / Label *
                </label>
                <input
                  type="text"
                  value={optionEditorModal.title}
                  onChange={(e) =>
                    setOptionEditorModal({
                      ...optionEditorModal,
                      title: e.target.value,
                    })
                  }
                  placeholder="e.g. Option 4: Ful Medames + Baladi Bread"
                  className="w-full rounded-xl border border-white/15 bg-[#0b0b0e] px-4 py-3.5 text-base font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[48px]"
                />
              </div>

              {/* Foods List inside this Option */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Food Items in this Option ({optionEditorModal.foods.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setOptionEditorModal({
                        ...optionEditorModal,
                        foods: [
                          ...optionEditorModal.foods,
                          {
                            id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            name: '',
                            portion: '',
                            icon: 'bowl',
                            protein: 0,
                            carbs: 0,
                            fats: 0,
                            calories: 0,
                          },
                        ],
                      });
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-[#eed891] hover:text-[#fae5b5] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add Item</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {optionEditorModal.foods.map((food, fIdx) => (
                    <div
                      key={food.id || fIdx}
                      className="rounded-xl border border-white/10 bg-[#0b0b0e] p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-[#eed891] font-bold uppercase">
                          Item #{fIdx + 1}
                        </span>
                        {optionEditorModal.foods.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const filtered = optionEditorModal.foods.filter((_, i) => i !== fIdx);
                              setOptionEditorModal({
                                ...optionEditorModal,
                                foods: filtered,
                              });
                            }}
                            className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                            title="Remove food item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-2">
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">
                            Food Name *
                          </label>
                          <input
                            type="text"
                            value={food.name}
                            onChange={(e) => {
                              const updatedFoods = [...optionEditorModal.foods];
                              updatedFoods[fIdx] = {
                                ...updatedFoods[fIdx],
                                name: e.target.value,
                                icon: guessFoodIcon(e.target.value, food.icon),
                              };
                              setOptionEditorModal({
                                ...optionEditorModal,
                                foods: updatedFoods,
                              });
                            }}
                            placeholder="e.g. Scrambled Eggs"
                            className="w-full rounded-xl border border-white/15 bg-[#14141a] px-3.5 py-3 text-base font-bold text-white focus:border-[#d4b26f] focus:outline-none min-h-[46px]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold uppercase text-zinc-400 mb-1">
                            Portion
                          </label>
                          <input
                            type="text"
                            value={food.portion}
                            onChange={(e) => {
                              const updatedFoods = [...optionEditorModal.foods];
                              updatedFoods[fIdx] = {
                                ...updatedFoods[fIdx],
                                portion: e.target.value,
                              };
                              setOptionEditorModal({
                                ...optionEditorModal,
                                foods: updatedFoods,
                              });
                            }}
                            placeholder="e.g. 3 eggs / 150g"
                            className="w-full rounded-xl border border-white/15 bg-[#14141a] px-3.5 py-3 text-base font-semibold text-white focus:border-[#d4b26f] focus:outline-none min-h-[46px]"
                          />
                        </div>
                      </div>

                      {/* Macros row */}
                      <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                        <div>
                          <label className="block text-[9px] uppercase font-bold text-zinc-500 mb-1">
                            Calories
                          </label>
                          <input
                            type="number"
                            value={food.calories || ''}
                            onChange={(e) => {
                              const updatedFoods = [...optionEditorModal.foods];
                              const cal = parseInt(e.target.value, 10) || 0;
                              updatedFoods[fIdx] = { ...updatedFoods[fIdx], calories: cal };
                              setOptionEditorModal({ ...optionEditorModal, foods: updatedFoods });
                            }}
                            placeholder="kcal"
                            className="w-full rounded border border-white/10 bg-[#14141a] p-1 text-center font-mono text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] uppercase font-bold text-emerald-400 mb-1">
                            Protein (g)
                          </label>
                          <input
                            type="number"
                            value={food.protein || ''}
                            onChange={(e) => {
                              const updatedFoods = [...optionEditorModal.foods];
                              const pro = parseInt(e.target.value, 10) || 0;
                              updatedFoods[fIdx] = { ...updatedFoods[fIdx], protein: pro };
                              setOptionEditorModal({ ...optionEditorModal, foods: updatedFoods });
                            }}
                            placeholder="g"
                            className="w-full rounded border border-white/10 bg-[#14141a] p-1 text-center font-mono text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] uppercase font-bold text-amber-400 mb-1">
                            Carbs (g)
                          </label>
                          <input
                            type="number"
                            value={food.carbs || ''}
                            onChange={(e) => {
                              const updatedFoods = [...optionEditorModal.foods];
                              const carb = parseInt(e.target.value, 10) || 0;
                              updatedFoods[fIdx] = { ...updatedFoods[fIdx], carbs: carb };
                              setOptionEditorModal({ ...optionEditorModal, foods: updatedFoods });
                            }}
                            placeholder="g"
                            className="w-full rounded border border-white/10 bg-[#14141a] p-1 text-center font-mono text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] uppercase font-bold text-rose-400 mb-1">
                            Fats (g)
                          </label>
                          <input
                            type="number"
                            value={food.fats || ''}
                            onChange={(e) => {
                              const updatedFoods = [...optionEditorModal.foods];
                              const fat = parseInt(e.target.value, 10) || 0;
                              updatedFoods[fIdx] = { ...updatedFoods[fIdx], fats: fat };
                              setOptionEditorModal({ ...optionEditorModal, foods: updatedFoods });
                            }}
                            placeholder="g"
                            className="w-full rounded border border-white/10 bg-[#14141a] p-1 text-center font-mono text-xs text-white focus:border-[#d4b26f] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Total Macros Summary Preview for this Option */}
              {(() => {
                const totalCal = optionEditorModal.foods.reduce((acc, f) => acc + (f.calories || 0), 0);
                const totalPro = optionEditorModal.foods.reduce((acc, f) => acc + (f.protein || 0), 0);
                const totalCarb = optionEditorModal.foods.reduce((acc, f) => acc + (f.carbs || 0), 0);
                const totalFat = optionEditorModal.foods.reduce((acc, f) => acc + (f.fats || 0), 0);
                return (
                  <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                    <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider mb-1">
                      Calculated Option Totals:
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs flex-wrap">
                      <span className="font-bold text-[#eed891]">{totalCal} kcal</span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-emerald-400 font-semibold">{totalPro}g Protein</span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-amber-400 font-semibold">{totalCarb}g Carbs</span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-rose-400 font-semibold">{totalFat}g Fats</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Modal Actions */}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setOptionEditorModal(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveOptionModal}
                className="flex-1 rounded-xl bg-[#d4b26f] py-2.5 text-xs font-black uppercase text-black hover:bg-[#e2c487] cursor-pointer"
              >
                {optionEditorModal.mode === 'add' ? 'Save & Select Option' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Option Confirmation Modal */}
      {deleteOptionConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-xs rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-rose-400 mb-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/15">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-white">Delete Option?</h3>
            </div>
            <p className="text-xs text-zinc-400 mt-2">
              Are you sure you want to remove <span className="text-zinc-200 font-bold">&ldquo;{deleteOptionConfirm.optionTitle}&rdquo;</span>?
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteOptionConfirm(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteOption}
                className="flex-1 rounded-xl bg-rose-500 py-2 text-xs font-bold text-white hover:bg-rose-600 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Meal Confirmation Modal */}
      {deleteMealConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-rose-400 mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Delete Meal?</h3>
                <p className="text-[11px] text-zinc-400">Permanently remove from routine</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2 leading-relaxed">
              Are you sure you want to delete <span className="text-white font-bold">&ldquo;{deleteMealConfirm.name}&rdquo;</span> from your routine?
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              This meal will be removed immediately and will not return when reloading.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteMealConfirm(null)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleExecuteDeleteMeal(deleteMealConfirm.id)}
                className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 py-2.5 text-xs font-black uppercase text-white shadow-lg cursor-pointer transition active:scale-95"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Plan Defaults Confirmation Modal */}
      {isRestoreDefaultConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-amber-500/30 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-[#eed891] mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15">
                <RotateCcw className="h-5 w-5 text-[#eed891]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Reset Plan Meals?</h3>
                <p className="text-[11px] text-zinc-400">Daytime Training, Night Training &amp; Rest Day</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2 leading-relaxed">
              Restore Osama&apos;s default Egyptian household nutrition routines (Daytime Training, Night Training, and Rest Day)? Your historical daily logs, weights, and reports stay 100% safe.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setIsRestoreDefaultConfirmOpen(false)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetDefaults}
                className="flex-1 rounded-xl bg-[#d4b26f] hover:bg-[#e2c487] py-2.5 text-xs font-black uppercase text-black shadow-lg cursor-pointer transition active:scale-95"
              >
                Reset Meals
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Overwrite Saved Report With Empty Board Confirmation Modal */}
      {isOverwriteEmptyConfirmOpen && savedTodayLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-amber-500/30 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-[#eed891] mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15">
                <AlertTriangle className="h-5 w-5 text-[#eed891]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Today&apos;s Report Already Saved</h3>
                <p className="text-[11px] text-zinc-400">{formattedTodayDate}</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2 leading-relaxed">
              Your report is already saved ({savedTodayLog.mealsCompletedCount}/{savedTodayLog.totalMealsCount} meals, {savedTodayLog.waterGlasses}/{savedTodayLog.waterTarget} water) and the board was reset. Saving an empty board would overwrite it.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setIsOverwriteEmptyConfirmOpen(false)}
                className="flex-1 rounded-xl bg-[#d4b26f] hover:bg-[#e2c487] py-2.5 text-xs font-black uppercase text-black shadow-lg cursor-pointer transition active:scale-95"
              >
                Keep Saved Report
              </button>
              <button
                type="button"
                onClick={commitFinishNutritionDay}
                className="flex-1 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
              >
                Overwrite Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Today's Nutrition Checks Confirmation Modal */}
      {isResetDayConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-amber-500/30 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center gap-2.5 text-[#eed891] mb-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15">
                <RotateCcw className="h-5 w-5 text-[#eed891]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Reset Everything for Today?</h3>
                <p className="text-[11px] text-zinc-400">{formattedTodayDate}</p>
              </div>
            </div>
            <p className="text-xs text-zinc-300 mt-2 leading-relaxed">
              This unchecks all meals, eaten foods, water glasses, and supplements across every routine (Daytime, Night, and Rest Day) and syncs the clean board to the cloud.
            </p>
            <p className="text-[11px] text-zinc-400 mt-1.5">
              Your saved History reports, custom meals, and saved food options will stay completely safe.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setIsResetDayConfirmOpen(false)}
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetDay}
                className="flex-1 rounded-xl bg-[#d4b26f] hover:bg-[#e2c487] py-2.5 text-xs font-black uppercase text-black shadow-lg cursor-pointer transition active:scale-95"
              >
                Reset All Checks
              </button>
            </div>
          </div>
        </div>
      )}

      <AddWalkModal
        isOpen={isAddWalkOpen}
        onClose={() => setIsAddWalkOpen(false)}
        onAddWalk={handleAddWalk}
      />
    </div>
  );
};

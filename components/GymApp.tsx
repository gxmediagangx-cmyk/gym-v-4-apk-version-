'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AppSettings,
  BoxingWorkout,
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  CompletedSessionLog,
  DailyRoutineItem,
  MealSystem,
  WalkingSession,
  WorkoutSystem,
} from '@/lib/types';
import {
  localDb,
  DEFAULT_SETTINGS,
  DEFAULT_WORKOUT_SYSTEMS,
  DEFAULT_MEAL_SYSTEMS,
  DEFAULT_WALKING_SESSIONS,
  DEFAULT_WORKOUT_LOGS,
  DEFAULT_BOXING_WORKOUTS,
  DEFAULT_BOXING_LOGS,
  DEFAULT_NUTRITION_LOGS,
  DEFAULT_ROUTINE_LOGS,
} from '@/lib/storage';
import { Navbar } from '@/components/Navbar';
import { BottomNav, ActiveTab } from '@/components/BottomNav';
import { RestTimer } from '@/components/RestTimer';
import { PWARegister } from '@/components/PWARegister';
import { WorkoutSystemView } from '@/components/workouts/WorkoutSystemView';
import { BoxingSystemView } from '@/components/boxing/BoxingSystemView';
import { MealSystemView } from '@/components/meals/MealSystemView';
import { DailyRoutinesView } from '@/components/routines/DailyRoutinesView';
import { HistoryView } from '@/components/history/HistoryView';
import { SettingsView } from '@/components/settings/SettingsView';
import { Sparkles, Check, Copy, FileText, Download, X, Dumbbell, UtensilsCrossed, Calendar, Cloud, CloudOff, AlertTriangle, LogIn, RefreshCw, ChevronRight } from 'lucide-react';
import {
  generateDailyReportText,
  generateGymReportText,
  generateNutritionReportText,
  generateRoutinesReportText,
  getTodayDateKey,
  downloadLogsAsMarkdown,
  downloadLogsAsJSON,
  copyTextToClipboard,
} from '@/lib/export-ai';

import { soundManager } from '@/lib/sound';
import { APP_THEMES } from '@/lib/themes';
import { computeActiveMomentumStreak, computeExerciseStreakAnalytics } from '@/lib/training-helpers';
import { rolloverTemporaryNotesForNewDay } from '@/lib/notes-warnings-helpers';
import {
  NUTRITION_LAST_RESET_DATE_KEY,
  resetAllMealSystemsChecks,
  shouldAutoResetMealsForNewDay,
} from '@/lib/nutrition-helpers';
import {
  type AutoSaveBoxingDraft,
  type AutoSaveDailyMetrics,
  type AutoSaveWorkoutDraft,
  buildAutoSavedBoxingLogsAndReset,
  buildAutoSavedNutritionLog,
  buildAutoSavedWorkoutLogsAndReset,
  dedupeLogsByDate,
  dedupeLogsById,
  upsertLogByDate,
  upsertLogById,
} from '@/lib/auto-save-helpers';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import { useOnlineStatus } from '@/hooks/use-online';
import { firebaseSync } from '@/lib/firebase-sync';
import type { AppDataSnapshot, CloudSyncState } from '@/lib/firebase-sync-helpers';
import { resolveInitialTab } from '@/lib/boot-resilience';

function readLocalDailyMetrics(dateKey: string): AutoSaveDailyMetrics {
  if (typeof window === 'undefined' || !dateKey) return {};
  try {
    return {
      wakeTime: localStorage.getItem(`osama_nutrition_wake_time_${dateKey}`) || undefined,
      sleepTime: localStorage.getItem(`osama_nutrition_sleep_time_${dateKey}`) || undefined,
      morningWeight: localStorage.getItem(`osama_nutrition_morning_weight_${dateKey}`) || undefined,
    };
  } catch {
    return {};
  }
}

function readLocalWorkoutDrafts(): Record<string, AutoSaveWorkoutDraft> {
  if (typeof window === 'undefined') return {};
  const drafts: Record<string, AutoSaveWorkoutDraft> = {};
  try {
    const startDayId = localStorage.getItem('osama_active_workout_start_day_id');
    const startTime = localStorage.getItem('osama_active_workout_start_time') || undefined;

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith('osama_active_workout_draft_')) {
        const dayId = k.slice('osama_active_workout_draft_'.length);
        const raw = localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw) as AutoSaveWorkoutDraft;
          drafts[dayId] = { ...drafts[dayId], ...parsed };
        }
      } else if (k.startsWith('osama_active_workout_variant_')) {
        const dayId = k.slice('osama_active_workout_variant_'.length);
        const variant = localStorage.getItem(k);
        if (variant === 'session1' || variant === 'session2') {
          drafts[dayId] = { ...drafts[dayId], variant };
        }
      }
    }

    if (startDayId && startTime) {
      drafts[startDayId] = { ...drafts[startDayId], startTime };
    }
  } catch {
    // Ignore storage read errors
  }
  return drafts;
}

function readLocalBoxingDrafts(): Record<string, AutoSaveBoxingDraft> {
  if (typeof window === 'undefined') return {};
  const drafts: Record<string, AutoSaveBoxingDraft> = {};
  try {
    const startWorkoutId = localStorage.getItem('osama_active_boxing_start_workout_id');
    const startTime = localStorage.getItem('osama_active_boxing_start_time') || undefined;

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith('osama_active_boxing_draft_')) {
        const workoutId = k.slice('osama_active_boxing_draft_'.length);
        const raw = localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw) as AutoSaveBoxingDraft;
          drafts[workoutId] = { ...drafts[workoutId], ...parsed };
        }
      }
    }

    if (startWorkoutId && startTime) {
      drafts[startWorkoutId] = { ...drafts[startWorkoutId], startTime };
    }
  } catch {
    // Ignore storage read errors
  }
  return drafts;
}

function clearStaleTrainingDraftKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('osama_routine_session_notes');
    localStorage.removeItem('osama_active_workout_start_time');
    localStorage.removeItem('osama_active_workout_start_day_id');
    localStorage.removeItem('osama_active_boxing_start_time');
    localStorage.removeItem('osama_active_boxing_start_workout_id');
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith('osama_active_workout_draft_') ||
          k.startsWith('osama_active_boxing_draft_'))
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage cleanup errors
  }
}

const ACTIVE_TAB_STORAGE_KEY = 'osama_active_tab';
const NOTES_LAST_FITNESS_DATE_KEY = 'osama_notes_last_fitness_date';
const VALID_TABS: readonly ActiveTab[] = ['workouts', 'boxing', 'routines', 'meals', 'history', 'settings'];

export function GymApp() {
  const { user, authReady, openAuthModal } = useFirebaseAuth();
  const isOnline = useOnlineStatus();
  const [mounted, setMounted] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [loadingSlow, setLoadingSlow] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('workouts');
  const [visitedTabs, setVisitedTabs] = useState<Set<ActiveTab>>(
    () => new Set<ActiveTab>(['workouts'])
  );
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'overview' | 'streaks'>('overview');
  const [syncRevision, setSyncRevision] = useState(0);
  const [syncState, setSyncState] = useState<CloudSyncState>(() => firebaseSync.getState());
  const [signedOutBannerHidden, setSignedOutBannerHidden] = useState(false);
  const reconciledUidRef = React.useRef<string | null>(null);
  const bootEscapeRef = React.useRef<(() => void) | null>(null);

  // Core App State
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [workoutSystems, setWorkoutSystems] = useState<WorkoutSystem[]>(DEFAULT_WORKOUT_SYSTEMS);
  const [boxingWorkouts, setBoxingWorkouts] = useState<BoxingWorkout[]>(DEFAULT_BOXING_WORKOUTS);
  const [boxingLogs, setBoxingLogs] = useState<CompletedBoxingLog[]>(DEFAULT_BOXING_LOGS);
  const [mealSystems, setMealSystems] = useState<MealSystem[]>(DEFAULT_MEAL_SYSTEMS);
  const [nutritionLogs, setNutritionLogs] = useState<CompletedNutritionLog[]>(DEFAULT_NUTRITION_LOGS);
  const [routineLogs, setRoutineLogs] = useState<CompletedRoutineLog[]>(DEFAULT_ROUTINE_LOGS);
  const [liveRoutines, setLiveRoutines] = useState<DailyRoutineItem[]>([]);
  const [liveHandGripReps, setLiveHandGripReps] = useState<number>(0);
  const [dailyMetricsRevision, setDailyMetricsRevision] = useState<number>(0);
  const [walkingSessions, setWalkingSessions] = useState<WalkingSession[]>(DEFAULT_WALKING_SESSIONS);
  const [workoutLogs, setWorkoutLogs] = useState<CompletedSessionLog[]>(DEFAULT_WORKOUT_LOGS);

  // Rest Timer State
  const [restTrigger, setRestTrigger] = useState<{ id: string; seconds: number } | null>(null);
  const [timerForceOpenTrigger, setTimerForceOpenTrigger] = useState<number>(0);
  const [boxingTimerForceOpenTrigger, setBoxingTimerForceOpenTrigger] = useState<number>(0);

  // Active workout session status (for full-screen mobile workout focus)
  const [isWorkoutActive, setIsWorkoutActive] = useState<boolean>(false);
  const [isBoxingActive, setIsBoxingActive] = useState<boolean>(false);

  // AI Export Quick Modal State
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [copiedExportType, setCopiedExportType] = useState<'gym' | 'nutrition' | 'routines' | 'combined' | null>(null);
  const [autoSaveNotice, setAutoSaveNotice] = useState<string | null>(null);

  // Keep latest state in refs for overnight 5:00 AM rollover checks & race-free deduplication
  const settingsRef = React.useRef<AppSettings>(settings);
  const workoutSystemsRef = React.useRef<WorkoutSystem[]>(workoutSystems);
  const boxingWorkoutsRef = React.useRef<BoxingWorkout[]>(boxingWorkouts);
  const mealSystemsRef = React.useRef<MealSystem[]>(mealSystems);
  const workoutLogsRef = React.useRef<CompletedSessionLog[]>(workoutLogs);
  const boxingLogsRef = React.useRef<CompletedBoxingLog[]>(boxingLogs);
  const nutritionLogsRef = React.useRef<CompletedNutritionLog[]>(nutritionLogs);
  const routineLogsRef = React.useRef<CompletedRoutineLog[]>(routineLogs);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    workoutSystemsRef.current = workoutSystems;
  }, [workoutSystems]);

  useEffect(() => {
    boxingWorkoutsRef.current = boxingWorkouts;
  }, [boxingWorkouts]);

  useEffect(() => {
    mealSystemsRef.current = mealSystems;
  }, [mealSystems]);

  useEffect(() => {
    workoutLogsRef.current = workoutLogs;
  }, [workoutLogs]);

  useEffect(() => {
    boxingLogsRef.current = boxingLogs;
  }, [boxingLogs]);

  useEffect(() => {
    nutritionLogsRef.current = nutritionLogs;
  }, [nutritionLogs]);

  useEffect(() => {
    routineLogsRef.current = routineLogs;
  }, [routineLogs]);

  useEffect(() => {
    if (!autoSaveNotice) return;
    const t = setTimeout(() => setAutoSaveNotice(null), 9000);
    return () => clearTimeout(t);
  }, [autoSaveNotice]);

  const navigateToTab = React.useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, []);

  // Persist active tab to localStorage
  useEffect(() => {
    if (!mounted || typeof window === 'undefined') return;
    try {
      localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
    } catch {
      // Ignore storage errors
    }
  }, [mounted, activeTab]);

  // Load from Storage + apply automatic 5:00 AM new-day temporary notes rollover
  useEffect(() => {
    let didFinishBoot = false;
    let isCancelled = false;
    let persistStorageTimer: ReturnType<typeof setTimeout> | undefined;

    const slowTimer = setTimeout(() => {
      if (!didFinishBoot && !isCancelled) setLoadingSlow(true);
    }, 2200);

    // Hard watchdog: never leave the user stuck on the loading screen forever.
    // Note: dataReady remains false until real storage reads finish, preventing
    // rollover or cloud sync from ever overwriting saved data with defaults.
    const watchdogTimer = setTimeout(() => {
      if (!didFinishBoot && !isCancelled) {
        didFinishBoot = true;
        setMounted(true);
      }
    }, 3500);

    bootEscapeRef.current = () => {
      if (!didFinishBoot) {
        didFinishBoot = true;
        clearTimeout(slowTimer);
        clearTimeout(watchdogTimer);
        setMounted(true);
      }
    };

    async function initData() {
      try {
        const todayKey = getTodayDateKey();
        const savedTab =
          typeof window !== 'undefined'
            ? (() => {
                try {
                  return resolveInitialTab(
                    localStorage.getItem(ACTIVE_TAB_STORAGE_KEY),
                    VALID_TABS,
                    'workouts'
                  );
                } catch {
                  return 'workouts' as ActiveTab;
                }
              })()
            : 'workouts';

        const [
          savedSettings,
          savedWorkouts,
          savedMealsResult,
          savedWalks,
          savedLogs,
          savedBoxingWorkouts,
          savedBoxingLogs,
          savedNutritionLogs,
          savedRoutineLogs,
          savedRoutines,
          initialGripReps,
        ] = await Promise.all([
          localDb.loadSettings(),
          localDb.loadWorkoutSystems(),
          localDb.loadMealSystemsWithMigrationInfo(),
          localDb.loadWalkingSessions(),
          localDb.loadWorkoutLogs(),
          localDb.loadBoxingWorkouts(),
          localDb.loadBoxingLogs(),
          localDb.loadNutritionLogs(),
          localDb.loadRoutineLogs(),
          localDb.loadDailyRoutines(),
          localDb.loadHandGripReps(todayKey),
        ]);
        if (isCancelled) return;

        const savedMeals = savedMealsResult.systems;
        const lastDateKey =
          typeof window !== 'undefined'
            ? localStorage.getItem(NOTES_LAST_FITNESS_DATE_KEY)
            : todayKey;
        const lastMealResetKey =
          typeof window !== 'undefined'
            ? localStorage.getItem(NUTRITION_LAST_RESET_DATE_KEY) || lastDateKey
            : todayKey;

        let finalWorkoutLogs = dedupeLogsById(savedLogs);
        let finalBoxingLogs = dedupeLogsById(savedBoxingLogs);
        let finalNutritionLogs = dedupeLogsByDate(savedNutritionLogs);
        const finalRoutineLogs = dedupeLogsByDate(savedRoutineLogs);
        const autoSavedParts: string[] = [];
        const pendingLocalSaves: Array<Promise<void>> = [];

        // 1. NUTRITION ROLLOVER: Auto-save yesterday's report BEFORE clearing checks
        const shouldResetMeals = shouldAutoResetMealsForNewDay(lastMealResetKey, todayKey);
        if (shouldResetMeals && lastMealResetKey) {
          const autoNutrLog = buildAutoSavedNutritionLog({
            mealSystems: savedMeals,
            dateKey: lastMealResetKey,
            existingLogs: finalNutritionLogs,
            metrics: readLocalDailyMetrics(lastMealResetKey),
          });
          if (autoNutrLog) {
            finalNutritionLogs = upsertLogByDate(finalNutritionLogs, autoNutrLog);
            pendingLocalSaves.push(localDb.saveNutritionLogs(finalNutritionLogs));
            void firebaseSync.syncNutritionLogImmediate(autoNutrLog);
            autoSavedParts.push('Nutrition');
          }
        }

        const mealRollover = shouldResetMeals
          ? resetAllMealSystemsChecks(savedMeals)
          : { systems: savedMeals, changed: false };
        const finalMeals = mealRollover.systems;

        if (mealRollover.changed) {
          pendingLocalSaves.push(localDb.saveMealSystems(finalMeals));
          void firebaseSync.syncMealSystemsImmediate(finalMeals);
        } else if (savedMealsResult.migrated) {
          firebaseSync.queueMealSystemsSync(finalMeals);
        }

        const rolled = rolloverTemporaryNotesForNewDay({
          workoutSystems: savedWorkouts,
          boxingWorkouts: savedBoxingWorkouts,
          dailyRoutines: savedRoutines,
          lastDateKey,
          todayDateKey: todayKey,
        });

        let finalWorkouts = savedWorkouts;
        let finalBoxing = savedBoxingWorkouts;

        // 2. GYM & BOXING ROLLOVER: Read drafts & auto-save unfinished sessions BEFORE clearing notes/drafts
        const workoutDrafts = rolled.shouldClearDrafts ? readLocalWorkoutDrafts() : {};
        const boxingDrafts = rolled.shouldClearDrafts ? readLocalBoxingDrafts() : {};

        if (rolled.shouldClearDrafts && lastDateKey) {
          const workoutRoll = buildAutoSavedWorkoutLogsAndReset({
            workoutSystems: savedWorkouts,
            dateKey: lastDateKey,
            existingLogs: finalWorkoutLogs,
            draftsByDayId: workoutDrafts,
          });
          if (workoutRoll.autoLogs.length > 0) {
            for (const log of workoutRoll.autoLogs) {
              finalWorkoutLogs = upsertLogById(finalWorkoutLogs, log);
              void firebaseSync.syncWorkoutLogImmediate(log);
            }
            pendingLocalSaves.push(localDb.saveWorkoutLogs(finalWorkoutLogs));
            autoSavedParts.push('Gym');
          }
          if (workoutRoll.changed) {
            finalWorkouts = workoutRoll.workoutSystems;
          }

          const boxingRoll = buildAutoSavedBoxingLogsAndReset({
            boxingWorkouts: savedBoxingWorkouts,
            dateKey: lastDateKey,
            existingLogs: finalBoxingLogs,
            draftsByWorkoutId: boxingDrafts,
            weightUnit: savedSettings.weightUnit || 'kg',
          });
          if (boxingRoll.autoLogs.length > 0) {
            for (const log of boxingRoll.autoLogs) {
              finalBoxingLogs = upsertLogById(finalBoxingLogs, log);
              void firebaseSync.syncBoxingLogImmediate(log);
            }
            pendingLocalSaves.push(localDb.saveBoxingLogs(finalBoxingLogs));
            autoSavedParts.push('Boxing');
          }
          if (boxingRoll.changed) {
            finalBoxing = boxingRoll.boxingWorkouts;
          }
        }

        // Apply temporary notes rollover on top of any auto-saved reset state
        const notesAfterSave = rolled.shouldClearDrafts
          ? rolloverTemporaryNotesForNewDay({
              workoutSystems: finalWorkouts,
              boxingWorkouts: finalBoxing,
              dailyRoutines: rolled.dailyRoutines,
              lastDateKey,
              todayDateKey: todayKey,
            })
          : rolled;

        if (notesAfterSave.workoutsChanged || finalWorkouts !== savedWorkouts) {
          finalWorkouts = notesAfterSave.workoutSystems;
          pendingLocalSaves.push(localDb.saveWorkoutSystems(finalWorkouts));
          firebaseSync.queueWorkoutSystemsSync(finalWorkouts);
        }
        if (notesAfterSave.boxingChanged || finalBoxing !== savedBoxingWorkouts) {
          finalBoxing = notesAfterSave.boxingWorkouts;
          pendingLocalSaves.push(localDb.saveBoxingWorkouts(finalBoxing));
          firebaseSync.queueBoxingWorkoutsSync(finalBoxing);
        }
        if (rolled.routinesChanged) {
          pendingLocalSaves.push(localDb.saveDailyRoutines(rolled.dailyRoutines));
          firebaseSync.queueDailyRoutinesSync(rolled.dailyRoutines);
        }

        if (pendingLocalSaves.length > 0) {
          await Promise.all(pendingLocalSaves);
        }

        if (typeof window !== 'undefined') {
          try {
            if (rolled.shouldClearDrafts) {
              clearStaleTrainingDraftKeys();
            }
            localStorage.setItem(NOTES_LAST_FITNESS_DATE_KEY, rolled.nextLastDateKey);
            localStorage.setItem(NUTRITION_LAST_RESET_DATE_KEY, todayKey);
          } catch {
            // Ignore localStorage access errors
          }
        }

        settingsRef.current = savedSettings;
        workoutSystemsRef.current = finalWorkouts;
        mealSystemsRef.current = finalMeals;
        boxingWorkoutsRef.current = finalBoxing;
        workoutLogsRef.current = finalWorkoutLogs;
        boxingLogsRef.current = finalBoxingLogs;
        nutritionLogsRef.current = finalNutritionLogs;
        routineLogsRef.current = finalRoutineLogs;

        if (!didFinishBoot) {
          setActiveTab(savedTab);
          setVisitedTabs(new Set<ActiveTab>([savedTab]));
        }
        setSettings(savedSettings);
        setWorkoutSystems(finalWorkouts);
        setMealSystems(finalMeals);
        setWalkingSessions(savedWalks);
        setWorkoutLogs(finalWorkoutLogs);
        setBoxingWorkouts(finalBoxing);
        setBoxingLogs(finalBoxingLogs);
        setNutritionLogs(finalNutritionLogs);
        setRoutineLogs(finalRoutineLogs);
        setLiveRoutines(rolled.dailyRoutines);
        setLiveHandGripReps(initialGripReps);
        setDataReady(true);

        if (autoSavedParts.length > 0) {
          const label =
            autoSavedParts.length === 1
              ? autoSavedParts[0]
              : `${autoSavedParts.slice(0, -1).join(', ')} & ${autoSavedParts[autoSavedParts.length - 1]}`;
          setAutoSaveNotice(`Saved yesterday's ${label} report automatically before the 5:00 AM reset.`);
        }

        // Defer browser persistent storage request until after first paint so boot stays snappy
        persistStorageTimer = setTimeout(() => {
          void localDb.requestPersistentStorage();
        }, 2500);
      } catch (e) {
        console.error('Error loading data', e);
        setDataReady(true);
      }
    }
    initData().finally(() => {
      if (!didFinishBoot && !isCancelled) {
        didFinishBoot = true;
        setMounted(true);
      }
      clearTimeout(slowTimer);
      clearTimeout(watchdogTimer);
    });

    return () => {
      isCancelled = true;
      bootEscapeRef.current = null;
      clearTimeout(slowTimer);
      clearTimeout(watchdogTimer);
      if (persistStorageTimer) clearTimeout(persistStorageTimer);
    };
  }, []);

  // Live 5:00 AM rollover watcher if app stays open across fitness days
  useEffect(() => {
    if (!dataReady || typeof window === 'undefined') return;

    const checkRollover = async () => {
      try {
        const todayKey = getTodayDateKey();
        const lastKey = localStorage.getItem(NOTES_LAST_FITNESS_DATE_KEY);
        if (!lastKey) {
          localStorage.setItem(NOTES_LAST_FITNESS_DATE_KEY, todayKey);
          return;
        }
        if (lastKey === todayKey) return;

        const curRoutines = await localDb.loadDailyRoutines();
        const autoSavedParts: string[] = [];

        // 1. Auto-save yesterday's Nutrition report BEFORE resetting meals
        const autoNutrLog = buildAutoSavedNutritionLog({
          mealSystems: mealSystemsRef.current,
          dateKey: lastKey,
          existingLogs: nutritionLogsRef.current,
          metrics: readLocalDailyMetrics(lastKey),
        });
        if (autoNutrLog) {
          const nextNutritionLogs = upsertLogByDate(nutritionLogsRef.current, autoNutrLog);
          nutritionLogsRef.current = nextNutritionLogs;
          setNutritionLogs(nextNutritionLogs);
          await localDb.saveNutritionLogs(nextNutritionLogs);
          void firebaseSync.syncNutritionLogImmediate(autoNutrLog);
          autoSavedParts.push('Nutrition');
        }

        const mealReset = resetAllMealSystemsChecks(mealSystemsRef.current);
        if (mealReset.changed) {
          mealSystemsRef.current = mealReset.systems;
          setMealSystems(mealReset.systems);
          await localDb.saveMealSystems(mealReset.systems);
          void firebaseSync.syncMealSystemsImmediate(mealReset.systems);
        }

        // 2. Auto-save unfinished Gym & Boxing sessions BEFORE clearing notes/drafts
        const workoutDrafts = readLocalWorkoutDrafts();
        const boxingDrafts = readLocalBoxingDrafts();

        const workoutRoll = buildAutoSavedWorkoutLogsAndReset({
          workoutSystems: workoutSystemsRef.current,
          dateKey: lastKey,
          existingLogs: workoutLogsRef.current,
          draftsByDayId: workoutDrafts,
        });
        if (workoutRoll.autoLogs.length > 0) {
          let nextWorkoutLogs = workoutLogsRef.current;
          for (const log of workoutRoll.autoLogs) {
            nextWorkoutLogs = upsertLogById(nextWorkoutLogs, log);
            void firebaseSync.syncWorkoutLogImmediate(log);
          }
          workoutLogsRef.current = nextWorkoutLogs;
          setWorkoutLogs(nextWorkoutLogs);
          await localDb.saveWorkoutLogs(nextWorkoutLogs);
          autoSavedParts.push('Gym');
        }

        const boxingRoll = buildAutoSavedBoxingLogsAndReset({
          boxingWorkouts: boxingWorkoutsRef.current,
          dateKey: lastKey,
          existingLogs: boxingLogsRef.current,
          draftsByWorkoutId: boxingDrafts,
          weightUnit: settingsRef.current.weightUnit || 'kg',
        });
        if (boxingRoll.autoLogs.length > 0) {
          let nextBoxingLogs = boxingLogsRef.current;
          for (const log of boxingRoll.autoLogs) {
            nextBoxingLogs = upsertLogById(nextBoxingLogs, log);
            void firebaseSync.syncBoxingLogImmediate(log);
          }
          boxingLogsRef.current = nextBoxingLogs;
          setBoxingLogs(nextBoxingLogs);
          await localDb.saveBoxingLogs(nextBoxingLogs);
          autoSavedParts.push('Boxing');
        }

        const rolled = rolloverTemporaryNotesForNewDay({
          workoutSystems: workoutRoll.workoutSystems,
          boxingWorkouts: boxingRoll.boxingWorkouts,
          dailyRoutines: curRoutines,
          lastDateKey: lastKey,
          todayDateKey: todayKey,
        });

        if (rolled.workoutsChanged || workoutRoll.changed) {
          workoutSystemsRef.current = rolled.workoutSystems;
          setWorkoutSystems(rolled.workoutSystems);
          await localDb.saveWorkoutSystems(rolled.workoutSystems);
          firebaseSync.queueWorkoutSystemsSync(rolled.workoutSystems);
        }
        if (rolled.boxingChanged || boxingRoll.changed) {
          boxingWorkoutsRef.current = rolled.boxingWorkouts;
          setBoxingWorkouts(rolled.boxingWorkouts);
          await localDb.saveBoxingWorkouts(rolled.boxingWorkouts);
          firebaseSync.queueBoxingWorkoutsSync(rolled.boxingWorkouts);
        }
        if (rolled.routinesChanged) {
          await localDb.saveDailyRoutines(rolled.dailyRoutines);
          firebaseSync.queueDailyRoutinesSync(rolled.dailyRoutines);
          setSyncRevision((prev) => prev + 1);
        }
        if (rolled.shouldClearDrafts) {
          clearStaleTrainingDraftKeys();
        }
        localStorage.setItem(NOTES_LAST_FITNESS_DATE_KEY, todayKey);
        localStorage.setItem(NUTRITION_LAST_RESET_DATE_KEY, todayKey);

        if (autoSavedParts.length > 0) {
          const label =
            autoSavedParts.length === 1
              ? autoSavedParts[0]
              : `${autoSavedParts.slice(0, -1).join(', ')} & ${autoSavedParts[autoSavedParts.length - 1]}`;
          setAutoSaveNotice(`Saved yesterday's ${label} report automatically before the 5:00 AM reset.`);
        }
      } catch (e) {
        console.warn('Note rollover check skipped:', e);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkRollover();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    const interval = setInterval(() => void checkRollover(), 60000);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(interval);
    };
  }, [dataReady]);

  // Subscribe to cloud sync engine status
  useEffect(() => {
    return firebaseSync.subscribe((next) => {
      setSyncState(next);
    });
  }, []);

  const applyRestoredSnapshotToState = (snapshot: Partial<AppDataSnapshot>) => {
    if (snapshot.settings) {
      settingsRef.current = snapshot.settings;
      setSettings(snapshot.settings);
    }
    if (snapshot.workoutSystems) {
      workoutSystemsRef.current = snapshot.workoutSystems;
      setWorkoutSystems(snapshot.workoutSystems);
    }
    if (snapshot.mealSystems) {
      mealSystemsRef.current = snapshot.mealSystems;
      setMealSystems(snapshot.mealSystems);
    }
    if (snapshot.walkingSessions) setWalkingSessions(snapshot.walkingSessions);
    if (snapshot.workoutLogs) {
      workoutLogsRef.current = snapshot.workoutLogs;
      setWorkoutLogs(snapshot.workoutLogs);
    }
    if (snapshot.boxingWorkouts) {
      boxingWorkoutsRef.current = snapshot.boxingWorkouts;
      setBoxingWorkouts(snapshot.boxingWorkouts);
    }
    if (snapshot.boxingLogs) {
      boxingLogsRef.current = snapshot.boxingLogs;
      setBoxingLogs(snapshot.boxingLogs);
    }
    if (snapshot.nutritionLogs) {
      nutritionLogsRef.current = snapshot.nutritionLogs;
      setNutritionLogs(snapshot.nutritionLogs);
    }
    if (snapshot.routineLogs) {
      routineLogsRef.current = snapshot.routineLogs;
      setRoutineLogs(snapshot.routineLogs);
    }
    setSyncRevision((prev) => prev + 1);
  };

  // Reconcile cloud and local IndexedDB mirror quietly after local hydration completes
  useEffect(() => {
    if (!dataReady || !authReady) return;

    if (!user) {
      reconciledUidRef.current = null;
      void firebaseSync.setActiveUser(null);
      return;
    }

    if (reconciledUidRef.current === user.uid) return;
    reconciledUidRef.current = user.uid;

    let cancelled = false;
    const deferTimer = setTimeout(() => {
      if (cancelled) return;
      firebaseSync
        .reconcileOnSignIn(user)
        .then(({ restoredSnapshot }) => {
          if (!cancelled && restoredSnapshot) {
            applyRestoredSnapshotToState(restoredSnapshot);
          }
        })
        .catch((err) => {
          console.warn('Cloud reconciliation note:', err);
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(deferTimer);
    };
  }, [dataReady, authReady, user]);

  const handleUpdateSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    localDb.saveSettings(newSettings);
    firebaseSync.queueSettingsSync(newSettings);
  };

  const handleUpdateWorkoutSystems = (newSystems: WorkoutSystem[]) => {
    setWorkoutSystems(newSystems);
    localDb.saveWorkoutSystems(newSystems);
    firebaseSync.queueWorkoutSystemsSync(newSystems);
  };

  const handleUpdateMealSystems = (
    newMeals: MealSystem[],
    options?: { immediate?: boolean }
  ) => {
    setMealSystems(newMeals);
    localDb.saveMealSystems(newMeals);
    if (options?.immediate) {
      void firebaseSync.syncMealSystemsImmediate(newMeals);
    } else {
      firebaseSync.queueMealSystemsSync(newMeals);
    }
  };

  const handleUpdateWalkingSessions = (newWalks: WalkingSession[]) => {
    const prevIds = new Set(walkingSessions.map((w) => w.id));
    const nextIds = new Set(newWalks.map((w) => w.id));

    setWalkingSessions(newWalks);
    localDb.saveWalkingSessions(newWalks);

    for (const walk of newWalks) {
      if (!prevIds.has(walk.id)) {
        void firebaseSync.syncWalkingSessionImmediate(walk);
      }
    }
    for (const prev of walkingSessions) {
      if (!nextIds.has(prev.id)) {
        void firebaseSync.deleteWalkingSessionImmediate(prev.id);
      }
    }
  };

  const handleSaveSessionLog = (log: CompletedSessionLog) => {
    const updated = upsertLogById(workoutLogsRef.current, log);
    workoutLogsRef.current = updated;
    setWorkoutLogs(updated);
    localDb.saveWorkoutLogs(updated);
    void firebaseSync.syncWorkoutLogImmediate(log);
  };

  const handleDeleteLog = (logId: string) => {
    const updated = workoutLogsRef.current.filter((l) => l.id !== logId);
    workoutLogsRef.current = updated;
    setWorkoutLogs(updated);
    localDb.saveWorkoutLogs(updated);
    void firebaseSync.deleteWorkoutLogImmediate(logId);
  };

  const handleUpdateBoxingWorkouts = (newBoxing: BoxingWorkout[]) => {
    boxingWorkoutsRef.current = newBoxing;
    setBoxingWorkouts(newBoxing);
    localDb.saveBoxingWorkouts(newBoxing);
    firebaseSync.queueBoxingWorkoutsSync(newBoxing);
  };

  const handleSaveBoxingLog = (log: CompletedBoxingLog) => {
    const updated = upsertLogById(boxingLogsRef.current, log);
    boxingLogsRef.current = updated;
    setBoxingLogs(updated);
    localDb.saveBoxingLogs(updated);
    void firebaseSync.syncBoxingLogImmediate(log);
  };

  const handleDeleteBoxingLog = (logId: string) => {
    const updated = boxingLogsRef.current.filter((l) => l.id !== logId);
    boxingLogsRef.current = updated;
    setBoxingLogs(updated);
    localDb.saveBoxingLogs(updated);
    void firebaseSync.deleteBoxingLogImmediate(logId);
  };

  const handleSaveNutritionLog = (log: CompletedNutritionLog) => {
    // Replace if same date already exists so finishing today updates today's entry cleanly with zero duplicates
    const updated = upsertLogByDate(nutritionLogsRef.current, log);
    nutritionLogsRef.current = updated;
    setNutritionLogs(updated);
    localDb.saveNutritionLogs(updated);
    void firebaseSync.syncNutritionLogImmediate(log);
  };

  const handleDeleteNutritionLog = (logId: string) => {
    const target = nutritionLogsRef.current.find((n) => n.id === logId);
    const updated = nutritionLogsRef.current.filter((n) => n.id !== logId);
    nutritionLogsRef.current = updated;
    setNutritionLogs(updated);
    localDb.saveNutritionLogs(updated);
    void firebaseSync.deleteNutritionLogImmediate(target?.date || logId);
  };

  const handleSaveRoutineLog = (log: CompletedRoutineLog) => {
    const updated = upsertLogByDate(routineLogsRef.current, log);
    routineLogsRef.current = updated;
    setRoutineLogs(updated);
    localDb.saveRoutineLogs(updated);
    void firebaseSync.syncRoutineLogImmediate(log);
  };

  const handleDeleteRoutineLog = (logId: string) => {
    const target = routineLogsRef.current.find((r) => r.id === logId);
    const updated = routineLogsRef.current.filter((r) => r.id !== logId);
    routineLogsRef.current = updated;
    setRoutineLogs(updated);
    localDb.saveRoutineLogs(updated);
    void firebaseSync.deleteRoutineLogImmediate(target?.date || logId);
  };

  const handleRestoreFullData = async () => {
    const [
      savedSettings,
      savedWorkouts,
      savedMeals,
      savedWalks,
      savedLogs,
      savedBoxingWorkouts,
      savedBoxingLogs,
      savedNutritionLogs,
      savedRoutineLogs,
    ] = await Promise.all([
      localDb.loadSettings(),
      localDb.loadWorkoutSystems(),
      localDb.loadMealSystems(),
      localDb.loadWalkingSessions(),
      localDb.loadWorkoutLogs(),
      localDb.loadBoxingWorkouts(),
      localDb.loadBoxingLogs(),
      localDb.loadNutritionLogs(),
      localDb.loadRoutineLogs(),
    ]);

    setSettings(savedSettings);
    setWorkoutSystems(savedWorkouts);
    setMealSystems(savedMeals);
    setWalkingSessions(savedWalks);
    setWorkoutLogs(savedLogs);
    setBoxingWorkouts(savedBoxingWorkouts);
    setBoxingLogs(savedBoxingLogs);
    setNutritionLogs(savedNutritionLogs);
    setRoutineLogs(savedRoutineLogs);
    setSyncRevision((prev) => prev + 1);

    if (user) {
      const snapshot = await firebaseSync.collectCurrentLocalSnapshot();
      await firebaseSync.syncRestoredBackupImmediate(snapshot);
    }
  };

  const handleSyncNow = async (): Promise<boolean> => {
    if (!user) {
      openAuthModal();
      return false;
    }
    return firebaseSync.flushPendingQueue(user.uid);
  };

  const handleRestoreFromCloud = async (): Promise<boolean> => {
    if (!user) {
      openAuthModal();
      return false;
    }
    const restored = await firebaseSync.restoreFromCloud(user);
    if (restored) {
      applyRestoredSnapshotToState(restored);
      return true;
    }
    return false;
  };

  const handleTriggerRestTimer = (seconds: number) => {
    if (settings.restTimerEnabled === false) return;
    setRestTrigger({
      id: `${Date.now()}`,
      seconds: seconds || settings.defaultRestSeconds || 90,
    });
  };

  const handleOpenTimer = () => {
    if (settings.restTimerEnabled === false) return;
    if (activeTab === 'boxing') {
      setBoxingTimerForceOpenTrigger(Date.now());
    } else {
      setTimerForceOpenTrigger(Date.now());
    }
  };

  const isTimerEnabled = settings.restTimerEnabled !== false;
  const activeTheme =
    APP_THEMES.find((t) => t.id === (settings.themeId || 'gold')) || APP_THEMES[0];

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.setProperty('--theme-accent', activeTheme.accent);
    root.style.setProperty('--theme-accent-light', activeTheme.accentLight);
    root.style.setProperty('--theme-accent-hover', activeTheme.accentHover);
    root.style.setProperty('--theme-accent-dark', activeTheme.accentDark);
    root.style.setProperty('--theme-bg-base', activeTheme.bgBase);
    root.style.setProperty('--theme-bg-card', activeTheme.bgCard);
    root.style.setProperty('--theme-bg-surface', activeTheme.bgSurface);
    root.style.setProperty('--theme-bg-elevated', activeTheme.bgElevated);
  }, [activeTheme]);

  const momentum = useMemo(
    () =>
      computeActiveMomentumStreak({
        workoutLogs,
        boxingLogs,
        nutritionLogs,
        routineLogs,
        walkingSessions,
      }),
    [workoutLogs, boxingLogs, nutritionLogs, routineLogs, walkingSessions]
  );

  const exerciseAnalytics = useMemo(
    () =>
      computeExerciseStreakAnalytics({
        workoutLogs,
        boxingLogs,
      }),
    [workoutLogs, boxingLogs]
  );

  if (!mounted) {
    return (
      <div className="min-h-screen bg-[#0b0b0e] flex items-center justify-center px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#d4b26f] border-t-transparent" />
          <span className="font-mono text-xs uppercase tracking-widest text-[#d4b26f]/85">
            Loading Osama App...
          </span>
          {loadingSlow && (
            <button
              type="button"
              onClick={() => {
                if (bootEscapeRef.current) {
                  bootEscapeRef.current();
                } else {
                  setMounted(true);
                }
              }}
              className="mt-2 rounded-xl border border-[#d4b26f]/40 bg-[#d4b26f]/12 px-4 py-2 text-xs font-bold text-[#eed891] hover:bg-[#d4b26f]/20 active:scale-95 transition cursor-pointer"
            >
              Open Now
            </button>
          )}
        </div>
      </div>
    );
  }

  const currentSys = workoutSystems.find((s) => s.isCurrent) || workoutSystems[0];
  const activeDay = currentSys?.days[0];
  const pendingSets = activeDay
    ? activeDay.exercises
        .filter((ex) => !ex.disabled)
        .reduce((acc, ex) => acc + ex.sets.filter((s) => !s.completed).length, 0)
    : 0;

  return (
    <div className="min-h-screen bg-[#0b0b0e] text-[#ededf0] flex flex-col font-sans selection:bg-[#d4b26f]/30 selection:text-[#fae5b5]">
      {/* PWA Service Worker */}
      <PWARegister />

      {/* Top Navbar */}
      <Navbar
        onOpenAIExport={() => setIsAIModalOpen(true)}
        onOpenTimer={isTimerEnabled ? handleOpenTimer : undefined}
        streakDays={momentum.streakDays}
        activeDaysLast7={momentum.activeDaysLast7}
        exerciseResetTriggered={exerciseAnalytics.wasResetByInactivity}
        exerciseStreakWeeks={exerciseAnalytics.currentStreakWeeks}
        exerciseStreakSessions={exerciseAnalytics.currentStreakSessions}
        onOpenStreaks={() => {
          setAnalyticsSubTab('streaks');
          navigateToTab('history');
          if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        currentThemeId={settings.themeId || 'gold'}
        onSelectTheme={(themeId) =>
          handleUpdateSettings({ ...settings, themeId })
        }
        syncState={syncState}
        isSignedIn={Boolean(user)}
        authReady={authReady}
        userEmail={user?.email ?? null}
        onOpenCloudSync={() => {
          if (!user) {
            openAuthModal();
          } else {
            navigateToTab('settings');
            if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      {/* Persistent Firebase Account & Email Status Bar (hidden only during active full-screen workout/boxing) */}
      {authReady &&
        !(
          (isWorkoutActive && activeTab === 'workouts') ||
          (isBoxingActive && activeTab === 'boxing')
        ) && (
          <div className="mx-auto w-full max-w-[430px] px-3.5 pt-2.5">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  navigateToTab('settings');
                  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition active:scale-[0.99] cursor-pointer ${
                  !isOnline || (syncState.status === 'offline' && syncState.pendingCount > 0)
                    ? 'border-amber-500/35 bg-amber-500/10'
                    : 'border-emerald-500/25 bg-[#121217] hover:border-emerald-400/45'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        !isOnline || syncState.status === 'offline'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      }`}
                    />
                  </span>
                  <div className="min-w-0 flex-1 truncate text-[11px]">
                    <span className="font-bold text-zinc-400">Firebase: </span>
                    <span className="font-bold text-white">
                      {user.email || user.displayName || 'Signed In'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {syncState.status === 'syncing' ? (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-[#eed891]">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      Syncing
                    </span>
                  ) : !isOnline || syncState.status === 'offline' ? (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-amber-300">
                      <CloudOff className="w-3 h-3" />
                      {syncState.pendingCount > 0 ? `${syncState.pendingCount} Queued` : 'Offline'}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
                      <Cloud className="w-3 h-3" />
                      Synced
                    </span>
                  )}
                  <ChevronRight className="w-3 h-3 text-zinc-500" />
                </div>
              </button>
            ) : !signedOutBannerHidden ? (
              <div className="w-full flex items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-amber-500/12 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold text-amber-200 leading-tight">
                      Not signed in to Firebase
                    </div>
                    <div className="text-[10px] text-amber-200/80 truncate leading-tight mt-0.5">
                      Saved on this device only — sign in to protect exercises
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClickPop();
                      openAuthModal();
                    }}
                    className="flex items-center gap-1 rounded-lg bg-[#d4b26f] px-2.5 py-1.5 text-[10px] font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer"
                  >
                    <LogIn className="w-3 h-3 stroke-[2.5]" />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignedOutBannerHidden(true)}
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-amber-200/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
                    title="Hide reminder for this session"
                    aria-label="Hide reminder for this session"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}

      {!dataReady && (
        <div className="mx-auto w-full max-w-[430px] px-3.5 pt-2">
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-[11px] font-bold text-amber-200">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
            <span>Finishing local data restore — cloud sync will resume in a moment.</span>
          </div>
        </div>
      )}

      {autoSaveNotice && (
        <div className="mx-auto w-full max-w-[430px] px-3.5 pt-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-[11px] font-bold text-emerald-200">
            <div className="flex items-center gap-2 min-w-0">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="leading-snug">{autoSaveNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setAutoSaveNotice(null)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-emerald-200/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
              aria-label="Dismiss auto-save notice"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Main View Area - Lazy-first persistent tabs (mounts only active tab on boot, keeps visited tabs alive so timers & drafts are preserved) */}
      <main className="mx-auto w-full max-w-[430px] flex-1 px-3.5 pt-3.5">
        {visitedTabs.has('workouts') && (
          <div className={activeTab === 'workouts' ? 'block' : 'hidden'}>
            <WorkoutSystemView
              systems={workoutSystems}
              settings={settings}
              workoutLogs={workoutLogs}
              onUpdateSystems={handleUpdateWorkoutSystems}
              onSaveSessionLog={handleSaveSessionLog}
              onTriggerRestTimer={handleTriggerRestTimer}
              onOpenTimer={isTimerEnabled ? handleOpenTimer : undefined}
              onOpenAIExport={() => setIsAIModalOpen(true)}
              onActiveSessionChange={setIsWorkoutActive}
            />
          </div>
        )}

        {visitedTabs.has('boxing') && (
          <div className={activeTab === 'boxing' ? 'block' : 'hidden'}>
            <BoxingSystemView
              workouts={boxingWorkouts}
              boxingLogs={boxingLogs}
              settings={settings}
              onUpdateWorkouts={handleUpdateBoxingWorkouts}
              onSaveBoxingLog={handleSaveBoxingLog}
              onDeleteBoxingLog={handleDeleteBoxingLog}
              onUpdateSettings={handleUpdateSettings}
              onActiveSessionChange={setIsBoxingActive}
              timerForceOpenTrigger={boxingTimerForceOpenTrigger}
            />
          </div>
        )}

        {visitedTabs.has('routines') && (
          <div className={activeTab === 'routines' ? 'block' : 'hidden'}>
            <DailyRoutinesView
              onTriggerRestTimer={handleTriggerRestTimer}
              userName={settings.userName}
              weightUnit={settings.weightUnit}
              routineLogs={routineLogs}
              onSaveRoutineLog={handleSaveRoutineLog}
              onDeleteRoutineLog={handleDeleteRoutineLog}
              onLiveStateChange={(nextRoutines, nextGrip) => {
                setLiveRoutines(nextRoutines);
                setLiveHandGripReps(nextGrip);
              }}
              syncRevision={syncRevision}
            />
          </div>
        )}

        {visitedTabs.has('meals') && (
          <div className={activeTab === 'meals' ? 'block' : 'hidden'}>
            <MealSystemView
              mealSystems={mealSystems}
              walkingSessions={walkingSessions}
              nutritionLogs={nutritionLogs}
              settings={settings}
              onUpdateMealSystems={handleUpdateMealSystems}
              onUpdateWalkingSessions={handleUpdateWalkingSessions}
              onSaveNutritionLog={handleSaveNutritionLog}
              onDeleteNutritionLog={handleDeleteNutritionLog}
              onDailyMetricsChange={() => setDailyMetricsRevision((prev) => prev + 1)}
              syncRevision={syncRevision}
            />
          </div>
        )}

        {visitedTabs.has('history') && (
          <div className={activeTab === 'history' ? 'block' : 'hidden'}>
            <HistoryView
              workoutLogs={workoutLogs}
              boxingLogs={boxingLogs}
              nutritionLogs={nutritionLogs}
              routineLogs={routineLogs}
              routines={liveRoutines}
              handGripReps={liveHandGripReps}
              dailyMetricsRevision={dailyMetricsRevision}
              mealSystems={mealSystems}
              workoutSystems={workoutSystems}
              walkingSessions={walkingSessions}
              settings={settings}
              activeSubTab={analyticsSubTab}
              onSubTabChange={setAnalyticsSubTab}
              onDeleteLog={handleDeleteLog}
              onDeleteBoxingLog={handleDeleteBoxingLog}
              onDeleteNutritionLog={handleDeleteNutritionLog}
              onDeleteRoutineLog={handleDeleteRoutineLog}
              onOpenSettingsBackup={() => {
                navigateToTab('settings');
                if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}

        {visitedTabs.has('settings') && (
          <div className={activeTab === 'settings' ? 'block' : 'hidden'}>
            <SettingsView
              settings={settings}
              workoutSystems={workoutSystems}
              mealSystems={mealSystems}
              walkingSessions={walkingSessions}
              workoutLogs={workoutLogs}
              boxingWorkouts={boxingWorkouts}
              boxingLogs={boxingLogs}
              nutritionLogs={nutritionLogs}
              routineLogs={routineLogs}
              onUpdateSettings={handleUpdateSettings}
              onRestoreFullData={handleRestoreFullData}
              syncState={syncState}
              onSyncNow={handleSyncNow}
              onRestoreFromCloud={handleRestoreFromCloud}
            />
          </div>
        )}
      </main>

      {/* Dynamic Rest Timer */}
      {isTimerEnabled && (
        <RestTimer
          initialSeconds={settings.defaultRestSeconds}
          restBetweenSetsSeconds={settings.restBetweenSetsSeconds ?? 90}
          restBetweenExercisesSeconds={settings.restBetweenExercisesSeconds ?? 150}
          soundEnabled={settings.soundEnabled}
          startMinimized={settings.restTimerStartMinimized ?? true}
          onToggleStartMinimized={(val) =>
            handleUpdateSettings({ ...settings, restTimerStartMinimized: val })
          }
          triggerStart={restTrigger}
          forceOpenTrigger={timerForceOpenTrigger}
        />
      )}

      {/* Docked Mobile Navigation (hidden during active workout or active boxing session to give 100% focus and space to workout actions) */}
      {!(
        (isWorkoutActive && activeTab === 'workouts') ||
        (isBoxingActive && activeTab === 'boxing')
      ) && (
        <BottomNav
          activeTab={activeTab}
          onTabChange={(tab) => {
            navigateToTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          pendingSetsCount={pendingSets}
        />
      )}

      {/* AI Quick Modal */}
      {isAIModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#14141a] p-5 shadow-2xl text-white">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#d4b26f]/15 text-[#d4b26f]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold uppercase tracking-wider">AI Training Export</h3>
              </div>
              <button
                onClick={() => setIsAIModalOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-3 text-xs text-zinc-400 leading-relaxed">
              Copy coach-ready reports instantly. Gym and Nutrition are fully decoupled so morning workouts never falsely report evening meals as skipped.
            </p>

            <div className="mt-4 space-y-2">
              {/* Button 1: Dedicated Pure Gym & Boxing Report */}
              <button
                type="button"
                onClick={async () => {
                  const text = generateGymReportText({
                    dateKey: getTodayDateKey(),
                    userName: settings.userName,
                    unit: settings.weightUnit,
                    workoutLogs,
                    boxingLogs,
                    workoutSystems,
                  });
                  const success = await copyTextToClipboard(text);
                  if (success) {
                    setCopiedExportType('gym');
                    soundManager.playClickPop();
                    setTimeout(() => setCopiedExportType(null), 2200);
                  }
                }}
                className="w-full flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-[#d4b26f] to-[#eed891] px-3.5 py-3 text-xs font-black uppercase text-black hover:opacity-95 active:scale-95 transition cursor-pointer shadow-md"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Dumbbell className="w-4 h-4 shrink-0 stroke-[2.5]" />
                  <span className="truncate">
                    {copiedExportType === 'gym' ? 'Gym Report Copied!' : 'Copy Gym & Boxing Report'}
                  </span>
                </div>
                {copiedExportType === 'gym' ? (
                  <Check className="w-4 h-4 stroke-[3] shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 opacity-70" />
                )}
              </button>

              {/* Button 2: Dedicated Pure Nutrition Report */}
              <button
                type="button"
                onClick={async () => {
                  const currentMealSys =
                    mealSystems.find((s) => s.isCurrent) || mealSystems[0] || null;
                  const text = generateNutritionReportText({
                    dateKey: getTodayDateKey(),
                    userName: settings.userName,
                    unit: settings.weightUnit,
                    nutritionLogs,
                    currentMealSystem: currentMealSys,
                    walkingSessions,
                  });
                  const success = await copyTextToClipboard(text);
                  if (success) {
                    setCopiedExportType('nutrition');
                    soundManager.playClickPop();
                    setTimeout(() => setCopiedExportType(null), 2200);
                  }
                }}
                className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#70b8ff]/40 bg-[#70b8ff]/15 px-3.5 py-3 text-xs font-black uppercase text-[#9ed0ff] hover:bg-[#70b8ff]/25 active:scale-95 transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <UtensilsCrossed className="w-4 h-4 shrink-0 stroke-[2.5]" />
                  <span className="truncate">
                    {copiedExportType === 'nutrition' ? 'Nutrition Copied!' : 'Copy Nutrition & Diet Report'}
                  </span>
                </div>
                {copiedExportType === 'nutrition' ? (
                  <Check className="w-4 h-4 stroke-[3] shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 opacity-70" />
                )}
              </button>

              {/* Button 3: Dedicated Daily Routines & Habits Report */}
              <button
                type="button"
                onClick={async () => {
                  const today = getTodayDateKey();
                  const text = generateRoutinesReportText({
                    dateKey: today,
                    userName: settings.userName,
                    routines: liveRoutines,
                    handGripReps: liveHandGripReps,
                    routineLogs,
                  });
                  const success = await copyTextToClipboard(text);
                  if (success) {
                    setCopiedExportType('routines');
                    soundManager.playClickPop();
                    setTimeout(() => setCopiedExportType(null), 2200);
                  }
                }}
                className="w-full flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-3 text-xs font-black uppercase text-amber-300 hover:bg-amber-500/25 active:scale-95 transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 shrink-0 stroke-[2.5] text-[#d4b26f]" />
                  <span className="truncate">
                    {copiedExportType === 'routines' ? 'Routines Copied!' : 'Copy Daily Routines Report'}
                  </span>
                </div>
                {copiedExportType === 'routines' ? (
                  <Check className="w-4 h-4 stroke-[3] shrink-0 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 opacity-70" />
                )}
              </button>

              {/* Button 4: Combined Full Day Report */}
              <button
                type="button"
                onClick={async () => {
                  const today = getTodayDateKey();
                  const currentMealSys =
                    mealSystems.find((s) => s.isCurrent) || mealSystems[0] || null;
                  const text = generateDailyReportText({
                    dateKey: today,
                    userName: settings.userName,
                    unit: settings.weightUnit,
                    workoutLogs,
                    boxingLogs,
                    nutritionLogs,
                    currentMealSystem: currentMealSys,
                    workoutSystems,
                    walkingSessions,
                    routines: liveRoutines,
                    handGripReps: liveHandGripReps,
                    routineLogs,
                  });
                  const success = await copyTextToClipboard(text);
                  if (success) {
                    setCopiedExportType('combined');
                    soundManager.playClickPop();
                    setTimeout(() => setCopiedExportType(null), 2200);
                  }
                }}
                className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1b1b22] px-3.5 py-2.5 text-xs font-bold text-zinc-300 hover:text-white hover:bg-white/[0.06] active:scale-95 transition cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Calendar className="w-4 h-4 shrink-0 text-[#d4b26f]" />
                  <span className="truncate">
                    {copiedExportType === 'combined' ? 'Combined Report Copied!' : 'Copy Full Day Report'}
                  </span>
                </div>
                {copiedExportType === 'combined' ? (
                  <Check className="w-4 h-4 stroke-[3] shrink-0 text-[#eed891]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0 opacity-60" />
                )}
              </button>

              <button
                onClick={() => {
                  const currentMealSys =
                    mealSystems.find((s) => s.isCurrent) || mealSystems[0] || null;
                  downloadLogsAsMarkdown(
                    workoutLogs,
                    settings.userName,
                    settings.weightUnit,
                    boxingLogs,
                    nutritionLogs,
                    currentMealSys,
                    workoutSystems,
                    routineLogs,
                    walkingSessions,
                    liveRoutines,
                    liveHandGripReps
                  );
                  soundManager.playClickPop();
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181820] py-2.5 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#d4b26f]" />
                <span>Download Full Report (.md)</span>
              </button>

              <button
                onClick={() => {
                  downloadLogsAsJSON(
                    workoutLogs,
                    settings.userName,
                    boxingLogs,
                    nutritionLogs,
                    workoutSystems,
                    mealSystems,
                    routineLogs
                  );
                  soundManager.playClickPop();
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#181820] py-2.5 text-xs font-bold text-zinc-200 hover:text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#eed891]" />
                <span>Download JSON Data</span>
              </button>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex justify-between items-center text-xs">
              <button
                onClick={() => {
                  setIsAIModalOpen(false);
                  navigateToTab('history');
                }}
                className="text-[#eed891] hover:underline font-bold"
              >
                View Analytics & History →
              </button>

              <button
                onClick={() => setIsAIModalOpen(false)}
                className="text-zinc-500 hover:text-zinc-300"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

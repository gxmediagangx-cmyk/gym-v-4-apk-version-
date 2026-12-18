'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CompletedSessionLog,
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  DailyRoutineItem,
  MealSystem,
  WalkingSession,
  WorkoutSystem,
  AppSettings,
} from '@/lib/types';
import {
  downloadLogsAsJSON,
  downloadLogsAsMarkdown,
  downloadLogsAsCSV,
  generateDailyReportText,
  generateGymReportText,
  generateNutritionReportText,
  generateRoutinesReportText,
  getTodayDateKey,
  formatReadableDateKey,
  toLocalDateKey,
  copyTextToClipboard,
} from '@/lib/export-ai';

import {
  Sparkles,
  Check,
  Dumbbell,
  Flame,
  UtensilsCrossed,
  Droplets,
  Trash2,
  FileText,
  FileCode,
  Table,
  ChevronDown,
  ChevronUp,
  Calendar,
  BookmarkCheck,
  AlertTriangle,
  TrendingUp,
  HardDriveDownload,
  BarChart3,
} from 'lucide-react';
import { formatSafeDate, formatSafeNumber } from '@/lib/utils';
import { soundManager } from '@/lib/sound';
import { getBoxingSessionKind } from '@/lib/boxing-helpers';
import {
  computeWeeklyActivitySummary,
  getSessionVibeDisplay,
  shouldSuggestBackup,
} from '@/lib/training-helpers';
import { StreaksDashboard } from './StreaksDashboard';

interface HistoryViewProps {
  workoutLogs: CompletedSessionLog[];
  boxingLogs?: CompletedBoxingLog[];
  nutritionLogs?: CompletedNutritionLog[];
  routineLogs?: CompletedRoutineLog[];
  routines?: DailyRoutineItem[];
  handGripReps?: number;
  dailyMetricsRevision?: number;
  mealSystems?: MealSystem[];
  workoutSystems?: WorkoutSystem[];
  walkingSessions?: WalkingSession[];
  settings: AppSettings;
  onDeleteLog: (logId: string) => void;
  onDeleteBoxingLog?: (logId: string) => void;
  onDeleteNutritionLog?: (logId: string) => void;
  onDeleteRoutineLog?: (logId: string) => void;
  onOpenSettingsBackup?: () => void;
  activeSubTab?: 'overview' | 'streaks';
  onSubTabChange?: (tab: 'overview' | 'streaks') => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  workoutLogs,
  boxingLogs = [],
  nutritionLogs = [],
  routineLogs = [],
  routines = [],
  handGripReps = 0,
  dailyMetricsRevision = 0,
  mealSystems = [],
  workoutSystems = [],
  walkingSessions = [],
  settings,
  onDeleteLog,
  onDeleteBoxingLog,
  onDeleteNutritionLog,
  onDeleteRoutineLog,
  onOpenSettingsBackup,
  activeSubTab,
  onSubTabChange,
}) => {
  const todayKey = getTodayDateKey();
  const [internalSubTab, setInternalSubTab] = useState<'overview' | 'streaks'>('overview');
  const currentSubTab = activeSubTab ?? internalSubTab;
  const handleSubTabSelect = (tab: 'overview' | 'streaks') => {
    soundManager.playClickPop();
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };

  // Collect all unique date keys from workouts, boxing, nutrition, routines, walks, and today
  const sortedDateKeys = useMemo(() => {
    const allDateKeysSet = new Set<string>([todayKey]);
    workoutLogs.forEach((l) => allDateKeysSet.add(toLocalDateKey(l.completedAt)));
    boxingLogs.forEach((b) => allDateKeysSet.add(toLocalDateKey(b.completedAt)));
    nutritionLogs.forEach((n) => allDateKeysSet.add(n.date));
    routineLogs.forEach((r) => allDateKeysSet.add(r.date));
    walkingSessions.forEach((w) => allDateKeysSet.add(w.date));
    return Array.from(allDateKeysSet).sort((a, b) => b.localeCompare(a));
  }, [todayKey, workoutLogs, boxingLogs, nutritionLogs, routineLogs, walkingSessions]);

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const prevTodayKeyRef = useRef(todayKey);
  useEffect(() => {
    if (prevTodayKeyRef.current !== todayKey) {
      if (selectedDateKey === prevTodayKeyRef.current) {
        setSelectedDateKey(todayKey);
      }
      prevTodayKeyRef.current = todayKey;
    }
  }, [todayKey, selectedDateKey]);
  const [copiedHistoryType, setCopiedHistoryType] = useState<'gym' | 'nutrition' | 'routines' | 'combined' | null>(null);
  const [showReportPreview, setShowReportPreview] = useState(true);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'gym' | 'boxing' | 'nutrition' | 'routines'>('all');
  const [boxingSessionFilter, setBoxingSessionFilter] = useState<'all' | 'default' | 'speed'>('all');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(workoutLogs[0]?.id || null);
  const [confirmDeleteRoutineLogId, setConfirmDeleteRoutineLogId] = useState<string | null>(null);
  const [lastBackupIso, setLastBackupIso] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('osama_last_backup_at');
      } catch {
        return null;
      }
    }
    return null;
  });

  const unit = settings.weightUnit;
  const userName = settings.userName || 'Osama';
  const currentMealSystem = mealSystems.find((s) => s.isCurrent) || mealSystems[0] || null;

  const weeklySummary = useMemo(
    () =>
      computeWeeklyActivitySummary({
        workoutLogs,
        boxingLogs,
        nutritionLogs,
        routineLogs,
        walkingSessions,
      }),
    [workoutLogs, boxingLogs, nutritionLogs, routineLogs, walkingSessions]
  );

  const totalLogsCount =
    workoutLogs.length + boxingLogs.length + nutritionLogs.length + routineLogs.length;
  const showBackupReminder = shouldSuggestBackup(lastBackupIso, totalLogsCount);

  const dailyReportText = useMemo(() => {
    // Include dailyMetricsRevision so edits to Wake-Up Time / Sleep / Weight refresh preview immediately
    void dailyMetricsRevision;
    return generateDailyReportText({
      dateKey: selectedDateKey,
      userName,
      unit,
      workoutLogs,
      boxingLogs,
      nutritionLogs,
      routineLogs,
      routines,
      handGripReps,
      currentMealSystem,
      workoutSystems,
      walkingSessions,
    });
  }, [
    selectedDateKey,
    userName,
    unit,
    workoutLogs,
    boxingLogs,
    nutritionLogs,
    routineLogs,
    routines,
    handGripReps,
    dailyMetricsRevision,
    currentMealSystem,
    workoutSystems,
    walkingSessions,
  ]);

  const handleCopyGymReport = async () => {
    const text = generateGymReportText({
      dateKey: selectedDateKey,
      userName,
      unit,
      workoutLogs,
      boxingLogs,
      workoutSystems,
    });
    const success = await copyTextToClipboard(text);
    if (success) {
      setCopiedHistoryType('gym');
      soundManager.playClickPop();
      setTimeout(() => setCopiedHistoryType(null), 2200);
    }
  };

  const handleCopyNutritionReport = async () => {
    const text = generateNutritionReportText({
      dateKey: selectedDateKey,
      userName,
      unit,
      nutritionLogs,
      currentMealSystem,
      walkingSessions,
    });
    const success = await copyTextToClipboard(text);
    if (success) {
      setCopiedHistoryType('nutrition');
      soundManager.playClickPop();
      setTimeout(() => setCopiedHistoryType(null), 2200);
    }
  };

  const handleCopyRoutinesReport = async () => {
    const text = generateRoutinesReportText({
      dateKey: selectedDateKey,
      userName,
      routines,
      handGripReps,
      routineLogs,
    });
    const success = await copyTextToClipboard(text);
    if (success) {
      setCopiedHistoryType('routines');
      soundManager.playClickPop();
      setTimeout(() => setCopiedHistoryType(null), 2200);
    }
  };

  const handleCopyDailyReport = async () => {
    const text = generateDailyReportText({
      dateKey: selectedDateKey,
      userName,
      unit,
      workoutLogs,
      boxingLogs,
      nutritionLogs,
      routineLogs,
      routines,
      handGripReps,
      currentMealSystem,
      workoutSystems,
      walkingSessions,
    });
    const success = await copyTextToClipboard(text);
    if (success) {
      setCopiedHistoryType('combined');
      soundManager.playClickPop();
      setTimeout(() => setCopiedHistoryType(null), 2200);
    }
  };


  return (
    <div className="space-y-4 pb-32">
      {/* Analytics Sub-Tab Switcher: Reports & Logs vs Streaks & Graph */}
      <div
        role="tablist"
        aria-label="Analytics view switcher"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/[0.08] bg-[#121217] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={currentSubTab === 'overview'}
          onClick={() => handleSubTabSelect('overview')}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition cursor-pointer touch-manipulation ${
            currentSubTab === 'overview'
              ? 'bg-[#d4b26f] text-black shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>Reports & Logs</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={currentSubTab === 'streaks'}
          onClick={() => handleSubTabSelect('streaks')}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition cursor-pointer touch-manipulation ${
            currentSubTab === 'streaks'
              ? 'bg-[#d4b26f] text-black shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" />
          <span>Streaks & Graph</span>
        </button>
      </div>

      {currentSubTab === 'streaks' ? (
        <StreaksDashboard
          workoutLogs={workoutLogs}
          boxingLogs={boxingLogs}
          nutritionLogs={nutritionLogs}
          routineLogs={routineLogs}
          walkingSessions={walkingSessions}
          weightUnit={unit}
        />
      ) : (
        <>
          {/* 4 Summary Telemetry Cards: Gym Workouts | Boxing Sessions | Nutrition Days | Routines */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-2.5 sm:p-3 text-center">
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Gym Done
          </div>
          <div className="font-mono text-lg sm:text-2xl font-black text-white mt-0.5">
            {workoutLogs.length}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-2.5 sm:p-3 text-center">
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Boxing Done
          </div>
          <div className="font-mono text-lg sm:text-2xl font-black text-[#eed891] mt-0.5">
            {boxingLogs.length}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-2.5 sm:p-3 text-center">
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Nutrition Days
          </div>
          <div className="font-mono text-lg sm:text-2xl font-black text-[#70b8ff] mt-0.5">
            {nutritionLogs.length}
          </div>
        </div>

        <div className="rounded-2xl border border-[#d4b26f]/30 bg-[#121217] p-2.5 sm:p-3 text-center">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#d4b26f]">
            Routines Done
          </div>
          <div className="font-mono text-lg sm:text-2xl font-black text-[#eed891] mt-0.5">
            {routineLogs.length}
          </div>
        </div>
      </div>

      {/* Weekly Consistency Snapshot (Past 7 Days Across All Modalities) */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#121217] p-3.5 sm:p-4 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#d4b26f]" />
            <span className="text-xs font-black uppercase tracking-wider text-white">
              Weekly Consistency Snapshot
            </span>
          </div>
          <span className="rounded-lg bg-[#d4b26f]/15 border border-[#d4b26f]/30 px-2 py-0.5 font-mono text-[11px] font-black text-[#eed891]">
            {weeklySummary.activeDaysCount}/7 Active Days
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
          <div className="rounded-xl bg-[#181820] border border-white/[0.05] p-2">
            <div className="font-mono font-black text-white text-sm">{weeklySummary.gymCount}</div>
            <div className="text-[10px] text-zinc-400">Gym</div>
          </div>
          <div className="rounded-xl bg-[#181820] border border-white/[0.05] p-2">
            <div className="font-mono font-black text-[#eed891] text-sm">{weeklySummary.boxingCount}</div>
            <div className="text-[10px] text-zinc-400">Boxing</div>
          </div>
          <div className="rounded-xl bg-[#181820] border border-white/[0.05] p-2">
            <div className="font-mono font-black text-emerald-300 text-sm">{weeklySummary.routineCount}</div>
            <div className="text-[10px] text-zinc-400">Routines</div>
          </div>
          <div className="rounded-xl bg-[#181820] border border-white/[0.05] p-2">
            <div className="font-mono font-black text-[#70b8ff] text-sm">{weeklySummary.nutritionCount}</div>
            <div className="text-[10px] text-zinc-400">Meals</div>
          </div>
          <div className="rounded-xl bg-[#181820] border border-white/[0.05] p-2">
            <div className="font-mono font-black text-zinc-200 text-sm">
              {weeklySummary.walkStepsTotal >= 1000
                ? `${(weeklySummary.walkStepsTotal / 1000).toFixed(1)}k`
                : weeklySummary.walkStepsTotal}
            </div>
            <div className="text-[10px] text-zinc-400">Steps</div>
          </div>
        </div>

        {showBackupReminder && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px]">
            <span className="text-amber-200 font-medium">
              Safe habit: save a quick JSON backup of your logs.
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  downloadLogsAsJSON(
                    workoutLogs,
                    userName,
                    boxingLogs,
                    nutritionLogs,
                    workoutSystems,
                    mealSystems,
                    routineLogs
                  );
                  const nowIso = new Date().toISOString();
                  setLastBackupIso(nowIso);
                  if (typeof window !== 'undefined') {
                    try {
                      localStorage.setItem('osama_last_backup_at', nowIso);
                    } catch {
                      // ignore
                    }
                  }
                  soundManager.playClickPop();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#d4b26f] px-2.5 py-1 text-[10px] font-black uppercase text-black hover:bg-[#e2c487] cursor-pointer"
              >
                <HardDriveDownload className="w-3 h-3" />
                <span>Backup</span>
              </button>
              {onOpenSettingsBackup && (
                <button
                  type="button"
                  onClick={onOpenSettingsBackup}
                  className="text-[10px] font-bold text-zinc-300 hover:text-white underline cursor-pointer"
                >
                  Settings
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* ONE-CLICK DAILY TEXT REPORT (Trainings Done/Missed + Meals + Water) */}
      {/* =================================================================== */}
      <div className="rounded-3xl border border-[#d4b26f]/30 bg-[#121217] p-4 sm:p-5 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4b26f]/15 text-[#d4b26f] border border-[#d4b26f]/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                Daily Report Copy
              </h2>
              <p className="text-xs text-zinc-400">
                Trainings done &amp; missed, meals eaten &amp; forgotten, and water drank
              </p>
            </div>
          </div>
        </div>

        {/* Date Selector Pills */}
        <div className="mt-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
            <Calendar className="w-3.5 h-3.5 text-[#d4b26f]" />
            <span>Select Day to Copy Report:</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {sortedDateKeys.map((dKey) => {
              const isSelected = dKey === selectedDateKey;
              const isToday = dKey === todayKey;
              return (
                <button
                  key={dKey}
                  type="button"
                  onClick={() => {
                    soundManager.playClickPop();
                    setSelectedDateKey(dKey);
                  }}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer min-h-[36px] flex items-center justify-center ${
                    isSelected
                      ? 'bg-[#d4b26f] text-black font-black shadow-sm'
                      : 'border border-white/10 bg-[#181820] text-zinc-300 hover:text-white'
                  }`}
                >
                  {isToday ? `Today (${dKey.slice(5)})` : formatReadableDateKey(dKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Decoupled Report Copy Buttons */}
        <div className="mt-3.5 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {/* 1. Pure Gym Report */}
            <button
              type="button"
              onClick={handleCopyGymReport}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4b26f] to-[#eed891] py-3 px-3 text-xs font-black uppercase text-black hover:opacity-95 active:scale-[0.98] transition shadow-md cursor-pointer min-h-[44px]"
            >
              {copiedHistoryType === 'gym' ? (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Gym Report Copied!</span>
                </>
              ) : (
                <>
                  <Dumbbell className="w-4 h-4 stroke-[2.5]" />
                  <span>Copy Gym &amp; Boxing</span>
                </>
              )}
            </button>

            {/* 2. Pure Nutrition Report */}
            <button
              type="button"
              onClick={handleCopyNutritionReport}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#70b8ff]/40 bg-[#70b8ff]/15 py-3 px-3 text-xs font-black uppercase text-[#9ed0ff] hover:bg-[#70b8ff]/25 active:scale-[0.98] transition shadow-md cursor-pointer min-h-[44px]"
            >
              {copiedHistoryType === 'nutrition' ? (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Nutrition Report Copied!</span>
                </>
              ) : (
                <>
                  <UtensilsCrossed className="w-4 h-4 stroke-[2.5]" />
                  <span>Copy Nutrition Only</span>
                </>
              )}
            </button>

            {/* 3. Pure Routines Report */}
            <button
              type="button"
              onClick={handleCopyRoutinesReport}
              className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 py-3 px-3 text-xs font-black uppercase text-amber-300 hover:bg-amber-500/25 active:scale-[0.98] transition shadow-md cursor-pointer min-h-[44px]"
            >
              {copiedHistoryType === 'routines' ? (
                <>
                  <Check className="w-4 h-4 stroke-[3] text-emerald-400" />
                  <span>Routines Copied!</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 stroke-[2.5] text-[#d4b26f]" />
                  <span>Copy Routines Only</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* 4. Combined Full Day */}
            <button
              type="button"
              onClick={handleCopyDailyReport}
              className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#1b1b22] py-2.5 px-3 text-xs font-bold text-zinc-200 hover:text-white hover:bg-white/[0.06] active:scale-[0.98] transition cursor-pointer min-h-[44px]"
            >
              {copiedHistoryType === 'combined' ? (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[3] text-[#eed891]" />
                  <span>Combined Report Copied!</span>
                </>
              ) : (
                <>
                  <Calendar className="w-3.5 h-3.5 text-[#d4b26f]" />
                  <span>Copy Full Day (Combined)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                downloadLogsAsMarkdown(
                  workoutLogs,
                  userName,
                  unit,
                  boxingLogs,
                  nutritionLogs,
                  currentMealSystem,
                  workoutSystems,
                  routineLogs,
                  walkingSessions,
                  routines,
                  handGripReps
                );
                soundManager.playClickPop();
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181820] py-2.5 px-3 text-xs font-bold text-zinc-300 hover:text-white hover:bg-zinc-800 cursor-pointer min-h-[44px]"
            >
              <FileText className="w-3.5 h-3.5 text-[#d4b26f]" />
              <span>Download Full Log (.MD)</span>
            </button>
          </div>
        </div>

        {/* Live Report Text Box so user can see & copy smoothly */}
        <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                downloadLogsAsJSON(
                  workoutLogs,
                  userName,
                  boxingLogs,
                  nutritionLogs,
                  workoutSystems,
                  mealSystems,
                  routineLogs
                );
                const nowIso = new Date().toISOString();
                setLastBackupIso(nowIso);
                if (typeof window !== 'undefined') {
                  try {
                    localStorage.setItem('osama_last_backup_at', nowIso);
                  } catch {
                    // ignore
                  }
                }
                soundManager.playClickPop();
              }}
              className="flex items-center gap-1 text-zinc-400 hover:text-white py-1 cursor-pointer"
            >
              <FileCode className="w-3.5 h-3.5 text-[#d4b26f]" />
              <span>JSON</span>
            </button>
            <span className="text-zinc-700">·</span>
            <button
              type="button"
              onClick={() => {
                downloadLogsAsCSV(workoutLogs, unit);
                soundManager.playClickPop();
              }}
              className="flex items-center gap-1 text-zinc-400 hover:text-white py-1 cursor-pointer"
            >
              <Table className="w-3.5 h-3.5 text-[#eed891]" />
              <span>CSV</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowReportPreview(!showReportPreview)}
            className="text-[#eed891] font-bold hover:underline flex items-center gap-1 py-1 cursor-pointer"
          >
            <span>{showReportPreview ? 'Hide Text Report' : 'Show Text Report'}</span>
            {showReportPreview ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {showReportPreview && (
          <div className="mt-2.5 rounded-2xl border border-white/10 bg-[#0b0b0e] p-3.5 text-xs font-mono text-zinc-300 max-h-64 overflow-y-auto">
            <pre className="whitespace-pre-wrap font-mono text-[11px] sm:text-xs leading-relaxed">
              {dailyReportText}
            </pre>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* SAVED HISTORY TIMELINE BY CATEGORY                                  */}
      {/* =================================================================== */}
      <div className="grid grid-cols-5 gap-1 rounded-xl bg-[#121217] p-1 border border-white/[0.06]">
        {(['all', 'gym', 'boxing', 'nutrition', 'routines'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setHistoryFilter(tab)}
            className={`rounded-lg py-2 text-xs font-bold capitalize transition cursor-pointer min-h-[38px] ${
              historyFilter === tab
                ? 'bg-[#d4b26f] text-black font-extrabold shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* GYM WORKOUT LOGS */}
      {(historyFilter === 'all' || historyFilter === 'gym') && (
        <div className="space-y-2.5">
          <div className="px-1 text-xs font-black uppercase tracking-wider text-zinc-400">
            Saved Gym Workouts ({workoutLogs.length})
          </div>

          {workoutLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              No completed gym workouts yet. Hit &quot;Complete &amp; Save Workout&quot; to log one!
            </div>
          ) : (
            workoutLogs.map((log) => {
              const isExpanded = expandedLogId === log.id;
              const dateStr = formatSafeDate(log.completedAt, { withWeekday: true });
              const vibeInfo = getSessionVibeDisplay(log.sessionVibe);

              return (
                <div
                  key={log.id}
                  className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#121217] transition-all"
                >
                  <div
                    onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                    className="cursor-pointer flex items-center justify-between p-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181820] text-[#d4b26f] font-mono text-xs border border-white/5">
                        <Dumbbell className="h-4 w-4" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-sm font-bold text-white truncate">{log.dayTitle}</h4>
                          {vibeInfo && (
                            <span className="rounded-md bg-[#d4b26f]/15 border border-[#d4b26f]/30 px-1.5 py-0.5 text-[10px] font-bold text-[#eed891]">
                              {vibeInfo.emoji} {vibeInfo.label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono mt-0.5">
                          <span suppressHydrationWarning>{dateStr}</span>
                          <span className="text-zinc-600">·</span>
                          <span>{log.durationMinutes} min</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div
                          suppressHydrationWarning
                          className="font-mono text-sm font-black text-[#eed891]"
                        >
                          {formatSafeNumber(log.totalVolume)} {unit}
                        </div>
                        <div className="text-xs text-zinc-400 font-mono">
                          {log.totalSetsCompleted} sets
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteLog(log.id);
                        }}
                        className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-white/[0.05] bg-zinc-950/60 p-3.5 space-y-2 text-xs">
                      {log.userNotes && (
                        <div className="rounded-lg bg-zinc-900/60 p-2.5 text-xs text-zinc-300">
                          <strong>Notes:</strong> {log.userNotes}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {log.exercises.map((ex, i) => {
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
                          const exNote = ex.notes;
                          return (
                            <div
                              key={i}
                              className="rounded-lg bg-zinc-900/40 px-3 py-2 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-zinc-200">
                                  {ex.exerciseName}
                                </span>
                                <span className="font-mono text-zinc-400 text-right">
                                  {completedSets.length > 0
                                    ? `${completedSets.length}/${ex.sets.length} sets (${completedSets[0].weight}${unit}×${completedSets[0].reps})`
                                    : `Skipped (0/${ex.sets.length} sets)`}
                                  {missedSets > 0 && completedSets.length > 0
                                    ? ` · ${missedSets} missed`
                                    : ''}
                                </span>
                              </div>
                              {exCue && (
                                <div className="text-[11px] text-[#eed891]/90">
                                  📌 <span className="font-medium">Cue:</span> {exCue}
                                </div>
                              )}
                              {exNote && (
                                <div className="text-[11px] text-sky-300/90">
                                  📝 <span className="font-medium">Today&apos;s Note:</span> {exNote}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* BOXING SESSION LOGS */}
      {(historyFilter === 'all' || historyFilter === 'boxing') && (() => {
        const filteredBoxingLogs = boxingLogs.filter(
          (bLog) => boxingSessionFilter === 'all' || getBoxingSessionKind(bLog) === boxingSessionFilter
        );

        return (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-xs font-black uppercase tracking-wider text-zinc-400">
              Saved Boxing Trainings ({filteredBoxingLogs.length})
            </span>

            {boxingLogs.length > 0 && (
              <div className="flex items-center gap-1 rounded-lg bg-[#0e0e13] p-0.5 border border-white/[0.06]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'default', label: 'Default' },
                    { id: 'speed', label: 'Speed' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setBoxingSessionFilter(pill.id)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                      boxingSessionFilter === pill.id
                        ? 'bg-[#d4b26f] text-black'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredBoxingLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              {boxingLogs.length === 0
                ? 'No completed boxing sessions yet. Hit "Complete Boxing Session" in the Boxing tab!'
                : 'No logs yet for this boxing version.'}
            </div>
          ) : (
            filteredBoxingLogs.map((bLog) => {
              const dateStr = formatSafeDate(bLog.completedAt, { withWeekday: true });
              const sessionKind = getBoxingSessionKind(bLog);
              return (
                <div
                  key={bLog.id}
                  className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          sessionKind === 'speed'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            : 'bg-[#181820] text-[#eed891] border-white/5'
                        }`}
                      >
                        <Flame className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                              sessionKind === 'speed'
                                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                : sessionKind === 'default'
                                ? 'bg-[#d4b26f]/15 text-[#eed891] border border-[#d4b26f]/30'
                                : 'bg-zinc-800 text-zinc-300 border border-white/10'
                            }`}
                          >
                            {sessionKind === 'speed'
                              ? 'Speed Boxing'
                              : sessionKind === 'default'
                              ? 'Default Boxing'
                              : 'Custom Boxing'}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              bLog.mode === 'partner'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-zinc-800/80 text-zinc-300'
                            }`}
                          >
                            {bLog.mode === 'partner' ? 'Partner' : 'Solo'}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-white truncate">
                          {bLog.workoutName}
                        </h4>
                        <div className="text-xs text-zinc-400 font-mono mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span suppressHydrationWarning>{dateStr}</span>
                          {bLog.startTime && bLog.endTime && (
                            <span>· {bLog.startTime} → {bLog.endTime}</span>
                          )}
                          <span>· {bLog.durationMinutes} min</span>
                          <span>·</span>
                          <span className="text-[#eed891]">{bLog.totalRoundsCompleted} Rds</span>
                        </div>
                      </div>
                    </div>

                    {onDeleteBoxingLog && (
                      <button
                        type="button"
                        onClick={() => onDeleteBoxingLog(bLog.id)}
                        className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1 pt-1 border-t border-white/[0.05] text-xs">
                    {bLog.drills.map((d, idx) => (
                      <div key={idx} className="space-y-0.5">
                        <div className="flex items-center justify-between text-zinc-300">
                          <span className="truncate">{d.drillName}</span>
                          <span className="font-mono text-xs text-zinc-400 shrink-0 ml-2">
                            {d.repsSummary ? (
                              <span className="text-[#eed891] font-bold">{d.repsSummary}</span>
                            ) : (
                              `${d.roundsCompleted}/${d.totalRounds} Rds`
                            )}
                          </span>
                        </div>
                        {d.warning && (
                          <div className="text-[11px] text-amber-300 pl-1 flex items-start gap-1">
                            <span className="text-amber-400 shrink-0 font-bold">⚠️</span>
                            <span className="font-medium leading-tight">{d.warning}</span>
                          </div>
                        )}
                        {d.notes && (
                          <div className="text-[11px] text-sky-300/90 pl-1 flex items-start gap-1">
                            <span className="text-sky-400 shrink-0">📝</span>
                            <span className="italic leading-tight">{d.notes}</span>
                          </div>
                        )}
                        {d.roundDetails && d.roundDetails.some((r) => r.focusCombo || r.notes) && (
                          <div className="pl-2 pt-0.5 space-y-0.5 text-[11px] font-mono text-zinc-400">
                            {d.roundDetails.map((r, rIdx) => {
                              if (!r.focusCombo && !r.notes) return null;
                              return (
                                <div key={rIdx} className="flex items-start gap-1">
                                  <span className="text-[#eed891] shrink-0 font-bold">R{r.roundNumber}:</span>
                                  <span className="text-zinc-300">
                                    {r.focusCombo}
                                    {r.notes ? ` (Note: ${r.notes})` : ''}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
        );
      })()}

      {/* NUTRITION DAY LOGS */}
      {(historyFilter === 'all' || historyFilter === 'nutrition') && (
        <div className="space-y-2.5">
          <div className="px-1 text-xs font-black uppercase tracking-wider text-zinc-400">
            Saved Nutrition Days ({nutritionLogs.length})
          </div>

          {nutritionLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              No saved nutrition days yet. Hit &quot;Finish &amp; Save Nutrition Day&quot; in the Meals tab!
            </div>
          ) : (
            nutritionLogs.map((nLog) => {
              const eatenMeals = nLog.meals.filter((m) => m.completed);
              const missedMeals = nLog.meals.filter((m) => !m.completed);

              return (
                <div
                  key={nLog.id}
                  className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181820] text-[#70b8ff] border border-white/5">
                        <UtensilsCrossed className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          {formatReadableDateKey(nLog.date)}
                        </h4>
                        <div className="flex items-center gap-2 text-xs font-mono text-zinc-400 mt-0.5">
                          <span className="text-[#eed891]">
                            {nLog.mealsCompletedCount}/{nLog.totalMealsCount} Meals
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-[#70b8ff]">
                            <Droplets className="w-3 h-3" />
                            {nLog.waterGlasses}/{nLog.waterTarget} glasses
                          </span>
                        </div>
                      </div>
                    </div>

                    {onDeleteNutritionLog && (
                      <button
                        type="button"
                        onClick={() => onDeleteNutritionLog(nLog.id)}
                        className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                        aria-label="Delete nutrition log"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1 pt-2 border-t border-white/[0.05] text-xs">
                    {eatenMeals.length > 0 && (
                      <div className="text-emerald-300">
                        <strong>Meals Eaten:</strong> {eatenMeals.map((m) => m.mealName).join(', ')}
                      </div>
                    )}
                    {missedMeals.length > 0 && (
                      <div className="text-rose-300">
                        <strong>Meals Forgot/Skipped:</strong>{' '}
                        {missedMeals.map((m) => m.mealName).join(', ')}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* DAILY ROUTINE PROGRESS LOGS */}
      {(historyFilter === 'all' || historyFilter === 'routines') && (
        <div className="space-y-2.5">
          <div className="px-1 text-xs font-black uppercase tracking-wider text-zinc-400">
            Saved Daily Routines &amp; Habits ({routineLogs.length})
          </div>

          {routineLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              No saved daily routine records yet. Complete your stretches or hand grips and tap &quot;Save Today&apos;s Routine Progress&quot; in the Routines tab!
            </div>
          ) : (
            routineLogs.map((rLog) => {
              const isExpanded = expandedLogId === rLog.id;
              const dateStr = formatReadableDateKey(rLog.date);
              const totalItems = rLog.items.length;
              const completedItems = rLog.items.filter((i) => i.completed);
              const gripGoalPercent = Math.min(100, Math.round(((rLog.handGripReps || 0) / 1000) * 100));

              return (
                <div
                  key={rLog.id}
                  className="overflow-hidden rounded-2xl border border-[#d4b26f]/25 bg-[#121217] transition-all"
                >
                  <div
                    onClick={() => setExpandedLogId(isExpanded ? null : rLog.id)}
                    className="cursor-pointer flex items-center justify-between p-3.5 sm:p-4 hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4b26f]/15 text-[#eed891] border border-[#d4b26f]/30">
                        <BookmarkCheck className="h-5 w-5" />
                      </div>

                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-white truncate">
                          Daily Routines &amp; Habits
                        </h4>
                        <div className="flex items-center gap-2 text-xs text-zinc-400 font-mono mt-0.5">
                          <span>{dateStr}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-[#eed891] font-bold">
                            {completedItems.length}/{totalItems} Done
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="font-mono text-sm font-black text-[#eed891]">
                          {(rLog.handGripReps || 0).toLocaleString()} Reps
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono">
                          {gripGoalPercent}% of Grip Target
                        </div>
                      </div>

                      {onDeleteRoutineLog && (
                        confirmDeleteRoutineLogId === rLog.id ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-1.5 shrink-0"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClickPop();
                                onDeleteRoutineLog(rLog.id);
                                setConfirmDeleteRoutineLogId(null);
                              }}
                              className="rounded-lg bg-rose-500 px-2.5 py-1.5 text-[11px] font-black uppercase text-white hover:bg-rose-400 cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRoutineLogId(null)}
                              className="rounded-lg border border-white/15 bg-zinc-900 px-2 py-1.5 text-[11px] font-bold text-zinc-300 hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              soundManager.playClickPop();
                              setConfirmDeleteRoutineLogId(rLog.id);
                            }}
                            className="p-2 text-zinc-500 hover:text-rose-400 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                            aria-label="Delete routine log"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Summary progress pill bar */}
                  <div className="px-3.5 sm:px-4 pb-3 flex items-center gap-2 text-[11px] font-mono">
                    <span className="rounded-lg bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 text-amber-300">
                      🌅 Morning: {rLog.morningCompletedCount}/{rLog.morningTotalCount}
                    </span>
                    <span className="rounded-lg bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 text-indigo-300">
                      🌙 Night: {rLog.nightCompletedCount}/{rLog.nightTotalCount}
                    </span>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-white/[0.05] bg-zinc-950/60 p-3.5 sm:p-4 space-y-2 text-xs">
                      {rLog.userNotes && (
                        <div className="rounded-xl bg-[#181820] border border-white/5 p-2.5 text-xs text-zinc-200">
                          <span className="text-[#eed891] font-bold">Today&apos;s Routine Reflection:</span>{' '}
                          {rLog.userNotes}
                        </div>
                      )}

                      <div className="space-y-1.5 pt-1">
                        {rLog.items.map((item, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl p-2.5 border transition ${
                              item.completed
                                ? 'bg-zinc-900/60 border-emerald-500/20'
                                : 'bg-zinc-900/30 border-white/5 opacity-75'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                                    item.completed ? 'bg-emerald-400 shadow-xs' : 'bg-zinc-600'
                                  }`}
                                />
                                <span
                                  className={`font-bold text-xs truncate ${
                                    item.completed ? 'text-white' : 'text-zinc-400'
                                  }`}
                                >
                                  {item.title}
                                </span>
                              </div>

                              <span
                                className={`text-[10px] font-mono px-2 py-0.5 rounded-md font-bold uppercase tracking-wider shrink-0 ${
                                  item.completed
                                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                    : 'bg-zinc-800 text-zinc-500'
                                }`}
                              >
                                {item.completed ? 'Completed' : 'Missed'}
                              </span>
                            </div>

                            {item.warning && (
                              <div className="mt-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200 flex items-start gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                                <span>
                                  <strong>Caution:</strong> {item.warning}
                                </span>
                              </div>
                            )}

                            {item.cues && (
                              <div className="mt-1 text-[11px] text-[#eed891]/90 pl-3.5">
                                📌 <span className="font-semibold">Cue:</span> {item.cues}
                              </div>
                            )}

                            {item.notes && (
                              <div className="mt-0.5 text-[11px] text-sky-300/90 pl-3.5">
                                📝 <span className="font-semibold">Note:</span> {item.notes}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
};
